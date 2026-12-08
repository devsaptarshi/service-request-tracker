import { describe, expect, it } from '@jest/globals';
import { UserRole } from '@app/generated/prisma/enums.js';
import { BranchAccessService } from '@app/branches/branch-access.service.js';
import { authUser } from '@app/test-utils.js';

describe('BranchAccessService', () => {
  const service = new BranchAccessService();
  const associate = authUser({
    role: UserRole.ASSOCIATE,
    branchIds: ['branch-a'],
  });
  const admin = authUser({ role: UserRole.ADMIN, branchIds: [] });

  it('scopes associates to their organization and branch memberships', () => {
    expect(service.where(associate)).toEqual({
      organizationId: 'org-a',
      deletedAt: null,
      id: { in: ['branch-a'] },
    });
  });

  it('lets holders of branch:all see every active branch in their organization', () => {
    expect(service.where(admin)).toEqual({
      organizationId: 'org-a',
      deletedAt: null,
    });
  });

  it('scopes request-like rows by branchId unless the caller has branch:all', () => {
    expect(service.branchScoped(associate)).toEqual({
      organizationId: 'org-a',
      deletedAt: null,
      branchId: { in: ['branch-a'] },
    });
    expect(service.branchScoped(admin)).toEqual({
      organizationId: 'org-a',
      deletedAt: null,
    });
  });

  it('grants all-branch access from the scope, not the role', () => {
    const leadWithScope = authUser({
      role: UserRole.LEAD,
      scopes: ['branch:all'],
    });
    expect(service.canAccess(leadWithScope, 'branch-z')).toBe(true);
    const adminWithoutScope = authUser({ role: UserRole.ADMIN, scopes: [] });
    expect(service.canAccess(adminWithoutScope, 'branch-z')).toBe(false);
  });

  it('does not treat another branch as accessible to an associate', () => {
    expect(service.canAccess(associate, 'branch-b')).toBe(false);
    expect(service.canAccess(associate, 'branch-a')).toBe(true);
  });

  it('limits audit reads to own branches or own actions unless branch:all', () => {
    expect(service.auditWhere(associate)).toEqual({
      organizationId: 'org-a',
      OR: [{ branchId: { in: ['branch-a'] } }, { actorId: 'user-a' }],
    });
    expect(service.auditWhere(admin)).toEqual({ organizationId: 'org-a' });
  });
});
