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
import type { AuthUser } from '@app/auth/auth.types.js';
import { Allow } from '@app/permissions/allow.decorator.js';
import { Scope } from '@app/permissions/scopes.js';
import { CreateUserDto, UpdateUserDto } from '@app/users/users.dto.js';
import { UsersService } from '@app/users/users.service.js';

@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @Allow(Scope.RequestAssign)
  list(@CurrentUser() user: AuthUser) {
    return this.users.list(user);
  }

  @Post()
  @Allow(Scope.UserManage)
  create(@CurrentUser() user: AuthUser, @Body() body: CreateUserDto) {
    return this.users.create(user, body);
  }

  @Patch(':id')
  @Allow(Scope.UserManage)
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) userId: string,
    @Body() body: UpdateUserDto,
  ) {
    return this.users.update(user, userId, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Allow(Scope.UserManage)
  async archive(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) userId: string,
  ): Promise<void> {
    await this.users.archive(user, userId);
  }
}
