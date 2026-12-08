import { Injectable } from '@nestjs/common';
import { UserRole } from '@app/generated/prisma/enums.js';
import { PrismaService } from '@app/prisma/prisma.service.js';
import { RedisService } from '@app/redis/redis.service.js';
import { TEAM_GRANTABLE_SCOPES } from '@app/permissions/scopes.js';
import { RoleScopes } from '@app/permissions/role-scopes.js';

@Injectable()
export class PermissionsService {
  private readonly cacheTtlSeconds = 300;
  private readonly teamScopes = new Set<string>(TEAM_GRANTABLE_SCOPES);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async scopesForUser(
    userId: string,
    organizationId: string,
    role: UserRole,
  ): Promise<string[]> {
    const cacheKey = `permissions:v2:${organizationId}:${userId}`;
    const cached = await this.redis.client.get(cacheKey);

    if (cached) {
      try {
        return JSON.parse(cached) as string[];
      } catch {
        await this.redis.client.del(cacheKey);
      }
    }

    const memberships = await this.prisma.teamMembership.findMany({
      where: { userId, organizationId },
      select: { team: { select: { scopes: true } } },
    });
    const scopes = [
      ...new Set([
        ...RoleScopes[role],
        ...memberships.flatMap(({ team }) =>
          team.scopes.filter((scope) => this.teamScopes.has(scope)),
        ),
      ]),
    ];

    await this.redis.client.set(cacheKey, JSON.stringify(scopes), {
      EX: this.cacheTtlSeconds,
    });

    return scopes;
  }

  async invalidateUser(userId: string, organizationId: string): Promise<void> {
    await this.redis.client.del(`permissions:v2:${organizationId}:${userId}`);
  }
}
