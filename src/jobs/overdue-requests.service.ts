import { Injectable } from '@nestjs/common';
import { PrismaService } from '@app/prisma/prisma.service.js';

@Injectable()
export class OverdueRequestsService {
  constructor(private readonly prisma: PrismaService) {}

  async flagOverdue(now = new Date()): Promise<number> {
    return this.prisma.$transaction(async (transaction) => {
      const changed = await transaction.$queryRaw<
        Array<{ id: string; organization_id: string; branch_id: string }>
      >`
        UPDATE "service_requests"
        SET "overdue_at" = ${now}, "updated_at" = ${now}
        WHERE "status"::text IN ('OPEN', 'IN_PROGRESS', 'ESCALATED')
          AND "due_at" < ${now}
          AND "overdue_at" IS NULL
          AND "deleted_at" IS NULL
        RETURNING "id", "organization_id", "branch_id"
      `;

      if (changed.length > 0) {
        await transaction.auditLog.createMany({
          data: changed.map(({ id, organization_id, branch_id }) => ({
            organizationId: organization_id,
            branchId: branch_id,
            action: 'request.marked_overdue',
            entityType: 'service_request',
            entityId: id,
            metadata: { flaggedAt: now.toISOString() },
          })),
        });
      }

      return changed.length;
    });
  }
}
