import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@app/generated/prisma/client.js';
import { UserRole } from '@app/generated/prisma/enums.js';
import { AuthService } from '@app/auth/auth.service.js';
import type { AuthUser } from '@app/auth/auth.types.js';
import { BranchAccessService } from '@app/branches/branch-access.service.js';
import { PermissionsService } from '@app/permissions/permissions.service.js';
import { Scope, hasScope } from '@app/permissions/scopes.js';
import { PrismaService } from '@app/prisma/prisma.service.js';
import type { CreateUserDto, UpdateUserDto } from '@app/users/users.dto.js';

const safeUserSelect = {
  id: true,
  email: true,
  fullName: true,
  role: true,
  createdAt: true,
  branchMemberships: {
    select: { branchId: true },
  },
} satisfies Prisma.UserSelect;

const PRIVILEGED_ROLES: readonly UserRole[] = [UserRole.ADMIN, UserRole.LEAD];

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly access: BranchAccessService,
    private readonly permissions: PermissionsService,
  ) {}

  list(user: AuthUser) {
    return this.prisma.user.findMany({
      where: this.access.userWhere(user),
      orderBy: { fullName: 'asc' },
      select: safeUserSelect,
    });
  }

  async create(user: AuthUser, input: CreateUserDto) {
    this.assertMayGrantRole(user, input.role);
    await this.validateBranches(user, input.branchIds);
    const passwordHash = await this.auth.hashPassword(input.password);

    try {
      return await this.prisma.$transaction(async (transaction) => {
        const newUser = await transaction.user.create({
          data: {
            organizationId: user.organizationId,
            email: input.email.toLowerCase(),
            fullName: input.fullName,
            passwordHash,
            role: input.role,
          },
          select: { id: true },
        });
        await transaction.branchMembership.createMany({
          data: input.branchIds.map((branchId) => ({
            organizationId: user.organizationId,
            userId: newUser.id,
            branchId,
          })),
        });
        return transaction.user.findUniqueOrThrow({
          where: { id: newUser.id },
          select: safeUserSelect,
        });
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('A user with that email already exists.');
      }
      throw error;
    }
  }

  async update(user: AuthUser, userId: string, input: UpdateUserDto) {
    const target = await this.findInTenant(user, userId);
    this.assertMayModify(user, target);

    const roleChanges = input.role !== undefined && input.role !== target.role;
    if (roleChanges) {
      if (target.id === user.id) {
        throw new ForbiddenException('You cannot change your own role.');
      }
      this.assertMayGrantRole(user, input.role!);
    }
    if (input.branchIds) {
      await this.validateBranches(user, input.branchIds);
    }

    const updated = await this.prisma.$transaction(async (transaction) => {
      if (roleChanges && target.role === UserRole.ADMIN) {
        await this.assertAnotherAdminRemains(transaction, user, userId);
      }
      if (input.branchIds) {
        await transaction.branchMembership.deleteMany({
          where: { userId, organizationId: user.organizationId },
        });
        if (input.branchIds.length > 0) {
          await transaction.branchMembership.createMany({
            data: input.branchIds.map((branchId) => ({
              organizationId: user.organizationId,
              userId,
              branchId,
            })),
          });
        }
      }

      return transaction.user.update({
        where: { id: userId, organizationId: user.organizationId },
        data: {
          ...(input.fullName ? { fullName: input.fullName } : {}),
          ...(roleChanges ? { role: input.role } : {}),
        },
        select: safeUserSelect,
      });
    });

    if (roleChanges || input.branchIds) {
      await this.permissions.invalidateUser(userId, user.organizationId);
    }

    return updated;
  }

  async archive(user: AuthUser, userId: string): Promise<void> {
    const target = await this.findInTenant(user, userId);
    this.assertMayModify(user, target);

    await this.prisma.$transaction(async (transaction) => {
      if (target.role === UserRole.ADMIN) {
        await this.assertAnotherAdminRemains(transaction, user, userId);
      }
      await transaction.user.update({
        where: { id: userId, organizationId: user.organizationId },
        data: { deletedAt: new Date() },
      });
    });
    await this.permissions.invalidateUser(userId, user.organizationId);
    await this.auth.logoutAll(userId);
  }

  /** Only holders of role:grant may create, promote or demote privileged roles. */
  private assertMayGrantRole(user: AuthUser, role: UserRole): void {
    if (role !== UserRole.ASSOCIATE && !hasScope(user, Scope.RoleGrant)) {
      throw new ForbiddenException(
        'The role:grant scope is required to assign this role.',
      );
    }
  }

  /** Lead/admin accounts can only be modified or archived by a role:grant holder. */
  private assertMayModify(user: AuthUser, target: { role: UserRole }): void {
    if (
      PRIVILEGED_ROLES.includes(target.role) &&
      !hasScope(user, Scope.RoleGrant)
    ) {
      throw new ForbiddenException(
        'The role:grant scope is required to modify this account.',
      );
    }
  }

  /**
   * Locks the tenant's admin rows for the rest of the transaction, so two
   * concurrent demotions/archives cannot both pass and leave zero admins.
   */
  private async assertAnotherAdminRemains(
    transaction: Prisma.TransactionClient,
    user: AuthUser,
    excludingUserId: string,
  ): Promise<void> {
    const admins = await transaction.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "users"
      WHERE "organization_id" = ${user.organizationId}::uuid
        AND "role" = 'ADMIN' AND "deleted_at" IS NULL
      FOR UPDATE
    `;
    if (!admins.some(({ id }) => id !== excludingUserId)) {
      throw new ConflictException(
        'The organization must keep an active admin.',
      );
    }
  }

  private async findInTenant(user: AuthUser, userId: string) {
    const target = await this.prisma.user.findFirst({
      where: { id: userId, ...this.access.userWhere(user) },
      select: safeUserSelect,
    });
    if (!target) {
      throw new NotFoundException('User not found.');
    }
    return target;
  }

  private async validateBranches(user: AuthUser, branchIds: string[]) {
    if (!branchIds.every((branchId) => this.access.canAccess(user, branchId))) {
      throw new BadRequestException(
        'Every branch must be one you have access to.',
      );
    }
    const branches = await this.prisma.branch.count({
      where: {
        organizationId: user.organizationId,
        deletedAt: null,
        id: { in: branchIds },
      },
    });
    if (branches !== branchIds.length) {
      throw new BadRequestException(
        'Every branch must belong to this organization.',
      );
    }
  }
}
