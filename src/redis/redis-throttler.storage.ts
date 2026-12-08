import { Injectable } from '@nestjs/common';
import type { ThrottlerStorage } from '@nestjs/throttler';
import { RedisService } from '@app/redis/redis.service.js';

interface ThrottlerStorageRecord {
  totalHits: number;
  timeToExpire: number;
  isBlocked: boolean;
  timeToBlockExpire: number;
}

/**
 * One atomic step: check block, INCR, guarantee a TTL, apply block.
 * (A separate INCR then PEXPIRE could leave a counter with no TTL forever.)
 * Returns { hits, ttlMs, blocked, blockMs }.
 */
const INCREMENT_SCRIPT = `
  local blockedFor = redis.call('PTTL', KEYS[2])
  if blockedFor > 0 then return {tonumber(ARGV[2]) + 1, 0, 1, blockedFor} end
  local hits = redis.call('INCR', KEYS[1])
  local ttl = redis.call('PTTL', KEYS[1])
  if ttl < 0 then
    redis.call('PEXPIRE', KEYS[1], ARGV[1])
    ttl = tonumber(ARGV[1])
  end
  if hits > tonumber(ARGV[2]) and tonumber(ARGV[3]) > 0 then
    redis.call('SET', KEYS[2], '1', 'PX', ARGV[3])
    return {hits, ttl, 1, tonumber(ARGV[3])}
  end
  return {hits, ttl, 0, 0}
`;

const toSeconds = (milliseconds: number): number =>
  Math.ceil(Math.max(0, milliseconds) / 1000);

@Injectable()
export class RedisThrottlerStorage implements ThrottlerStorage {
  constructor(private readonly redis: RedisService) {}

  /**
   * `ttl` and `blockDuration` arrive in milliseconds. The throttler guard
   * expects `timeToExpire`/`timeToBlockExpire` back in SECONDS (they feed
   * X-RateLimit-Reset and Retry-After).
   */
  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    const countKey = `throttle:${throttlerName}:${key}`;
    const result = (await this.redis.client.eval(INCREMENT_SCRIPT, {
      keys: [countKey, `${countKey}:blocked`],
      arguments: [String(ttl), String(limit), String(blockDuration)],
    })) as [number, number, number, number];
    const [totalHits, ttlMs, blocked, blockMs] = result.map(Number) as [
      number,
      number,
      number,
      number,
    ];
    return {
      totalHits,
      timeToExpire: toSeconds(ttlMs),
      isBlocked: blocked === 1,
      timeToBlockExpire: toSeconds(blockMs),
    };
  }
}
