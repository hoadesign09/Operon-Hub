import type { AuthContext } from '@/modules/auth/auth.service';
import { AppError } from '@/shared/api-response';

/**
 * Central branch-isolation helpers. Users only see data of branches in `auth.branchIds`
 * (primary employee branch + `user_branch_access` grants) unless `auth.hasAllBranches`
 * (SUPER_ADMIN or role holding `core.branches.view_all`).
 *
 * Usage in services:
 *   const scope = getBranchScope(auth);            // null = unrestricted
 *   if (scope) query = query.where('t.branch_id', 'in', scope.length ? scope : [-1]);
 *   assertBranchAccess(auth, row.branch_id);       // by-ID access -> 404
 */

type BranchAuth = Pick<AuthContext, 'hasAllBranches' | 'branchIds'>;

/** Returns `null` when unrestricted, otherwise the allowed branch id list (may be empty = no access). */
export function getBranchScope(auth: BranchAuth): number[] | null {
  return auth.hasAllBranches ? null : auth.branchIds;
}

/** Same as getBranchScope but never empty, safe for `IN (...)` clauses. */
export function getBranchScopeIds(auth: BranchAuth): number[] | null {
  const scope = getBranchScope(auth);
  if (scope === null) {
    return null;
  }
  return scope.length > 0 ? scope : [-1];
}

export function canAccessBranch(auth: BranchAuth, branchId: number | null | undefined): boolean {
  if (auth.hasAllBranches) {
    return true;
  }
  if (branchId === null || branchId === undefined) {
    return false;
  }
  return auth.branchIds.includes(Number(branchId));
}

/** Throws 404 (never 403) so the existence of other branches' records is not leaked. */
export function assertBranchAccess(
  auth: BranchAuth,
  branchId: number | null | undefined,
  message = 'Không tìm thấy dữ liệu yêu cầu.',
): void {
  if (!canAccessBranch(auth, branchId)) {
    throw new AppError('NOT_FOUND', message, 404);
  }
}
