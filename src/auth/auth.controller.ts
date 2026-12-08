import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Authenticate, CurrentUser, Public } from '@nestjs/authentication';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { AuthService } from '@app/auth/auth.service.js';
import { LoginDto, RefreshTokenDto } from '@app/auth/auth.dto.js';
import type { AuthUser } from '@app/auth/auth.types.js';

/** Tight per-IP limit for credential endpoints (the global default is far higher). */
const CREDENTIAL_LIMIT = { default: { limit: 5, ttl: 60_000 } };

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Throttle(CREDENTIAL_LIMIT)
  @Post('login')
  @HttpCode(HttpStatus.OK)
  login(@Body() body: LoginDto, @Req() req: Request) {
    return this.auth.login(body, req.ip);
  }

  @Public()
  @Throttle(CREDENTIAL_LIMIT)
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  refresh(@Body() body: RefreshTokenDto) {
    return this.auth.refresh(body.refreshToken);
  }

  /** Works with just the refresh token; a valid access token additionally attributes the audit entry. */
  @Authenticate({ optional: true })
  @Throttle(CREDENTIAL_LIMIT)
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @Body() body: RefreshTokenDto,
    @CurrentUser() user: AuthUser | null,
  ): Promise<void> {
    await this.auth.logout(body.refreshToken, user);
  }

  @ApiBearerAuth()
  @Post('logout-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logoutAll(@CurrentUser() user: AuthUser): Promise<void> {
    await this.auth.logoutAll(user.id, user);
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOkResponse({ description: 'The authenticated user and current scopes.' })
  me(@CurrentUser() user: AuthUser) {
    return user;
  }
}
