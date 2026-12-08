import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Param,
  Res,
  UnauthorizedException,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Authenticate, CurrentUser, Public } from '@nestjs/authentication';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { ConfigService } from '@nestjs/config';
import { browserSession, browserSessionLifetime } from './browser-session.js';
import { AuthService } from '@app/auth/auth.service.js';
import { LoginDto, RefreshTokenDto } from '@app/auth/auth.dto.js';
import type { AuthUser } from '@app/auth/auth.types.js';

/** Tight per-IP limit for credential endpoints (the global default is far higher). */
const CREDENTIAL_LIMIT = { default: { limit: 5, ttl: 60_000 } };

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}

  private browser(request: Request, workspace: string) {
    return browserSession(
      request,
      workspace,
      this.config.get('NODE_ENV') === 'production',
    );
  }

  @Public()
  @Throttle(CREDENTIAL_LIMIT)
  @Post('browser/:workspace/login')
  @HttpCode(HttpStatus.OK)
  async browserLogin(
    @Body() body: LoginDto,
    @Param('workspace') workspace: string,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const session = this.browser(request, workspace);
    const tokens = await this.auth.login(body, request.ip);
    if (!tokens.refreshToken)
      throw new UnauthorizedException('Browser session is unavailable.');
    if (session.token) await this.auth.logout(session.token);
    response.cookie(session.name, tokens.refreshToken, {
      ...session.options,
      maxAge: browserSessionLifetime,
    });
    return { accessToken: tokens.accessToken };
  }

  @Public()
  @Throttle({ default: { limit: 40, ttl: 60_000 } })
  @Post('browser/:workspace/refresh')
  @HttpCode(HttpStatus.OK)
  async browserRefresh(
    @Param('workspace') workspace: string,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const session = this.browser(request, workspace);
    if (!session.token) throw new UnauthorizedException('Sign in to continue.');
    const tokens = await this.auth.refresh(session.token);
    response.cookie(session.name, tokens.refreshToken, {
      ...session.options,
      maxAge: browserSessionLifetime,
    });
    return { accessToken: tokens.accessToken };
  }

  @Public()
  @Throttle(CREDENTIAL_LIMIT)
  @Post('browser/:workspace/logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async browserLogout(
    @Param('workspace') workspace: string,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const session = this.browser(request, workspace);
    response.clearCookie(session.name, session.options);
    if (session.token) await this.auth.logout(session.token);
  }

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
