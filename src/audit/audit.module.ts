import { Module } from '@nestjs/common';
import { AuditController } from '@app/audit/audit.controller.js';
import { AuditInterceptor } from '@app/audit/audit.interceptor.js';
import { AuditService } from '@app/audit/audit.service.js';
import { BranchesModule } from '@app/branches/branches.module.js';
import { PrismaModule } from '@app/prisma/prisma.module.js';

@Module({
  imports: [PrismaModule, BranchesModule],
  controllers: [AuditController],
  providers: [AuditService, AuditInterceptor],
  exports: [AuditService, AuditInterceptor],
})
export class AuditModule {}
