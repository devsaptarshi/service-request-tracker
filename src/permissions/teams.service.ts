import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@app/generated/prisma/client.js';
import { PrismaService } from '@app/prisma/prisma.service.js';
import { PermissionsService } from '@app/permissions/permissions.service.js';
import type { AuthUser } from '@app/auth/auth.types.js';
import type {
  CreateTeamDto,
  SetTeamMembersDto,
  UpdateTeamDto,
} from '@app/permissions/teams.dto.js';

@Injectable()
export class TeamsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionsService,
  ) {}

  list(user: AuthUser) {
    return this.prisma.team.findMany({
      where: { organizationId: user.organizationId },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        scopes: true,
        _count: { select: { members: true } },
      },
    });
  }

  async create(user: AuthUser, input: CreateTeamDto) {
    try {
      return await this.prisma.team.create({
        data: {
          organizationId: user.organizationId,
          name: input.name,
          scopes: input.scopes ?? [],
        },
        select: { id: true, name: true, scopes: true },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('A team with that name already exists.');
      }
      throw error;
    }
  }

  async update(user: AuthUser, teamId: string, input: UpdateTeamDto) {
    await this.findInTenant(user, teamId);
    try {
      const team = await this.prisma.team.update({
        where: { id: teamId, organizationId: user.organizationId },
        data: {
          ...(input.name ? { name: input.name } : {}),
          ...(input.scopes ? { scopes: input.scopes } : {}),
        },
        select: {
          id: true,
          name: true,
          scopes: true,
          members: { select: { userId: true } },
        },
      });
      await Promise.all(
        team.members.map(({ userId }) =>
          this.permissions.invalidateUser(userId, user.organizationId),
        ),
      );
      return { id: team.id, name: team.name, scopes: team.scopes };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('A team with that name already exists.');
      }
      throw error;
    }
  }

  async setMembers(user: AuthUser, teamId: string, input: SetTeamMembersDto) {
    const team = await this.findInTenant(user, teamId);
    const userCount = await this.prisma.user.count({
      where: {
        id: { in: input.userIds },
        organizationId: user.organizationId,
        deletedAt: null,
      },
    });
    if (userCount !== input.userIds.length) {
      throw new BadRequestException(
        'Every team member must be active in this organization.',
      );
    }

    const previous = await this.prisma.teamMembership.findMany({
      where: { teamId, organizationId: user.organizationId },
      select: { userId: true },
    });

    await this.prisma.$transaction(async (transaction) => {
      await transaction.teamMembership.deleteMany({
        where: { teamId, organizationId: user.organizationId },
      });
      if (input.userIds.length > 0) {
        await transaction.teamMembership.createMany({
          data: input.userIds.map((userId) => ({
            teamId,
            userId,
            organizationId: user.organizationId,
          })),
        });
      }
    });

    await Promise.all(
      [
        ...new Set([...previous.map(({ userId }) => userId), ...input.userIds]),
      ].map((userId) =>
        this.permissions.invalidateUser(userId, user.organizationId),
      ),
    );

    return {
      teamId: team.id,
      memberCount: input.userIds.length,
    };
  }

  private async findInTenant(user: AuthUser, teamId: string) {
    const team = await this.prisma.team.findFirst({
      where: { id: teamId, organizationId: user.organizationId },
      select: { id: true },
    });
    if (!team) {
      throw new NotFoundException('Team not found.');
    }
    return team;
  }
}
