import type { ExecutionContext } from '@nestjs/common';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { beforeEach, describe, expect, it } from '@jest/globals';
import type { Reflector } from '@nestjs/core';
import { UserRole } from '@app/generated/prisma/enums.js';
import { ScopesGuard } from '@app/permissions/scopes.guard.js';
import { authUser, mockFn } from '@app/test-utils.js';

describe('ScopesGuard', () => {
  const getAllAndOverride = mockFn();
  const record = mockFn();
  const guard = new ScopesGuard(
    { getAllAndOverride } as unknown as Reflector,
    { record } as never,
  );
  const contextFor = (user?: unknown) =>
    ({
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({
        getRequest: () => ({ user, method: 'GET', path: '/api/x' }),
      }),
    }) as unknown as ExecutionContext;

  beforeEach(() => {
    getAllAndOverride.mockReset();
    record.mockReset().mockResolvedValue({});
  });

  it('allows routes that declare no scopes', async () => {
    getAllAndOverride.mockReturnValue(undefined);
    await expect(guard.canActivate(contextFor())).resolves.toBe(true);
  });

  it('is fail-closed: declared scopes without a user is a 401, not a pass', async () => {
    getAllAndOverride.mockReturnValue(['request:read']);
    await expect(guard.canActivate(contextFor())).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('requires every declared scope and audits the denial', async () => {
    getAllAndOverride.mockReturnValue(['request:read', 'request:assign']);
    const user = authUser({ role: UserRole.ASSOCIATE });
    await expect(guard.canActivate(contextFor(user))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'access.denied', actorId: 'user-a' }),
    );
  });

  it('allows a user holding all declared scopes', async () => {
    getAllAndOverride.mockReturnValue(['request:read']);
    await expect(guard.canActivate(contextFor(authUser()))).resolves.toBe(true);
  });

  it('does not treat a "*" scope as a wildcard', async () => {
    getAllAndOverride.mockReturnValue(['request:approve']);
    const user = authUser({ scopes: ['*'] });
    await expect(guard.canActivate(contextFor(user))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('still audits successfully when the audit write fails', async () => {
    getAllAndOverride.mockReturnValue(['audit:read']);
    record.mockRejectedValue(new Error('db down'));
    await expect(
      guard.canActivate(contextFor(authUser())),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
