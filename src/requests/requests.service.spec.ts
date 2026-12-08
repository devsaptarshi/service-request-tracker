import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { describe, expect, it } from '@jest/globals';
import { Prisma } from '@app/generated/prisma/client.js';
import {
  RequestCategory,
  RequestPriority,
  RequestStatus,
  UserRole,
} from '@app/generated/prisma/enums.js';
import { BranchAccessService } from '@app/branches/branch-access.service.js';
import { BaseRepository } from '@app/prisma/base.repository.js';
import { RequestsService } from '@app/requests/requests.service.js';
import { authUser, mockFn } from '@app/test-utils.js';

const associate = authUser({ role: UserRole.ASSOCIATE });
const lead = authUser({ id: 'lead-a', role: UserRole.LEAD });

function makeService(
  options: {
    request?: Record<string, unknown> | null;
    updateCount?: number;
    emit?: ReturnType<typeof mockFn>;
    txError?: Error;
  } = {},
) {
  const tx = {
    serviceRequest: {
      create: mockFn().mockResolvedValue({
        id: 'request-a',
        category: 'HARDWARE',
      }),
      updateMany: mockFn().mockResolvedValue({
        count: options.updateCount ?? 1,
      }),
      findUniqueOrThrow: mockFn().mockResolvedValue({ id: 'request-a' }),
    },
    auditLog: { create: mockFn().mockResolvedValue({}) },
  };
  const request =
    options.request === undefined
      ? {
          id: 'request-a',
          branchId: 'branch-a',
          status: RequestStatus.IN_PROGRESS,
          assignedToId: 'user-a',
          escalatedAt: null,
        }
      : options.request;
  const prisma = {
    branch: { findFirst: mockFn().mockResolvedValue({ id: 'branch-a' }) },
    serviceRequest: {
      findMany: mockFn().mockResolvedValue([]),
      findFirst: mockFn().mockResolvedValue(request),
      findFirstOrThrow: mockFn().mockResolvedValue({
        id: 'request-a',
        title: 'Wi-Fi down',
        branch: { name: 'Head Office' },
        organization: { name: 'Acme' },
      }),
    },
    user: {
      findMany: mockFn().mockResolvedValue([{ email: 'lead@example.test' }]),
      findFirst: mockFn().mockResolvedValue({ id: 'user-b' }),
    },
    $transaction: mockFn().mockImplementation(async (callback: any) => {
      if (options.txError) throw options.txError;
      return callback(tx);
    }),
  };
  const emitAsync = options.emit ?? mockFn().mockResolvedValue([]);
  const service = new RequestsService(
    prisma as never,
    new BaseRepository(prisma as never),
    new BranchAccessService(),
    { emitAsync } as never,
  );
  return { service, prisma, tx, emitAsync };
}

const uniqueViolation = () =>
  new Prisma.PrismaClientKnownRequestError('dup', {
    code: 'P2002',
    clientVersion: 'test',
  });

describe('RequestsService', () => {
  describe('create', () => {
    const dto = {
      branchId: 'branch-a',
      title: 'Need help',
      description: 'A long enough description',
      category: RequestCategory.HARDWARE,
      priority: RequestPriority.HIGH,
    };

    it('rejects a branch outside the caller membership before writing anything', async () => {
      const { service, prisma } = makeService();
      await expect(
        service.create(associate, { ...dto, branchId: 'branch-b' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('creates the request with an SLA due date and a branch-scoped audit row in one transaction', async () => {
      const { service, tx } = makeService();
      const before = Date.now();
      await service.create(associate, dto);
      const data = tx.serviceRequest.create.mock.calls[0]?.[0].data;
      expect(data).toEqual(
        expect.objectContaining({
          organizationId: 'org-a',
          branchId: 'branch-a',
          customerId: 'user-a',
          priority: RequestPriority.HIGH,
        }),
      );
      // HIGH = 8h SLA
      expect(data.dueAt.getTime() - before).toBeGreaterThan(7.9 * 3600_000);
      expect(data.dueAt.getTime() - before).toBeLessThan(8.1 * 3600_000);
      expect(tx.auditLog.create.mock.calls[0]?.[0].data).toEqual(
        expect.objectContaining({
          action: 'request.created',
          organizationId: 'org-a',
          branchId: 'branch-a',
        }),
      );
    });

    it('turns a duplicate active request into 409', async () => {
      const { service } = makeService({ txError: uniqueViolation() });
      await expect(service.create(associate, dto)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });
  });

  describe('visibility', () => {
    it('forces associate listing to their branch IDs and tenant', async () => {
      const { service, prisma } = makeService();
      await service.list(associate, { limit: 10 });
      expect(prisma.serviceRequest.findMany.mock.calls[0]?.[0].where).toEqual(
        expect.objectContaining({
          organizationId: 'org-a',
          deletedAt: null,
          branchId: { in: ['branch-a'] },
        }),
      );
    });

    it('does not apply a branch filter for callers with branch:all', async () => {
      const { service, prisma } = makeService();
      await service.list(authUser({ role: UserRole.ADMIN }), { limit: 10 });
      expect(
        prisma.serviceRequest.findMany.mock.calls[0]?.[0].where,
      ).not.toHaveProperty('branchId');
    });

    it('returns 404 for a request outside the caller scope', async () => {
      const { service, prisma } = makeService({ request: null });
      await expect(
        service.get(associate, 'other-tenant'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.serviceRequest.findFirst.mock.calls[0]?.[0].where).toEqual(
        expect.objectContaining({
          id: 'other-tenant',
          organizationId: 'org-a',
          branchId: { in: ['branch-a'] },
        }),
      );
    });

    it('rejects a cursor that is not visible in the same filtered scope', async () => {
      const { service, prisma } = makeService({ request: null });
      await expect(
        service.list(associate, { cursor: 'cursor-a', limit: 10 }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.serviceRequest.findMany).not.toHaveBeenCalled();
    });
  });

  describe('updateStatus', () => {
    it('rejects invalid transitions', async () => {
      const { service } = makeService({
        request: {
          id: 'r',
          branchId: 'branch-a',
          status: RequestStatus.CLOSED,
          assignedToId: 'user-a',
        },
      });
      await expect(
        service.updateStatus(lead, 'r', RequestStatus.IN_PROGRESS),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('requires request:approve to resolve, even for the assignee', async () => {
      const { service, prisma } = makeService();
      await expect(
        service.updateStatus(associate, 'r', RequestStatus.RESOLVED),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('lets a team-granted request:approve scope work for an associate (scopes, not roles, decide)', async () => {
      const { service } = makeService();
      const approver = authUser({
        scopes: [...associate.scopes, 'request:approve'],
      });
      await expect(
        service.updateStatus(approver, 'r', RequestStatus.RESOLVED),
      ).resolves.toEqual({ id: 'request-a' });
    });

    it('requires approval to reopen a resolved request', async () => {
      const { service } = makeService({
        request: {
          id: 'r',
          branchId: 'branch-a',
          status: RequestStatus.RESOLVED,
          assignedToId: 'user-a',
        },
      });
      await expect(
        service.updateStatus(associate, 'r', RequestStatus.IN_PROGRESS),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('only lets the assignee act unless the caller has request:manage', async () => {
      const stranger = authUser({ id: 'someone-else' });
      const { service } = makeService();
      await expect(
        service.updateStatus(stranger, 'r', RequestStatus.RESOLVED),
      ).rejects.toBeInstanceOf(ForbiddenException);
      const { service: leadService } = makeService();
      await expect(
        leadService.updateStatus(lead, 'r', RequestStatus.RESOLVED),
      ).resolves.toBeDefined();
    });

    it('turns a lost race into 409 instead of overwriting', async () => {
      const { service } = makeService({ updateCount: 0 });
      await expect(
        service.updateStatus(lead, 'r', RequestStatus.RESOLVED),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('turns a reopen that collides with the one-active-request rule into 409, not 500', async () => {
      const { service } = makeService({
        request: {
          id: 'r',
          branchId: 'branch-a',
          status: RequestStatus.RESOLVED,
          assignedToId: 'user-a',
        },
        txError: uniqueViolation(),
      });
      await expect(
        service.updateStatus(lead, 'r', RequestStatus.IN_PROGRESS),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('only applies the write when the status is still what the decision was based on', async () => {
      const { service, tx } = makeService();
      await service.updateStatus(lead, 'r', RequestStatus.RESOLVED);
      expect(tx.serviceRequest.updateMany.mock.calls[0]?.[0].where).toEqual(
        expect.objectContaining({
          status: RequestStatus.IN_PROGRESS,
          organizationId: 'org-a',
        }),
      );
    });
  });

  describe('escalation', () => {
    it('routes ESCALATED from the status endpoint through the same path that emails recipients', async () => {
      const { service, emitAsync } = makeService();
      const result = await service.updateStatus(
        lead,
        'r',
        RequestStatus.ESCALATED,
      );
      expect(emitAsync).toHaveBeenCalledWith(
        'service-request.escalated',
        expect.objectContaining({ recipientEmails: ['lead@example.test'] }),
      );
      expect(result).toEqual(
        expect.objectContaining({ queuedNotifications: 1 }),
      );
    });

    it('needs the request:escalate scope', async () => {
      const { service } = makeService();
      await expect(service.escalate(associate, 'r')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('reports a queue failure instead of claiming success', async () => {
      const { service } = makeService({
        emit: mockFn().mockRejectedValue(new Error('redis down')),
      });
      await expect(service.escalate(lead, 'r')).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });

    it('is idempotent: repeating it re-queues notifications without changing state again', async () => {
      const escalatedAt = new Date('2026-12-07T10:00:00Z');
      const { service, prisma, emitAsync } = makeService({
        request: {
          id: 'r',
          branchId: 'branch-a',
          status: RequestStatus.ESCALATED,
          assignedToId: null,
          escalatedAt,
        },
      });
      await service.escalate(lead, 'r');
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(emitAsync).toHaveBeenCalledWith(
        'service-request.escalated',
        expect.objectContaining({ escalatedAt: escalatedAt.toISOString() }),
      );
    });

    it('refuses to escalate resolved or closed requests', async () => {
      const { service } = makeService({
        request: {
          id: 'r',
          branchId: 'branch-a',
          status: RequestStatus.RESOLVED,
          assignedToId: null,
          escalatedAt: null,
        },
      });
      await expect(service.escalate(lead, 'r')).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });
  });

  describe('assign', () => {
    it('writes the assignment and its audit row in one transaction', async () => {
      const { service, tx, prisma } = makeService();
      await service.assign(lead, 'r', 'user-b');
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(tx.auditLog.create.mock.calls[0]?.[0].data.action).toBe(
        'request.assigned',
      );
    });

    it('does not reassign a closed request', async () => {
      const { service } = makeService({
        request: {
          id: 'r',
          branchId: 'branch-a',
          status: RequestStatus.CLOSED,
          assignedToId: null,
          escalatedAt: null,
        },
      });
      await expect(service.assign(lead, 'r', 'user-b')).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });
  });
});
