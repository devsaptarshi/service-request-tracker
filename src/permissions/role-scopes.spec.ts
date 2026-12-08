import { describe, expect, it } from '@jest/globals';
import { UserRole } from '@app/generated/prisma/enums.js';
import { RoleScopes } from '@app/permissions/role-scopes.js';
import { Scope, TEAM_GRANTABLE_SCOPES } from '@app/permissions/scopes.js';

describe('RoleScopes', () => {
  it('gives associates request creation, own-request updates and read scopes', () => {
    expect(RoleScopes[UserRole.ASSOCIATE]).toEqual(
      expect.arrayContaining([
        Scope.RequestCreate,
        Scope.RequestRead,
        Scope.RequestUpdate,
        Scope.CommentCreate,
      ]),
    );
  });

  it.each([
    Scope.RequestAssign,
    Scope.RequestApprove,
    Scope.RequestManage,
    Scope.AuditRead,
    Scope.BranchAll,
  ])('does not give associates %s', (scope) => {
    expect(RoleScopes[UserRole.ASSOCIATE]).not.toContain(scope);
  });

  it('gives leads workflow scopes but not organization administration', () => {
    expect(RoleScopes[UserRole.LEAD]).toEqual(
      expect.arrayContaining([
        Scope.RequestAssign,
        Scope.RequestApprove,
        Scope.RequestEscalate,
      ]),
    );
    for (const scope of [
      Scope.OrganizationManage,
      Scope.UserManage,
      Scope.RoleGrant,
      Scope.BranchAll,
    ]) {
      expect(RoleScopes[UserRole.LEAD]).not.toContain(scope);
    }
  });

  it('reserves tenant administration, role granting and all-branch access for admins', () => {
    expect(RoleScopes[UserRole.ADMIN]).toEqual(
      expect.arrayContaining([
        Scope.OrganizationManage,
        Scope.UserManage,
        Scope.RoleGrant,
        Scope.BranchAll,
        Scope.AuditRead,
      ]),
    );
  });

  it('never lets a team grant administrative scopes', () => {
    for (const scope of [
      Scope.UserManage,
      Scope.RoleGrant,
      Scope.TeamManage,
      Scope.OrganizationManage,
      Scope.BranchManage,
      Scope.BranchAll,
    ]) {
      expect(TEAM_GRANTABLE_SCOPES).not.toContain(scope);
    }
  });
});
