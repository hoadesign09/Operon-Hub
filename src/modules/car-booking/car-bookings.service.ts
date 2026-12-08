import { sql, type Transaction } from 'kysely';
import {
  getDb,
  type CarBookingPriority,
  type CarBookingStatus,
  type CarDriveMode,
  type CarTripScope,
  type CarTripType,
  type DatabaseSchema,
  type VehicleType,
} from '@/config/database';
import {
  canTransitionCarBookingStatus,
  computeTripSettlement,
  evaluateComplianceAlert,
  formatCarBookingCode,
  hasScheduleConflict,
  validateCarBookingTimeWindow,
} from '@/lib/portable/car-booking-calculator';
import { formatDateTimeVN } from '@/lib/portable/date-utils';
import {
  getCalendarYearBounds,
  parseOptionalYearParam,
} from '@/lib/portable/fiscal-year-utils';
import { nextDocumentSequence } from '@/modules/fiscal-years/document-sequences.service';
import {
  buildPaginationMeta,
  parsePaginationParams,
  type PaginationMeta,
} from '@/lib/portable/pagination';
import { retryAsync } from '@/lib/portable/retry';
import {
  createApprovalRequest,
  getApprovalDetailWithHistory,
  type ApprovalHistoryView,
  type ApprovalRequestItem,
} from '@/modules/approvals/approvals.service';
import '@/modules/approvals/register-module-hooks';
import { recordAuditLog } from '@/modules/audit/audit.service';
import { hasRequiredPermission, type AuthContext } from '@/modules/auth/auth.service';
import { assertBranchAccess } from '@/modules/auth/branch-scope';
import {
  assertCarBranchAllowed,
  canManageOrDispatchFleet,
  canViewCarBookingRecord,
  formatMysqlDateTime,
  isMysqlDeadlockError,
  normalizeIsoDateOnly,
  normalizeIsoDateTime,
  parseJsonStringArray,
  resolveRequesterEmployeeContext,
  type CarBookingDbExecutor,
} from '@/modules/car-booking/car-booking-access.service';
import {
  ACTIVE_LOCKED_BOOKING_STATUSES,
  CAR_BOOKING_BUFFER_MINUTES,
  CAR_BOOKING_DEFAULT_REQUEST_TYPE,
  CAR_BOOKING_ENTITY_TYPE,
  CAR_BOOKING_MODULE_CODE,
  CAR_BOOKING_STATUSES,
  CAR_TRIP_SCOPES,
  SOFT_PENDING_BOOKING_STATUSES,
} from '@/modules/car-booking/car-booking.constants';
import type {
  CancelCarBookingInput,
  CompleteTripInput,
  CreateCarBookingInput,
  DispatchCarBookingInput,
  RateCarBookingInput,
  StartTripInput,
  UpdateCarBookingInput,
} from '@/modules/car-booking/car-booking.schema';
import { createNotification } from '@/modules/notifications/notifications.service';
import { AppError } from '@/shared/api-response';

export interface CarBookingListItem {
  id: number;
  bookingCode: string;
  branchId: number;
  branchCode: string;
  branchName: string;
  branchNameEn: string | null;
  departmentId: number | null;
  departmentName: string | null;
  departmentNameEn: string | null;
  requesterUserId: number;
  requesterName: string;
  requesterEmail: string | null;
  vehicleId: number | null;
  vehiclePlateNumber: string | null;
  vehicleName: string | null;
  vehicleNameEn: string | null;
  vehicleType: VehicleType | null;
  vehicleSeatCapacity: number | null;
  vehicleCurrentOdometerKm: number | null;
  driverId: number | null;
  driverCode: string | null;
  driverName: string | null;
  driverPhone: string | null;
  requestedVehicleType: VehicleType | null;
  driveMode: CarDriveMode;
  tripScope: CarTripScope;
  tripType: CarTripType;
  priority: CarBookingPriority;
  purpose: string;
  pickupLocation: string;
  destination: string;
  waypoints: string[];
  startTime: string;
  endTime: string;
  passengerCount: number;
  passengersSummary: string | null;
  estimatedDistanceKm: number | null;
  businessTripRequestId: number | null;
  projectId: number | null;
  status: CarBookingStatus;
  approvalRequestId: number | null;
  dispatchedByName: string | null;
  dispatchedAt: string | null;
  dispatchNote: string | null;
  actualStartTime: string | null;
  actualEndTime: string | null;
  startOdometerKm: number | null;
  endOdometerKm: number | null;
  actualDistanceKm: number | null;
  fuelCost: number;
  tollCost: number;
  parkingCost: number;
  otherCost: number;
  totalCost: number;
  tripNotes: string | null;
  notes: string | null;
  rejectionReason: string | null;
  cancelReason: string | null;
  cancelledByName: string | null;
  cancelledAt: string | null;
  serviceRating: number | null;
  serviceFeedback: string | null;
  canEdit: boolean;
  canSubmit: boolean;
  canDelete: boolean;
  canDispatch: boolean;
  canStart: boolean;
  canComplete: boolean;
  canCancel: boolean;
  canRate: boolean;
  createdAt: string;
}

export interface CarBookingActivityView {
  id: number;
  actorUserId: number | null;
  actorName: string | null;
  actionType: string;
  detail: Record<string, unknown> | null;
  createdAt: string;
}

export interface CarBookingDetailResult {
  booking: CarBookingListItem;
  activities: CarBookingActivityView[];
  approvalDetail: {
    request: ApprovalRequestItem;
    histories: ApprovalHistoryView[];
    canApproveOrReject: boolean;
  } | null;
}

export interface AvailabilityVehicleItem {
  id: number;
  plateNumber: string;
  name: string;
  nameEn: string | null;
  vehicleType: VehicleType;
  seatCapacity: number;
  allowSelfDrive: boolean;
  defaultDriverId: number | null;
  defaultDriverName: string | null;
  currentOdometerKm: number;
  isAvailable: boolean;
  unavailableReason: string | null;
  unavailableReasonEn: string | null;
  conflictBookingCode: string | null;
  softPendingCount: number;
}

export interface AvailabilityDriverItem {
  id: number;
  driverCode: string;
  fullName: string;
  phone: string;
  licenseClass: string;
  licenseExpiryDate: string;
  isAvailable: boolean;
  unavailableReason: string | null;
  unavailableReasonEn: string | null;
  conflictBookingCode: string | null;
}

export interface FleetAvailabilityResult {
  vehicles: AvailabilityVehicleItem[];
  drivers: AvailabilityDriverItem[];
  bufferMinutes: number;
}

export interface ListCarBookingsQuery {
  page?: string | null;
  limit?: string | null;
  branchId?: string | null;
  status?: string | null;
  tripScope?: string | null;
  vehicleId?: string | null;
  driverId?: string | null;
  fromDate?: string | null;
  toDate?: string | null;
  year?: string | null;
  search?: string | null;
  mineOnly?: string | null;
  pendingDispatchOnly?: string | null;
  calendar?: string | null;
}

function mapTimeWindowError(code: string | undefined): AppError {
  switch (code) {
    case 'END_BEFORE_START':
      return new AppError('INVALID_TIME_RANGE', 'Thời gian dự kiến về phải sau thời gian khởi hành.', 400);
    case 'PAST_START_TIME':
      return new AppError('PAST_BOOKING_TIME', 'Không thể đặt xe cho thời điểm trong quá khứ.', 400);
    case 'DURATION_TOO_SHORT':
      return new AppError('BOOKING_TOO_SHORT', 'Thời lượng đặt xe tối thiểu là 30 phút.', 400);
    case 'DURATION_TOO_LONG':
      return new AppError('BOOKING_TOO_LONG', 'Thời lượng đặt xe tối đa là 30 ngày.', 400);
    default:
      return new AppError('INVALID_DATETIME', 'Thời gian khởi hành hoặc kết thúc không hợp lệ.', 400);
  }
}

function buildBookingSnapshot(b: CarBookingListItem): Record<string, unknown> {
  return {
    id: b.id,
    bookingCode: b.bookingCode,
    branchId: b.branchId,
    requesterUserId: b.requesterUserId,
    vehicleId: b.vehicleId,
    vehiclePlateNumber: b.vehiclePlateNumber,
    driverId: b.driverId,
    driverName: b.driverName,
    requestedVehicleType: b.requestedVehicleType,
    driveMode: b.driveMode,
    tripScope: b.tripScope,
    tripType: b.tripType,
    priority: b.priority,
    purpose: b.purpose,
    pickupLocation: b.pickupLocation,
    destination: b.destination,
    waypoints: b.waypoints,
    startTime: b.startTime,
    endTime: b.endTime,
    passengerCount: b.passengerCount,
    passengersSummary: b.passengersSummary,
    estimatedDistanceKm: b.estimatedDistanceKm,
    status: b.status,
    dispatchNote: b.dispatchNote,
    actualStartTime: b.actualStartTime,
    actualEndTime: b.actualEndTime,
    startOdometerKm: b.startOdometerKm,
    endOdometerKm: b.endOdometerKm,
    actualDistanceKm: b.actualDistanceKm,
    fuelCost: b.fuelCost,
    tollCost: b.tollCost,
    parkingCost: b.parkingCost,
    otherCost: b.otherCost,
    totalCost: b.totalCost,
    rejectionReason: b.rejectionReason,
    cancelReason: b.cancelReason,
    serviceRating: b.serviceRating,
    serviceFeedback: b.serviceFeedback,
  };
}

function computeBookingActionFlags(
  auth: AuthContext,
  row: { requesterUserId: number; status: CarBookingStatus; serviceRating: number | null },
) {
  const isOwner = row.requesterUserId === auth.userId;
  const isDispatcher = auth.isSuperAdmin || hasRequiredPermission(auth, 'car_booking.dispatch');
  const isManager = auth.isSuperAdmin || hasRequiredPermission(auth, 'car_booking.manage');
  const canCreate = auth.isSuperAdmin || hasRequiredPermission(auth, 'car_booking.create');

  return {
    canEdit:
      (row.status === 'DRAFT' && (isOwner || isManager) && (canCreate || isManager)) ||
      (['APPROVED', 'DISPATCHED'].includes(row.status) && isDispatcher),
    canSubmit: row.status === 'DRAFT' && (isOwner || isManager) && (canCreate || isManager),
    canDelete: row.status === 'DRAFT' && (isOwner || isManager),
    canDispatch: ['APPROVED', 'DISPATCHED'].includes(row.status) && isDispatcher,
    canStart: row.status === 'DISPATCHED' && isDispatcher,
    canComplete: row.status === 'IN_PROGRESS' && isDispatcher,
    canCancel:
      ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'DISPATCHED'].includes(row.status) &&
      ((isOwner && canCreate) || isDispatcher || isManager),
    canRate: row.status === 'COMPLETED' && isOwner && row.serviceRating === null,
  };
}

async function generateNextBookingCode(
  trx: Transaction<DatabaseSchema>,
  now: Date = new Date(),
): Promise<string> {
  const ym = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const prefix = `CAR-${ym}-`;
  const latest = await trx
    .selectFrom('car_bookings')
    .select(['booking_code'])
    .where('booking_code', 'like', `${prefix}%`)
    .orderBy('id', 'desc')
    .limit(1)
    .executeTakeFirst();

  let floorSeq = 0;
  if (latest?.booking_code) {
    const suffix = latest.booking_code.slice(prefix.length);
    const parsed = Number.parseInt(suffix, 10);
    if (Number.isInteger(parsed) && parsed > 0) {
      floorSeq = parsed;
    }
  }
  const seq = await nextDocumentSequence(trx, {
    docType: 'CAR_BOOKING',
    periodKey: ym,
    floorSeq,
  });
  return formatCarBookingCode(ym, seq);
}

async function appendBookingActivity(
  executor: CarBookingDbExecutor,
  bookingId: number,
  actorUserId: number | null,
  actionType: string,
  detail?: Record<string, unknown> | null,
): Promise<void> {
  await executor
    .insertInto('car_booking_activities')
    .values({
      booking_id: bookingId,
      actor_user_id: actorUserId,
      action_type: actionType,
      detail_json: detail ? JSON.stringify(detail) : null,
    })
    .execute();
}

async function lockAndValidateResourceSchedule(
  trx: Transaction<DatabaseSchema>,
  params: {
    branchId: number;
    vehicleId: number;
    driverId: number | null;
    driveMode: CarDriveMode;
    passengerCount: number;
    startTimeSql: string;
    endTimeSql: string;
    excludeBookingId?: number;
  },
): Promise<{
  vehiclePlate: string;
  vehicleName: string;
  vehicleOdometer: number;
  resolvedDriverId: number | null;
  driverName: string | null;
  driverUserId: number | null;
}> {
  // Fixed lock order: company_vehicles -> company_drivers -> car_bookings (locking current read)
  // Prevents both InnoDB deadlocks AND REPEATABLE READ stale-snapshot double-booking.
  const vehicle = await trx
    .selectFrom('company_vehicles')
    .select([
      'id',
      'branch_id',
      'default_driver_id',
      'plate_number',
      'name',
      'seat_capacity',
      'allow_self_drive',
      'current_odometer_km',
      'status',
    ])
    .where('id', '=', params.vehicleId)
    .where('deleted_at', 'is', null)
    .forUpdate()
    .executeTakeFirst();

  if (!vehicle) {
    throw new AppError('VEHICLE_NOT_FOUND', 'Không tìm thấy phương tiện được chọn.', 404);
  }
  if (Number(vehicle.branch_id) !== params.branchId) {
    throw new AppError('VEHICLE_BRANCH_MISMATCH', 'Phương tiện không thuộc chi nhánh của phiếu đặt xe.', 400);
  }
  if (vehicle.status !== 'AVAILABLE') {
    throw new AppError(
      'VEHICLE_UNAVAILABLE',
      `Xe ${vehicle.plate_number} hiện không ở trạng thái sẵn sàng (${vehicle.status}).`,
      409,
    );
  }
  if (params.passengerCount > Number(vehicle.seat_capacity)) {
    throw new AppError(
      'VEHICLE_CAPACITY_EXCEEDED',
      `Xe ${vehicle.plate_number} chỉ chở tối đa ${vehicle.seat_capacity} hành khách (yêu cầu ${params.passengerCount}).`,
      400,
    );
  }
  if (params.driveMode === 'SELF_DRIVE' && Number(vehicle.allow_self_drive) !== 1) {
    throw new AppError(
      'SELF_DRIVE_NOT_ALLOWED',
      `Xe ${vehicle.plate_number} không cho phép chế độ tự lái.`,
      400,
    );
  }

  const resolvedDriverId =
    params.driveMode === 'SELF_DRIVE'
      ? null
      : (params.driverId ?? (vehicle.default_driver_id ? Number(vehicle.default_driver_id) : null));

  let driverName: string | null = null;
  let driverUserId: number | null = null;

  if (params.driveMode === 'WITH_DRIVER') {
    if (!resolvedDriverId) {
      throw new AppError('DRIVER_REQUIRED', 'Chuyến đi có tài xế bắt buộc chọn tài xế phụ trách.', 400);
    }
    const driver = await trx
      .selectFrom('company_drivers as d')
      .leftJoin('employees as e', 'e.id', 'd.employee_id')
      .select([
        'd.id',
        'd.branch_id',
        'd.full_name',
        'd.status',
        'd.license_expiry_date',
        'e.user_id as employee_user_id',
      ])
      .where('d.id', '=', resolvedDriverId)
      .where('d.deleted_at', 'is', null)
      .forUpdate()
      .executeTakeFirst();

    if (!driver) {
      throw new AppError('DRIVER_NOT_FOUND', 'Không tìm thấy tài xế được chọn.', 404);
    }
    if (Number(driver.branch_id) !== params.branchId) {
      throw new AppError('DRIVER_BRANCH_MISMATCH', 'Tài xế không thuộc chi nhánh của phiếu đặt xe.', 400);
    }
    if (driver.status !== 'AVAILABLE') {
      throw new AppError(
        'DRIVER_UNAVAILABLE',
        `Tài xế ${driver.full_name} hiện không ở trạng thái sẵn sàng.`,
        409,
      );
    }
    const licenseAlert = evaluateComplianceAlert({
      licenseExpiryDate: normalizeIsoDateOnly(driver.license_expiry_date),
    });
    if (licenseAlert.reasons.includes('LICENSE_EXPIRED')) {
      throw new AppError(
        'DRIVER_LICENSE_EXPIRED',
        `Giấy phép lái xe của tài xế ${driver.full_name} đã hết hạn. Vui lòng chọn tài xế khác.`,
        400,
      );
    }
    driverName = driver.full_name;
    driverUserId = driver.employee_user_id ? Number(driver.employee_user_id) : null;
  }

  // Locking current read on active vehicle bookings (prevents REPEATABLE READ stale snapshot)
  let vehicleSlotsQuery = trx
    .selectFrom('car_bookings')
    .select(['id', 'booking_code', 'start_time', 'end_time'])
    .where('deleted_at', 'is', null)
    .where('vehicle_id', '=', params.vehicleId)
    .where('status', 'in', [...ACTIVE_LOCKED_BOOKING_STATUSES])
    .forUpdate();

  if (params.excludeBookingId) {
    vehicleSlotsQuery = vehicleSlotsQuery.where('id', '!=', params.excludeBookingId);
  }
  const vehicleSlots = await vehicleSlotsQuery.execute();
  const vehicleConflict = hasScheduleConflict(
    vehicleSlots.map((s) => ({
      id: Number(s.id),
      bookingCode: s.booking_code,
      startTime: s.start_time,
      endTime: s.end_time,
    })),
    params.startTimeSql,
    params.endTimeSql,
    CAR_BOOKING_BUFFER_MINUTES,
  );
  if (vehicleConflict.hasConflict) {
    throw new AppError(
      'VEHICLE_CONFLICT',
      `Xe ${vehicle.plate_number} bị trùng lịch (đã tính thời gian đệm ${CAR_BOOKING_BUFFER_MINUTES} phút) với chuyến ${vehicleConflict.conflictingSlot?.bookingCode ?? ''}.`,
      409,
    );
  }

  if (params.driveMode === 'WITH_DRIVER' && resolvedDriverId) {
    let driverSlotsQuery = trx
      .selectFrom('car_bookings')
      .select(['id', 'booking_code', 'start_time', 'end_time'])
      .where('deleted_at', 'is', null)
      .where('driver_id', '=', resolvedDriverId)
      .where('status', 'in', [...ACTIVE_LOCKED_BOOKING_STATUSES])
      .forUpdate();

    if (params.excludeBookingId) {
      driverSlotsQuery = driverSlotsQuery.where('id', '!=', params.excludeBookingId);
    }
    const driverSlots = await driverSlotsQuery.execute();
    const driverConflict = hasScheduleConflict(
      driverSlots.map((s) => ({
        id: Number(s.id),
        bookingCode: s.booking_code,
        startTime: s.start_time,
        endTime: s.end_time,
      })),
      params.startTimeSql,
      params.endTimeSql,
      CAR_BOOKING_BUFFER_MINUTES,
    );
    if (driverConflict.hasConflict) {
      throw new AppError(
        'DRIVER_CONFLICT',
        `Tài xế ${driverName ?? ''} bị trùng lịch với chuyến ${driverConflict.conflictingSlot?.bookingCode ?? ''}.`,
        409,
      );
    }
  }

  return {
    vehiclePlate: vehicle.plate_number,
    vehicleName: vehicle.name,
    vehicleOdometer: Number(vehicle.current_odometer_km ?? 0),
    resolvedDriverId,
    driverName,
    driverUserId,
  };
}

export async function getFleetAvailability(
  auth: AuthContext,
  query: {
    branchId: number;
    startTime: string;
    endTime: string;
    passengerCount?: number;
    vehicleType?: VehicleType | null;
    driveMode?: CarDriveMode;
    excludeBookingId?: number;
  },
): Promise<FleetAvailabilityResult> {
  assertCarBranchAllowed(auth, query.branchId);
  const windowCheck = validateCarBookingTimeWindow(query.startTime, query.endTime, new Date(), {
    allowPast: true,
  });
  if (!windowCheck.valid) {
    throw mapTimeWindowError(windowCheck.code);
  }

  const startSql = formatMysqlDateTime(query.startTime);
  const endSql = formatMysqlDateTime(query.endTime);
  const db = getDb();

  let vehiclesQuery = db
    .selectFrom('company_vehicles as v')
    .leftJoin('company_drivers as d', 'd.id', 'v.default_driver_id')
    .select([
      'v.id',
      'v.plate_number',
      'v.name',
      'v.name_en',
      'v.vehicle_type',
      'v.seat_capacity',
      'v.allow_self_drive',
      'v.default_driver_id',
      'd.full_name as default_driver_name',
      'v.current_odometer_km',
      'v.status',
    ])
    .where('v.deleted_at', 'is', null)
    .where('v.branch_id', '=', query.branchId)
    .orderBy('v.plate_number', 'asc');

  if (query.vehicleType) {
    vehiclesQuery = vehiclesQuery.where('v.vehicle_type', '=', query.vehicleType);
  }

  let bookingsQuery = db
    .selectFrom('car_bookings')
    .select(['id', 'booking_code', 'vehicle_id', 'driver_id', 'status', 'start_time', 'end_time'])
    .where('deleted_at', 'is', null)
    .where('branch_id', '=', query.branchId)
    .where('status', 'in', [...ACTIVE_LOCKED_BOOKING_STATUSES, ...SOFT_PENDING_BOOKING_STATUSES]);

  if (query.excludeBookingId) {
    bookingsQuery = bookingsQuery.where('id', '!=', query.excludeBookingId);
  }

  const [vehiclesRows, driversRows, activeBookings] = await Promise.all([
    vehiclesQuery.execute(),
    db
      .selectFrom('company_drivers')
      .select([
        'id',
        'driver_code',
        'full_name',
        'phone',
        'license_class',
        'license_expiry_date',
        'status',
      ])
      .where('deleted_at', 'is', null)
      .where('branch_id', '=', query.branchId)
      .orderBy('driver_code', 'asc')
      .execute(),
    bookingsQuery.execute(),
  ]);

  const lockedBookings = activeBookings.filter((b) =>
    (ACTIVE_LOCKED_BOOKING_STATUSES as readonly string[]).includes(b.status),
  );
  const softPendingBookings = activeBookings.filter((b) =>
    (SOFT_PENDING_BOOKING_STATUSES as readonly string[]).includes(b.status),
  );

  const vehicles: AvailabilityVehicleItem[] = vehiclesRows.map((v) => {
    const vId = Number(v.id);
    const vLocked = lockedBookings
      .filter((b) => Number(b.vehicle_id) === vId)
      .map((b) => ({
        id: Number(b.id),
        bookingCode: b.booking_code,
        startTime: b.start_time,
        endTime: b.end_time,
      }));
    const vSoft = softPendingBookings
      .filter((b) => Number(b.vehicle_id) === vId)
      .map((b) => ({
        id: Number(b.id),
        bookingCode: b.booking_code,
        startTime: b.start_time,
        endTime: b.end_time,
      }));

    const conflict = hasScheduleConflict(vLocked, startSql, endSql, CAR_BOOKING_BUFFER_MINUTES);
    const softPendingCount = vSoft.filter(
      (s) => hasScheduleConflict([s], startSql, endSql, CAR_BOOKING_BUFFER_MINUTES).hasConflict,
    ).length;

    let isAvailable = true;
    let unavailableReason: string | null = null;
    let unavailableReasonEn: string | null = null;

    if (v.status !== 'AVAILABLE') {
      isAvailable = false;
      unavailableReason = v.status === 'MAINTENANCE' ? 'Đang bảo dưỡng' : 'Ngưng hoạt động';
      unavailableReasonEn = v.status === 'MAINTENANCE' ? 'In maintenance' : 'Inactive';
    } else if (query.passengerCount && query.passengerCount > Number(v.seat_capacity)) {
      isAvailable = false;
      unavailableReason = `Tối đa ${v.seat_capacity} khách`;
      unavailableReasonEn = `Max ${v.seat_capacity} pax`;
    } else if (query.driveMode === 'SELF_DRIVE' && Number(v.allow_self_drive) !== 1) {
      isAvailable = false;
      unavailableReason = 'Không hỗ trợ tự lái';
      unavailableReasonEn = 'Self-drive not allowed';
    } else if (conflict.hasConflict) {
      isAvailable = false;
      unavailableReason = `Trùng lịch (${conflict.conflictingSlot?.bookingCode ?? ''})`;
      unavailableReasonEn = `Conflict (${conflict.conflictingSlot?.bookingCode ?? ''})`;
    }

    return {
      id: vId,
      plateNumber: v.plate_number,
      name: v.name,
      nameEn: v.name_en ?? null,
      vehicleType: v.vehicle_type,
      seatCapacity: Number(v.seat_capacity),
      allowSelfDrive: Number(v.allow_self_drive) === 1,
      defaultDriverId: v.default_driver_id ? Number(v.default_driver_id) : null,
      defaultDriverName: v.default_driver_name ?? null,
      currentOdometerKm: Number(v.current_odometer_km ?? 0),
      isAvailable,
      unavailableReason,
      unavailableReasonEn,
      conflictBookingCode: conflict.conflictingSlot?.bookingCode ?? null,
      softPendingCount,
    };
  });

  const now = new Date();
  const drivers: AvailabilityDriverItem[] = driversRows.map((d) => {
    const dId = Number(d.id);
    const expiry = normalizeIsoDateOnly(d.license_expiry_date) ?? '';
    const dLocked = lockedBookings
      .filter((b) => Number(b.driver_id) === dId)
      .map((b) => ({
        id: Number(b.id),
        bookingCode: b.booking_code,
        startTime: b.start_time,
        endTime: b.end_time,
      }));
    const conflict = hasScheduleConflict(dLocked, startSql, endSql, CAR_BOOKING_BUFFER_MINUTES);
    const licenseAlert = evaluateComplianceAlert({ licenseExpiryDate: expiry, now });

    let isAvailable = true;
    let unavailableReason: string | null = null;
    let unavailableReasonEn: string | null = null;
    if (d.status !== 'AVAILABLE') {
      isAvailable = false;
      unavailableReason = d.status === 'ON_LEAVE' ? 'Đang nghỉ phép' : 'Ngưng hoạt động';
      unavailableReasonEn = d.status === 'ON_LEAVE' ? 'On leave' : 'Inactive';
    } else if (licenseAlert.reasons.includes('LICENSE_EXPIRED')) {
      isAvailable = false;
      unavailableReason = 'GPLX đã hết hạn';
      unavailableReasonEn = 'License expired';
    } else if (conflict.hasConflict) {
      isAvailable = false;
      unavailableReason = `Bận chuyến ${conflict.conflictingSlot?.bookingCode ?? ''}`;
      unavailableReasonEn = `Busy (${conflict.conflictingSlot?.bookingCode ?? ''})`;
    }

    return {
      id: dId,
      driverCode: d.driver_code,
      fullName: d.full_name,
      phone: d.phone,
      licenseClass: d.license_class,
      licenseExpiryDate: expiry,
      isAvailable,
      unavailableReason,
      unavailableReasonEn,
      conflictBookingCode: conflict.conflictingSlot?.bookingCode ?? null,
    };
  });

  return {
    vehicles,
    drivers,
    bufferMinutes: CAR_BOOKING_BUFFER_MINUTES,
  };
}

function buildBookingSelectBase(executor: CarBookingDbExecutor) {
  return executor
    .selectFrom('car_bookings as cb')
    .innerJoin('branches as b', 'b.id', 'cb.branch_id')
    .innerJoin('users as req', 'req.id', 'cb.requester_user_id')
    .leftJoin('departments as dep', 'dep.id', 'cb.department_id')
    .leftJoin('company_vehicles as v', 'v.id', 'cb.vehicle_id')
    .leftJoin('company_drivers as d', 'd.id', 'cb.driver_id')
    .leftJoin('users as disp', 'disp.id', 'cb.dispatched_by')
    .leftJoin('users as canc', 'canc.id', 'cb.cancelled_by')
    .where('cb.deleted_at', 'is', null);
}

const BOOKING_SELECT_COLUMNS = [
  'cb.id',
  'cb.booking_code',
  'cb.branch_id',
  'b.code as branch_code',
  'b.name as branch_name',
  'b.name_en as branch_name_en',
  'cb.department_id',
  'dep.name as department_name',
  'dep.name_en as department_name_en',
  'cb.requester_user_id',
  'req.full_name as requester_name',
  'req.email as requester_email',
  'cb.vehicle_id',
  'v.plate_number as vehicle_plate_number',
  'v.name as vehicle_name',
  'v.name_en as vehicle_name_en',
  'v.vehicle_type as vehicle_type',
  'v.seat_capacity as vehicle_seat_capacity',
  'v.current_odometer_km as vehicle_current_odometer_km',
  'cb.driver_id',
  'd.driver_code as driver_code',
  'd.full_name as driver_name',
  'd.phone as driver_phone',
  'cb.requested_vehicle_type',
  'cb.drive_mode',
  'cb.trip_scope',
  'cb.trip_type',
  'cb.priority',
  'cb.purpose',
  'cb.pickup_location',
  'cb.destination',
  'cb.waypoints_json',
  'cb.start_time',
  'cb.end_time',
  'cb.passenger_count',
  'cb.passengers_summary',
  'cb.estimated_distance_km',
  'cb.business_trip_request_id',
  'cb.project_id',
  'cb.status',
  'cb.approval_request_id',
  'disp.full_name as dispatched_by_name',
  'cb.dispatched_at',
  'cb.dispatch_note',
  'cb.actual_start_time',
  'cb.actual_end_time',
  'cb.start_odometer_km',
  'cb.end_odometer_km',
  'cb.actual_distance_km',
  'cb.fuel_cost',
  'cb.toll_cost',
  'cb.parking_cost',
  'cb.other_cost',
  'cb.total_cost',
  'cb.trip_notes',
  'cb.notes',
  'cb.rejection_reason',
  'cb.cancel_reason',
  'canc.full_name as cancelled_by_name',
  'cb.cancelled_at',
  'cb.service_rating',
  'cb.service_feedback',
  'cb.created_at',
] as const;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapBookingRow(auth: AuthContext, r: any): CarBookingListItem {
  const requesterUserId = Number(r.requester_user_id);
  const serviceRating = r.service_rating !== null && r.service_rating !== undefined ? Number(r.service_rating) : null;
  const flags = computeBookingActionFlags(auth, {
    requesterUserId,
    status: r.status as CarBookingStatus,
    serviceRating,
  });

  return {
    id: Number(r.id),
    bookingCode: r.booking_code,
    branchId: Number(r.branch_id),
    branchCode: r.branch_code,
    branchName: r.branch_name,
    branchNameEn: r.branch_name_en ?? null,
    departmentId: r.department_id ? Number(r.department_id) : null,
    departmentName: r.department_name ?? null,
    departmentNameEn: r.department_name_en ?? null,
    requesterUserId,
    requesterName: r.requester_name,
    requesterEmail: r.requester_email ?? null,
    vehicleId: r.vehicle_id ? Number(r.vehicle_id) : null,
    vehiclePlateNumber: r.vehicle_plate_number ?? null,
    vehicleName: r.vehicle_name ?? null,
    vehicleNameEn: r.vehicle_name_en ?? null,
    vehicleType: (r.vehicle_type as VehicleType | null) ?? null,
    vehicleSeatCapacity: r.vehicle_seat_capacity !== null && r.vehicle_seat_capacity !== undefined ? Number(r.vehicle_seat_capacity) : null,
    vehicleCurrentOdometerKm:
      r.vehicle_current_odometer_km !== null && r.vehicle_current_odometer_km !== undefined
        ? Number(r.vehicle_current_odometer_km)
        : null,
    driverId: r.driver_id ? Number(r.driver_id) : null,
    driverCode: r.driver_code ?? null,
    driverName: r.driver_name ?? null,
    driverPhone: r.driver_phone ?? null,
    requestedVehicleType: (r.requested_vehicle_type as VehicleType | null) ?? null,
    driveMode: r.drive_mode as CarDriveMode,
    tripScope: r.trip_scope as CarTripScope,
    tripType: r.trip_type as CarTripType,
    priority: r.priority as CarBookingPriority,
    purpose: r.purpose,
    pickupLocation: r.pickup_location,
    destination: r.destination,
    waypoints: parseJsonStringArray(r.waypoints_json),
    startTime: normalizeIsoDateTime(r.start_time) ?? '',
    endTime: normalizeIsoDateTime(r.end_time) ?? '',
    passengerCount: Number(r.passenger_count ?? 1),
    passengersSummary: r.passengers_summary ?? null,
    estimatedDistanceKm:
      r.estimated_distance_km !== null && r.estimated_distance_km !== undefined
        ? Number(r.estimated_distance_km)
        : null,
    businessTripRequestId: r.business_trip_request_id ? Number(r.business_trip_request_id) : null,
    projectId: r.project_id ? Number(r.project_id) : null,
    status: r.status as CarBookingStatus,
    approvalRequestId: r.approval_request_id ? Number(r.approval_request_id) : null,
    dispatchedByName: r.dispatched_by_name ?? null,
    dispatchedAt: normalizeIsoDateTime(r.dispatched_at),
    dispatchNote: r.dispatch_note ?? null,
    actualStartTime: normalizeIsoDateTime(r.actual_start_time),
    actualEndTime: normalizeIsoDateTime(r.actual_end_time),
    startOdometerKm:
      r.start_odometer_km !== null && r.start_odometer_km !== undefined
        ? Number(r.start_odometer_km)
        : null,
    endOdometerKm:
      r.end_odometer_km !== null && r.end_odometer_km !== undefined
        ? Number(r.end_odometer_km)
        : null,
    actualDistanceKm:
      r.actual_distance_km !== null && r.actual_distance_km !== undefined
        ? Number(r.actual_distance_km)
        : null,
    fuelCost: Number(r.fuel_cost ?? 0),
    tollCost: Number(r.toll_cost ?? 0),
    parkingCost: Number(r.parking_cost ?? 0),
    otherCost: Number(r.other_cost ?? 0),
    totalCost: Number(r.total_cost ?? 0),
    tripNotes: r.trip_notes ?? null,
    notes: r.notes ?? null,
    rejectionReason: r.rejection_reason ?? null,
    cancelReason: r.cancel_reason ?? null,
    cancelledByName: r.cancelled_by_name ?? null,
    cancelledAt: normalizeIsoDateTime(r.cancelled_at),
    serviceRating,
    serviceFeedback: r.service_feedback ?? null,
    ...flags,
    createdAt: normalizeIsoDateTime(r.created_at) ?? new Date().toISOString(),
  };
}

export async function listCarBookings(
  auth: AuthContext,
  query: ListCarBookingsQuery = {},
  options: { maxLimit?: number } = {},
): Promise<{ items: CarBookingListItem[]; meta: PaginationMeta }> {
  const db = getDb();
  const isCalendarMode = query.calendar === '1' || query.calendar === 'true';
  const pagination = parsePaginationParams(
    {
      page: query.page ?? undefined,
      limit: isCalendarMode ? '200' : (query.limit ?? '20'),
      sortBy: 'start_time',
      sortOrder: 'desc',
    },
    {
      allowedSortFields: ['start_time', 'created_at', 'booking_code'],
      defaultSortBy: 'start_time',
      defaultSortOrder: 'desc',
      maxLimit: options.maxLimit ?? 200,
    },
  );

  let baseQuery = buildBookingSelectBase(db);

  if (!auth.isSuperAdmin && !auth.hasAllBranches) {
    if (auth.branchIds.length === 0) {
      return { items: [], meta: buildPaginationMeta(0, pagination.page, pagination.limit) };
    }
    baseQuery = baseQuery.where('cb.branch_id', 'in', auth.branchIds);
  }

  if (query.branchId) {
    const branchId = Number(query.branchId);
    if (Number.isInteger(branchId) && branchId > 0) {
      assertCarBranchAllowed(auth, branchId);
      baseQuery = baseQuery.where('cb.branch_id', '=', branchId);
    }
  }

  // In calendar mode, show branch fleet schedule (non-draft) so users see busy slots clearly
  if (query.mineOnly === 'true' || query.mineOnly === '1') {
    baseQuery = baseQuery.where('cb.requester_user_id', '=', auth.userId);
  } else if (isCalendarMode) {
    baseQuery = baseQuery.where((eb) =>
      eb.or([eb('cb.status', '!=', 'DRAFT'), eb('cb.requester_user_id', '=', auth.userId)]),
    );
  } else if (!canManageOrDispatchFleet(auth) && auth.dataScope !== 'ALL' && auth.dataScope !== 'BRANCH') {
    if (auth.dataScope === 'DEPARTMENT') {
      const self = await resolveRequesterEmployeeContext(auth.userId, db);
      if (self.departmentId) {
        baseQuery = baseQuery.where((eb) =>
          eb.or([
            eb('cb.requester_user_id', '=', auth.userId),
            eb('cb.department_id', '=', self.departmentId!),
          ]),
        );
      } else {
        baseQuery = baseQuery.where('cb.requester_user_id', '=', auth.userId);
      }
    } else {
      baseQuery = baseQuery.where('cb.requester_user_id', '=', auth.userId);
    }
  }

  if (query.pendingDispatchOnly === 'true' || query.pendingDispatchOnly === '1') {
    baseQuery = baseQuery.where('cb.status', '=', 'APPROVED');
  } else if (query.status) {
    if (!(CAR_BOOKING_STATUSES as readonly string[]).includes(query.status)) {
      throw new AppError('INVALID_STATUS', 'Trạng thái lọc phiếu đặt xe không hợp lệ.', 400);
    }
    baseQuery = baseQuery.where('cb.status', '=', query.status as CarBookingStatus);
  }

  if (query.tripScope) {
    if (!(CAR_TRIP_SCOPES as readonly string[]).includes(query.tripScope)) {
      throw new AppError('INVALID_TRIP_SCOPE', 'Phạm vi chuyến đi lọc không hợp lệ.', 400);
    }
    baseQuery = baseQuery.where('cb.trip_scope', '=', query.tripScope as CarTripScope);
  }

  if (query.vehicleId) {
    const vehicleId = Number(query.vehicleId);
    if (Number.isInteger(vehicleId) && vehicleId > 0) {
      baseQuery = baseQuery.where('cb.vehicle_id', '=', vehicleId);
    }
  }

  if (query.driverId) {
    const driverId = Number(query.driverId);
    if (Number.isInteger(driverId) && driverId > 0) {
      baseQuery = baseQuery.where('cb.driver_id', '=', driverId);
    }
  }

  const ISO_DATE_FILTER_REGEX = /^\d{4}-\d{2}-\d{2}$/;
  if (query.fromDate) {
    const cleanFrom = query.fromDate.trim().slice(0, 10);
    if (!ISO_DATE_FILTER_REGEX.test(cleanFrom)) {
      throw new AppError('INVALID_DATE_FILTER', 'Ngày bắt đầu lọc (fromDate) phải có định dạng YYYY-MM-DD.', 400);
    }
    baseQuery = baseQuery.where('cb.end_time', '>=', `${cleanFrom} 00:00:00`);
  }

  if (query.toDate) {
    const cleanTo = query.toDate.trim().slice(0, 10);
    if (!ISO_DATE_FILTER_REGEX.test(cleanTo)) {
      throw new AppError('INVALID_DATE_FILTER', 'Ngày kết thúc lọc (toDate) phải có định dạng YYYY-MM-DD.', 400);
    }
    baseQuery = baseQuery.where('cb.start_time', '<=', `${cleanTo} 23:59:59`);
  }

  const parsedYear = parseOptionalYearParam(query.year);
  const isPendingDispatch =
    query.pendingDispatchOnly === 'true' || query.pendingDispatchOnly === '1';
  if (parsedYear !== null && !isPendingDispatch && !query.fromDate && !query.toDate) {
    const bounds = getCalendarYearBounds(parsedYear);
    baseQuery = baseQuery
      .where('cb.end_time', '>=', `${bounds.startDate} 00:00:00`)
      .where('cb.start_time', '<=', `${bounds.endDate} 23:59:59`);
  }

  if (query.search && query.search.trim().length > 0) {
    const kw = `%${query.search.trim()}%`;
    baseQuery = baseQuery.where((eb) =>
      eb.or([
        eb('cb.booking_code', 'like', kw),
        eb('cb.purpose', 'like', kw),
        eb('cb.pickup_location', 'like', kw),
        eb('cb.destination', 'like', kw),
        eb('req.full_name', 'like', kw),
        eb('v.plate_number', 'like', kw),
        eb('d.full_name', 'like', kw),
      ]),
    );
  }

  const [countRow, rows] = await Promise.all([
    baseQuery.select(sql<number>`COUNT(*)`.as('total')).executeTakeFirst(),
    baseQuery
      .select(BOOKING_SELECT_COLUMNS)
      .orderBy('cb.start_time', isCalendarMode ? 'asc' : 'desc')
      .orderBy('cb.id', 'desc')
      .limit(pagination.limit)
      .offset(pagination.offset)
      .execute(),
  ]);

  return {
    items: rows.map((r) => mapBookingRow(auth, r)),
    meta: buildPaginationMeta(Number(countRow?.total ?? 0), pagination.page, pagination.limit),
  };
}

export async function getCarBookingDetail(
  auth: AuthContext,
  bookingId: number,
): Promise<CarBookingDetailResult> {
  const db = getDb();
  const row = await buildBookingSelectBase(db)
    .select(BOOKING_SELECT_COLUMNS)
    .where('cb.id', '=', bookingId)
    .executeTakeFirst();

  if (!row) {
    throw new AppError('CAR_BOOKING_NOT_FOUND', 'Không tìm thấy phiếu đặt xe yêu cầu.', 404);
  }

  assertBranchAccess(auth, Number(row.branch_id), 'Không tìm thấy phiếu đặt xe yêu cầu.');

  const allowed = await canViewCarBookingRecord(
    auth,
    {
      branchId: Number(row.branch_id),
      departmentId: row.department_id ? Number(row.department_id) : null,
      requesterUserId: Number(row.requester_user_id),
      approvalRequestId: row.approval_request_id ? Number(row.approval_request_id) : null,
    },
    db,
  );
  if (!allowed) {
    throw new AppError('FORBIDDEN', 'Bạn không có quyền xem hồ sơ phiếu đặt xe này.', 403);
  }

  const booking = mapBookingRow(auth, row);

  const [activityRows, approvalDetail] = await Promise.all([
    db
      .selectFrom('car_booking_activities as a')
      .leftJoin('users as u', 'u.id', 'a.actor_user_id')
      .select(['a.id', 'a.actor_user_id', 'u.full_name as actor_name', 'a.action_type', 'a.detail_json', 'a.created_at'])
      .where('a.booking_id', '=', bookingId)
      .orderBy('a.created_at', 'desc')
      .orderBy('a.id', 'desc')
      .limit(100)
      .execute(),
    booking.approvalRequestId
      ? getApprovalDetailWithHistory(booking.approvalRequestId, auth).catch(() => null)
      : Promise.resolve(null),
  ]);

  const activities: CarBookingActivityView[] = activityRows.map((a) => {
    let parsed: Record<string, unknown> | null = null;
    if (a.detail_json) {
      if (typeof a.detail_json === 'string') {
        try {
          parsed = JSON.parse(a.detail_json) as Record<string, unknown>;
        } catch {
          parsed = null;
        }
      } else if (typeof a.detail_json === 'object') {
        parsed = a.detail_json as Record<string, unknown>;
      }
    }
    return {
      id: Number(a.id),
      actorUserId: a.actor_user_id ? Number(a.actor_user_id) : null,
      actorName: a.actor_name ?? null,
      actionType: a.action_type,
      detail: parsed,
      createdAt: normalizeIsoDateTime(a.created_at) ?? new Date().toISOString(),
    };
  });

  return { booking, activities, approvalDetail };
}

export async function createCarBooking(
  auth: AuthContext,
  input: CreateCarBookingInput,
): Promise<CarBookingDetailResult> {
  assertCarBranchAllowed(auth, input.branchId);
  const isDispatcher = auth.isSuperAdmin || hasRequiredPermission(auth, 'car_booking.dispatch');
  const windowCheck = validateCarBookingTimeWindow(input.startTime, input.endTime, new Date(), {
    allowPast: isDispatcher,
  });
  if (!windowCheck.valid) {
    throw mapTimeWindowError(windowCheck.code);
  }

  if (input.autoDispatch && !isDispatcher) {
    throw new AppError('FORBIDDEN', 'Bạn không có quyền điều xe trực tiếp.', 403);
  }

  const startSql = formatMysqlDateTime(input.startTime);
  const endSql = formatMysqlDateTime(input.endTime);
  const db = getDb();

  const requesterCtx = await resolveRequesterEmployeeContext(auth.userId, db);

  const createdBookingId = await retryAsync(
    async () =>
      db.transaction().execute(async (trx) => {
        const bookingCode = await generateNextBookingCode(trx);

        let initialStatus: CarBookingStatus = 'DRAFT';
        const finalVehicleId = input.vehicleId ?? null;
        let finalDriverId = input.driveMode === 'SELF_DRIVE' ? null : (input.driverId ?? null);

        if (input.autoDispatch) {
          if (!finalVehicleId) {
            throw new AppError('VEHICLE_REQUIRED', 'Điều xe trực tiếp bắt buộc chọn xe cụ thể.', 400);
          }
          const resMeta = await lockAndValidateResourceSchedule(trx, {
            branchId: input.branchId,
            vehicleId: finalVehicleId,
            driverId: finalDriverId,
            driveMode: input.driveMode,
            passengerCount: input.passengerCount,
            startTimeSql: startSql,
            endTimeSql: endSql,
          });
          finalDriverId = resMeta.resolvedDriverId;
          initialStatus = 'DISPATCHED';
        } else {
          if (finalVehicleId) {
            const vCheck = await trx
              .selectFrom('company_vehicles')
              .select(['id', 'branch_id', 'seat_capacity', 'allow_self_drive'])
              .where('id', '=', finalVehicleId)
              .where('deleted_at', 'is', null)
              .executeTakeFirst();
            if (!vCheck) {
              throw new AppError('VEHICLE_NOT_FOUND', 'Không tìm thấy xe đề xuất.', 404);
            }
            if (Number(vCheck.branch_id) !== input.branchId) {
              throw new AppError('VEHICLE_BRANCH_MISMATCH', 'Xe được chọn không thuộc chi nhánh này.', 400);
            }
            if (input.passengerCount > Number(vCheck.seat_capacity)) {
              throw new AppError(
                'VEHICLE_CAPACITY_EXCEEDED',
                `Xe được chọn chỉ chở tối đa ${vCheck.seat_capacity} hành khách.`,
                400,
              );
            }
            if (input.driveMode === 'SELF_DRIVE' && Number(vCheck.allow_self_drive) !== 1) {
              throw new AppError('SELF_DRIVE_NOT_ALLOWED', 'Xe được chọn không cho phép tự lái.', 400);
            }
          }
          if (finalDriverId) {
            const dCheck = await trx
              .selectFrom('company_drivers')
              .select(['id', 'branch_id'])
              .where('id', '=', finalDriverId)
              .where('deleted_at', 'is', null)
              .executeTakeFirst();
            if (!dCheck) {
              throw new AppError('DRIVER_NOT_FOUND', 'Không tìm thấy tài xế được chọn.', 404);
            }
            if (Number(dCheck.branch_id) !== input.branchId) {
              throw new AppError('DRIVER_BRANCH_MISMATCH', 'Tài xế được chọn không thuộc chi nhánh này.', 400);
            }
          }
        }

        if (input.businessTripRequestId) {
          const tripReq = await trx
            .selectFrom('business_trip_requests')
            .select(['id'])
            .where('id', '=', input.businessTripRequestId)
            .where('deleted_at', 'is', null)
            .executeTakeFirst();
          if (!tripReq) {
            throw new AppError('BUSINESS_TRIP_NOT_FOUND', 'Không tìm thấy đơn công tác liên kết.', 404);
          }
        }
        if (input.projectId) {
          const proj = await trx
            .selectFrom('projects')
            .select(['id'])
            .where('id', '=', input.projectId)
            .where('deleted_at', 'is', null)
            .executeTakeFirst();
          if (!proj) {
            throw new AppError('PROJECT_NOT_FOUND', 'Không tìm thấy dự án liên kết.', 404);
          }
        }

        const inserted = await trx
          .insertInto('car_bookings')
          .values({
            booking_code: bookingCode,
            branch_id: input.branchId,
            department_id: requesterCtx.departmentId,
            requester_user_id: auth.userId,
            requester_employee_id: requesterCtx.employeeId,
            vehicle_id: finalVehicleId,
            driver_id: finalDriverId,
            requested_vehicle_type: input.requestedVehicleType ?? null,
            drive_mode: input.driveMode,
            trip_scope: input.tripScope,
            trip_type: input.tripType,
            priority: input.priority,
            purpose: input.purpose,
            pickup_location: input.pickupLocation,
            destination: input.destination,
            waypoints_json: JSON.stringify(input.waypoints ?? []),
            start_time: startSql,
            end_time: endSql,
            passenger_count: input.passengerCount,
            passengers_summary: input.passengersSummary ?? null,
            estimated_distance_km: input.estimatedDistanceKm ?? null,
            business_trip_request_id: input.businessTripRequestId ?? null,
            project_id: input.projectId ?? null,
            status: initialStatus,
            dispatched_by: initialStatus === 'DISPATCHED' ? auth.userId : null,
            dispatched_at: initialStatus === 'DISPATCHED' ? new Date() : null,
            dispatch_note: initialStatus === 'DISPATCHED' ? (input.dispatchNote ?? null) : null,
            fuel_cost: 0,
            toll_cost: 0,
            parking_cost: 0,
            other_cost: 0,
            total_cost: 0,
            notes: input.notes ?? null,
            created_by: auth.userId,
            updated_by: auth.userId,
          })
          .executeTakeFirstOrThrow();

        const bookingId = Number(inserted.insertId);
        await appendBookingActivity(trx, bookingId, auth.userId, 'CREATED', {
          status: initialStatus,
          autoDispatch: input.autoDispatch,
        });

        if (input.submitImmediately && !input.autoDispatch) {
          const approval = await createApprovalRequest(
            {
              moduleCode: CAR_BOOKING_MODULE_CODE,
              requestType: CAR_BOOKING_DEFAULT_REQUEST_TYPE,
              entityType: CAR_BOOKING_ENTITY_TYPE,
              entityId: bookingId,
              branchId: input.branchId,
              requesterId: auth.userId,
              directManagerUserId: requesterCtx.directManagerUserId,
              title: `[${bookingCode}] Đặt xe: ${input.purpose}`,
              summary: `${input.pickupLocation} → ${input.destination} (${formatDateTimeVN(startSql)} - ${formatDateTimeVN(endSql)}, ${input.passengerCount} khách)`,
              evalContext: {
                days: input.tripScope === 'INTER_CITY' ? Math.max(2, windowCheck.tripDays) : windowCheck.tripDays,
              },
            },
            trx,
          );
          await trx
            .updateTable('car_bookings')
            .set({
              status: 'PENDING_APPROVAL',
              approval_request_id: approval.approvalRequestId,
              updated_by: auth.userId,
            })
            .where('id', '=', bookingId)
            .execute();
          await appendBookingActivity(trx, bookingId, auth.userId, 'SUBMITTED', {
            approvalRequestId: approval.approvalRequestId,
          });
        }

        return bookingId;
      }),
    { retries: 3, baseDelayMs: 40, shouldRetry: isMysqlDeadlockError },
  );

  const detail = await getCarBookingDetail(auth, createdBookingId);
  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CAR_BOOKING_MODULE_CODE,
    action: input.autoDispatch
      ? 'CAR_BOOKING_CREATED_AND_DISPATCHED'
      : input.submitImmediately
        ? 'CAR_BOOKING_CREATED_AND_SUBMITTED'
        : 'CAR_BOOKING_CREATED',
    actionType: 'CREATE',
    entityType: CAR_BOOKING_ENTITY_TYPE,
    entityId: detail.booking.id,
    entityCode: detail.booking.bookingCode,
    entityLabel: detail.booking.purpose,
    newValues: buildBookingSnapshot(detail.booking),
  });
  return detail;
}

export async function updateCarBooking(
  auth: AuthContext,
  bookingId: number,
  input: UpdateCarBookingInput,
): Promise<CarBookingDetailResult> {
  const beforeDetail = await getCarBookingDetail(auth, bookingId);
  const before = beforeDetail.booking;

  if (!before.canEdit) {
    throw new AppError(
      'FORBIDDEN_STATUS',
      'Chỉ được chỉnh sửa phiếu khi đang ở trạng thái Nháp (hoặc Điều xe cập nhật trước khi xuất phát).',
      409,
    );
  }

  const nextBranchId = input.branchId ?? before.branchId;
  assertCarBranchAllowed(auth, nextBranchId);

  const nextStart = input.startTime ?? before.startTime;
  const nextEnd = input.endTime ?? before.endTime;
  const isDispatcher = auth.isSuperAdmin || hasRequiredPermission(auth, 'car_booking.dispatch');
  const windowCheck = validateCarBookingTimeWindow(nextStart, nextEnd, new Date(), {
    allowPast: isDispatcher,
  });
  if (!windowCheck.valid) {
    throw mapTimeWindowError(windowCheck.code);
  }

  const startSql = formatMysqlDateTime(nextStart);
  const endSql = formatMysqlDateTime(nextEnd);
  const nextVehicleId = input.vehicleId !== undefined ? input.vehicleId : before.vehicleId;
  const nextDriveMode = input.driveMode ?? before.driveMode;
  const nextDriverId =
    nextDriveMode === 'SELF_DRIVE'
      ? null
      : input.driverId !== undefined
        ? input.driverId
        : before.driverId;
  const nextPassengers = input.passengerCount ?? before.passengerCount;

  const db = getDb();
  const isManager = auth.isSuperAdmin || hasRequiredPermission(auth, 'car_booking.manage');
  const canCreate = auth.isSuperAdmin || hasRequiredPermission(auth, 'car_booking.create');

  await retryAsync(
    async () =>
      db.transaction().execute(async (trx) => {
        // Lock booking row FIRST to prevent concurrent state transitions & race bypasses ([BLOCKER #2])
        const locked = await trx
          .selectFrom('car_bookings')
          .select(['id', 'status', 'requester_user_id'])
          .where('id', '=', bookingId)
          .where('deleted_at', 'is', null)
          .forUpdate()
          .executeTakeFirst();

        if (!locked) {
          throw new AppError('CAR_BOOKING_NOT_FOUND', 'Không tìm thấy phiếu đặt xe yêu cầu.', 404);
        }

        const isOwner = Number(locked.requester_user_id) === auth.userId;
        const allowedToEditNow =
          (locked.status === 'DRAFT' && (isOwner || isManager) && (canCreate || isManager)) ||
          (['APPROVED', 'DISPATCHED'].includes(locked.status) && isDispatcher);
        if (!allowedToEditNow) {
          throw new AppError(
            'FORBIDDEN_STATUS',
            'Phiếu đặt xe đã thay đổi trạng thái hoặc bạn không còn quyền chỉnh sửa.',
            409,
          );
        }

        let resolvedDriverId = nextDriverId;
        if (locked.status === 'DISPATCHED') {
          if (!nextVehicleId) {
            throw new AppError(
              'VEHICLE_REQUIRED',
              'Không thể bỏ trống phương tiện của phiếu đang ở trạng thái Đã điều xe.',
              400,
            );
          }
          const resMeta = await lockAndValidateResourceSchedule(trx, {
            branchId: nextBranchId,
            vehicleId: nextVehicleId,
            driverId: nextDriverId,
            driveMode: nextDriveMode,
            passengerCount: nextPassengers,
            startTimeSql: startSql,
            endTimeSql: endSql,
            excludeBookingId: bookingId,
          });
          resolvedDriverId = resMeta.resolvedDriverId;
        } else {
          if (nextVehicleId) {
            const vCheck = await trx
              .selectFrom('company_vehicles')
              .select(['id', 'branch_id', 'seat_capacity', 'allow_self_drive'])
              .where('id', '=', nextVehicleId)
              .where('deleted_at', 'is', null)
              .executeTakeFirst();
            if (!vCheck) {
              throw new AppError('VEHICLE_NOT_FOUND', 'Không tìm thấy phương tiện được chọn.', 404);
            }
            if (Number(vCheck.branch_id) !== nextBranchId) {
              throw new AppError('VEHICLE_BRANCH_MISMATCH', 'Phương tiện không thuộc chi nhánh của phiếu.', 400);
            }
            if (nextPassengers > Number(vCheck.seat_capacity)) {
              throw new AppError(
                'VEHICLE_CAPACITY_EXCEEDED',
                `Xe được chọn chỉ chở tối đa ${vCheck.seat_capacity} hành khách.`,
                400,
              );
            }
            if (nextDriveMode === 'SELF_DRIVE' && Number(vCheck.allow_self_drive) !== 1) {
              throw new AppError('SELF_DRIVE_NOT_ALLOWED', 'Xe được chọn không cho phép tự lái.', 400);
            }
          }
          if (resolvedDriverId) {
            const dCheck = await trx
              .selectFrom('company_drivers')
              .select(['id', 'branch_id'])
              .where('id', '=', resolvedDriverId)
              .where('deleted_at', 'is', null)
              .executeTakeFirst();
            if (!dCheck) {
              throw new AppError('DRIVER_NOT_FOUND', 'Không tìm thấy tài xế được chọn.', 404);
            }
            if (Number(dCheck.branch_id) !== nextBranchId) {
              throw new AppError('DRIVER_BRANCH_MISMATCH', 'Tài xế không thuộc chi nhánh của phiếu.', 400);
            }
          }
        }

        await trx
          .updateTable('car_bookings')
          .set({
            branch_id: nextBranchId,
            vehicle_id: nextVehicleId,
            driver_id: resolvedDriverId,
            requested_vehicle_type:
              input.requestedVehicleType !== undefined
                ? input.requestedVehicleType
                : before.requestedVehicleType,
            drive_mode: nextDriveMode,
            trip_scope: input.tripScope ?? before.tripScope,
            trip_type: input.tripType ?? before.tripType,
            priority: input.priority ?? before.priority,
            purpose: input.purpose ?? before.purpose,
            pickup_location: input.pickupLocation ?? before.pickupLocation,
            destination: input.destination ?? before.destination,
            waypoints_json:
              input.waypoints !== undefined
                ? JSON.stringify(input.waypoints)
                : JSON.stringify(before.waypoints),
            start_time: startSql,
            end_time: endSql,
            passenger_count: nextPassengers,
            passengers_summary:
              input.passengersSummary !== undefined
                ? input.passengersSummary
                : before.passengersSummary,
            estimated_distance_km:
              input.estimatedDistanceKm !== undefined
                ? input.estimatedDistanceKm
                : before.estimatedDistanceKm,
            notes: input.notes !== undefined ? input.notes : before.notes,
            dispatch_note:
              input.dispatchNote !== undefined ? input.dispatchNote : before.dispatchNote,
            updated_by: auth.userId,
          })
          .where('id', '=', bookingId)
          .execute();

        await appendBookingActivity(trx, bookingId, auth.userId, 'UPDATED', {
          purpose: input.purpose ?? before.purpose,
        });
      }),
    { retries: 3, baseDelayMs: 40, shouldRetry: isMysqlDeadlockError },
  );

  const afterDetail = await getCarBookingDetail(auth, bookingId);
  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CAR_BOOKING_MODULE_CODE,
    action: 'CAR_BOOKING_UPDATED',
    actionType: 'UPDATE',
    entityType: CAR_BOOKING_ENTITY_TYPE,
    entityId: afterDetail.booking.id,
    entityCode: afterDetail.booking.bookingCode,
    entityLabel: afterDetail.booking.purpose,
    oldValues: buildBookingSnapshot(before),
    newValues: buildBookingSnapshot(afterDetail.booking),
  });
  return afterDetail;
}

export async function softDeleteCarBooking(auth: AuthContext, bookingId: number): Promise<void> {
  const beforeDetail = await getCarBookingDetail(auth, bookingId);
  const before = beforeDetail.booking;

  if (before.status !== 'DRAFT') {
    throw new AppError(
      'CANNOT_DELETE_NON_DRAFT',
      'Không thể xóa phiếu đã gửi duyệt hoặc đã điều phối. Vui lòng sử dụng chức năng Hủy chuyến.',
      409,
    );
  }
  if (!before.canDelete) {
    throw new AppError('FORBIDDEN', 'Bạn không có quyền xóa bản nháp này.', 403);
  }

  const db = getDb();
  await db
    .updateTable('car_bookings')
    .set({ deleted_at: new Date(), updated_by: auth.userId })
    .where('id', '=', bookingId)
    .execute();

  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CAR_BOOKING_MODULE_CODE,
    action: 'CAR_BOOKING_DELETED',
    actionType: 'DELETE',
    entityType: CAR_BOOKING_ENTITY_TYPE,
    entityId: before.id,
    entityCode: before.bookingCode,
    entityLabel: before.purpose,
    oldValues: buildBookingSnapshot(before),
  });
}

export async function submitCarBooking(
  auth: AuthContext,
  bookingId: number,
): Promise<CarBookingDetailResult> {
  const beforeDetail = await getCarBookingDetail(auth, bookingId);
  const before = beforeDetail.booking;

  if (!canTransitionCarBookingStatus(before.status, 'PENDING_APPROVAL')) {
    throw new AppError('INVALID_STATUS', 'Chỉ có thể gửi duyệt phiếu đang ở trạng thái Bản nháp.', 409);
  }
  if (!before.canSubmit) {
    throw new AppError('FORBIDDEN', 'Bạn không có quyền gửi duyệt phiếu đặt xe này.', 403);
  }

  const windowCheck = validateCarBookingTimeWindow(before.startTime, before.endTime, new Date(), {
    allowPast: auth.isSuperAdmin || hasRequiredPermission(auth, 'car_booking.dispatch'),
  });
  if (!windowCheck.valid) {
    throw mapTimeWindowError(windowCheck.code);
  }

  const db = getDb();
  const requesterCtx = await resolveRequesterEmployeeContext(before.requesterUserId, db);

  await db.transaction().execute(async (trx) => {
    const locked = await trx
      .selectFrom('car_bookings')
      .select(['id', 'status'])
      .where('id', '=', bookingId)
      .where('deleted_at', 'is', null)
      .forUpdate()
      .executeTakeFirst();

    if (!locked || locked.status !== 'DRAFT') {
      throw new AppError('INVALID_STATUS', 'Phiếu đặt xe đã thay đổi trạng thái.', 409);
    }

    const approval = await createApprovalRequest(
      {
        moduleCode: CAR_BOOKING_MODULE_CODE,
        requestType: CAR_BOOKING_DEFAULT_REQUEST_TYPE,
        entityType: CAR_BOOKING_ENTITY_TYPE,
        entityId: bookingId,
        branchId: before.branchId,
        requesterId: auth.userId,
        directManagerUserId: requesterCtx.directManagerUserId,
        title: `[${before.bookingCode}] Đặt xe: ${before.purpose}`,
        summary: `${before.pickupLocation} → ${before.destination} (${formatDateTimeVN(before.startTime)} - ${formatDateTimeVN(before.endTime)}, ${before.passengerCount} khách)`,
        evalContext: {
          days:
            before.tripScope === 'INTER_CITY'
              ? Math.max(2, windowCheck.tripDays)
              : windowCheck.tripDays,
        },
      },
      trx,
    );

    await trx
      .updateTable('car_bookings')
      .set({
        status: 'PENDING_APPROVAL',
        approval_request_id: approval.approvalRequestId,
        updated_by: auth.userId,
      })
      .where('id', '=', bookingId)
      .execute();

    await appendBookingActivity(trx, bookingId, auth.userId, 'SUBMITTED', {
      approvalRequestId: approval.approvalRequestId,
    });
  });

  const afterDetail = await getCarBookingDetail(auth, bookingId);
  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CAR_BOOKING_MODULE_CODE,
    action: 'CAR_BOOKING_SUBMITTED',
    actionType: 'STATUS_CHANGE',
    entityType: CAR_BOOKING_ENTITY_TYPE,
    entityId: afterDetail.booking.id,
    entityCode: afterDetail.booking.bookingCode,
    entityLabel: afterDetail.booking.purpose,
    oldValues: buildBookingSnapshot(before),
    newValues: buildBookingSnapshot(afterDetail.booking),
  });
  return afterDetail;
}

export async function dispatchCarBooking(
  auth: AuthContext,
  bookingId: number,
  input: DispatchCarBookingInput,
): Promise<CarBookingDetailResult> {
  const beforeDetail = await getCarBookingDetail(auth, bookingId);
  const before = beforeDetail.booking;

  if (!before.canDispatch) {
    throw new AppError(
      'INVALID_STATUS',
      'Chỉ có thể điều phối xe cho phiếu ở trạng thái Đã duyệt hoặc Đã điều xe.',
      409,
    );
  }

  const db = getDb();
  const isReassign = before.status === 'DISPATCHED';

  const dispatchedMeta = await retryAsync(
    async () =>
      db.transaction().execute(async (trx) => {
        const locked = await trx
          .selectFrom('car_bookings')
          .select(['id', 'status', 'drive_mode', 'passenger_count', 'start_time', 'end_time', 'branch_id'])
          .where('id', '=', bookingId)
          .where('deleted_at', 'is', null)
          .forUpdate()
          .executeTakeFirst();

        if (!locked || !['APPROVED', 'DISPATCHED'].includes(locked.status)) {
          throw new AppError('INVALID_STATUS', 'Phiếu đặt xe không còn ở trạng thái cho phép điều xe.', 409);
        }

        const requestedDriverId =
          locked.drive_mode === 'SELF_DRIVE' ? null : (input.driverId ?? null);

        const resMeta = await lockAndValidateResourceSchedule(trx, {
          branchId: Number(locked.branch_id),
          vehicleId: input.vehicleId,
          driverId: requestedDriverId,
          driveMode: locked.drive_mode,
          passengerCount: Number(locked.passenger_count),
          startTimeSql: formatMysqlDateTime(locked.start_time),
          endTimeSql: formatMysqlDateTime(locked.end_time),
          excludeBookingId: bookingId,
        });
        const resolvedDriverId = resMeta.resolvedDriverId;

        await trx
          .updateTable('car_bookings')
          .set({
            vehicle_id: input.vehicleId,
            driver_id: resolvedDriverId,
            status: 'DISPATCHED',
            dispatched_by: auth.userId,
            dispatched_at: new Date(),
            dispatch_note: input.dispatchNote ?? before.dispatchNote,
            updated_by: auth.userId,
          })
          .where('id', '=', bookingId)
          .execute();

        await appendBookingActivity(
          trx,
          bookingId,
          auth.userId,
          isReassign ? 'REASSIGNED' : 'DISPATCHED',
          {
            vehicleId: input.vehicleId,
            vehiclePlate: resMeta.vehiclePlate,
            driverId: resolvedDriverId,
            driverName: resMeta.driverName,
            dispatchNote: input.dispatchNote ?? null,
          },
        );

        return resMeta;
      }),
    { retries: 3, baseDelayMs: 40, shouldRetry: isMysqlDeadlockError },
  );

  const afterDetail = await getCarBookingDetail(auth, bookingId);
  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CAR_BOOKING_MODULE_CODE,
    action: isReassign ? 'CAR_BOOKING_REASSIGNED' : 'CAR_BOOKING_DISPATCHED',
    actionType: 'STATUS_CHANGE',
    entityType: CAR_BOOKING_ENTITY_TYPE,
    entityId: afterDetail.booking.id,
    entityCode: afterDetail.booking.bookingCode,
    entityLabel: afterDetail.booking.purpose,
    oldValues: buildBookingSnapshot(before),
    newValues: buildBookingSnapshot(afterDetail.booking),
    changeReason: input.dispatchNote ?? null,
  });

  // Notify requester and driver (if linked to a user)
  await createNotification({
    userId: before.requesterUserId,
    moduleCode: CAR_BOOKING_MODULE_CODE,
    type: 'CAR_BOOKING_DISPATCHED',
    title: isReassign
      ? `Cập nhật điều xe ${before.bookingCode}`
      : `Đã điều xe cho chuyến ${before.bookingCode}`,
    message: `Xe ${dispatchedMeta.vehiclePlate}${dispatchedMeta.driverName ? ` — Tài xế ${dispatchedMeta.driverName}` : ''} đã được phân công cho chuyến đi của bạn.`,
    linkUrl: `/services/car-booking/${bookingId}`,
  }).catch(() => undefined);

  if (dispatchedMeta.driverUserId && dispatchedMeta.driverUserId !== before.requesterUserId) {
    await createNotification({
      userId: dispatchedMeta.driverUserId,
      moduleCode: CAR_BOOKING_MODULE_CODE,
      type: 'CAR_BOOKING_ASSIGNED',
      title: `Phân công lái xe ${before.bookingCode}`,
      message: `Bạn được điều phối lái xe ${dispatchedMeta.vehiclePlate} (${before.pickupLocation} → ${before.destination}).`,
      linkUrl: `/services/car-booking/${bookingId}`,
    }).catch(() => undefined);
  }

  return afterDetail;
}

export async function startCarTrip(
  auth: AuthContext,
  bookingId: number,
  input: StartTripInput,
): Promise<CarBookingDetailResult> {
  const beforeDetail = await getCarBookingDetail(auth, bookingId);
  const before = beforeDetail.booking;

  if (!before.canStart || !canTransitionCarBookingStatus(before.status, 'IN_PROGRESS')) {
    throw new AppError('INVALID_STATUS', 'Chỉ có thể bắt đầu chuyến đi khi phiếu ở trạng thái Đã điều xe.', 409);
  }

  const actualStartSql = formatMysqlDateTime(input.actualStartTime ?? new Date());
  const db = getDb();

  await db.transaction().execute(async (trx) => {
    const locked = await trx
      .selectFrom('car_bookings')
      .select(['id', 'status'])
      .where('id', '=', bookingId)
      .where('deleted_at', 'is', null)
      .forUpdate()
      .executeTakeFirst();

    if (!locked || locked.status !== 'DISPATCHED') {
      throw new AppError('INVALID_STATUS', 'Trạng thái chuyến đi đã thay đổi.', 409);
    }

    await trx
      .updateTable('car_bookings')
      .set({
        status: 'IN_PROGRESS',
        actual_start_time: actualStartSql,
        start_odometer_km: input.startOdometerKm,
        trip_notes: input.tripNotes ?? before.tripNotes,
        updated_by: auth.userId,
      })
      .where('id', '=', bookingId)
      .execute();

    await appendBookingActivity(trx, bookingId, auth.userId, 'STARTED', {
      actualStartTime: actualStartSql,
      startOdometerKm: input.startOdometerKm,
    });
  });

  const afterDetail = await getCarBookingDetail(auth, bookingId);
  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CAR_BOOKING_MODULE_CODE,
    action: 'CAR_BOOKING_STARTED',
    actionType: 'STATUS_CHANGE',
    entityType: CAR_BOOKING_ENTITY_TYPE,
    entityId: afterDetail.booking.id,
    entityCode: afterDetail.booking.bookingCode,
    entityLabel: afterDetail.booking.purpose,
    oldValues: buildBookingSnapshot(before),
    newValues: buildBookingSnapshot(afterDetail.booking),
  });
  return afterDetail;
}

export async function completeCarTrip(
  auth: AuthContext,
  bookingId: number,
  input: CompleteTripInput,
): Promise<CarBookingDetailResult> {
  const beforeDetail = await getCarBookingDetail(auth, bookingId);
  const before = beforeDetail.booking;

  if (!before.canComplete || !canTransitionCarBookingStatus(before.status, 'COMPLETED')) {
    throw new AppError('INVALID_STATUS', 'Chỉ có thể chốt hoàn thành chuyến đi đang ở trạng thái Đang thực hiện.', 409);
  }

  const startOdo = before.startOdometerKm ?? 0;
  if (input.endOdometerKm < startOdo) {
    throw new AppError(
      'INVALID_ODOMETER',
      `Số công-tơ-mét kết thúc (${input.endOdometerKm}) không được nhỏ hơn số lúc xuất phát (${startOdo}).`,
      400,
    );
  }

  const settlement = computeTripSettlement({
    startOdometerKm: startOdo,
    endOdometerKm: input.endOdometerKm,
    fuelCost: input.fuelCost,
    tollCost: input.tollCost,
    parkingCost: input.parkingCost,
    otherCost: input.otherCost,
  });

  const actualEndSql = formatMysqlDateTime(input.actualEndTime ?? new Date());
  if (before.actualStartTime) {
    const startActualMs = new Date(before.actualStartTime).getTime();
    const endActualMs = new Date(actualEndSql.replace(' ', 'T')).getTime();
    if (!Number.isNaN(startActualMs) && !Number.isNaN(endActualMs) && endActualMs < startActualMs) {
      throw new AppError(
        'INVALID_ACTUAL_END_TIME',
        'Thời gian kết thúc thực tế không được sớm hơn thời gian xuất phát thực tế.',
        400,
      );
    }
  }
  const db = getDb();

  await db.transaction().execute(async (trx) => {
    const locked = await trx
      .selectFrom('car_bookings')
      .select(['id', 'status', 'vehicle_id'])
      .where('id', '=', bookingId)
      .where('deleted_at', 'is', null)
      .forUpdate()
      .executeTakeFirst();

    if (!locked || locked.status !== 'IN_PROGRESS') {
      throw new AppError('INVALID_STATUS', 'Chuyến đi không còn ở trạng thái Đang thực hiện.', 409);
    }

    await trx
      .updateTable('car_bookings')
      .set({
        status: 'COMPLETED',
        actual_end_time: actualEndSql,
        end_odometer_km: input.endOdometerKm,
        actual_distance_km: settlement.actualDistanceKm,
        fuel_cost: settlement.fuelCost,
        toll_cost: settlement.tollCost,
        parking_cost: settlement.parkingCost,
        other_cost: settlement.otherCost,
        total_cost: settlement.totalCost,
        trip_notes: input.tripNotes ?? before.tripNotes,
        updated_by: auth.userId,
      })
      .where('id', '=', bookingId)
      .execute();

    if (locked.vehicle_id) {
      await trx
        .updateTable('company_vehicles')
        .set({
          current_odometer_km: sql`GREATEST(current_odometer_km, ${input.endOdometerKm})`,
          updated_by: auth.userId,
        })
        .where('id', '=', Number(locked.vehicle_id))
        .execute();
    }

    await appendBookingActivity(trx, bookingId, auth.userId, 'COMPLETED', {
      actualEndTime: actualEndSql,
      endOdometerKm: input.endOdometerKm,
      actualDistanceKm: settlement.actualDistanceKm,
      totalCost: settlement.totalCost,
    });
  });

  const afterDetail = await getCarBookingDetail(auth, bookingId);
  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CAR_BOOKING_MODULE_CODE,
    action: 'CAR_BOOKING_COMPLETED',
    actionType: 'STATUS_CHANGE',
    entityType: CAR_BOOKING_ENTITY_TYPE,
    entityId: afterDetail.booking.id,
    entityCode: afterDetail.booking.bookingCode,
    entityLabel: afterDetail.booking.purpose,
    oldValues: buildBookingSnapshot(before),
    newValues: buildBookingSnapshot(afterDetail.booking),
  });

  await createNotification({
    userId: before.requesterUserId,
    moduleCode: CAR_BOOKING_MODULE_CODE,
    type: 'CAR_BOOKING_COMPLETED',
    title: `Chuyến đi ${before.bookingCode} đã hoàn thành`,
    message: `Chuyến đi đã chốt ${settlement.actualDistanceKm} km. Bạn có thể đánh giá chất lượng phục vụ trên hồ sơ chuyến.`,
    linkUrl: `/services/car-booking/${bookingId}`,
  }).catch(() => undefined);

  return afterDetail;
}

export async function cancelCarBooking(
  auth: AuthContext,
  bookingId: number,
  input: CancelCarBookingInput,
): Promise<CarBookingDetailResult> {
  const beforeDetail = await getCarBookingDetail(auth, bookingId);
  const before = beforeDetail.booking;

  if (!before.canCancel || !canTransitionCarBookingStatus(before.status, 'CANCELLED')) {
    throw new AppError(
      'CANNOT_CANCEL_BOOKING',
      'Không thể hủy chuyến đi đã bắt đầu, đã hoàn thành hoặc đã kết thúc.',
      409,
    );
  }

  const db = getDb();
  await db.transaction().execute(async (trx) => {
    const locked = await trx
      .selectFrom('car_bookings')
      .select(['id', 'status', 'approval_request_id'])
      .where('id', '=', bookingId)
      .where('deleted_at', 'is', null)
      .forUpdate()
      .executeTakeFirst();

    if (!locked || !canTransitionCarBookingStatus(locked.status, 'CANCELLED')) {
      throw new AppError('CANNOT_CANCEL_BOOKING', 'Phiếu đặt xe đã thay đổi trạng thái.', 409);
    }

    await trx
      .updateTable('car_bookings')
      .set({
        status: 'CANCELLED',
        cancel_reason: input.cancelReason,
        cancelled_by: auth.userId,
        cancelled_at: new Date(),
        updated_by: auth.userId,
      })
      .where('id', '=', bookingId)
      .execute();

    if (locked.approval_request_id && locked.status === 'PENDING_APPROVAL') {
      await trx
        .updateTable('approval_requests')
        .set({ status: 'CANCELLED', completed_at: new Date() })
        .where('id', '=', Number(locked.approval_request_id))
        .where('status', '=', 'PENDING')
        .execute();
    }

    await appendBookingActivity(trx, bookingId, auth.userId, 'CANCELLED', {
      cancelReason: input.cancelReason,
    });
  });

  const afterDetail = await getCarBookingDetail(auth, bookingId);
  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CAR_BOOKING_MODULE_CODE,
    action: 'CAR_BOOKING_CANCELLED',
    actionType: 'CANCEL',
    entityType: CAR_BOOKING_ENTITY_TYPE,
    entityId: afterDetail.booking.id,
    entityCode: afterDetail.booking.bookingCode,
    entityLabel: afterDetail.booking.purpose,
    oldValues: buildBookingSnapshot(before),
    newValues: buildBookingSnapshot(afterDetail.booking),
    changeReason: input.cancelReason,
  });

  return afterDetail;
}

export async function rateCarBooking(
  auth: AuthContext,
  bookingId: number,
  input: RateCarBookingInput,
): Promise<CarBookingDetailResult> {
  const beforeDetail = await getCarBookingDetail(auth, bookingId);
  const before = beforeDetail.booking;

  if (!before.canRate) {
    throw new AppError(
      'CANNOT_RATE_BOOKING',
      'Chỉ người đặt xe mới có thể đánh giá một lần sau khi chuyến đi đã hoàn thành.',
      409,
    );
  }

  const db = getDb();
  await db
    .updateTable('car_bookings')
    .set({
      service_rating: input.serviceRating,
      service_feedback: input.serviceFeedback ?? null,
      updated_by: auth.userId,
    })
    .where('id', '=', bookingId)
    .execute();

  await appendBookingActivity(db, bookingId, auth.userId, 'RATED', {
    serviceRating: input.serviceRating,
    serviceFeedback: input.serviceFeedback ?? null,
  });

  const afterDetail = await getCarBookingDetail(auth, bookingId);
  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CAR_BOOKING_MODULE_CODE,
    action: 'CAR_BOOKING_RATED',
    actionType: 'UPDATE',
    entityType: CAR_BOOKING_ENTITY_TYPE,
    entityId: afterDetail.booking.id,
    entityCode: afterDetail.booking.bookingCode,
    entityLabel: afterDetail.booking.purpose,
    oldValues: buildBookingSnapshot(before),
    newValues: buildBookingSnapshot(afterDetail.booking),
  });
  return afterDetail;
}
