import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@nestjs/authentication';
import type { AuthUser } from '@app/auth/auth.types.js';
import { Allow } from '@app/permissions/allow.decorator.js';
import { Scope } from '@app/permissions/scopes.js';
import {
  CreateTeamDto,
  SetTeamMembersDto,
  UpdateTeamDto,
} from '@app/permissions/teams.dto.js';
import { TeamsService } from '@app/permissions/teams.service.js';

@ApiTags('teams')
@ApiBearerAuth()
@Controller('teams')
export class TeamsController {
  constructor(private readonly teams: TeamsService) {}

  @Get()
  @Allow(Scope.TeamManage)
  list(@CurrentUser() user: AuthUser) {
    return this.teams.list(user);
  }

  @Post()
  @Allow(Scope.TeamManage)
  create(@CurrentUser() user: AuthUser, @Body() body: CreateTeamDto) {
    return this.teams.create(user, body);
  }

  @Patch(':id')
  @Allow(Scope.TeamManage)
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) teamId: string,
    @Body() body: UpdateTeamDto,
  ) {
    return this.teams.update(user, teamId, body);
  }

  @Put(':id/members')
  @Allow(Scope.TeamManage)
  setMembers(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) teamId: string,
    @Body() body: SetTeamMembersDto,
  ) {
    return this.teams.setMembers(user, teamId, body);
  }
}
