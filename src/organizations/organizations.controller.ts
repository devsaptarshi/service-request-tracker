import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@nestjs/authentication';
import { Allow } from '@app/permissions/allow.decorator.js';
import { Scope } from '@app/permissions/scopes.js';
import type { AuthUser } from '@app/auth/auth.types.js';
import { UpdateOrganizationDto } from '@app/organizations/organizations.dto.js';
import { OrganizationsService } from '@app/organizations/organizations.service.js';

@ApiTags('organizations')
@ApiBearerAuth()
@Controller('organizations')
export class OrganizationsController {
  constructor(private readonly organizations: OrganizationsService) {}

  @Get('current')
  @Allow(Scope.BranchRead)
  current(@CurrentUser() user: AuthUser) {
    return this.organizations.current(user);
  }

  @Patch('current')
  @Allow(Scope.OrganizationManage)
  update(@CurrentUser() user: AuthUser, @Body() body: UpdateOrganizationDto) {
    return this.organizations.updateCurrent(user, body);
  }
}
