import { getDb } from '@/config/database';
import { maskSensitiveEmail, maskSensitivePhone } from '@/lib/portable/crm-calculator';
import { collectDescendantIds } from '@/lib/portable/tree-utils';
import { hasRequiredPermission, type AuthContext } from '@/modules/auth/auth.service';
import { assertBranchAccess, getBranchScopeIds } from '@/modules/auth/branch-scope';
import { AppError } from '@/shared/api-response';

export interface CrmScopeContext {
  /** null = không giới hạn chi nhánh; number[] = danh sách chi nhánh được phép */
  branchIds: number[] | null;
  /** null = không giới hạn phòng ban; number[] = phòng ban quản lý + phòng ban con */
  departmentIds: number[] | null;
  /** true khi chỉ được xem bản ghi của mình / được giao / thành viên deal */
  ownOnly: boolean;
  /** userId hiện tại */
  userId: number;
}

export interface CrmScopedRecord {
  branch_id: number;
  department_id?: number | null;
  owner_user_id?: number | null;
  assigned_to_user_id?: number | null;
  created_by?: number | null;
}

/**
 * Tính toán phạm vi dữ liệu CRM (Branch Isolation × Data Scope) cho người dùng hiện tại.
 * - `ALL`: Mọi bản ghi trong `branchIds` (hoặc toàn hệ thống nếu `hasAllBranches`).
 * - `BRANCH`: Mọi bản ghi trong `branchIds`.
 * - `DEPARTMENT`: Bản ghi thuộc phòng ban quản lý (+ phòng ban con) HOẶC của chính mình.
 * - `OWN`: Chỉ bản ghi do mình sở hữu / tạo / được giao / tham gia `crm_deal_members`.
 */
export async function resolveCrmScope(auth: AuthContext): Promise<CrmScopeContext> {
  const branchIds = getBranchScopeIds(auth);

  if (auth.isSuperAdmin || auth.dataScope === 'ALL' || auth.dataScope === 'BRANCH') {
    return {
      branchIds,
      departmentIds: null,
      ownOnly: false,
      userId: auth.userId,
    };
  }

  if (auth.dataScope === 'DEPARTMENT') {
    const db = getDb();
    const emp = await db
      .selectFrom('employees')
      .select(['id', 'department_id'])
      .where('user_id', '=', auth.userId)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();

    const allDepts = await db
      .selectFrom('departments')
      .select(['id', 'parent_id', 'manager_employee_id'])
      .where('deleted_at', 'is', null)
      .execute();

    const managedRootIds = new Set<number>();
    if (emp?.department_id) {
      managedRootIds.add(Number(emp.department_id));
    }
    if (emp?.id) {
      for (const d of allDepts) {
        if (d.manager_employee_id && Number(d.manager_employee_id) === Number(emp.id)) {
          managedRootIds.add(Number(d.id));
        }
      }
    }

    const deptNodes = allDepts.map((d) => ({
      id: Number(d.id),
      parentId: d.parent_id ? Number(d.parent_id) : null,
    }));

    const allowedDeptIds = new Set<number>();
    for (const rootId of managedRootIds) {
      allowedDeptIds.add(rootId);
      for (const descId of collectDescendantIds(deptNodes, rootId)) {
        allowedDeptIds.add(Number(descId));
      }
    }

    return {
      branchIds,
      departmentIds: Array.from(allowedDeptIds),
      ownOnly: false,
      userId: auth.userId,
    };
  }

  return {
    branchIds,
    departmentIds: null,
    ownOnly: true,
    userId: auth.userId,
  };
}

/**
 * Kiểm tra quyền truy cập bản ghi CRM theo ID (Anti-IDOR).
 * Luôn ném 404 NOT_FOUND khi bản ghi ngoài chi nhánh hoặc ngoài Data Scope để không rò rỉ dữ liệu.
 */
export function assertCrmRecordReadable(
  auth: AuthContext,
  scope: CrmScopeContext,
  record: CrmScopedRecord,
  options: { isCollaborator?: boolean; notFoundMessage?: string } = {},
): void {
  const msg = options.notFoundMessage ?? 'Không tìm thấy dữ liệu CRM yêu cầu.';
  assertBranchAccess(auth, record.branch_id, msg);

  if (auth.isSuperAdmin || (!scope.ownOnly && scope.departmentIds === null)) {
    return;
  }

  const isDirectActor =
    Number(record.owner_user_id ?? 0) === scope.userId ||
    Number(record.assigned_to_user_id ?? 0) === scope.userId ||
    Number(record.created_by ?? 0) === scope.userId ||
    Boolean(options.isCollaborator);

  if (isDirectActor) {
    return;
  }

  if (scope.departmentIds !== null) {
    const recDept = record.department_id ? Number(record.department_id) : null;
    if (recDept !== null && scope.departmentIds.includes(recDept)) {
      return;
    }
  }

  throw new AppError('NOT_FOUND', msg, 404);
}

/** Kiểm tra quyền xem giá vốn & biên lợi nhuận gộp (Field-Level Security). */
export function canViewCrmMargin(auth: AuthContext): boolean {
  return auth.isSuperAdmin || hasRequiredPermission(auth, 'crm.quotes.view_margin');
}

/**
 * Che một phần SĐT/Email nếu người xem không phải Owner, không có quyền quản trị
 * và đang xem dữ liệu chéo phạm vi cá nhân.
 */
export function shouldMaskContactPii(
  auth: AuthContext,
  ownerUserId: number | null | undefined,
): boolean {
  if (auth.isSuperAdmin) {
    return false;
  }
  if (ownerUserId && Number(ownerUserId) === auth.userId) {
    return false;
  }
  if (
    hasRequiredPermission(auth, 'crm.accounts.manage') ||
    hasRequiredPermission(auth, 'crm.leads.assign') ||
    hasRequiredPermission(auth, 'crm.tickets.manage')
  ) {
    return false;
  }
  return auth.dataScope === 'OWN';
}

export function formatContactPii(
  phone: string | null | undefined,
  email: string | null | undefined,
  masked: boolean,
): { phone: string | null; email: string | null; isPiiMasked: boolean } {
  if (!masked) {
    return {
      phone: phone ?? null,
      email: email ?? null,
      isPiiMasked: false,
    };
  }
  return {
    phone: maskSensitivePhone(phone),
    email: maskSensitiveEmail(email),
    isPiiMasked: true,
  };
}

/** Xác định chi nhánh mục tiêu hợp lệ khi tạo mới bản ghi CRM (chống ghi chéo chi nhánh). */
export function resolveTargetCrmBranchId(
  auth: AuthContext,
  requestedBranchId?: number | null,
): number {
  if (requestedBranchId && Number.isInteger(requestedBranchId) && requestedBranchId > 0) {
    assertBranchAccess(auth, requestedBranchId, 'Chi nhánh không hợp lệ hoặc bạn không có quyền thao tác.');
    return requestedBranchId;
  }
  const primaryBranch = auth.branchIds[0];
  if (primaryBranch) {
    return primaryBranch;
  }
  throw new AppError('BRANCH_REQUIRED', 'Vui lòng chọn chi nhánh hợp lệ.', 400);
}
