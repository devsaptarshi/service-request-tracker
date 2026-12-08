import { UserRole } from '@app/generated/prisma/enums.js';
import { Scope, type ScopeName } from '@app/permissions/scopes.js';

/** Default scopes per role. Team scopes are merged on top by PermissionsService. */
export const RoleScopes: Record<UserRole, readonly ScopeName[]> = {
  [UserRole.ASSOCIATE]: [
    Scope.BranchRead,
    Scope.RequestCreate,
    Scope.RequestRead,
    Scope.RequestUpdate,
    Scope.CommentCreate,
    Scope.CommentRead,
  ],
  [UserRole.LEAD]: [
    Scope.BranchRead,
    Scope.RequestCreate,
    Scope.RequestRead,
    Scope.RequestUpdate,
    Scope.RequestManage,
    Scope.RequestAssign,
    Scope.RequestApprove,
    Scope.RequestEscalate,
    Scope.CommentCreate,
    Scope.CommentRead,
    Scope.AuditRead,
  ],
  [UserRole.ADMIN]: [
    Scope.BranchRead,
    Scope.BranchManage,
    Scope.BranchAll,
    Scope.OrganizationManage,
    Scope.UserManage,
    Scope.RoleGrant,
    Scope.TeamManage,
    Scope.RequestCreate,
    Scope.RequestRead,
    Scope.RequestUpdate,
    Scope.RequestManage,
    Scope.RequestAssign,
    Scope.RequestApprove,
    Scope.RequestEscalate,
    Scope.CommentCreate,
    Scope.CommentRead,
    Scope.AuditRead,
  ],
};
