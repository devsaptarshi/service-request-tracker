import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@nestjs/authentication';
import type { AuthUser } from '@app/auth/auth.types.js';
import { Allow } from '@app/permissions/allow.decorator.js';
import { Scope } from '@app/permissions/scopes.js';
import { ListAuditLogsDto } from '@app/audit/audit.dto.js';
import { AuditService } from '@app/audit/audit.service.js';

@ApiTags('audit')
@ApiBearerAuth()
@Controller('audit-logs')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  @Allow(Scope.AuditRead)
  list(@CurrentUser() user: AuthUser, @Query() query: ListAuditLogsDto) {
    return this.audit.list(user, query);
  }
}
