import { getDb, type HolidayCalendarType } from '@/config/database';
import { getCalendarYearBounds, shiftIsoDateByYears } from '@/lib/portable/fiscal-year-utils';
import { recordAuditLog } from '@/modules/audit/audit.service';
import type { AuthContext } from '@/modules/auth/auth.service';
import {
  assertBranchAccess,
  canAccessBranch,
  getBranchScopeIds,
} from '@/modules/auth/branch-scope';
import {
  assertHrmFiscalYearMutable,
  recordRolloverLog,
} from '@/modules/fiscal-years/fiscal-years.service';
import { extractIsoDate } from '@/modules/hrm/attendance/attendance-calculator';
import type {
  CreateHolidayInput,
  RolloverHolidaysInput,
  UpdateHolidayInput,
} from '@/modules/hrm/attendance/attendance.schema';
import { AppError } from '@/shared/api-response';

export interface HolidayItem {
  id: number;
  branchId: number | null;
  branchName: string | null;
  branchNameEn: string | null;
  holidayDate: string;
  name: string;
  nameEn: string | null;
  isPaid: boolean;
  calendarType: HolidayCalendarType;
  note: string | null;
}

export interface HolidayRolloverResult {
  sourceYear: number;
  targetYear: number;
  createdCount: number;
  skippedCount: number;
  ignoredOneTimeCount: number;
  lunarHolidaysToReview: Array<{
    sourceHolidayId: number;
    sourceDate: string;
    suggestedDate: string;
    name: string;
    nameEn: string | null;
    branchId: number | null;
    draftCreated: boolean;
  }>;
}

export async function listHolidays(
  auth: AuthContext,
  query: {
    year?: string | null;
    branchId?: string | null;
  },
): Promise<HolidayItem[]> {
  const db = getDb();
  const branchScopeIds = getBranchScopeIds(auth);

  if (query.branchId && Number(query.branchId) > 0) {
    if (!canAccessBranch(auth, Number(query.branchId))) {
      return [];
    }
  }

  let builder = db
    .selectFrom('holidays as h')
    .leftJoin('branches as b', 'b.id', 'h.branch_id')
    .select([
      'h.id',
      'h.branch_id',
      'b.name as branch_name',
      'b.name_en as branch_name_en',
      'h.holiday_date',
      'h.name',
      'h.name_en',
      'h.is_paid',
      'h.calendar_type',
      'h.note',
    ])
    .where('h.deleted_at', 'is', null);

  if (branchScopeIds) {
    builder = builder.where((eb) =>
      eb.or([eb('h.branch_id', 'is', null), eb('h.branch_id', 'in', branchScopeIds)]),
    );
  }

  if (query.year && /^\d{4}$/.test(query.year.trim())) {
    const year = query.year.trim();
    builder = builder
      .where('h.holiday_date', '>=', `${year}-01-01`)
      .where('h.holiday_date', '<=', `${year}-12-31`);
  }

  if (query.branchId && Number(query.branchId) > 0) {
    const bId = Number(query.branchId);
    builder = builder.where((eb) =>
      eb.or([eb('h.branch_id', 'is', null), eb('h.branch_id', '=', bId)]),
    );
  }

  const rows = await builder.orderBy('h.holiday_date', 'asc').execute();

  return rows.map((row) => ({
    id: Number(row.id),
    branchId: row.branch_id !== null ? Number(row.branch_id) : null,
    branchName: row.branch_name ? String(row.branch_name) : null,
    branchNameEn: row.branch_name_en ? String(row.branch_name_en) : null,
    holidayDate: extractIsoDate(row.holiday_date) ?? '',
    name: String(row.name),
    nameEn: row.name_en ? String(row.name_en) : null,
    isPaid: Number(row.is_paid) === 1,
    calendarType: (row.calendar_type ?? 'SOLAR_FIXED') as HolidayCalendarType,
    note: row.note ? String(row.note) : null,
  }));
}

async function assertNoDuplicateHoliday(
  branchId: number | null,
  holidayDate: string,
  excludeId?: number,
): Promise<void> {
  const db = getDb();
  let query = db
    .selectFrom('holidays')
    .select(['id'])
    .where('holiday_date', '=', holidayDate)
    .where('deleted_at', 'is', null);

  if (branchId === null) {
    query = query.where('branch_id', 'is', null);
  } else {
    query = query.where('branch_id', '=', branchId);
  }
  if (excludeId !== undefined) {
    query = query.where('id', '!=', excludeId);
  }

  const duplicate = await query.executeTakeFirst();
  if (duplicate) {
    throw new AppError(
      'DUPLICATE_HOLIDAY',
      `Ngày lễ ${holidayDate} đã tồn tại trong phạm vi áp dụng này.`,
      409,
    );
  }
}

function assertHolidayBranchWriteAllowed(auth: AuthContext, branchId: number | null): void {
  if (auth.hasAllBranches) {
    return;
  }
  if (branchId === null) {
    throw new AppError(
      'FORBIDDEN',
      'Chỉ quản trị toàn hệ thống mới được phép tạo/sửa/xóa ngày lễ áp dụng toàn công ty.',
      403,
    );
  }
  assertBranchAccess(auth, branchId, 'Không tìm thấy ngày lễ hoặc chi nhánh.');
}

export async function createHoliday(
  input: CreateHolidayInput,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<HolidayItem> {
  const db = getDb();
  const branchId = input.branchId ?? null;
  assertHolidayBranchWriteAllowed(auth, branchId);
  await assertHrmFiscalYearMutable(
    Number(input.holidayDate.slice(0, 4)),
    auth,
    `lịch ngày lễ năm ${input.holidayDate.slice(0, 4)}`,
  );

  if (branchId !== null) {
    const branch = await db
      .selectFrom('branches')
      .select(['id'])
      .where('id', '=', branchId)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    if (!branch) {
      throw new AppError('BRANCH_NOT_FOUND', 'Chi nhánh không tồn tại.', 404);
    }
  }

  await assertNoDuplicateHoliday(branchId, input.holidayDate);

  const inserted = await db
    .insertInto('holidays')
    .values({
      branch_id: branchId,
      holiday_date: input.holidayDate,
      name: input.name,
      name_en: input.nameEn?.trim() || null,
      is_paid: input.isPaid ? 1 : 0,
      calendar_type: input.calendarType ?? 'SOLAR_FIXED',
      note: input.note ?? null,
      created_by: auth.userId,
      updated_by: auth.userId,
    })
    .executeTakeFirstOrThrow();

  const items = await listHolidays(auth, { year: input.holidayDate.slice(0, 4) });
  const created = items.find((item) => item.id === Number(inserted.insertId));
  if (!created) {
    throw new AppError('INTERNAL_ERROR', 'Không thể đọc lại ngày lễ vừa tạo.', 500);
  }

  await recordAuditLog({
    userId: auth.userId,
    moduleCode: 'hrm',
    action: 'CREATE_HOLIDAY',
    entityType: 'holidays',
    entityId: String(created.id),
    newValues: { ...created },
    ipAddress,
  });

  return created;
}

export async function updateHoliday(
  id: number,
  input: UpdateHolidayInput,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<HolidayItem> {
  const db = getDb();
  const current = await db
    .selectFrom('holidays')
    .select(['id', 'branch_id', 'holiday_date', 'name', 'name_en', 'is_paid', 'calendar_type', 'note'])
    .where('id', '=', id)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();

  if (!current) {
    throw new AppError('HOLIDAY_NOT_FOUND', 'Không tìm thấy ngày lễ.', 404);
  }

  const currentBranchId = current.branch_id !== null ? Number(current.branch_id) : null;
  assertHolidayBranchWriteAllowed(auth, currentBranchId);

  const nextBranchId =
    input.branchId !== undefined
      ? input.branchId
      : currentBranchId;
  assertHolidayBranchWriteAllowed(auth, nextBranchId);
  const currentDateIso = extractIsoDate(current.holiday_date) ?? '';
  const nextDate = input.holidayDate ?? currentDateIso;

  const yearsToCheck = new Set<number>();
  if (currentDateIso.length >= 4) yearsToCheck.add(Number(currentDateIso.slice(0, 4)));
  if (nextDate.length >= 4) yearsToCheck.add(Number(nextDate.slice(0, 4)));
  for (const y of yearsToCheck) {
    await assertHrmFiscalYearMutable(y, auth, `lịch ngày lễ năm ${y}`);
  }

  await assertNoDuplicateHoliday(nextBranchId, nextDate, id);

  await db
    .updateTable('holidays')
    .set({
      branch_id: nextBranchId,
      holiday_date: nextDate,
      name: input.name ?? String(current.name),
      name_en: input.nameEn !== undefined ? input.nameEn?.trim() || null : current.name_en ?? null,
      is_paid: input.isPaid !== undefined ? (input.isPaid ? 1 : 0) : Number(current.is_paid),
      calendar_type: input.calendarType ?? current.calendar_type,
      note:
        input.note !== undefined
          ? input.note
          : current.note
            ? String(current.note)
            : null,
      updated_by: auth.userId,
    })
    .where('id', '=', id)
    .execute();

  const items = await listHolidays(auth, { year: nextDate.slice(0, 4) });
  const updated = items.find((item) => item.id === id);
  if (!updated) {
    throw new AppError('INTERNAL_ERROR', 'Không thể tải lại ngày lễ sau khi cập nhật.', 500);
  }

  await recordAuditLog({
    userId: auth.userId,
    moduleCode: 'hrm',
    action: 'UPDATE_HOLIDAY',
    entityType: 'holidays',
    entityId: String(id),
    oldValues: {
      holidayDate: extractIsoDate(current.holiday_date),
      name: String(current.name),
      isPaid: Number(current.is_paid) === 1,
    },
    newValues: { ...updated },
    ipAddress,
  });

  return updated;
}

export async function deleteHoliday(
  id: number,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<{ id: number; deleted: true }> {
  const db = getDb();
  const current = await db
    .selectFrom('holidays')
    .select(['id', 'branch_id', 'holiday_date', 'name'])
    .where('id', '=', id)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();

  if (!current) {
    throw new AppError('HOLIDAY_NOT_FOUND', 'Không tìm thấy ngày lễ.', 404);
  }

  assertHolidayBranchWriteAllowed(
    auth,
    current.branch_id !== null ? Number(current.branch_id) : null,
  );
  const currentYearStr = (extractIsoDate(current.holiday_date) ?? '').slice(0, 4);
  if (/^\d{4}$/.test(currentYearStr)) {
    await assertHrmFiscalYearMutable(
      Number(currentYearStr),
      auth,
      `lịch ngày lễ năm ${currentYearStr}`,
    );
  }

  await db
    .updateTable('holidays')
    .set({ deleted_at: new Date(), updated_by: auth.userId })
    .where('id', '=', id)
    .execute();

  await recordAuditLog({
    userId: auth.userId,
    moduleCode: 'hrm',
    action: 'DELETE_HOLIDAY',
    entityType: 'holidays',
    entityId: String(id),
    oldValues: {
      holidayDate: extractIsoDate(current.holiday_date),
      name: String(current.name),
    },
    ipAddress,
  });

  return { id, deleted: true };
}

export async function isHolidayDate(workDate: string, branchId: number): Promise<boolean> {
  const db = getDb();
  const found = await db
    .selectFrom('holidays')
    .select(['id'])
    .where('holiday_date', '=', workDate)
    .where('deleted_at', 'is', null)
    .where((eb) => eb.or([eb('branch_id', 'is', null), eb('branch_id', '=', branchId)]))
    .limit(1)
    .executeTakeFirst();

  return Boolean(found);
}

export async function rolloverHolidaysToYear(
  input: RolloverHolidaysInput,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<HolidayRolloverResult> {
  await assertHrmFiscalYearMutable(
    input.targetYear,
    auth,
    `lịch ngày lễ năm ${input.targetYear}`,
  );

  const db = getDb();
  const branchFilter = input.branchId ?? null;
  if (branchFilter !== null) {
    assertBranchAccess(auth, branchFilter, 'Chi nhánh không tồn tại.');
  }

  const branchScopeIds = getBranchScopeIds(auth);
  const sourceBounds = getCalendarYearBounds(input.sourceYear);
  const targetBounds = getCalendarYearBounds(input.targetYear);

  let sourceQuery = db
    .selectFrom('holidays')
    .select([
      'id',
      'branch_id',
      'holiday_date',
      'name',
      'name_en',
      'is_paid',
      'calendar_type',
      'note',
    ])
    .where('deleted_at', 'is', null)
    .where('holiday_date', '>=', sourceBounds.startDate)
    .where('holiday_date', '<=', sourceBounds.endDate);

  if (branchFilter !== null) {
    sourceQuery = sourceQuery.where('branch_id', '=', branchFilter);
  } else if (branchScopeIds) {
    sourceQuery = sourceQuery.where('branch_id', 'in', branchScopeIds);
  }

  const [sourceRows, existingTargetRows] = await Promise.all([
    sourceQuery.orderBy('holiday_date', 'asc').execute(),
    db
      .selectFrom('holidays')
      .select(['branch_id', 'holiday_date'])
      .where('deleted_at', 'is', null)
      .where('holiday_date', '>=', targetBounds.startDate)
      .where('holiday_date', '<=', targetBounds.endDate)
      .execute(),
  ]);

  const existingKeys = new Set(
    existingTargetRows.map(
      (r) => `${r.branch_id === null ? 'ALL' : Number(r.branch_id)}:${extractIsoDate(r.holiday_date) ?? ''}`,
    ),
  );

  const deltaYears = input.targetYear - input.sourceYear;
  let createdCount = 0;
  let skippedCount = 0;
  let ignoredOneTimeCount = 0;
  const lunarHolidaysToReview: HolidayRolloverResult['lunarHolidaysToReview'] = [];
  const rowsToInsert: Array<{
    branch_id: number | null;
    holiday_date: string;
    name: string;
    name_en: string | null;
    is_paid: number;
    calendar_type: HolidayCalendarType;
    note: string | null;
    created_by: number;
    updated_by: number;
  }> = [];

  for (const row of sourceRows) {
    const rowBranchId = row.branch_id !== null ? Number(row.branch_id) : null;
    if (rowBranchId === null && !auth.hasAllBranches) {
      skippedCount += 1;
      continue;
    }

    const calendarType = (row.calendar_type ?? 'SOLAR_FIXED') as HolidayCalendarType;
    if (calendarType === 'ONE_TIME') {
      ignoredOneTimeCount += 1;
      continue;
    }

    const sourceDate = extractIsoDate(row.holiday_date) ?? '';
    const shiftedDate = shiftIsoDateByYears(sourceDate, deltaYears);
    if (!shiftedDate) {
      skippedCount += 1;
      continue;
    }

    const dupKey = `${rowBranchId === null ? 'ALL' : rowBranchId}:${shiftedDate}`;

    if (calendarType === 'LUNAR_VARIABLE') {
      let draftCreated = false;
      if (input.includeLunarDrafts && !existingKeys.has(dupKey)) {
        existingKeys.add(dupKey);
        rowsToInsert.push({
          branch_id: rowBranchId,
          holiday_date: shiftedDate,
          name: String(row.name),
          name_en: row.name_en ? String(row.name_en) : null,
          is_paid: Number(row.is_paid),
          calendar_type: 'LUNAR_VARIABLE',
          note: `[Cần rà soát ngày Âm lịch ${input.targetYear}] ${row.note ?? ''}`.trim(),
          created_by: auth.userId,
          updated_by: auth.userId,
        });
        createdCount += 1;
        draftCreated = true;
      } else if (existingKeys.has(dupKey)) {
        skippedCount += 1;
      }

      lunarHolidaysToReview.push({
        sourceHolidayId: Number(row.id),
        sourceDate,
        suggestedDate: shiftedDate,
        name: String(row.name),
        nameEn: row.name_en ? String(row.name_en) : null,
        branchId: rowBranchId,
        draftCreated,
      });
      continue;
    }

    if (existingKeys.has(dupKey)) {
      skippedCount += 1;
      continue;
    }

    existingKeys.add(dupKey);
    rowsToInsert.push({
      branch_id: rowBranchId,
      holiday_date: shiftedDate,
      name: String(row.name),
      name_en: row.name_en ? String(row.name_en) : null,
      is_paid: Number(row.is_paid),
      calendar_type: 'SOLAR_FIXED',
      note: row.note ? String(row.note) : null,
      created_by: auth.userId,
      updated_by: auth.userId,
    });
    createdCount += 1;
  }

  if (rowsToInsert.length > 0) {
    await db.transaction().execute(async (trx) => {
      await trx.insertInto('holidays').values(rowsToInsert).execute();
    });
  }

  await recordRolloverLog({
    sourceYear: input.sourceYear,
    targetYear: input.targetYear,
    moduleCode: 'holidays',
    branchId: branchFilter,
    status: lunarHolidaysToReview.length > 0 ? 'PARTIAL' : 'COMPLETED',
    summary: {
      createdCount,
      skippedCount,
      ignoredOneTimeCount,
      lunarToReviewCount: lunarHolidaysToReview.length,
      includeLunarDrafts: input.includeLunarDrafts,
    },
    actorUserId: auth.userId,
  });

  await recordAuditLog({
    userId: auth.userId,
    moduleCode: 'hrm',
    action: 'HOLIDAYS_ROLLOVER',
    entityType: 'holidays',
    entityId: `${input.sourceYear}->${input.targetYear}`,
    newValues: {
      sourceYear: input.sourceYear,
      targetYear: input.targetYear,
      branchId: branchFilter,
      createdCount,
      skippedCount,
      ignoredOneTimeCount,
      lunarToReviewCount: lunarHolidaysToReview.length,
    },
    ipAddress,
  });

  return {
    sourceYear: input.sourceYear,
    targetYear: input.targetYear,
    createdCount,
    skippedCount,
    ignoredOneTimeCount,
    lunarHolidaysToReview,
  };
}
