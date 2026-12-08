import { Injectable, NotFoundException } from '@nestjs/common';
import type { AuthUser } from '@app/auth/auth.types.js';
import { BranchAccessService } from '@app/branches/branch-access.service.js';
import { PrismaService } from '@app/prisma/prisma.service.js';
import { commentSelect } from '@app/requests/request.select.js';

@Injectable()
export class CommentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: BranchAccessService,
  ) {}

  private async visibleRequest(user: AuthUser, requestId: string) {
    const request = await this.prisma.serviceRequest.findFirst({
      where: { id: requestId, ...this.access.branchScoped(user) },
      select: { id: true, branchId: true },
    });
    if (!request) throw new NotFoundException('Request not found');
    return request;
  }

  async list(user: AuthUser, requestId: string) {
    await this.visibleRequest(user, requestId);
    return this.prisma.comment.findMany({
      where: { requestId, organizationId: user.organizationId },
      orderBy: { createdAt: 'asc' },
      take: 500,
      select: commentSelect,
    });
  }

  async create(user: AuthUser, requestId: string, body: string) {
    const request = await this.visibleRequest(user, requestId);
    return this.prisma.$transaction(async (tx) => {
      const comment = await tx.comment.create({
        data: {
          organizationId: user.organizationId,
          requestId,
          authorId: user.id,
          body: body.trim(),
        },
        select: commentSelect,
      });
      await tx.auditLog.create({
        data: {
          organizationId: user.organizationId,
          branchId: request.branchId,
          actorId: user.id,
          action: 'comment.created',
          entityType: 'comment',
          entityId: comment.id,
          metadata: { requestId },
        },
      });
      return comment;
    });
  }
}
