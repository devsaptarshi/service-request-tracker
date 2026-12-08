import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { AuditService } from '@app/audit/audit.service.js';
import type { AuthUser } from '@app/auth/auth.types.js';
import { REQUIRED_SCOPES } from '@app/permissions/allow.decorator.js';

/**
 * Registered globally (after the authentication guard). Routes that declare
 * `@Allow(...)` are denied unless the user holds every scope; a route that
 * declares scopes but has no authenticated user is a 401, never "allowed".
 */
@Injectable()
export class ScopesGuard implements CanActivate {
  private readonly logger = new Logger(ScopesGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly audit: AuditService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<string[]>(
      REQUIRED_SCOPES,
      [context.getHandler(), context.getClass()],
    );

    if (!required?.length) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthUser | null }>();
    const user = request.user;

    if (!user) {
      throw new UnauthorizedException();
    }

    if (required.every((scope) => user.scopes.includes(scope))) {
      return true;
    }

    await this.recordDenial(request, user, required);
    throw new ForbiddenException('You do not have permission to do this.');
  }

  private async recordDenial(
    request: Request,
    user: AuthUser,
    required: string[],
  ): Promise<void> {
    try {
      await this.audit.record({
        organizationId: user.organizationId,
        actorId: user.id,
        action: 'access.denied',
        entityType: 'route',
        entityId: 'n/a',
        metadata: {
          method: request.method,
          path: request.path,
          requiredScopes: required,
        },
      });
    } catch (error) {
      this.logger.error('Unable to audit a denied request', error);
    }
  }
}
