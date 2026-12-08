import { Injectable } from '@nestjs/common';
import type { AuthUser } from '@app/auth/auth.types.js';
import { Scope, hasScope } from '@app/permissions/scopes.js';

/**
 * The single place that decides which organization/branch data a caller may
 * touch. Every tenant-scoped query must spread one of these `*Where` helpers.
 */
@Injectable()
export class BranchAccessService {
  hasAllBranches(user: AuthUser): boolean {
    return hasScope(user, Scope.BranchAll);
  }

  canAccess(user: AuthUser, branchId: string): boolean {
    return this.hasAllBranches(user) || user.branchIds.includes(branchId);
  }

  /** Branches the caller may see. */
  where(user: AuthUser) {
    return {
      organizationId: user.organizationId,
      deletedAt: null,
      ...(this.hasAllBranches(user) ? {} : { id: { in: user.branchIds } }),
    };
  }

  /** Rows with a `branchId` column (service requests): tenant + branch scope. */
  branchScoped(user: AuthUser) {
    return {
      organizationId: user.organizationId,
      deletedAt: null,
      ...(this.hasAllBranches(user)
        ? {}
        : { branchId: { in: user.branchIds } }),
    };
  }

  /** Users the caller may see: whole tenant, or those sharing a visible branch. */
  userWhere(user: AuthUser) {
    return {
      organizationId: user.organizationId,
      deletedAt: null,
      ...(this.hasAllBranches(user)
        ? {}
        : {
            branchMemberships: { some: { branchId: { in: user.branchIds } } },
          }),
    };
  }

  /** Audit rows the caller may read: all of the tenant, or their branches / own actions. */
  auditWhere(user: AuthUser) {
    return {
      organizationId: user.organizationId,
      ...(this.hasAllBranches(user)
        ? {}
        : {
            OR: [{ branchId: { in: user.branchIds } }, { actorId: user.id }],
          }),
    };
  }
}
