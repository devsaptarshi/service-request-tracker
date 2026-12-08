import { jest } from '@jest/globals';
import { UserRole } from '@app/generated/prisma/enums.js';
import type { AuthUser } from '@app/auth/auth.types.js';
import { RoleScopes } from '@app/permissions/role-scopes.js';

/** Loosely typed mock function: unit tests mock Prisma/Redis shapes by hand. */
export type AnyMock = ReturnType<typeof jest.fn<(...args: any[]) => any>>;
export const mockFn = (): AnyMock => jest.fn<(...args: any[]) => any>();

/** Builds an authenticated user whose scopes default to the role's scopes. */
export function authUser(overrides: Partial<AuthUser> = {}): AuthUser {
  const role = overrides.role ?? UserRole.ASSOCIATE;
  return {
    id: 'user-a',
    email: 'a@example.test',
    fullName: 'A User',
    organizationId: 'org-a',
    role,
    branchIds: ['branch-a'],
    scopes: [...RoleScopes[role]],
    ...overrides,
  };
}
