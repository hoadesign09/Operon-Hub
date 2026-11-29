import { sql } from 'kysely';
import {
  getDb,
  type FuelType,
  type VehicleMaintenanceLogType,
  type VehicleStatus,
  type VehicleType,
} from '@/config/database';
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
  parseJsonStringArray,
} from '@/modules/car-booking/car-booking-access.service';
import {
  ACTIVE_LOCKED_BOOKING_STATUSES,
  CAR_BOOKING_MODULE_CODE,
  COMPANY_VEHICLE_ENTITY_TYPE,
  VEHICLE_STATUSES,
  VEHICLE_TYPES,
} from '@/modules/car-booking/car-booking.constants';
import type {
  CreateMaintenanceLogInput,
  CreateVehicleInput,
  UpdateVehicleInput,
} from '@/modules/car-booking/car-booking.schema';
import { AppError } from '@/shared/api-response';

export interface CompanyVehicleItem {
  id: number;
  branchId: number;
  branchCode: string;
  branchName: string;
  branchNameEn: string | null;
  defaultDriverId: number | null;
  defaultDriverName: string | null;
  defaultDriverPhone: string | null;
  plateNumber: string;
  name: string;
  nameEn: string | null;
  brand: string;
  model: string;
  manufactureYear: number | null;
  color: string | null;
  vehicleType: VehicleType;
  seatCapacity: number;
  fuelType: FuelType;
  fuelRatePer100km: number | null;
  currentOdometerKm: number;
  registrationExpiryDate: string | null;
  insuranceExpiryDate: string | null;
  nextMaintenanceKm: number | null;
  nextMaintenanceDate: string | null;
  allowSelfDrive: boolean;
  features: string[];
  status: VehicleStatus;
  notes: string | null;
  upcomingTripsCount: number;
  compliance: ComplianceAlertDetail;
  createdAt: string;
}

export interface VehicleMaintenanceLogItem {
  id: number;
  vehicleId: number;
  logType: VehicleMaintenanceLogType;
  serviceDate: string;
  odometerKm: number | null;
  cost: number;
  vendorName: string | null;
  description: string;
  nextDueDate: string | null;
  nextDueKm: number | null;
  createdByName: string | null;
  createdAt: string;
}

export interface ListVehiclesQuery {
  page?: string | null;
  limit?: string | null;
  branchId?: string | null;
  status?: string | null;
  vehicleType?: string | null;
  search?: string | null;
  complianceAlertOnly?: string | null;
}

function buildVehicleSnapshot(v: CompanyVehicleItem): Record<string, unknown> {
  return {
    id: v.id,
    branchId: v.branchId,
    plateNumber: v.plateNumber,
    name: v.name,
    nameEn: v.nameEn,
    brand: v.brand,
    model: v.model,
    manufactureYear: v.manufactureYear,
    color: v.color,
    vehicleType: v.vehicleType,
    seatCapacity: v.seatCapacity,
    fuelType: v.fuelType,
    fuelRatePer100km: v.fuelRatePer100km,
    currentOdometerKm: v.currentOdometerKm,
    defaultDriverId: v.defaultDriverId,
    registrationExpiryDate: v.registrationExpiryDate,
    insuranceExpiryDate: v.insuranceExpiryDate,
    nextMaintenanceKm: v.nextMaintenanceKm,
    nextMaintenanceDate: v.nextMaintenanceDate,
    allowSelfDrive: v.allowSelfDrive,
    features: v.features,
    status: v.status,
    notes: v.notes,
  };
}

export async function listVehicles(
  auth: AuthContext,
  query: ListVehiclesQuery = {},
): Promise<{ items: CompanyVehicleItem[]; meta: PaginationMeta }> {
  const db = getDb();
  const pagination = parsePaginationParams(
    {
      page: query.page ?? undefined,
      limit: query.limit ?? '50',
      sortBy: 'plate_number',
      sortOrder: 'asc',
    },
    {
      allowedSortFields: ['plate_number', 'name', 'created_at', 'current_odometer_km'],
      defaultSortBy: 'plate_number',
      defaultSortOrder: 'asc',
      maxLimit: 200,
    },
  );

  let baseQuery = db
    .selectFrom('company_vehicles as v')
    .innerJoin('branches as b', 'b.id', 'v.branch_id')
    .leftJoin('company_drivers as d', 'd.id', 'v.default_driver_id')
    .where('v.deleted_at', 'is', null);

  if (!auth.isSuperAdmin && !auth.hasAllBranches) {
    if (auth.branchIds.length === 0) {
      return { items: [], meta: buildPaginationMeta(0, pagination.page, pagination.limit) };
    }
    baseQuery = baseQuery.where('v.branch_id', 'in', auth.branchIds);
  }

  if (query.branchId) {
    const branchId = Number(query.branchId);
    if (Number.isInteger(branchId) && branchId > 0) {
      assertCarBranchAllowed(auth, branchId);
      baseQuery = baseQuery.where('v.branch_id', '=', branchId);
    }
  }

  if (query.status) {
    if (!(VEHICLE_STATUSES as readonly string[]).includes(query.status)) {
      throw new AppError('INVALID_STATUS', 'Trạng thái lọc phương tiện không hợp lệ.', 400);
    }
    baseQuery = baseQuery.where('v.status', '=', query.status as VehicleStatus);
  }

  if (query.vehicleType) {
    if (!(VEHICLE_TYPES as readonly string[]).includes(query.vehicleType)) {
      throw new AppError('INVALID_VEHICLE_TYPE', 'Loại phương tiện lọc không hợp lệ.', 400);
    }
    baseQuery = baseQuery.where('v.vehicle_type', '=', query.vehicleType as VehicleType);
  }

  if (query.search && query.search.trim().length > 0) {
    const kw = `%${query.search.trim()}%`;
    baseQuery = baseQuery.where((eb) =>
      eb.or([
        eb('v.plate_number', 'like', kw),
        eb('v.name', 'like', kw),
        eb('v.name_en', 'like', kw),
        eb('v.brand', 'like', kw),
        eb('v.model', 'like', kw),
      ]),
    );
  }

  const filterComplianceOnly =
    query.complianceAlertOnly === 'true' || query.complianceAlertOnly === '1';

  let rowsQuery = baseQuery
    .select([
      'v.id',
      'v.branch_id',
      'b.code as branch_code',
      'b.name as branch_name',
      'b.name_en as branch_name_en',
      'v.default_driver_id',
      'd.full_name as default_driver_name',
      'd.phone as default_driver_phone',
      'v.plate_number',
      'v.name',
      'v.name_en',
      'v.brand',
      'v.model',
      'v.manufacture_year',
      'v.color',
      'v.vehicle_type',
      'v.seat_capacity',
      'v.fuel_type',
      'v.fuel_rate_per_100km',
      'v.current_odometer_km',
      'v.registration_expiry_date',
      'v.insurance_expiry_date',
      'v.next_maintenance_km',
      'v.next_maintenance_date',
      'v.allow_self_drive',
      'v.features_json',
      'v.status',
      'v.notes',
      'v.created_at',
    ])
    .orderBy('v.status', 'asc')
    .orderBy('v.plate_number', 'asc');

  if (!filterComplianceOnly) {
    rowsQuery = rowsQuery.limit(pagination.limit).offset(pagination.offset);
  }

  const [countRow, rows] = await Promise.all([
    baseQuery.select(sql<number>`COUNT(*)`.as('total')).executeTakeFirst(),
    rowsQuery.execute(),
  ]);

  const vehicleIds = rows.map((r) => Number(r.id));
  const upcomingMap = new Map<number, number>();

  if (vehicleIds.length > 0) {
    const counts = await db
      .selectFrom('car_bookings')
      .select(['vehicle_id', sql<number>`COUNT(*)`.as('cnt')])
      .where('deleted_at', 'is', null)
      .where('vehicle_id', 'in', vehicleIds)
      .where('status', 'in', [...ACTIVE_LOCKED_BOOKING_STATUSES])
      .groupBy('vehicle_id')
      .execute();

    for (const c of counts) {
      if (c.vehicle_id) {
        upcomingMap.set(Number(c.vehicle_id), Number(c.cnt));
      }
    }
  }

  const now = new Date();
  const items: CompanyVehicleItem[] = rows.map((r) => {
    const regDate = normalizeIsoDateOnly(r.registration_expiry_date);
    const insDate = normalizeIsoDateOnly(r.insurance_expiry_date);
    const nextMaintDate = normalizeIsoDateOnly(r.next_maintenance_date);
    const currentOdo = Number(r.current_odometer_km ?? 0);
    const nextMaintKm = r.next_maintenance_km !== null ? Number(r.next_maintenance_km) : null;

    return {
      id: Number(r.id),
      branchId: Number(r.branch_id),
      branchCode: r.branch_code,
      branchName: r.branch_name,
      branchNameEn: r.branch_name_en ?? null,
      defaultDriverId: r.default_driver_id ? Number(r.default_driver_id) : null,
      defaultDriverName: r.default_driver_name ?? null,
      defaultDriverPhone: r.default_driver_phone ?? null,
      plateNumber: r.plate_number,
      name: r.name,
      nameEn: r.name_en ?? null,
      brand: r.brand,
      model: r.model,
      manufactureYear: r.manufacture_year !== null ? Number(r.manufacture_year) : null,
      color: r.color ?? null,
      vehicleType: r.vehicle_type,
      seatCapacity: Number(r.seat_capacity),
      fuelType: r.fuel_type,
      fuelRatePer100km: r.fuel_rate_per_100km !== null ? Number(r.fuel_rate_per_100km) : null,
      currentOdometerKm: currentOdo,
      registrationExpiryDate: regDate,
      insuranceExpiryDate: insDate,
      nextMaintenanceKm: nextMaintKm,
      nextMaintenanceDate: nextMaintDate,
      allowSelfDrive: Number(r.allow_self_drive) === 1,
      features: parseJsonStringArray(r.features_json),
      status: r.status,
      notes: r.notes ?? null,
      upcomingTripsCount: upcomingMap.get(Number(r.id)) ?? 0,
      compliance: evaluateComplianceAlert({
        registrationExpiryDate: regDate,
        insuranceExpiryDate: insDate,
        nextMaintenanceDate: nextMaintDate,
        currentOdometerKm: currentOdo,
        nextMaintenanceKm: nextMaintKm,
        now,
      }),
      createdAt: normalizeIsoDateTime(r.created_at) ?? new Date().toISOString(),
    };
  });

  if (filterComplianceOnly) {
    const filtered = items.filter((item) => item.compliance.level !== 'OK');
    const sliced = filtered.slice(pagination.offset, pagination.offset + pagination.limit);
    return {
      items: sliced,
      meta: buildPaginationMeta(filtered.length, pagination.page, pagination.limit),
    };
  }

  return {
    items,
    meta: buildPaginationMeta(Number(countRow?.total ?? 0), pagination.page, pagination.limit),
  };
}

export async function getVehicleDetail(
  auth: AuthContext,
  vehicleId: number,
): Promise<CompanyVehicleItem> {
  const db = getDb();
  const row = await db
    .selectFrom('company_vehicles as v')
    .innerJoin('branches as b', 'b.id', 'v.branch_id')
    .leftJoin('company_drivers as d', 'd.id', 'v.default_driver_id')
    .select([
      'v.id',
      'v.branch_id',
      'b.code as branch_code',
      'b.name as branch_name',
      'b.name_en as branch_name_en',
      'v.default_driver_id',
      'd.full_name as default_driver_name',
      'd.phone as default_driver_phone',
      'v.plate_number',
      'v.name',
      'v.name_en',
      'v.brand',
      'v.model',
      'v.manufacture_year',
      'v.color',
      'v.vehicle_type',
      'v.seat_capacity',
      'v.fuel_type',
      'v.fuel_rate_per_100km',
      'v.current_odometer_km',
      'v.registration_expiry_date',
      'v.insurance_expiry_date',
      'v.next_maintenance_km',
      'v.next_maintenance_date',
      'v.allow_self_drive',
      'v.features_json',
      'v.status',
      'v.notes',
      'v.created_at',
    ])
    .where('v.id', '=', vehicleId)
    .where('v.deleted_at', 'is', null)
    .executeTakeFirst();

  if (!row) {
    throw new AppError('VEHICLE_NOT_FOUND', 'Không tìm thấy phương tiện yêu cầu.', 404);
  }

  assertBranchAccess(auth, Number(row.branch_id), 'Không tìm thấy phương tiện yêu cầu.');

  const upcomingCountRow = await db
    .selectFrom('car_bookings')
    .select(sql<number>`COUNT(*)`.as('cnt'))
    .where('deleted_at', 'is', null)
    .where('vehicle_id', '=', vehicleId)
    .where('status', 'in', [...ACTIVE_LOCKED_BOOKING_STATUSES])
    .executeTakeFirst();

  const regDate = normalizeIsoDateOnly(row.registration_expiry_date);
  const insDate = normalizeIsoDateOnly(row.insurance_expiry_date);
  const nextMaintDate = normalizeIsoDateOnly(row.next_maintenance_date);
  const currentOdo = Number(row.current_odometer_km ?? 0);
  const nextMaintKm = row.next_maintenance_km !== null ? Number(row.next_maintenance_km) : null;

  return {
    id: Number(row.id),
    branchId: Number(row.branch_id),
    branchCode: row.branch_code,
    branchName: row.branch_name,
    branchNameEn: row.branch_name_en ?? null,
    defaultDriverId: row.default_driver_id ? Number(row.default_driver_id) : null,
    defaultDriverName: row.default_driver_name ?? null,
    defaultDriverPhone: row.default_driver_phone ?? null,
    plateNumber: row.plate_number,
    name: row.name,
    nameEn: row.name_en ?? null,
    brand: row.brand,
    model: row.model,
    manufactureYear: row.manufacture_year !== null ? Number(row.manufacture_year) : null,
    color: row.color ?? null,
    vehicleType: row.vehicle_type,
    seatCapacity: Number(row.seat_capacity),
    fuelType: row.fuel_type,
    fuelRatePer100km: row.fuel_rate_per_100km !== null ? Number(row.fuel_rate_per_100km) : null,
    currentOdometerKm: currentOdo,
    registrationExpiryDate: regDate,
    insuranceExpiryDate: insDate,
    nextMaintenanceKm: nextMaintKm,
    nextMaintenanceDate: nextMaintDate,
    allowSelfDrive: Number(row.allow_self_drive) === 1,
    features: parseJsonStringArray(row.features_json),
    status: row.status,
    notes: row.notes ?? null,
    upcomingTripsCount: Number(upcomingCountRow?.cnt ?? 0),
    compliance: evaluateComplianceAlert({
      registrationExpiryDate: regDate,
      insuranceExpiryDate: insDate,
      nextMaintenanceDate: nextMaintDate,
      currentOdometerKm: currentOdo,
      nextMaintenanceKm: nextMaintKm,
    }),
    createdAt: normalizeIsoDateTime(row.created_at) ?? new Date().toISOString(),
  };
}

export interface VehicleFullDetail extends CompanyVehicleItem {
  recentTrips: Array<{
    id: number;
    bookingCode: string;
    purpose: string;
    destination: string;
    startTime: string;
    endTime: string;
    status: string;
    requesterName: string;
    actualDistanceKm: number | null;
  }>;
  maintenanceLogs: VehicleMaintenanceLogItem[];
}

export async function getVehicleFullDetail(
  auth: AuthContext,
  vehicleId: number,
): Promise<VehicleFullDetail> {
  const vehicle = await getVehicleDetail(auth, vehicleId);
  const db = getDb();

  const [tripRows, maintenanceLogs] = await Promise.all([
    db
      .selectFrom('car_bookings as cb')
      .innerJoin('users as u', 'u.id', 'cb.requester_user_id')
      .select([
        'cb.id',
        'cb.booking_code',
        'cb.purpose',
        'cb.destination',
        'cb.start_time',
        'cb.end_time',
        'cb.status',
        'u.full_name as requester_name',
        'cb.actual_distance_km',
      ])
      .where('cb.vehicle_id', '=', vehicleId)
      .where('cb.deleted_at', 'is', null)
      .orderBy('cb.start_time', 'desc')
      .limit(5)
      .execute(),
    listVehicleMaintenanceLogs(auth, vehicleId),
  ]);

  return {
    ...vehicle,
    recentTrips: tripRows.map((t) => ({
      id: Number(t.id),
      bookingCode: t.booking_code,
      purpose: t.purpose,
      destination: t.destination,
      startTime: normalizeIsoDateTime(t.start_time) ?? '',
      endTime: normalizeIsoDateTime(t.end_time) ?? '',
      status: t.status,
      requesterName: t.requester_name,
      actualDistanceKm: t.actual_distance_km !== null ? Number(t.actual_distance_km) : null,
    })),
    maintenanceLogs: maintenanceLogs.slice(0, 20),
  };
}

export async function createVehicle(
  auth: AuthContext,
  input: CreateVehicleInput,
): Promise<CompanyVehicleItem> {
  assertCarBranchAllowed(auth, input.branchId);
  const db = getDb();

  const existing = await db
    .selectFrom('company_vehicles')
    .select(['id'])
    .where('plate_number', '=', input.plateNumber)
    .executeTakeFirst();
  if (existing) {
    throw new AppError(
      'DUPLICATE_PLATE_NUMBER',
      `Biển số xe "${input.plateNumber}" đã tồn tại trong hệ thống.`,
      409,
    );
  }

  if (input.defaultDriverId) {
    const drv = await db
      .selectFrom('company_drivers')
      .select(['id', 'branch_id'])
      .where('id', '=', input.defaultDriverId)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    if (!drv) {
      throw new AppError('DRIVER_NOT_FOUND', 'Không tìm thấy tài xế mặc định được chọn.', 404);
    }
    if (Number(drv.branch_id) !== input.branchId) {
      throw new AppError('DRIVER_BRANCH_MISMATCH', 'Tài xế mặc định phải thuộc cùng chi nhánh với xe.', 400);
    }
  }

  const inserted = await db
    .insertInto('company_vehicles')
    .values({
      branch_id: input.branchId,
      default_driver_id: input.defaultDriverId ?? null,
      plate_number: input.plateNumber,
      name: input.name,
      name_en: input.nameEn ?? null,
      brand: input.brand,
      model: input.model,
      manufacture_year: input.manufactureYear ?? null,
      color: input.color ?? null,
      vehicle_type: input.vehicleType,
      seat_capacity: input.seatCapacity,
      fuel_type: input.fuelType,
      fuel_rate_per_100km: input.fuelRatePer100km ?? null,
      current_odometer_km: input.currentOdometerKm,
      registration_expiry_date: input.registrationExpiryDate ?? null,
      insurance_expiry_date: input.insuranceExpiryDate ?? null,
      next_maintenance_km: input.nextMaintenanceKm ?? null,
      next_maintenance_date: input.nextMaintenanceDate ?? null,
      allow_self_drive: input.allowSelfDrive ? 1 : 0,
      features_json: JSON.stringify(input.features ?? []),
      status: input.status,
      notes: input.notes ?? null,
      created_by: auth.userId,
      updated_by: auth.userId,
    })
    .executeTakeFirstOrThrow();

  const detail = await getVehicleDetail(auth, Number(inserted.insertId));
  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CAR_BOOKING_MODULE_CODE,
    action: 'VEHICLE_CREATED',
    actionType: 'CREATE',
    entityType: COMPANY_VEHICLE_ENTITY_TYPE,
    entityId: detail.id,
    entityCode: detail.plateNumber,
    entityLabel: detail.name,
    newValues: buildVehicleSnapshot(detail),
  });
  return detail;
}

export async function updateVehicle(
  auth: AuthContext,
  vehicleId: number,
  input: UpdateVehicleInput,
): Promise<CompanyVehicleItem> {
  const before = await getVehicleDetail(auth, vehicleId);
  const nextBranchId = input.branchId ?? before.branchId;
  assertCarBranchAllowed(auth, nextBranchId);

  const db = getDb();
  if (input.plateNumber && input.plateNumber !== before.plateNumber) {
    const dup = await db
      .selectFrom('company_vehicles')
      .select(['id'])
      .where('plate_number', '=', input.plateNumber)
      .where('id', '!=', vehicleId)
      .executeTakeFirst();
    if (dup) {
      throw new AppError(
        'DUPLICATE_PLATE_NUMBER',
        `Biển số xe "${input.plateNumber}" đã được sử dụng cho phương tiện khác.`,
        409,
      );
    }
  }

  if (input.defaultDriverId) {
    const drv = await db
      .selectFrom('company_drivers')
      .select(['id', 'branch_id'])
      .where('id', '=', input.defaultDriverId)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    if (!drv) {
      throw new AppError('DRIVER_NOT_FOUND', 'Không tìm thấy tài xế mặc định được chọn.', 404);
    }
    if (Number(drv.branch_id) !== nextBranchId) {
      throw new AppError('DRIVER_BRANCH_MISMATCH', 'Tài xế mặc định phải thuộc cùng chi nhánh với xe.', 400);
    }
  }

  await db
    .updateTable('company_vehicles')
    .set({
      branch_id: nextBranchId,
      default_driver_id:
        input.defaultDriverId !== undefined ? input.defaultDriverId : before.defaultDriverId,
      plate_number: input.plateNumber ?? before.plateNumber,
      name: input.name ?? before.name,
      name_en: input.nameEn !== undefined ? input.nameEn : before.nameEn,
      brand: input.brand ?? before.brand,
      model: input.model ?? before.model,
      manufacture_year:
        input.manufactureYear !== undefined ? input.manufactureYear : before.manufactureYear,
      color: input.color !== undefined ? input.color : before.color,
      vehicle_type: input.vehicleType ?? before.vehicleType,
      seat_capacity: input.seatCapacity ?? before.seatCapacity,
      fuel_type: input.fuelType ?? before.fuelType,
      fuel_rate_per_100km:
        input.fuelRatePer100km !== undefined ? input.fuelRatePer100km : before.fuelRatePer100km,
      current_odometer_km:
        input.currentOdometerKm !== undefined ? input.currentOdometerKm : before.currentOdometerKm,
      registration_expiry_date:
        input.registrationExpiryDate !== undefined
          ? input.registrationExpiryDate
          : before.registrationExpiryDate,
      insurance_expiry_date:
        input.insuranceExpiryDate !== undefined
          ? input.insuranceExpiryDate
          : before.insuranceExpiryDate,
      next_maintenance_km:
        input.nextMaintenanceKm !== undefined ? input.nextMaintenanceKm : before.nextMaintenanceKm,
      next_maintenance_date:
        input.nextMaintenanceDate !== undefined
          ? input.nextMaintenanceDate
          : before.nextMaintenanceDate,
      allow_self_drive:
        input.allowSelfDrive !== undefined
          ? input.allowSelfDrive
            ? 1
            : 0
          : before.allowSelfDrive
            ? 1
            : 0,
      features_json:
        input.features !== undefined
          ? JSON.stringify(input.features)
          : JSON.stringify(before.features),
      status: input.status ?? before.status,
      notes: input.notes !== undefined ? input.notes : before.notes,
      updated_by: auth.userId,
    })
    .where('id', '=', vehicleId)
    .execute();

  const after = await getVehicleDetail(auth, vehicleId);
  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CAR_BOOKING_MODULE_CODE,
    action: 'VEHICLE_UPDATED',
    actionType: 'UPDATE',
    entityType: COMPANY_VEHICLE_ENTITY_TYPE,
    entityId: after.id,
    entityCode: after.plateNumber,
    entityLabel: after.name,
    oldValues: buildVehicleSnapshot(before),
    newValues: buildVehicleSnapshot(after),
  });
  return after;
}

export async function softDeleteVehicle(auth: AuthContext, vehicleId: number): Promise<void> {
  const before = await getVehicleDetail(auth, vehicleId);
  const db = getDb();

  const activeTrip = await db
    .selectFrom('car_bookings')
    .select(['id', 'booking_code'])
    .where('vehicle_id', '=', vehicleId)
    .where('deleted_at', 'is', null)
    .where('status', 'in', [...ACTIVE_LOCKED_BOOKING_STATUSES])
    .executeTakeFirst();

  if (activeTrip) {
    throw new AppError(
      'VEHICLE_HAS_ACTIVE_TRIPS',
      `Không thể lưu trữ xe "${before.plateNumber}" vì đang được điều phối cho chuyến ${activeTrip.booking_code}.`,
      409,
    );
  }

  await db
    .updateTable('company_vehicles')
    .set({ deleted_at: new Date(), status: 'INACTIVE', updated_by: auth.userId })
    .where('id', '=', vehicleId)
    .execute();

  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CAR_BOOKING_MODULE_CODE,
    action: 'VEHICLE_DELETED',
    actionType: 'DELETE',
    entityType: COMPANY_VEHICLE_ENTITY_TYPE,
    entityId: before.id,
    entityCode: before.plateNumber,
    entityLabel: before.name,
    oldValues: buildVehicleSnapshot(before),
  });
}

export async function listVehicleMaintenanceLogs(
  auth: AuthContext,
  vehicleId: number,
): Promise<VehicleMaintenanceLogItem[]> {
  await getVehicleDetail(auth, vehicleId);
  const db = getDb();

  const rows = await db
    .selectFrom('vehicle_maintenance_logs as m')
    .leftJoin('users as u', 'u.id', 'm.created_by')
    .select([
      'm.id',
      'm.vehicle_id',
      'm.log_type',
      'm.service_date',
      'm.odometer_km',
      'm.cost',
      'm.vendor_name',
      'm.description',
      'm.next_due_date',
      'm.next_due_km',
      'u.full_name as created_by_name',
      'm.created_at',
    ])
    .where('m.vehicle_id', '=', vehicleId)
    .where('m.deleted_at', 'is', null)
    .orderBy('m.service_date', 'desc')
    .orderBy('m.id', 'desc')
    .limit(100)
    .execute();

  return rows.map((r) => ({
    id: Number(r.id),
    vehicleId: Number(r.vehicle_id),
    logType: r.log_type,
    serviceDate: normalizeIsoDateOnly(r.service_date) ?? '',
    odometerKm: r.odometer_km !== null ? Number(r.odometer_km) : null,
    cost: Number(r.cost ?? 0),
    vendorName: r.vendor_name ?? null,
    description: r.description,
    nextDueDate: normalizeIsoDateOnly(r.next_due_date),
    nextDueKm: r.next_due_km !== null ? Number(r.next_due_km) : null,
    createdByName: r.created_by_name ?? null,
    createdAt: normalizeIsoDateTime(r.created_at) ?? new Date().toISOString(),
  }));
}

export async function createVehicleMaintenanceLog(
  auth: AuthContext,
  vehicleId: number,
  input: CreateMaintenanceLogInput,
): Promise<VehicleMaintenanceLogItem> {
  const vehicle = await getVehicleDetail(auth, vehicleId);
  const db = getDb();

  const insertedId = await db.transaction().execute(async (trx) => {
    const inserted = await trx
      .insertInto('vehicle_maintenance_logs')
      .values({
        vehicle_id: vehicleId,
        log_type: input.logType,
        service_date: input.serviceDate,
        odometer_km: input.odometerKm ?? null,
        cost: input.cost,
        vendor_name: input.vendorName ?? null,
        description: input.description,
        next_due_date: input.nextDueDate ?? null,
        next_due_km: input.nextDueKm ?? null,
        created_by: auth.userId,
      })
      .executeTakeFirstOrThrow();

    const vehiclePatch: Record<string, unknown> = { updated_by: auth.userId };
    if (
      typeof input.odometerKm === 'number' &&
      input.odometerKm > vehicle.currentOdometerKm
    ) {
      vehiclePatch.current_odometer_km = input.odometerKm;
    }
    if (input.logType === 'INSPECTION' && input.nextDueDate) {
      vehiclePatch.registration_expiry_date = input.nextDueDate;
    }
    if (input.logType === 'INSURANCE' && input.nextDueDate) {
      vehiclePatch.insurance_expiry_date = input.nextDueDate;
    }
    if (input.logType === 'MAINTENANCE') {
      if (input.nextDueDate) {
        vehiclePatch.next_maintenance_date = input.nextDueDate;
      }
      if (typeof input.nextDueKm === 'number' && input.nextDueKm > 0) {
        vehiclePatch.next_maintenance_km = input.nextDueKm;
      }
    }

    await trx
      .updateTable('company_vehicles')
      .set(vehiclePatch)
      .where('id', '=', vehicleId)
      .execute();

    return Number(inserted.insertId);
  });

  const [updatedVehicle, logs] = await Promise.all([
    getVehicleDetail(auth, vehicleId),
    listVehicleMaintenanceLogs(auth, vehicleId),
  ]);
  const created = logs.find((item) => item.id === insertedId) ?? logs[0];

  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CAR_BOOKING_MODULE_CODE,
    action: 'VEHICLE_MAINTENANCE_LOGGED',
    actionType: 'UPDATE',
    entityType: COMPANY_VEHICLE_ENTITY_TYPE,
    entityId: updatedVehicle.id,
    entityCode: updatedVehicle.plateNumber,
    entityLabel: updatedVehicle.name,
    oldValues: buildVehicleSnapshot(vehicle),
    newValues: buildVehicleSnapshot(updatedVehicle),
    changeReason: `[${created.logType}] ${input.description}`,
  });

  return created;
}
