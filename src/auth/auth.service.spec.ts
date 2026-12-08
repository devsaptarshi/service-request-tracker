import { HttpException, UnauthorizedException } from '@nestjs/common';
import { describe, expect, it } from '@jest/globals';
import { AuthService, MAX_FAILED_LOGINS } from '@app/auth/auth.service.js';
import { mockFn } from '@app/test-utils.js';

function makeService(
  options: { failures?: number; user?: unknown; passwordOk?: boolean } = {},
) {
  const redis = {
    get: mockFn().mockResolvedValue(String(options.failures ?? 0)),
    ttl: mockFn().mockResolvedValue(600),
    del: mockFn().mockResolvedValue(1),
    eval: mockFn().mockResolvedValue(1),
  };
  const prisma = {
    user: {
      findUnique: mockFn().mockResolvedValue(
        options.user === undefined
          ? {
              id: 'user-a',
              organizationId: 'org-a',
              passwordHash: 'hash',
              deletedAt: null,
            }
          : options.user,
      ),
      update: mockFn(),
    },
  };
  const hasher = {
    verify: mockFn().mockResolvedValue(options.passwordOk ?? true),
    needsRehash: mockFn().mockReturnValue(false),
  };
  const tokens = { issue: mockFn().mockResolvedValue({ accessToken: 't' }) };
  const audit = { record: mockFn().mockResolvedValue({}) };
  const service = new AuthService(
    prisma as never,
    hasher as never,
    tokens as never,
    { client: redis } as never,
    audit as never,
  );
  return { service, redis, audit, hasher, tokens };
}

const credentials = {
  email: 'Admin@Example.test',
  password: 'a-long-password',
};

describe('AuthService.login', () => {
  it('locks an account after repeated failures, before spending any hashing work', async () => {
    const { service, hasher } = makeService({ failures: MAX_FAILED_LOGINS });
    await expect(service.login(credentials)).rejects.toBeInstanceOf(
      HttpException,
    );
    expect(hasher.verify).not.toHaveBeenCalled();
  });

  it('counts a failure and audits it when the account exists', async () => {
    const { service, redis, audit } = makeService({ passwordOk: false });
    await expect(service.login(credentials)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(redis.eval).toHaveBeenCalledTimes(1);
    expect(redis.eval.mock.calls[0]?.[1].keys).toEqual([
      'auth:login-failures:admin@example.test',
    ]);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'auth.login_failed' }),
    );
  });

  it('counts failures for unknown emails too (no account enumeration) without auditing', async () => {
    const { service, redis, audit } = makeService({
      user: null,
      passwordOk: false,
    });
    await expect(service.login(credentials)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(redis.eval).toHaveBeenCalledTimes(1);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('clears the counter, audits and issues tokens on success', async () => {
    const { service, redis, audit, tokens } = makeService();
    await service.login(credentials, '10.0.0.1');
    expect(redis.del).toHaveBeenCalledWith(
      'auth:login-failures:admin@example.test',
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'auth.login',
        metadata: { ip: '10.0.0.1' },
      }),
    );
    expect(tokens.issue).toHaveBeenCalledWith('user-a', { method: 'password' });
  });

  it('does not fail a login because the audit write failed', async () => {
    const { service, audit } = makeService();
    audit.record.mockRejectedValue(new Error('db down'));
    await expect(service.login(credentials)).resolves.toBeDefined();
  });
});
