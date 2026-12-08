import { Module } from '@nestjs/common';
import { PrismaModule } from '@app/prisma/prisma.module.js';
import { RedisModule } from '@app/redis/redis.module.js';
import { HealthController } from '@app/health/health.controller.js';
import { HealthService } from '@app/health/health.service.js';

@Module({
  imports: [PrismaModule, RedisModule],
  controllers: [HealthController],
  providers: [HealthService],
})
export class HealthModule {}
