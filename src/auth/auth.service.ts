import {
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { PasswordHasher, TokenService } from '@nestjs/authentication';
import { AuditService } from '@app/audit/audit.service.js';
import { PrismaService } from '@app/prisma/prisma.service.js';
import { RedisService } from '@app/redis/redis.service.js';
import type { LoginDto } from '@app/auth/auth.dto.js';
import type { AuthUser } from '@app/auth/auth.types.js';

export const MAX_FAILED_LOGINS = 10;
export const FAILED_LOGIN_WINDOW_SECONDS = 15 * 60;

/** INCR and EXPIRE in one atomic step, so a crash can never leave a counter without a TTL. */
const COUNT_FAILURE_SCRIPT = `
  local count = redis.call('INCR', KEYS[1])
  if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
  return count
`;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordHasher: PasswordHasher,
    private readonly tokens: TokenService,
    private readonly redis: RedisService,
    private readonly audit: AuditService,
  ) {}

  async login(input: LoginDto, ip?: string) {
    const email = input.email.toLowerCase();
    // Per-account limit (on top of the per-IP throttle): the key is the typed
    // email whether or not the account exists, so it reveals nothing.
    await this.assertNotLocked(email);

    const user = await this.prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        organizationId: true,
        passwordHash: true,
        deletedAt: true,
      },
    });
    const passwordMatches = await this.passwordHasher.verify(
      input.password,
      user?.deletedAt === null ? user.passwordHash : undefined,
    );

    if (!user || user.deletedAt !== null || !passwordMatches) {
      await this.countFailure(email);
      if (user) {
        await this.safeAudit({
          organizationId: user.organizationId,
          actorId: user.id,
          action: 'auth.login_failed',
          metadata: { ip },
        });
      }
      throw new UnauthorizedException('Invalid email or password');
    }

    await this.redis.client.del(this.failureKey(email));

    if (this.passwordHasher.needsRehash(user.passwordHash)) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: await this.passwordHasher.hash(input.password) },
      });
    }

    await this.safeAudit({
      organizationId: user.organizationId,
      actorId: user.id,
      action: 'auth.login',
      metadata: { ip },
    });
    return this.tokens.issue(user.id, { method: 'password' });
  }

  hashPassword(password: string): Promise<string> {
    return this.passwordHasher.hash(password);
  }

  refresh(refreshToken: string) {
    return this.tokens.refresh(refreshToken);
  }

  /** `actor` is known only when the caller also sent a valid access token. */
  async logout(refreshToken: string, actor?: AuthUser | null): Promise<void> {
    await this.tokens.revoke(refreshToken);
    if (actor) {
      await this.safeAudit({
        organizationId: actor.organizationId,
        actorId: actor.id,
        action: 'auth.logout',
      });
    }
  }

  async logoutAll(userId: string, actor?: AuthUser): Promise<void> {
    await this.tokens.revokeAll(userId);
    if (actor) {
      await this.safeAudit({
        organizationId: actor.organizationId,
        actorId: actor.id,
        action: 'auth.logout_all',
        metadata: { targetUserId: userId },
      });
    }
  }

  private failureKey(email: string): string {
    return `auth:login-failures:${email}`;
  }

  private async assertNotLocked(email: string): Promise<void> {
    const key = this.failureKey(email);
    const failures = Number(await this.redis.client.get(key));
    if (failures >= MAX_FAILED_LOGINS) {
      const retryAfter = Math.max(1, await this.redis.client.ttl(key));
      throw new HttpException(
        {
          message: 'Too many failed sign-in attempts. Try again later.',
          retryAfterSeconds: retryAfter,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private async countFailure(email: string): Promise<void> {
    await this.redis.client.eval(COUNT_FAILURE_SCRIPT, {
      keys: [this.failureKey(email)],
      arguments: [String(FAILED_LOGIN_WINDOW_SECONDS)],
    });
  }

  /** Audit failures must never block or fail the authentication flow itself. */
  private async safeAudit(entry: {
    organizationId: string;
    actorId: string;
    action: string;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    try {
      await this.audit.record({
        ...entry,
        entityType: 'auth',
        entityId: entry.actorId,
      });
    } catch {
      // The audit writer already logs; authentication continues.
    }
  }
}
