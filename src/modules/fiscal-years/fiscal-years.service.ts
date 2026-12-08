import { sql } from 'kysely';
import { getDb, type FiscalYearRolloverStatus, type FiscalYearStatus } from '@/config/database';
import {
  canMutateInFiscalYearStatus,
  formatFiscalYearCode,
  getCalendarYearBounds,
  isValidSupportedYear,
} from '@/lib/portable/fiscal-year-utils';
import { recordAuditLog } from '@/modules/audit/audit.service';
import type { AuthContext } from '@/modules/auth/auth.service';
import type {
  CreateFiscalYearInput,
  UpdateFiscalYearInput,
} from '@/modules/fiscal-years/fiscal-years.schema';
import { AppError } from '@/shared/api-response';

export interface FiscalYearView {
  id: number;
  year: number;
  code: string;
  name: string;
  nameEn: string | null;
  startDate: string;
  endDate: string;
  status: FiscalYearStatus;
  isDefault: boolean;
  closedAt: string | null;
  lockedAt: string | null;
  note: string | null;
}

export interface FiscalYearRolloverLogView {
  id: number;
  sourceYear: number;
  targetYear: number;
  moduleCode: string;
  branchId: number | null;
  branchName: string | null;
  status: FiscalYearRolloverStatus;
  summary: Record<string, unknown>;
  actorName: string | null;
  createdAt: string;
}

export interface FiscalYearReadinessView {
  year: number;
  fiscalYear: FiscalYearView;
  previousYear: number;
  targetChecklist: {
    holidaysCount: number;
    activeEmployeesCount: number;
    employeesWithLeaveBalanceCount: number;
    activeBudgetsCount: number;
  };
  previousYearPending: {
    unlockedAttendanceSummariesCount: number;
    unpaidPayrollPeriodsCount: number;
    pendingApprovalsCount: number;
    activeCarryableBudgetsCount: number;
  };
  rolloverLogs: FiscalYearRolloverLogView[];
}

function toIsoDate(value: Date | string): string {
  if (value instanceof Date) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(value).slice(0, 10);
}

function toIsoTimestamp(value: Date | string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  return String(value);
}

function parseJsonObject(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return {};
    }
  }
  return {};
}

function mapFiscalYearRow(row: {
  id: number;
  year: number;
  code: string;
  name: string;
  name_en: string | null;
  start_date: Date | string;
  end_date: Date | string;
  status: FiscalYearStatus;
  is_default: number;
  closed_at: Date | null;
  locked_at: Date | null;
  note: string | null;
}): FiscalYearView {
  return {
    id: Number(row.id),
    year: Number(row.year),
    code: String(row.code),
    name: String(row.name),
    nameEn: row.name_en ? String(row.name_en) : null,
    startDate: toIsoDate(row.start_date),
    endDate: toIsoDate(row.end_date),
    status: row.status,
    isDefault: Number(row.is_default) === 1,
    closedAt: toIsoTimestamp(row.closed_at),
    lockedAt: toIsoTimestamp(row.locked_at),
    note: row.note ? String(row.note) : null,
  };
}

/**
 * Ensures the current calendar year exists in `fiscal_years` and returns all active fiscal years.
 */
export async function listFiscalYears(): Promise<{
  items: FiscalYearView[];
  defaultYear: number;
}> {
  const db = getDb();
  let rows = await db
    .selectFrom('fiscal_years')
    .select([
      'id',
      'year',
      'code',
      'name',
      'name_en',
      'start_date',
      'end_date',
      'status',
      'is_default',
      'closed_at',
      'locked_at',
      'note',
    ])
    .where('deleted_at', 'is', null)
    .orderBy('year', 'desc')
    .execute();

  if (rows.length === 0) {
    const currentYear = new Date().getFullYear();
    const bounds = getCalendarYearBounds(currentYear);
    await db
      .insertInto('fiscal_years')
      .ignore()
      .values({
        year: currentYear,
        code: bounds.code,
        name: `Năm làm việc ${currentYear}`,
        name_en: `Fiscal Year ${currentYear}`,
        start_date: bounds.startDate,
        end_date: bounds.endDate,
        status: 'OPEN',
        is_default: 1,
        note: 'Khởi tạo mặc định theo năm dương lịch',
      })
      .execute();

    rows = await db
      .selectFrom('fiscal_years')
      .select([
        'id',
        'year',
        'code',
        'name',
        'name_en',
        'start_date',
        'end_date',
        'status',
        'is_default',
        'closed_at',
        'locked_at',
        'note',
      ])
      .where('deleted_at', 'is', null)
      .orderBy('year', 'desc')
      .execute();
  }

  const items = rows.map(mapFiscalYearRow);
  const defaultItem = items.find((item) => item.isDefault) ?? items[0];
  const defaultYear = defaultItem ? defaultItem.year : new Date().getFullYear();

  return { items, defaultYear };
}

export async function getFiscalYearByNumber(year: number): Promise<FiscalYearView | null> {
  if (!isValidSupportedYear(year)) {
    return null;
  }
  const db = getDb();
  const row = await db
    .selectFrom('fiscal_years')
    .select([
      'id',
      'year',
      'code',
      'name',
      'name_en',
      'start_date',
      'end_date',
      'status',
      'is_default',
      'closed_at',
      'locked_at',
      'note',
    ])
    .where('year', '=', year)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();

  return row ? mapFiscalYearRow(row) : null;
}

/**
 * Guard helper for HRM period-governed modules (Attendance, Payroll, Leave).
 * Note: Budgets, Proposals, and Payments are intentionally NOT blocked by fiscal year lock
 * so users can continue spending remaining balance of prior-year ACTIVE budgets.
 */
export async function assertHrmFiscalYearMutable(
  year: number,
  actor: Pick<AuthContext, 'isSuperAdmin' | 'roles'>,
  contextLabel = 'dữ liệu kỳ HRM',
): Promise<void> {
  const fy = await getFiscalYearByNumber(year);
  if (!fy) {
    return;
  }
  const privilegedRoleCodes = new Set(['SUPER_ADMIN', 'EXECUTIVE', 'HR_MANAGER', 'PAYROLL_ACCOUNTANT']);
  const isPrivileged =
    actor.isSuperAdmin || actor.roles.some((r) => privilegedRoleCodes.has(r.code));

  const decision = canMutateInFiscalYearStatus(fy.status, { isPrivileged });
  if (!decision.allowed) {
    if (decision.reasonCode === 'FISCAL_YEAR_LOCKED') {
      throw new AppError(
        'FISCAL_YEAR_LOCKED',
        `Năm làm việc ${year} đã được khóa sổ chính thức (LOCKED). Không thể chỉnh sửa ${contextLabel}.`,
        409,
      );
    }
    throw new AppError(
      'FISCAL_YEAR_SOFT_CLOSED',
      `Năm làm việc ${year} đang ở trạng thái đóng mềm (SOFT_CLOSED). Chỉ quản trị viên hoặc bộ phận chuyên trách mới có thể điều chỉnh ${contextLabel}.`,
      409,
    );
  }
}

export async function createFiscalYear(
  input: CreateFiscalYearInput,
  actor: AuthContext,
  ipAddress: string | null,
): Promise<FiscalYearView> {
  const db = getDb();
  const bounds = getCalendarYearBounds(input.year);

  const existing = await db
    .selectFrom('fiscal_years')
    .select(['id'])
    .where('year', '=', input.year)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();

  if (existing) {
    throw new AppError(
      'FISCAL_YEAR_EXISTS',
      `Năm làm việc ${input.year} (${bounds.code}) đã tồn tại trên hệ thống.`,
      409,
    );
  }

  const name = input.name?.trim() || `Năm làm việc ${input.year}`;
  const nameEn =
    input.nameEn !== undefined
      ? input.nameEn?.trim() || null
      : `Fiscal Year ${input.year}`;
  const note = input.note?.trim() || null;

  await db.transaction().execute(async (trx) => {
    if (input.setAsDefault) {
      await trx
        .updateTable('fiscal_years')
        .set({ is_default: 0, updated_by: actor.userId })
        .where('deleted_at', 'is', null)
        .execute();
    }

    await trx
      .insertInto('fiscal_years')
      .values({
        year: input.year,
        code: formatFiscalYearCode(input.year),
        name,
        name_en: nameEn,
        start_date: bounds.startDate,
        end_date: bounds.endDate,
        status: 'OPEN',
        is_default: input.setAsDefault ? 1 : 0,
        note,
        created_by: actor.userId,
        updated_by: actor.userId,
      })
      .execute();
  });

  const createdItem = await getFiscalYearByNumber(input.year);
  if (!createdItem) {
    throw new AppError('FISCAL_YEAR_CREATE_FAILED', 'Không thể khởi tạo năm làm việc mới.', 500);
  }

  await recordAuditLog({
    userId: actor.userId,
    moduleCode: 'core',
    action: 'FISCAL_YEAR_CREATE',
    entityType: 'fiscal_years',
    entityId: createdItem.id,
    newValues: {
      year: createdItem.year,
      code: createdItem.code,
      name: createdItem.name,
      isDefault: createdItem.isDefault,
    },
    ipAddress,
  });

  return createdItem;
}

export async function updateFiscalYear(
  year: number,
  input: UpdateFiscalYearInput,
  actor: AuthContext,
  ipAddress: string | null,
): Promise<FiscalYearView> {
  if (!isValidSupportedYear(year)) {
    throw new AppError('INVALID_FISCAL_YEAR', 'Tham số năm làm việc không hợp lệ.', 400);
  }

  const db = getDb();
  const existing = await getFiscalYearByNumber(year);
  if (!existing) {
    throw new AppError('FISCAL_YEAR_NOT_FOUND', `Không tìm thấy năm làm việc ${year}.`, 404);
  }

  const nextStatus = input.status ?? existing.status;
  const isUnlocking = existing.status === 'LOCKED' && nextStatus !== 'LOCKED';

  if (isUnlocking) {
    if (!actor.isSuperAdmin) {
      throw new AppError(
        'FORBIDDEN',
        'Chỉ Quản trị Hệ thống (SUPER_ADMIN) mới có quyền mở khóa năm làm việc đã chốt sổ.',
        403,
      );
    }
    if (!input.reason || input.reason.trim().length < 5) {
      throw new AppError(
        'UNLOCK_REASON_REQUIRED',
        'Vui lòng nhập lý do mở khóa sổ năm tối thiểu 5 ký tự để lưu vết kiểm toán.',
        400,
      );
    }
  }

  const now = new Date();
  await db.transaction().execute(async (trx) => {
    if (input.isDefault === true) {
      await trx
        .updateTable('fiscal_years')
        .set({ is_default: 0, updated_by: actor.userId })
        .where('deleted_at', 'is', null)
        .execute();
    }

    const updateSet: Record<string, unknown> = {
      updated_by: actor.userId,
    };

    if (input.name !== undefined) {
      updateSet.name = input.name.trim();
    }
    if (input.nameEn !== undefined) {
      updateSet.name_en = input.nameEn?.trim() || null;
    }
    if (input.note !== undefined) {
      updateSet.note = input.note?.trim() || null;
    }
    if (input.isDefault === true) {
      updateSet.is_default = 1;
    }
    if (input.status !== undefined && input.status !== existing.status) {
      updateSet.status = input.status;
      if (input.status === 'SOFT_CLOSED') {
        updateSet.closed_at = now;
        updateSet.closed_by = actor.userId;
      } else if (input.status === 'LOCKED') {
        updateSet.locked_at = now;
        updateSet.locked_by = actor.userId;
        if (!existing.closedAt) {
          updateSet.closed_at = now;
          updateSet.closed_by = actor.userId;
        }
      } else if (input.status === 'OPEN') {
        updateSet.closed_at = null;
        updateSet.closed_by = null;
        updateSet.locked_at = null;
        updateSet.locked_by = null;
      }
    }

    await trx
      .updateTable('fiscal_years')
      .set(updateSet)
      .where('id', '=', existing.id)
      .execute();
  });

  const updated = await getFiscalYearByNumber(year);
  if (!updated) {
    throw new AppError('FISCAL_YEAR_NOT_FOUND', `Không tìm thấy năm làm việc ${year}.`, 404);
  }

  await recordAuditLog({
    userId: actor.userId,
    moduleCode: 'core',
    action: isUnlocking ? 'FISCAL_YEAR_UNLOCK' : 'FISCAL_YEAR_UPDATE',
    entityType: 'fiscal_years',
    entityId: updated.id,
    oldValues: {
      name: existing.name,
      status: existing.status,
      isDefault: existing.isDefault,
      note: existing.note,
    },
    newValues: {
      name: updated.name,
      status: updated.status,
      isDefault: updated.isDefault,
      note: updated.note,
      ...(input.reason ? { reason: input.reason.trim() } : {}),
    },
    ipAddress,
  });

  return updated;
}

export async function recordRolloverLog(params: {
  sourceYear: number;
  targetYear: number;
  moduleCode: string;
  branchId?: number | null;
  status?: FiscalYearRolloverStatus;
  summary: Record<string, unknown>;
  actorUserId: number;
}): Promise<void> {
  const db = getDb();
  await db
    .insertInto('fiscal_year_rollover_logs')
    .values({
      source_year: params.sourceYear,
      target_year: params.targetYear,
      module_code: params.moduleCode,
      branch_id: params.branchId ?? null,
      status: params.status ?? 'COMPLETED',
      summary_json: JSON.stringify(params.summary),
      actor_user_id: params.actorUserId,
    })
    .execute();
}

export async function getFiscalYearReadiness(year: number): Promise<FiscalYearReadinessView> {
  if (!isValidSupportedYear(year)) {
    throw new AppError('INVALID_FISCAL_YEAR', 'Tham số năm làm việc không hợp lệ.', 400);
  }

  const fiscalYear = await getFiscalYearByNumber(year);
  if (!fiscalYear) {
    throw new AppError('FISCAL_YEAR_NOT_FOUND', `Không tìm thấy năm làm việc ${year}.`, 404);
  }

  const db = getDb();
  const targetBounds = getCalendarYearBounds(year);
  const previousYear = year - 1;
  const prevBounds = isValidSupportedYear(previousYear)
    ? getCalendarYearBounds(previousYear)
    : null;

  const [
    holidaysRow,
    activeEmployeesRow,
    leaveBalanceEmpRow,
    activeBudgetsRow,
    unlockedAttendanceRow,
    unpaidPayrollRow,
    pendingApprovalsRow,
    prevActiveBudgetsRow,
    rolloverLogRows,
  ] = await Promise.all([
    db
      .selectFrom('holidays')
      .select((eb) => eb.fn.count<number>('id').as('total'))
      .where('deleted_at', 'is', null)
      .where('holiday_date', '>=', targetBounds.startDate)
      .where('holiday_date', '<=', targetBounds.endDate)
      .executeTakeFirst(),
    db
      .selectFrom('employees')
      .select((eb) => eb.fn.count<number>('id').as('total'))
      .where('deleted_at', 'is', null)
      .where('employment_status', 'in', ['PROBATION', 'ACTIVE', 'ON_LEAVE'])
      .executeTakeFirst(),
    db
      .selectFrom('leave_balances as lb')
      .innerJoin('employees as e', 'e.id', 'lb.employee_id')
      .select(sql<number>`COUNT(DISTINCT lb.employee_id)`.as('total'))
      .where('lb.year', '=', year)
      .where('lb.deleted_at', 'is', null)
      .where('e.deleted_at', 'is', null)
      .where('e.employment_status', 'in', ['PROBATION', 'ACTIVE', 'ON_LEAVE'])
      .executeTakeFirst(),
    db
      .selectFrom('payment_budgets')
      .select((eb) => eb.fn.count<number>('id').as('total'))
      .where('fiscal_year', '=', year)
      .where('status', '=', 'ACTIVE')
      .where('deleted_at', 'is', null)
      .executeTakeFirst(),
    db
      .selectFrom('attendance_summaries')
      .select((eb) => eb.fn.count<number>('id').as('total'))
      .where('year', '=', previousYear)
      .where('status', '!=', 'LOCKED')
      .where('deleted_at', 'is', null)
      .executeTakeFirst(),
    db
      .selectFrom('payroll_periods')
      .select((eb) => eb.fn.count<number>('id').as('total'))
      .where('year', '=', previousYear)
      .where('status', '!=', 'PAID')
      .where('deleted_at', 'is', null)
      .executeTakeFirst(),
    prevBounds
      ? db
          .selectFrom('approval_requests')
          .select((eb) => eb.fn.count<number>('id').as('total'))
          .where('status', '=', 'PENDING')
          .where('created_at', '>=', prevBounds.startUtc)
          .where('created_at', '<=', prevBounds.endUtc)
          .executeTakeFirst()
      : Promise.resolve({ total: 0 }),
    db
      .selectFrom('payment_budgets')
      .select((eb) => eb.fn.count<number>('id').as('total'))
      .where('fiscal_year', '=', previousYear)
      .where('status', '=', 'ACTIVE')
      .where('deleted_at', 'is', null)
      .executeTakeFirst(),
    db
      .selectFrom('fiscal_year_rollover_logs as l')
      .leftJoin('branches as b', 'b.id', 'l.branch_id')
      .leftJoin('users as u', 'u.id', 'l.actor_user_id')
      .select([
        'l.id',
        'l.source_year',
        'l.target_year',
        'l.module_code',
        'l.branch_id',
        'b.name as branch_name',
        'l.status',
        'l.summary_json',
        'u.full_name as actor_name',
        'l.created_at',
      ])
      .where('l.target_year', '=', year)
      .orderBy('l.created_at', 'desc')
      .limit(20)
      .execute(),
  ]);

  return {
    year,
    fiscalYear,
    previousYear,
    targetChecklist: {
      holidaysCount: Number(holidaysRow?.total ?? 0),
      activeEmployeesCount: Number(activeEmployeesRow?.total ?? 0),
      employeesWithLeaveBalanceCount: Number(leaveBalanceEmpRow?.total ?? 0),
      activeBudgetsCount: Number(activeBudgetsRow?.total ?? 0),
    },
    previousYearPending: {
      unlockedAttendanceSummariesCount: Number(unlockedAttendanceRow?.total ?? 0),
      unpaidPayrollPeriodsCount: Number(unpaidPayrollRow?.total ?? 0),
      pendingApprovalsCount: Number(pendingApprovalsRow?.total ?? 0),
      activeCarryableBudgetsCount: Number(prevActiveBudgetsRow?.total ?? 0),
    },
    rolloverLogs: rolloverLogRows.map((row) => ({
      id: Number(row.id),
      sourceYear: Number(row.source_year),
      targetYear: Number(row.target_year),
      moduleCode: String(row.module_code),
      branchId: row.branch_id !== null ? Number(row.branch_id) : null,
      branchName: row.branch_name ? String(row.branch_name) : null,
      status: row.status,
      summary: parseJsonObject(row.summary_json),
      actorName: row.actor_name ? String(row.actor_name) : null,
      createdAt: toIsoTimestamp(row.created_at) ?? '',
    })),
  };
}
