import type { Kysely, Transaction } from 'kysely';
import { getDb, type DatabaseSchema } from '@/config/database';
import { hasRequiredPermission, type AuthContext } from '@/modules/auth/auth.service';
import { AppError } from '@/shared/api-response';

export type CarBookingDbExecutor = Kysely<DatabaseSchema> | Transaction<DatabaseSchema>;

export function isMysqlDeadlockError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const err = error as { code?: unknown; errno?: unknown; sqlState?: unknown };
  return (
    err.code === 'ER_LOCK_DEADLOCK' ||
    err.code === 'ER_LOCK_WAIT_TIMEOUT' ||
    err.errno === 1213 ||
    err.errno === 1205 ||
    err.sqlState === '40001'
  );
}

export function formatMysqlDateTime(input: Date | string): string {
  const date = input instanceof Date ? input : new Date(input.includes('T') ? input : input.replace(' ', 'T'));
  if (Number.isNaN(date.getTime())) {
    throw new AppError('INVALID_DATETIME', 'Định dạng ngày giờ không hợp lệ.', 400);
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function normalizeIsoDateOnly(value: Date | string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      return null;
    }
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  }
  return String(value).slice(0, 10);
}

export function normalizeIsoDateTime(value: Date | string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  const d = value instanceof Date ? value : new Date(String(value).includes('T') ? String(value) : String(value).replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) {
    return String(value);
  }
  return d.toISOString();
}

export function parseJsonStringArray(raw: unknown): string[] {
  if (!raw) {
    return [];
  }
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item).trim()).filter(Boolean);
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((item) => String(item).trim()).filter(Boolean);
      }
    } catch {
      return [];
    }
  }
  return [];
}

export function assertCarBranchAllowed(auth: AuthContext, branchId: number): void {
  if (auth.isSuperAdmin || auth.hasAllBranches) {
    return;
  }
  if (!auth.branchIds.includes(branchId)) {
    throw new AppError(
      'FORBIDDEN_BRANCH',
      'Bạn không có quyền thao tác với đội xe hoặc phiếu đặt xe thuộc chi nhánh này.',
      403,
    );
  }
}

export function canManageOrDispatchFleet(auth: AuthContext): boolean {
  return (
    auth.isSuperAdmin ||
    hasRequiredPermission(auth, 'car_booking.manage') ||
    hasRequiredPermission(auth, 'car_booking.dispatch')
  );
}

export async function resolveRequesterEmployeeContext(
  userId: number,
  executor: CarBookingDbExecutor = getDb(),
): Promise<{
  employeeId: number | null;
  departmentId: number | null;
  branchId: number | null;
  directManagerUserId: number | null;
}> {
  const emp = await executor
    .selectFrom('employees')
    .select(['id', 'department_id', 'branch_id', 'manager_id'])
    .where('user_id', '=', userId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();

  if (!emp) {
    return {
      employeeId: null,
      departmentId: null,
      branchId: null,
      directManagerUserId: null,
    };
  }

  let directManagerUserId: number | null = null;
  if (emp.manager_id) {
    const mgr = await executor
      .selectFrom('employees')
      .select(['user_id'])
      .where('id', '=', Number(emp.manager_id))
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    directManagerUserId = mgr?.user_id ? Number(mgr.user_id) : null;
  }

  return {
    employeeId: Number(emp.id),
    departmentId: emp.department_id ? Number(emp.department_id) : null,
    branchId: emp.branch_id ? Number(emp.branch_id) : null,
    directManagerUserId,
  };
}

export async function canViewCarBookingRecord(
  auth: AuthContext,
  record: {
    branchId: number;
    departmentId: number | null;
    requesterUserId: number;
    approvalRequestId: number | null;
  },
  executor: CarBookingDbExecutor = getDb(),
): Promise<boolean> {
  if (auth.isSuperAdmin) {
    return true;
  }

  if (!auth.hasAllBranches && !auth.branchIds.includes(record.branchId)) {
    return false;
  }

  if (
    canManageOrDispatchFleet(auth) ||
    auth.dataScope === 'ALL' ||
    auth.dataScope === 'BRANCH' ||
    record.requesterUserId === auth.userId
  ) {
    return true;
  }

  if (auth.dataScope === 'DEPARTMENT' && record.departmentId) {
    const self = await resolveRequesterEmployeeContext(auth.userId, executor);
    if (self.departmentId && self.departmentId === record.departmentId) {
      return true;
    }
  }

  // Allow current approvers to view full booking dossier
  if (record.approvalRequestId) {
    const ar = await executor
      .selectFrom('approval_requests')
      .select(['current_approver_user_id', 'current_approver_role_id'])
      .where('id', '=', record.approvalRequestId)
      .executeTakeFirst();
    if (ar) {
      if (ar.current_approver_user_id && Number(ar.current_approver_user_id) === auth.userId) {
        return true;
      }
      if (
        ar.current_approver_role_id &&
        auth.roles.some((r) => r.id === Number(ar.current_approver_role_id))
      ) {
        return true;
      }
    }
  }

  return false;
}
