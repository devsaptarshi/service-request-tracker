import { Module } from '@nestjs/common';
import { AuthModule } from '@app/auth/auth.module.js';
import { BranchesModule } from '@app/branches/branches.module.js';
import { PermissionsModule } from '@app/permissions/permissions.module.js';
import { PrismaModule } from '@app/prisma/prisma.module.js';
import { UsersController } from '@app/users/users.controller.js';
import { UsersService } from '@app/users/users.service.js';

@Module({
  imports: [AuthModule, BranchesModule, PermissionsModule, PrismaModule],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
