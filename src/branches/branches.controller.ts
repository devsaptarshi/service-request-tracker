import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@nestjs/authentication';
import { Allow } from '@app/permissions/allow.decorator.js';
import { Scope } from '@app/permissions/scopes.js';
import type { AuthUser } from '@app/auth/auth.types.js';
import {
  CreateBranchDto,
  UpdateBranchDto,
} from '@app/branches/branches.dto.js';
import { BranchesService } from '@app/branches/branches.service.js';

@ApiTags('branches')
@ApiBearerAuth()
@Controller('branches')
export class BranchesController {
  constructor(private readonly branches: BranchesService) {}

  @Get()
  @Allow(Scope.BranchRead)
  list(@CurrentUser() user: AuthUser) {
    return this.branches.list(user);
  }

  @Post()
  @Allow(Scope.BranchManage)
  create(@CurrentUser() user: AuthUser, @Body() body: CreateBranchDto) {
    return this.branches.create(user, body);
  }

  @Get(':id')
  @Allow(Scope.BranchRead)
  findOne(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) branchId: string,
  ) {
    return this.branches.findOne(user, branchId);
  }

  @Patch(':id')
  @Allow(Scope.BranchManage)
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) branchId: string,
    @Body() body: UpdateBranchDto,
  ) {
    return this.branches.update(user, branchId, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Allow(Scope.BranchManage)
  async archive(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) branchId: string,
  ): Promise<void> {
    await this.branches.archive(user, branchId);
  }
}
