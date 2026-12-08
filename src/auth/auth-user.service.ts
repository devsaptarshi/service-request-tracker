import { Injectable } from '@nestjs/common';
import { PrismaService } from '@app/prisma/prisma.service.js';
import { PermissionsService } from '@app/permissions/permissions.service.js';
import type { AuthUser } from '@app/auth/auth.types.js';

@Injectable()
export class AuthUserService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionsService,
  ) {}

  async findActiveUser(userId: string): Promise<AuthUser | null> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: {
        id: true,
        email: true,
        fullName: true,
        organizationId: true,
        role: true,
        branchMemberships: {
          select: {
            branchId: true,
            branch: { select: { deletedAt: true } },
          },
        },
      },
    });

    if (!user) {
      return null;
    }

    const branchIds = user.branchMemberships
      .filter(({ branch }) => branch.deletedAt === null)
      .map(({ branchId }) => branchId);

    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      organizationId: user.organizationId,
      role: user.role,
      branchIds,
      scopes: await this.permissions.scopesForUser(
        user.id,
        user.organizationId,
        user.role,
      ),
    };
  }
}
