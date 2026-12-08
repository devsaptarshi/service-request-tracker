import { Module } from '@nestjs/common';
import { PrismaModule } from '@app/prisma/prisma.module.js';
import { BranchAccessService } from '@app/branches/branch-access.service.js';
import { BranchesController } from '@app/branches/branches.controller.js';
import { BranchesService } from '@app/branches/branches.service.js';

@Module({
  imports: [PrismaModule],
  controllers: [BranchesController],
  providers: [BranchAccessService, BranchesService],
  exports: [BranchAccessService, BranchesService],
})
export class BranchesModule {}
