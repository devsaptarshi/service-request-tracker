import { Module } from '@nestjs/common';
import { RedisService } from '@app/redis/redis.service.js';
import { RedisThrottlerStorage } from '@app/redis/redis-throttler.storage.js';

@Module({
  providers: [RedisService, RedisThrottlerStorage],
  exports: [RedisService, RedisThrottlerStorage],
})
export class RedisModule {}
