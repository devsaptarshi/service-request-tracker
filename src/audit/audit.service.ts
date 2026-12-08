import { BadRequestException, Injectable } from '@nestjs/common';
import type { Prisma } from '@app/generated/prisma/client.js';
import type { AuthUser } from '@app/auth/auth.types.js';
import { BranchAccessService } from '@app/branches/branch-access.service.js';
import { BaseRepository } from '@app/prisma/base.repository.js';
import { PrismaService } from '@app/prisma/prisma.service.js';
import type { ListAuditLogsDto } from '@app/audit/audit.dto.js';

export interface AuditEntry {
  organizationId: string;
  actorId?: string | null;
  branchId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class AuditService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly repository: BaseRepository,
    private readonly access: BranchAccessService,
  ) {}

  record(input: AuditEntry) {
    return this.prisma.auditLog.create({
      data: {
        ...input,
        metadata: (input.metadata ?? {}) as Prisma.InputJsonValue,
      },
      select: { id: true },
    });
  }

  async list(user: AuthUser, query: ListAuditLogsDto) {
    const where: Prisma.AuditLogWhereInput = {
      ...this.access.auditWhere(user),
      ...(query.entityType ? { entityType: query.entityType } : {}),
    };
    if (query.cursor) {
      const cursor = await this.prisma.auditLog.findFirst({
        where: { ...where, id: query.cursor },
        select: { id: true },
      });
      if (!cursor) {
        throw new BadRequestException('Cursor is not valid for this scope');
      }
    }
    return this.repository.paginate(
      ({ take, cursor, skip }) =>
        this.prisma.auditLog.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take,
          ...(cursor ? { cursor: { id: cursor }, skip } : {}),
          select: {
            id: true,
            action: true,
            entityType: true,
            entityId: true,
            branchId: true,
            metadata: true,
            createdAt: true,
            actor: { select: { id: true, fullName: true } },
          },
        }),
      { limit: query.limit, cursor: query.cursor },
    );
  }
}
