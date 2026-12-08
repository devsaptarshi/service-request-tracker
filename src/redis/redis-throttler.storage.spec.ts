import { describe, expect, it } from '@jest/globals';
import { RedisThrottlerStorage } from '@app/redis/redis-throttler.storage.js';
import { mockFn } from '@app/test-utils.js';

describe('RedisThrottlerStorage', () => {
  const storageWith = (reply: number[]) => {
    const evalMock = mockFn().mockResolvedValue(reply);
    return {
      evalMock,
      storage: new RedisThrottlerStorage({
        client: { eval: evalMock },
      } as never),
    };
  };

  it('reports expiry in SECONDS (the throttler contract), not milliseconds', async () => {
    const { storage } = storageWith([3, 59_400, 0, 0]);
    await expect(
      storage.increment('ip', 60_000, 100, 60_000, 'default'),
    ).resolves.toEqual({
      totalHits: 3,
      timeToExpire: 60,
      isBlocked: false,
      timeToBlockExpire: 0,
    });
  });

  it('reports the block duration in seconds so Retry-After is correct', async () => {
    const { storage } = storageWith([6, 30_000, 1, 60_000]);
    const result = await storage.increment('ip', 60_000, 5, 60_000, 'default');
    expect(result).toEqual(
      expect.objectContaining({ isBlocked: true, timeToBlockExpire: 60 }),
    );
  });

  it('performs the whole update in one atomic script call', async () => {
    const { storage, evalMock } = storageWith([1, 60_000, 0, 0]);
    await storage.increment('ip', 60_000, 5, 60_000, 'default');
    expect(evalMock).toHaveBeenCalledTimes(1);
    expect(evalMock.mock.calls[0]?.[1].keys).toEqual([
      'throttle:default:ip',
      'throttle:default:ip:blocked',
    ]);
  });
});
