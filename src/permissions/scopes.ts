/**
 * Every permission in the system. Routes and services must reference these
 * constants so a typo is a compile error instead of a silently dead rule.
 */
export const Scope = {
  BranchRead: 'branch:read',
  BranchManage: 'branch:manage',
  /** See and act on every branch of the organization (not only memberships). */
  BranchAll: 'branch:all',
  OrganizationManage: 'organization:manage',
  UserManage: 'user:manage',
  /** Grant or change roles (including ADMIN/LEAD). */
  RoleGrant: 'role:grant',
  TeamManage: 'team:manage',
  RequestCreate: 'request:create',
  RequestRead: 'request:read',
  /** Move a request through the workflow (own assigned requests only, unless RequestManage). */
  RequestUpdate: 'request:update',
  /** Act on any request in a visible branch, not only those assigned to the caller. */
  RequestManage: 'request:manage',
  RequestAssign: 'request:assign',
  /** Approve resolution/closure and reopen resolved requests. */
  RequestApprove: 'request:approve',
  RequestEscalate: 'request:escalate',
  CommentCreate: 'comment:create',
  CommentRead: 'comment:read',
  AuditRead: 'audit:read',
  ReportRead: 'report:read',
} as const;

export type ScopeName = (typeof Scope)[keyof typeof Scope];

/**
 * Scopes a team may grant. Administrative scopes are deliberately absent:
 * a team can never hand out user/role/team/organization management or
 * all-branch access, so delegating a team cannot become privilege escalation.
 */
export const TEAM_GRANTABLE_SCOPES: readonly ScopeName[] = [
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
  Scope.ReportRead,
];

export function hasScope(
  user: { scopes: readonly string[] },
  scope: ScopeName,
): boolean {
  return user.scopes.includes(scope);
}
