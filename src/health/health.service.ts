import { Injectable } from '@nestjs/common';
import { PrismaService } from '@app/prisma/prisma.service.js';
import { RedisService } from '@app/redis/redis.service.js';

@Injectable()
export class HealthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async check() {
    const [database, redis] = await Promise.allSettled([
      this.withTimeout(this.prisma.$queryRaw`SELECT 1`),
      this.withTimeout(this.redis.ping()),
    ]);

    return {
      status:
        database.status === 'fulfilled' && redis.status === 'fulfilled'
          ? 'ok'
          : 'error',
      dependencies: {
        database: database.status === 'fulfilled' ? 'ok' : 'error',
        redis: redis.status === 'fulfilled' ? 'ok' : 'error',
      },
    } as const;
  }

  /** A hung dependency must fail the probe quickly instead of hanging it. */
  private withTimeout<T>(work: PromiseLike<T>, ms = 2000): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timeout')), ms);
      Promise.resolve(work).then(
        (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        (error: unknown) => {
          clearTimeout(timer);
          reject(error);
        },
      );
    });
  }
}
