import { sql } from 'kysely';
import { getDb, type DriverLicenseClass, type DriverStatus } from '@/config/database';
import {
  evaluateComplianceAlert,
  type ComplianceAlertDetail,
} from '@/lib/portable/car-booking-calculator';
import {
  buildPaginationMeta,
  parsePaginationParams,
  type PaginationMeta,
} from '@/lib/portable/pagination';
import { recordAuditLog } from '@/modules/audit/audit.service';
import type { AuthContext } from '@/modules/auth/auth.service';
import { assertBranchAccess } from '@/modules/auth/branch-scope';
import {
  assertCarBranchAllowed,
  normalizeIsoDateOnly,
  normalizeIsoDateTime,
} from '@/modules/car-booking/car-booking-access.service';
import {
  ACTIVE_LOCKED_BOOKING_STATUSES,
  CAR_BOOKING_MODULE_CODE,
  COMPANY_DRIVER_ENTITY_TYPE,
  DRIVER_STATUSES,
} from '@/modules/car-booking/car-booking.constants';
import type { CreateDriverInput, UpdateDriverInput } from '@/modules/car-booking/car-booking.schema';
import { AppError } from '@/shared/api-response';

export interface CompanyDriverItem {
  id: number;
  branchId: number;
  branchCode: string;
  branchName: string;
  branchNameEn: string | null;
  employeeId: number | null;
  employeeCode: string | null;
  employeeUserId: number | null;
  driverCode: string;
  fullName: string;
  phone: string;
  licenseNumber: string;
  licenseClass: DriverLicenseClass;
  licenseExpiryDate: string;
  status: DriverStatus;
  notes: string | null;
  monthTripsCount: number;
  compliance: ComplianceAlertDetail;
  createdAt: string;
}

export interface ListDriversQuery {
  page?: string | null;
  limit?: string | null;
  branchId?: string | null;
  status?: string | null;
  search?: string | null;
}

function buildDriverSnapshot(d: CompanyDriverItem): Record<string, unknown> {
  return {
    id: d.id,
    branchId: d.branchId,
    employeeId: d.employeeId,
    driverCode: d.driverCode,
    fullName: d.fullName,
    phone: d.phone,
    licenseNumber: d.licenseNumber,
    licenseClass: d.licenseClass,
    licenseExpiryDate: d.licenseExpiryDate,
    status: d.status,
    notes: d.notes,
  };
}

export async function listDrivers(
  auth: AuthContext,
  query: ListDriversQuery = {},
): Promise<{ items: CompanyDriverItem[]; meta: PaginationMeta }> {
  const db = getDb();
  const pagination = parsePaginationParams(
    {
      page: query.page ?? undefined,
      limit: query.limit ?? '50',
      sortBy: 'driver_code',
      sortOrder: 'asc',
    },
    {
      allowedSortFields: ['driver_code', 'full_name', 'license_expiry_date'],
      defaultSortBy: 'driver_code',
      defaultSortOrder: 'asc',
      maxLimit: 200,
    },
  );

  let baseQuery = db
    .selectFrom('company_drivers as d')
    .innerJoin('branches as b', 'b.id', 'd.branch_id')
    .leftJoin('employees as e', 'e.id', 'd.employee_id')
    .where('d.deleted_at', 'is', null);

  if (!auth.isSuperAdmin && !auth.hasAllBranches) {
    if (auth.branchIds.length === 0) {
      return { items: [], meta: buildPaginationMeta(0, pagination.page, pagination.limit) };
    }
    baseQuery = baseQuery.where('d.branch_id', 'in', auth.branchIds);
  }

  if (query.branchId) {
    const branchId = Number(query.branchId);
    if (Number.isInteger(branchId) && branchId > 0) {
      assertCarBranchAllowed(auth, branchId);
      baseQuery = baseQuery.where('d.branch_id', '=', branchId);
    }
  }

  if (query.status) {
    if (!(DRIVER_STATUSES as readonly string[]).includes(query.status)) {
      throw new AppError('INVALID_STATUS', 'Trạng thái lọc tài xế không hợp lệ.', 400);
    }
    baseQuery = baseQuery.where('d.status', '=', query.status as DriverStatus);
  }

  if (query.search && query.search.trim().length > 0) {
    const kw = `%${query.search.trim()}%`;
    baseQuery = baseQuery.where((eb) =>
      eb.or([
        eb('d.driver_code', 'like', kw),
        eb('d.full_name', 'like', kw),
        eb('d.phone', 'like', kw),
        eb('d.license_number', 'like', kw),
      ]),
    );
  }

  const [countRow, rows] = await Promise.all([
    baseQuery.select(sql<number>`COUNT(*)`.as('total')).executeTakeFirst(),
    baseQuery
      .select([
        'd.id',
        'd.branch_id',
        'b.code as branch_code',
        'b.name as branch_name',
        'b.name_en as branch_name_en',
        'd.employee_id',
        'e.employee_code',
        'e.user_id as employee_user_id',
        'd.driver_code',
        'd.full_name',
        'd.phone',
        'd.license_number',
        'd.license_class',
        'd.license_expiry_date',
        'd.status',
        'd.notes',
        'd.created_at',
      ])
      .orderBy('d.status', 'asc')
      .orderBy('d.driver_code', 'asc')
      .limit(pagination.limit)
      .offset(pagination.offset)
      .execute(),
  ]);

  const driverIds = rows.map((r) => Number(r.id));
  const tripCountMap = new Map<number, number>();
  if (driverIds.length > 0) {
    const now = new Date();
    const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01 00:00:00`;
    const tripRows = await db
      .selectFrom('car_bookings')
      .select(['driver_id', sql<number>`COUNT(*)`.as('cnt')])
      .where('deleted_at', 'is', null)
      .where('driver_id', 'in', driverIds)
      .where('status', 'in', ['DISPATCHED', 'IN_PROGRESS', 'COMPLETED'])
      .where('start_time', '>=', monthStart)
      .groupBy('driver_id')
      .execute();

    for (const tr of tripRows) {
      if (tr.driver_id) {
        tripCountMap.set(Number(tr.driver_id), Number(tr.cnt));
      }
    }
  }

  const now = new Date();
  const items: CompanyDriverItem[] = rows.map((r) => {
    const expiry = normalizeIsoDateOnly(r.license_expiry_date) ?? '';
    return {
      id: Number(r.id),
      branchId: Number(r.branch_id),
      branchCode: r.branch_code,
      branchName: r.branch_name,
      branchNameEn: r.branch_name_en ?? null,
      employeeId: r.employee_id ? Number(r.employee_id) : null,
      employeeCode: r.employee_code ?? null,
      employeeUserId: r.employee_user_id ? Number(r.employee_user_id) : null,
      driverCode: r.driver_code,
      fullName: r.full_name,
      phone: r.phone,
      licenseNumber: r.license_number,
      licenseClass: r.license_class,
      licenseExpiryDate: expiry,
      status: r.status,
      notes: r.notes ?? null,
      monthTripsCount: tripCountMap.get(Number(r.id)) ?? 0,
      compliance: evaluateComplianceAlert({ licenseExpiryDate: expiry, now }),
      createdAt: normalizeIsoDateTime(r.created_at) ?? new Date().toISOString(),
    };
  });

  return {
    items,
    meta: buildPaginationMeta(Number(countRow?.total ?? 0), pagination.page, pagination.limit),
  };
}

export async function getDriverDetail(
  auth: AuthContext,
  driverId: number,
): Promise<CompanyDriverItem> {
  const db = getDb();
  const row = await db
    .selectFrom('company_drivers as d')
    .innerJoin('branches as b', 'b.id', 'd.branch_id')
    .leftJoin('employees as e', 'e.id', 'd.employee_id')
    .select([
      'd.id',
      'd.branch_id',
      'b.code as branch_code',
      'b.name as branch_name',
      'b.name_en as branch_name_en',
      'd.employee_id',
      'e.employee_code',
      'e.user_id as employee_user_id',
      'd.driver_code',
      'd.full_name',
      'd.phone',
      'd.license_number',
      'd.license_class',
      'd.license_expiry_date',
      'd.status',
      'd.notes',
      'd.created_at',
    ])
    .where('d.id', '=', driverId)
    .where('d.deleted_at', 'is', null)
    .executeTakeFirst();

  if (!row) {
    throw new AppError('DRIVER_NOT_FOUND', 'Không tìm thấy hồ sơ tài xế.', 404);
  }
  assertBranchAccess(auth, Number(row.branch_id), 'Không tìm thấy hồ sơ tài xế.');

  const now = new Date();
  const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01 00:00:00`;
  const tripCountRow = await db
    .selectFrom('car_bookings')
    .select(sql<number>`COUNT(*)`.as('cnt'))
    .where('deleted_at', 'is', null)
    .where('driver_id', '=', driverId)
    .where('status', 'in', ['DISPATCHED', 'IN_PROGRESS', 'COMPLETED'])
    .where('start_time', '>=', monthStart)
    .executeTakeFirst();

  const expiry = normalizeIsoDateOnly(row.license_expiry_date) ?? '';

  return {
    id: Number(row.id),
    branchId: Number(row.branch_id),
    branchCode: row.branch_code,
    branchName: row.branch_name,
    branchNameEn: row.branch_name_en ?? null,
    employeeId: row.employee_id ? Number(row.employee_id) : null,
    employeeCode: row.employee_code ?? null,
    employeeUserId: row.employee_user_id ? Number(row.employee_user_id) : null,
    driverCode: row.driver_code,
    fullName: row.full_name,
    phone: row.phone,
    licenseNumber: row.license_number,
    licenseClass: row.license_class,
    licenseExpiryDate: expiry,
    status: row.status,
    notes: row.notes ?? null,
    monthTripsCount: Number(tripCountRow?.cnt ?? 0),
    compliance: evaluateComplianceAlert({ licenseExpiryDate: expiry, now }),
    createdAt: normalizeIsoDateTime(row.created_at) ?? new Date().toISOString(),
  };
}

export async function createDriver(
  auth: AuthContext,
  input: CreateDriverInput,
): Promise<CompanyDriverItem> {
  assertCarBranchAllowed(auth, input.branchId);
  const db = getDb();

  const dup = await db
    .selectFrom('company_drivers')
    .select(['id'])
    .where('driver_code', '=', input.driverCode)
    .executeTakeFirst();
  if (dup) {
    throw new AppError(
      'DUPLICATE_DRIVER_CODE',
      `Mã tài xế "${input.driverCode}" đã tồn tại trong hệ thống.`,
      409,
    );
  }

  if (input.employeeId) {
    const emp = await db
      .selectFrom('employees')
      .select(['id', 'branch_id'])
      .where('id', '=', input.employeeId)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    if (!emp) {
      throw new AppError('EMPLOYEE_NOT_FOUND', 'Không tìm thấy hồ sơ nhân viên liên kết.', 404);
    }
    if (Number(emp.branch_id) !== input.branchId) {
      throw new AppError('EMPLOYEE_BRANCH_MISMATCH', 'Nhân viên liên kết phải thuộc cùng chi nhánh với tài xế.', 400);
    }
  }

  const inserted = await db
    .insertInto('company_drivers')
    .values({
      branch_id: input.branchId,
      employee_id: input.employeeId ?? null,
      driver_code: input.driverCode,
      full_name: input.fullName,
      phone: input.phone,
      license_number: input.licenseNumber,
      license_class: input.licenseClass,
      license_expiry_date: input.licenseExpiryDate,
      status: input.status,
      notes: input.notes ?? null,
      created_by: auth.userId,
      updated_by: auth.userId,
    })
    .executeTakeFirstOrThrow();

  const detail = await getDriverDetail(auth, Number(inserted.insertId));
  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CAR_BOOKING_MODULE_CODE,
    action: 'DRIVER_CREATED',
    actionType: 'CREATE',
    entityType: COMPANY_DRIVER_ENTITY_TYPE,
    entityId: detail.id,
    entityCode: detail.driverCode,
    entityLabel: detail.fullName,
    newValues: buildDriverSnapshot(detail),
  });
  return detail;
}

export async function updateDriver(
  auth: AuthContext,
  driverId: number,
  input: UpdateDriverInput,
): Promise<CompanyDriverItem> {
  const before = await getDriverDetail(auth, driverId);
  const nextBranchId = input.branchId ?? before.branchId;
  assertCarBranchAllowed(auth, nextBranchId);

  const db = getDb();
  if (input.driverCode && input.driverCode !== before.driverCode) {
    const dup = await db
      .selectFrom('company_drivers')
      .select(['id'])
      .where('driver_code', '=', input.driverCode)
      .where('id', '!=', driverId)
      .executeTakeFirst();
    if (dup) {
      throw new AppError(
        'DUPLICATE_DRIVER_CODE',
        `Mã tài xế "${input.driverCode}" đã tồn tại.`,
        409,
      );
    }
  }

  if (input.employeeId) {
    const emp = await db
      .selectFrom('employees')
      .select(['id', 'branch_id'])
      .where('id', '=', input.employeeId)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    if (!emp) {
      throw new AppError('EMPLOYEE_NOT_FOUND', 'Không tìm thấy hồ sơ nhân viên liên kết.', 404);
    }
    if (Number(emp.branch_id) !== nextBranchId) {
      throw new AppError('EMPLOYEE_BRANCH_MISMATCH', 'Nhân viên liên kết phải thuộc cùng chi nhánh với tài xế.', 400);
    }
  }

  await db
    .updateTable('company_drivers')
    .set({
      branch_id: nextBranchId,
      employee_id: input.employeeId !== undefined ? input.employeeId : before.employeeId,
      driver_code: input.driverCode ?? before.driverCode,
      full_name: input.fullName ?? before.fullName,
      phone: input.phone ?? before.phone,
      license_number: input.licenseNumber ?? before.licenseNumber,
      license_class: input.licenseClass ?? before.licenseClass,
      license_expiry_date: input.licenseExpiryDate ?? before.licenseExpiryDate,
      status: input.status ?? before.status,
      notes: input.notes !== undefined ? input.notes : before.notes,
      updated_by: auth.userId,
    })
    .where('id', '=', driverId)
    .execute();

  const after = await getDriverDetail(auth, driverId);
  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CAR_BOOKING_MODULE_CODE,
    action: 'DRIVER_UPDATED',
    actionType: 'UPDATE',
    entityType: COMPANY_DRIVER_ENTITY_TYPE,
    entityId: after.id,
    entityCode: after.driverCode,
    entityLabel: after.fullName,
    oldValues: buildDriverSnapshot(before),
    newValues: buildDriverSnapshot(after),
  });
  return after;
}

export async function softDeleteDriver(auth: AuthContext, driverId: number): Promise<void> {
  const before = await getDriverDetail(auth, driverId);
  const db = getDb();

  const activeTrip = await db
    .selectFrom('car_bookings')
    .select(['id', 'booking_code'])
    .where('driver_id', '=', driverId)
    .where('deleted_at', 'is', null)
    .where('status', 'in', [...ACTIVE_LOCKED_BOOKING_STATUSES])
    .executeTakeFirst();

  if (activeTrip) {
    throw new AppError(
      'DRIVER_HAS_ACTIVE_TRIPS',
      `Không thể lưu trữ tài xế "${before.fullName}" vì đang được phân công chuyến ${activeTrip.booking_code}.`,
      409,
    );
  }

  await db
    .updateTable('company_drivers')
    .set({ deleted_at: new Date(), status: 'INACTIVE', updated_by: auth.userId })
    .where('id', '=', driverId)
    .execute();

  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CAR_BOOKING_MODULE_CODE,
    action: 'DRIVER_DELETED',
    actionType: 'DELETE',
    entityType: COMPANY_DRIVER_ENTITY_TYPE,
    entityId: before.id,
    entityCode: before.driverCode,
    entityLabel: before.fullName,
    oldValues: buildDriverSnapshot(before),
  });
}
