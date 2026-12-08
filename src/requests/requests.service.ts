import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  Prisma,
  RequestPriority,
  RequestStatus,
  UserRole,
} from '@app/generated/prisma/client.js';
import type { AuthUser } from '@app/auth/auth.types.js';
import { BranchAccessService } from '@app/branches/branch-access.service.js';
import { Scope, hasScope } from '@app/permissions/scopes.js';
import { PrismaService } from '@app/prisma/prisma.service.js';
import { BaseRepository } from '@app/prisma/base.repository.js';
import type { RequestEscalatedEvent } from '@app/jobs/escalation-event.js';
import { requestSelect } from '@app/requests/request.select.js';
import {
  canTransition,
  dueAtFor,
  needsApproval,
} from '@app/requests/request-workflow.js';
import type {
  CreateRequestDto,
  ListRequestsDto,
} from '@app/requests/requests.dto.js';

const DUPLICATE_ACTIVE =
  'An active request already exists for this category at this branch';
const CONCURRENT_CHANGE =
  'The request was changed by someone else. Reload it and try again.';

@Injectable()
export class RequestsService {
  private readonly logger = new Logger(RequestsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly repository: BaseRepository,
    private readonly access: BranchAccessService,
    private readonly events: EventEmitter2,
  ) {}

  private async accessibleBranch(user: AuthUser, branchId: string) {
    if (!this.access.canAccess(user, branchId)) {
      throw new NotFoundException('Branch not found');
    }
    const branch = await this.prisma.branch.findFirst({
      where: {
        id: branchId,
        organizationId: user.organizationId,
        deletedAt: null,
      },
      select: { id: true },
    });
    if (!branch) throw new NotFoundException('Branch not found');
    return branch;
  }

  private isUniqueViolation(error: unknown): boolean {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    );
  }

  async create(user: AuthUser, dto: CreateRequestDto) {
    const branch = await this.accessibleBranch(user, dto.branchId);
    const priority = dto.priority ?? RequestPriority.NORMAL;
    try {
      return await this.repository.transaction(async (tx) => {
        const request = await tx.serviceRequest.create({
          data: {
            organizationId: user.organizationId,
            branchId: branch.id,
            customerId: user.id,
            title: dto.title.trim(),
            description: dto.description.trim(),
            category: dto.category,
            priority,
            dueAt: dueAtFor(priority),
          },
          select: requestSelect,
        });
        await tx.auditLog.create({
          data: {
            organizationId: user.organizationId,
            branchId: branch.id,
            actorId: user.id,
            action: 'request.created',
            entityType: 'service_request',
            entityId: request.id,
            metadata: { category: request.category, priority },
          },
        });
        return request;
      });
    } catch (error) {
      if (this.isUniqueViolation(error)) {
        throw new ConflictException(DUPLICATE_ACTIVE);
      }
      throw error;
    }
  }

  async list(user: AuthUser, query: ListRequestsDto) {
    if (query.branchId) await this.accessibleBranch(user, query.branchId);
    const search = query.search?.trim();
    const reference = search?.match(/^(?:SD-)?([0-9a-f]{8})$/i)?.[1];
    const where: Prisma.ServiceRequestWhereInput = {
      ...this.access.branchScoped(user),
      ...(query.branchId ? { branchId: query.branchId } : {}),
      ...(query.status
        ? { status: query.status }
        : query.view === 'active'
          ? {
              status: { notIn: [RequestStatus.RESOLVED, RequestStatus.CLOSED] },
            }
          : {}),
      ...(query.category ? { category: query.category } : {}),
    };
    if (search) {
      where.OR = [
        {
          title: {
            contains: search.replace(/[\\%_]/g, '\\$&'),
            mode: 'insensitive',
          },
        },
      ];
      if (reference) {
        where.OR.push({
          id: {
            gte: `${reference}-0000-0000-0000-000000000000`,
            lte: `${reference}-ffff-ffff-ffff-ffffffffffff`,
          },
        });
      }
    }
    if (query.cursor) {
      const cursor = await this.repository.findActive(
        (scopedWhere) =>
          this.prisma.serviceRequest.findFirst({
            where: scopedWhere as Prisma.ServiceRequestWhereInput,
            select: { id: true },
          }),
        { id: query.cursor, ...where },
      );
      if (!cursor)
        throw new BadRequestException(
          'Cursor is not valid for this request scope',
        );
    }
    return this.repository.paginate(
      ({ take, cursor, skip }) =>
        this.prisma.serviceRequest.findMany({
          where,
          orderBy: query.sort
            ? [
                { dueAt: query.sort === 'deadline' ? 'asc' : 'desc' },
                { id: 'desc' },
              ]
            : [{ createdAt: 'desc' }, { id: 'desc' }],
          take,
          ...(cursor ? { cursor: { id: cursor }, skip } : {}),
          select: requestSelect,
        }),
      { limit: query.limit ?? 20, cursor: query.cursor },
    );
  }

  async get(user: AuthUser, id: string) {
    const request = await this.prisma.serviceRequest.findFirst({
      where: { id, ...this.access.branchScoped(user) },
      select: requestSelect,
    });
    if (!request) throw new NotFoundException('Request not found');
    return request;
  }

  async updateStatus(user: AuthUser, id: string, status: RequestStatus) {
    const request = await this.findScoped(user, id);

    // Escalation has exactly one implementation, so the event/email can never
    // be skipped by choosing a different route.
    if (status === RequestStatus.ESCALATED) {
      return this.escalate(user, id);
    }

    if (!canTransition(request.status, status)) {
      throw new BadRequestException(
        `Cannot move a request from ${request.status} to ${status}`,
      );
    }
    if (
      needsApproval(request.status, status) &&
      !hasScope(user, Scope.RequestApprove)
    ) {
      throw new ForbiddenException('The request:approve scope is required');
    }
    this.assertCanAct(user, request);

    try {
      return await this.repository.transaction(async (tx) => {
        const updated = await this.guardedUpdate(tx, user, request, { status });
        await tx.auditLog.create({
          data: {
            organizationId: user.organizationId,
            branchId: request.branchId,
            actorId: user.id,
            action: 'request.status_changed',
            entityType: 'service_request',
            entityId: id,
            metadata: { from: request.status, to: status },
          },
        });
        return updated;
      });
    } catch (error) {
      if (this.isUniqueViolation(error)) {
        // Reopening can collide with a newer active request for the same category.
        throw new ConflictException(DUPLICATE_ACTIVE);
      }
      throw error;
    }
  }

  async assign(user: AuthUser, id: string, assignedToId: string) {
    const request = await this.findScoped(user, id);
    if (
      request.status === RequestStatus.RESOLVED ||
      request.status === RequestStatus.CLOSED
    ) {
      throw new BadRequestException(
        'A resolved or closed request cannot be reassigned',
      );
    }
    const member = await this.prisma.user.findFirst({
      where: {
        id: assignedToId,
        organizationId: user.organizationId,
        deletedAt: null,
        branchMemberships: { some: { branchId: request.branchId } },
      },
      select: { id: true },
    });
    if (!member) throw new NotFoundException('User not found');

    return this.repository.transaction(async (tx) => {
      const updated = await this.guardedUpdate(tx, user, request, {
        assignedToId,
      });
      await tx.auditLog.create({
        data: {
          organizationId: user.organizationId,
          branchId: request.branchId,
          actorId: user.id,
          action: 'request.assigned',
          entityType: 'service_request',
          entityId: id,
          metadata: { assignedToId },
        },
      });
      return updated;
    });
  }

  /**
   * Idempotent: escalating an already-escalated request skips the state
   * change but re-queues notifications. Job IDs are derived from the
   * escalation timestamp, so a client retry after a queue failure is safe
   * and never produces duplicate emails.
   */
  async escalate(user: AuthUser, id: string) {
    if (!hasScope(user, Scope.RequestEscalate)) {
      throw new ForbiddenException('The request:escalate scope is required');
    }
    const request = await this.findScoped(user, id);
    if (
      request.status === RequestStatus.RESOLVED ||
      request.status === RequestStatus.CLOSED
    ) {
      throw new BadRequestException(
        'A resolved or closed request cannot be escalated',
      );
    }

    const recipients = await this.escalationRecipients(user, request.branchId);
    let escalatedAt = request.escalatedAt ?? new Date();

    if (request.status !== RequestStatus.ESCALATED) {
      escalatedAt = new Date();
      await this.repository.transaction(async (tx) => {
        await this.guardedUpdate(tx, user, request, {
          status: RequestStatus.ESCALATED,
          escalatedAt,
        });
        await tx.auditLog.create({
          data: {
            organizationId: user.organizationId,
            branchId: request.branchId,
            actorId: user.id,
            action: 'request.escalated',
            entityType: 'service_request',
            entityId: id,
            metadata: { recipientCount: recipients.length },
          },
        });
      });
    }

    const updated = await this.prisma.serviceRequest.findFirstOrThrow({
      where: { id, organizationId: user.organizationId },
      select: {
        ...requestSelect,
        organization: { select: { name: true } },
      },
    });

    try {
      await this.events.emitAsync('service-request.escalated', {
        requestId: id,
        requestTitle: updated.title,
        branchName: updated.branch.name,
        organizationName: updated.organization.name,
        escalatedAt: escalatedAt.toISOString(),
        recipientEmails: recipients,
      } satisfies RequestEscalatedEvent);
    } catch (error) {
      this.logger.error(`Could not queue escalation emails for ${id}`, error);
      throw new ServiceUnavailableException(
        'The request is escalated but notifications could not be queued. Repeat the escalation to retry them.',
      );
    }

    const { organization, ...view } = updated;
    void organization;
    return { ...view, queuedNotifications: recipients.length };
  }

  private async escalationRecipients(
    user: AuthUser,
    branchId: string,
  ): Promise<string[]> {
    const leads = await this.prisma.user.findMany({
      where: {
        organizationId: user.organizationId,
        role: UserRole.LEAD,
        deletedAt: null,
        branchMemberships: { some: { branchId } },
      },
      select: { email: true },
    });
    const people = leads.length
      ? leads
      : await this.prisma.user.findMany({
          where: {
            organizationId: user.organizationId,
            role: UserRole.ADMIN,
            deletedAt: null,
          },
          select: { email: true },
        });
    return people.map(({ email }) => email);
  }

  /** Callers without request:manage may only act on requests assigned to them. */
  private assertCanAct(
    user: AuthUser,
    request: { assignedToId: string | null },
  ): void {
    if (hasScope(user, Scope.RequestManage)) return;
    if (request.assignedToId !== user.id) {
      throw new ForbiddenException(
        'Only the assigned user can update this request',
      );
    }
  }

  /**
   * Optimistic concurrency: the write only applies if the status is still the
   * one the decision was based on, so two racing updates cannot both win.
   */
  private async guardedUpdate(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    request: { id: string; status: RequestStatus },
    data: Prisma.ServiceRequestUncheckedUpdateManyInput,
  ) {
    const { count } = await tx.serviceRequest.updateMany({
      where: {
        id: request.id,
        organizationId: user.organizationId,
        status: request.status,
        deletedAt: null,
      },
      data,
    });
    if (count === 0) throw new ConflictException(CONCURRENT_CHANGE);
    return tx.serviceRequest.findUniqueOrThrow({
      where: { id: request.id },
      select: requestSelect,
    });
  }

  private async findScoped(user: AuthUser, id: string) {
    const request = await this.prisma.serviceRequest.findFirst({
      where: { id, ...this.access.branchScoped(user) },
      select: {
        id: true,
        branchId: true,
        status: true,
        assignedToId: true,
        escalatedAt: true,
      },
    });
    if (!request) throw new NotFoundException('Request not found');
    return request;
  }
}
