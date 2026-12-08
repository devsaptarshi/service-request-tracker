import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { Observable, concatMap } from 'rxjs';
import type { AuthUser } from '@app/auth/auth.types.js';
import { AuditService } from '@app/audit/audit.service.js';
import { SKIP_AUDIT } from '@app/audit/skip-audit.decorator.js';

/** First URL segment -> canonical entity_type (one naming convention). */
const ENTITY_BY_SEGMENT: Record<string, string> = {
  requests: 'service_request',
  branches: 'branch',
  users: 'user',
  teams: 'team',
  organizations: 'organization',
  auth: 'auth',
};
const VERB_BY_METHOD: Record<string, string> = {
  POST: 'created',
  PUT: 'replaced',
  PATCH: 'updated',
  DELETE: 'deleted',
};
const SENSITIVE_KEYS = new Set(['password', 'refreshToken', 'token']);

/**
 * Generic audit trail for mutating routes that do not write their own audit
 * row (opt out with @SkipAudit()). Records which fields were submitted
 * (secrets removed), so a change can be reconstructed without a raw body dump.
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AuditInterceptor.name);

  constructor(
    private readonly audit: AuditService,
    private readonly reflector: Reflector,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthUser | null }>();
    const user = request.user;
    const method = request.method.toUpperCase();
    const skipAudit = this.reflector.getAllAndOverride<boolean>(SKIP_AUDIT, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!VERB_BY_METHOD[method] || !user || skipAudit) return next.handle();

    return next.handle().pipe(
      concatMap(async (result) => {
        try {
          const segments = request.path.split('/').filter(Boolean);
          const entityType = ENTITY_BY_SEGMENT[segments[1] ?? ''] ?? 'resource';
          const resultId =
            result && typeof result === 'object' && 'id' in result
              ? String((result as { id: unknown }).id)
              : undefined;
          await this.audit.record({
            organizationId: user.organizationId,
            actorId: user.id,
            action: `${entityType}.${VERB_BY_METHOD[method]}`,
            entityType,
            entityId: resultId ?? String(request.params?.id ?? 'collection'),
            metadata: {
              method,
              path: request.path,
              submitted: this.sanitize(request.body),
            },
          });
        } catch (error) {
          this.logger.error('Unable to write audit entry', error);
        }
        return result;
      }),
    );
  }

  private sanitize(body: unknown): Record<string, unknown> {
    if (!body || typeof body !== 'object') return {};
    return Object.fromEntries(
      Object.entries(body as Record<string, unknown>).filter(
        ([key]) => !SENSITIVE_KEYS.has(key),
      ),
    );
  }
}
