import { Module } from '@nestjs/common';
import { BranchesModule } from '@app/branches/branches.module.js';
import { PermissionsModule } from '@app/permissions/permissions.module.js';
import { PrismaModule } from '@app/prisma/prisma.module.js';
import { CommentsService } from '@app/requests/comments.service.js';
import { RequestsController } from '@app/requests/requests.controller.js';
import { RequestsService } from '@app/requests/requests.service.js';

@Module({
  imports: [PrismaModule, BranchesModule, PermissionsModule],
  controllers: [RequestsController],
  providers: [RequestsService, CommentsService],
})
export class RequestsModule {}
