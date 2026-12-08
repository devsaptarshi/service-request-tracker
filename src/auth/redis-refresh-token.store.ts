import { Injectable } from '@nestjs/common';
import {
  AuthenticationStorage,
  type RefreshTokenRecord,
  type RefreshTokenStore,
} from '@nestjs/authentication';
import { RedisService } from '@app/redis/redis.service.js';

const FAMILY_TTL_SECONDS = 90 * 24 * 60 * 60;
const USED_TOKEN_SCRIPT = `
  if redis.call('EXISTS', KEYS[1]) == 0 then return 0 end
  local remaining = redis.call('PTTL', KEYS[1])
  if remaining <= 0 then return 0 end
  if redis.call('SET', KEYS[2], ARGV[1], 'NX', 'PX', remaining) then return 1 end
  return 0
`;

@Injectable()
export class RedisRefreshTokenStore implements RefreshTokenStore {
  constructor(
    private readonly redis: RedisService,
    storage: AuthenticationStorage,
  ) {
    storage.registerSource({ refreshTokens: this });
  }

  async getRefreshToken(id: string): Promise<RefreshTokenRecord | undefined> {
    const key = this.tokenKey(id);
    const [serialized, usedAt] = await Promise.all([
      this.redis.client.get(key),
      this.redis.client.get(this.usedKey(id)),
    ]);

    if (!serialized) {
      return undefined;
    }

    const record = JSON.parse(serialized) as Omit<
      RefreshTokenRecord,
      'createdAt' | 'expiresAt' | 'familyExpiresAt' | 'usedAt'
    > & {
      createdAt: string;
      expiresAt: string;
      familyExpiresAt: string;
    };

    return {
      ...record,
      createdAt: new Date(record.createdAt),
      expiresAt: new Date(record.expiresAt),
      familyExpiresAt: new Date(record.familyExpiresAt),
      ...(usedAt ? { usedAt: new Date(usedAt) } : {}),
    };
  }

  async saveRefreshToken(record: RefreshTokenRecord): Promise<void> {
    const ttl = Math.ceil(
      (record.familyExpiresAt.getTime() - record.createdAt.getTime()) / 1000,
    );

    if (ttl <= 0) {
      return;
    }

    const transaction = this.redis.client.multi();
    transaction.set(this.tokenKey(record.id), JSON.stringify(record), {
      EX: ttl,
    });
    transaction.sAdd(this.familyKey(record.familyId), record.id);
    transaction.expire(this.familyKey(record.familyId), ttl);
    transaction.sAdd(this.userKey(record.userId), record.familyId);
    transaction.expire(this.userKey(record.userId), ttl);
    await transaction.exec();
  }

  async markRefreshTokenUsed(id: string, at: Date): Promise<boolean> {
    const result = await this.redis.client.eval(USED_TOKEN_SCRIPT, {
      keys: [this.tokenKey(id), this.usedKey(id)],
      arguments: [at.toISOString()],
    });
    return Number(result) === 1;
  }

  async revokeRefreshTokenFamily(familyId: string): Promise<void> {
    await this.redis.client.set(this.revokedFamilyKey(familyId), '1', {
      EX: FAMILY_TTL_SECONDS,
    });
  }

  async isRefreshTokenFamilyRevoked(familyId: string): Promise<boolean> {
    return (
      (await this.redis.client.exists(this.revokedFamilyKey(familyId))) > 0
    );
  }

  async revokeUserRefreshTokens(userId: string): Promise<void> {
    const families = await this.redis.client.sMembers(this.userKey(userId));

    if (families.length === 0) {
      return;
    }

    const transaction = this.redis.client.multi();
    for (const familyId of families) {
      transaction.set(this.revokedFamilyKey(familyId), '1', {
        EX: FAMILY_TTL_SECONDS,
      });
    }
    transaction.del(this.userKey(userId));
    await transaction.exec();
  }

  private tokenKey(id: string): string {
    return `auth:refresh:${id}`;
  }

  private usedKey(id: string): string {
    return `auth:refresh-used:${id}`;
  }

  private familyKey(familyId: string): string {
    return `auth:user-family:${familyId}`;
  }

  private revokedFamilyKey(familyId: string): string {
    return `auth:revoked-family:${familyId}`;
  }

  private userKey(userId: string): string {
    return `auth:user-families:${userId}`;
  }
}
