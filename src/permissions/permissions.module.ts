import { Module } from '@nestjs/common';
import { PrismaModule } from '@app/prisma/prisma.module.js';
import { RedisModule } from '@app/redis/redis.module.js';
import { PermissionsService } from '@app/permissions/permissions.service.js';
import { TeamsController } from '@app/permissions/teams.controller.js';
import { TeamsService } from '@app/permissions/teams.service.js';

@Module({
  imports: [PrismaModule, RedisModule],
  controllers: [TeamsController],
  providers: [PermissionsService, TeamsService],
  exports: [PermissionsService, TeamsService],
})
export class PermissionsModule {}
