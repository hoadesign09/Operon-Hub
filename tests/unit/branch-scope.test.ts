import { describe, expect, it } from 'vitest';
import {
  assertBranchAccess,
  canAccessBranch,
  getBranchScope,
  getBranchScopeIds,
} from '@/modules/auth/branch-scope';
import { AppError } from '@/shared/api-response';

describe('branch-scope helpers', () => {
  const allBranchesAuth = { hasAllBranches: true, branchIds: [] as number[] };
  const allBranchesWithIdsAuth = { hasAllBranches: true, branchIds: [1] };
  const scopedAuth = { hasAllBranches: false, branchIds: [1, 3] };
  const emptyScopedAuth = { hasAllBranches: false, branchIds: [] as number[] };

  describe('getBranchScope', () => {
    it('returns null when hasAllBranches is true', () => {
      expect(getBranchScope(allBranchesAuth)).toBeNull();
      expect(getBranchScope(allBranchesWithIdsAuth)).toBeNull();
    });

    it('returns branchIds list when hasAllBranches is false', () => {
      expect(getBranchScope(scopedAuth)).toEqual([1, 3]);
    });

    it('returns empty array when hasAllBranches is false and branchIds is empty', () => {
      expect(getBranchScope(emptyScopedAuth)).toEqual([]);
    });
  });

  describe('getBranchScopeIds', () => {
    it('returns null when hasAllBranches is true', () => {
      expect(getBranchScopeIds(allBranchesAuth)).toBeNull();
      expect(getBranchScopeIds(allBranchesWithIdsAuth)).toBeNull();
    });

    it('returns allowed branchIds when non-empty', () => {
      expect(getBranchScopeIds(scopedAuth)).toEqual([1, 3]);
    });

    it('returns [-1] when hasAllBranches is false and branchIds is empty (safe for SQL IN)', () => {
      expect(getBranchScopeIds(emptyScopedAuth)).toEqual([-1]);
    });
  });

  describe('canAccessBranch', () => {
    it('always returns true when hasAllBranches is true', () => {
      expect(canAccessBranch(allBranchesAuth, 1)).toBe(true);
      expect(canAccessBranch(allBranchesAuth, 999)).toBe(true);
      expect(canAccessBranch(allBranchesAuth, null)).toBe(true);
      expect(canAccessBranch(allBranchesAuth, undefined)).toBe(true);
    });

    it('checks membership in branchIds when hasAllBranches is false', () => {
      expect(canAccessBranch(scopedAuth, 1)).toBe(true);
      expect(canAccessBranch(scopedAuth, 3)).toBe(true);
      expect(canAccessBranch(scopedAuth, 2)).toBe(false);
      expect(canAccessBranch(scopedAuth, 999)).toBe(false);
    });

    it('returns false for null or undefined branchId when hasAllBranches is false', () => {
      expect(canAccessBranch(scopedAuth, null)).toBe(false);
      expect(canAccessBranch(scopedAuth, undefined)).toBe(false);
    });

    it('returns false for any branchId when branchIds is empty', () => {
      expect(canAccessBranch(emptyScopedAuth, 1)).toBe(false);
      expect(canAccessBranch(emptyScopedAuth, -1)).toBe(false);
      expect(canAccessBranch(emptyScopedAuth, null)).toBe(false);
      expect(canAccessBranch(emptyScopedAuth, undefined)).toBe(false);
    });
  });

  describe('assertBranchAccess', () => {
    it('does not throw when hasAllBranches is true', () => {
      expect(() => assertBranchAccess(allBranchesAuth, 1)).not.toThrow();
      expect(() => assertBranchAccess(allBranchesAuth, 999)).not.toThrow();
      expect(() => assertBranchAccess(allBranchesAuth, null)).not.toThrow();
      expect(() => assertBranchAccess(allBranchesAuth, undefined)).not.toThrow();
    });

    it('does not throw when branchId is within allowed branchIds', () => {
      expect(() => assertBranchAccess(scopedAuth, 1)).not.toThrow();
      expect(() => assertBranchAccess(scopedAuth, 3)).not.toThrow();
    });

    it('throws 404 AppError with NOT_FOUND code for out-of-scope branchId (never 403)', () => {
      try {
        assertBranchAccess(scopedAuth, 2);
        expect.unreachable('Expected assertBranchAccess to throw');
      } catch (err) {
        expect(err).toBeInstanceOf(AppError);
        const appErr = err as AppError;
        expect(appErr.statusCode).toBe(404);
        expect(appErr.code).toBe('NOT_FOUND');
      }
    });

    it('throws 404 AppError with custom message when provided', () => {
      const customMsg = 'Không tìm thấy đơn nghỉ phép.';
      try {
        assertBranchAccess(scopedAuth, 2, customMsg);
        expect.unreachable('Expected assertBranchAccess to throw');
      } catch (err) {
        expect(err).toBeInstanceOf(AppError);
        const appErr = err as AppError;
        expect(appErr.statusCode).toBe(404);
        expect(appErr.code).toBe('NOT_FOUND');
        expect(appErr.message).toBe(customMsg);
      }
    });

    it('throws 404 AppError for null, undefined, or empty branchIds when restricted', () => {
      for (const [auth, target] of [
        [scopedAuth, null],
        [scopedAuth, undefined],
        [emptyScopedAuth, 1],
        [emptyScopedAuth, null],
      ] as const) {
        try {
          assertBranchAccess(auth, target);
          expect.unreachable('Expected assertBranchAccess to throw');
        } catch (err) {
          expect(err).toBeInstanceOf(AppError);
          const appErr = err as AppError;
          expect(appErr.statusCode).toBe(404);
          expect(appErr.code).toBe('NOT_FOUND');
        }
      }
    });
  });
});
