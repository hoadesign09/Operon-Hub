import { type Kysely, type Transaction } from 'kysely';
import {
  getDb,
  type DatabaseSchema,
  type RoomBookingStatus,
} from '@/config/database';
import { formatDateTimeVN } from '@/lib/portable/date-utils';
import {
  getCalendarYearBounds,
  parseOptionalYearParam,
} from '@/lib/portable/fiscal-year-utils';
import {
  buildPaginationMeta,
  parsePaginationParams,
  type PaginationMeta,
} from '@/lib/portable/pagination';
import { retryAsync } from '@/lib/portable/retry';
import { recordAuditLog } from '@/modules/audit/audit.service';
import { hasRequiredPermission, type AuthContext } from '@/modules/auth/auth.service';
import {
  assertBranchAccess,
  canAccessBranch,
  getBranchScopeIds,
} from '@/modules/auth/branch-scope';
import { createNotification } from '@/modules/notifications/notifications.service';
import type {
  CancelRoomBookingInput,
  CreateMeetingRoomInput,
  CreateRoomBookingInput,
  UpdateMeetingRoomInput,
  UpdateRoomBookingInput,
} from '@/modules/hrm/office/meeting-rooms.schema';
import {
  formatMysqlDateTime,
  normalizeEquipmentList,
  parseEquipmentJson,
  resolveBookingLifecycleStatus,
  validateBookingTimeRange,
  validateRoomCapacity,
} from '@/modules/hrm/office/room-booking-validator';
import { AppError } from '@/shared/api-response';

type DbExecutor = Kysely<DatabaseSchema> | Transaction<DatabaseSchema>;

export interface MeetingRoomItem {
  id: number;
  branchId: number;
  branchCode: string;
  branchName: string;
  branchNameEn: string | null;
  code: string;
  name: string;
  nameEn: string | null;
  floor: string | null;
  capacity: number;
  equipment: string[];
  description: string | null;
  isActive: boolean;
  upcomingBookingsCount: number;
  createdAt: string;
}

export interface MeetingRoomStats {
  total: number;
  active: number;
  inactive: number;
  todayBookings: number;
}

export interface RoomBookingItem {
  id: number;
  roomId: number;
  roomCode: string;
  roomName: string;
  roomNameEn: string | null;
  roomFloor: string | null;
  roomCapacity: number;
  branchId: number;
  branchCode: string;
  branchName: string;
  branchNameEn: string | null;
  bookedByEmployeeId: number;
  bookedByEmployeeCode: string;
  bookedByEmployeeName: string;
  bookedByDepartmentName: string;
  bookedByDepartmentNameEn: string | null;
  bookedByUserId: number | null;
  title: string;
  startTime: string;
  endTime: string;
  attendeesCount: number;
  status: RoomBookingStatus;
  cancelReason: string | null;
  cancelledByName: string | null;
  cancelledAt: string | null;
  note: string | null;
  canEdit: boolean;
  canCancel: boolean;
  canEditOrCancel: boolean;
  createdAt: string;
}

const ROOM_BOOKING_STATUS_SYNC_COOLDOWN_MS = 30_000;

let inFlightStatusSync: Promise<void> | null = null;
let lastStatusSyncAt = 0;

export function resetRoomBookingSyncCooldown(): void {
  lastStatusSyncAt = 0;
}

function isMysqlDeadlockError(error: unknown): boolean {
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

/**
 * Đồng bộ trạng thái vòng đời lịch đặt phòng theo thời gian thực (PENDING -> IN_PROGRESS -> DONE).
 * Thiết kế chống Deadlock InnoDB & giảm Write-on-GET:
 * - Áp dụng TTL cooldown 30s cho các lời gọi GET liên tiếp (tự bypass khi `force: true` hoặc trong Vitest).
 * - Gộp single-flight các lời gọi đồng thời trong cùng tiến trình.
 * - Chỉ đọc nhẹ các bản ghi ứng viên trước; nếu không có dòng nào đến hạn thì KHÔNG phát sinh lệnh UPDATE.
 * - Thực thi UPDATE tuần tự theo danh sách ID sắp tăng dần (không chạy song song Promise.all trên cùng bảng) kèm retryAsync nếu gặp deadlock ngoại vi.
 */
async function syncRoomBookingStatuses(
  now: Date = new Date(),
  options: { force?: boolean } = {},
): Promise<void> {
  const shouldBypassCooldown = options.force === true || process.env.VITEST === 'true';
  if (
    !shouldBypassCooldown &&
    lastStatusSyncAt > 0 &&
    Date.now() - lastStatusSyncAt < ROOM_BOOKING_STATUS_SYNC_COOLDOWN_MS
  ) {
    return;
  }

  if (inFlightStatusSync) {
    return inFlightStatusSync;
  }

  const runSync = async (): Promise<void> => {
    const db = getDb();
    const nowSql = formatMysqlDateTime(now);
    const nowMs = now.getTime();

    const candidates = await db
      .selectFrom('room_bookings')
      .select(['id', 'status', 'start_time', 'end_time'])
      .where('deleted_at', 'is', null)
      .where('status', 'in', ['PENDING', 'IN_PROGRESS'])
      .where('start_time', '<=', nowSql)
      .orderBy('id', 'asc')
      .execute();

    if (candidates.length === 0) {
      lastStatusSyncAt = Date.now();
      return;
    }

    const toDoneIds: number[] = [];
    const toInProgressIds: number[] = [];

    for (const row of candidates) {
      const endMs = new Date(row.end_time).getTime();
      const startMs = new Date(row.start_time).getTime();
      if (!Number.isNaN(endMs) && endMs <= nowMs) {
        toDoneIds.push(Number(row.id));
      } else if (
        row.status === 'PENDING' &&
        !Number.isNaN(startMs) &&
        startMs <= nowMs &&
        (Number.isNaN(endMs) || endMs > nowMs)
      ) {
        toInProgressIds.push(Number(row.id));
      }
    }

    if (toDoneIds.length === 0 && toInProgressIds.length === 0) {
      lastStatusSyncAt = Date.now();
      return;
    }

    await retryAsync(
      async () => {
        if (toDoneIds.length > 0) {
          await db
            .updateTable('room_bookings')
            .set({ status: 'DONE' })
            .where('id', 'in', toDoneIds)
            .where('deleted_at', 'is', null)
            .where('status', 'in', ['PENDING', 'IN_PROGRESS'])
            .execute();
        }
        if (toInProgressIds.length > 0) {
          await db
            .updateTable('room_bookings')
            .set({ status: 'IN_PROGRESS' })
            .where('id', 'in', toInProgressIds)
            .where('deleted_at', 'is', null)
            .where('status', '=', 'PENDING')
            .execute();
        }
      },
      {
        retries: 3,
        baseDelayMs: 40,
        shouldRetry: isMysqlDeadlockError,
      },
    );

    lastStatusSyncAt = Date.now();
  };

  inFlightStatusSync = runSync().finally(() => {
    inFlightStatusSync = null;
  });
  return inFlightStatusSync;
}

function assertBranchAllowed(auth: AuthContext, branchId: number): void {
  assertBranchAccess(
    auth,
    branchId,
    'Không tìm thấy phòng họp hoặc chi nhánh yêu cầu.',
  );
}

async function resolveSelfEmployee(
  userId: number,
  executor: DbExecutor = getDb(),
): Promise<{
  id: number;
  branchId: number;
  fullName: string;
} | null> {
  const row = await executor
    .selectFrom('employees')
    .select(['id', 'branch_id', 'full_name'])
    .where('user_id', '=', userId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();

  if (!row) {
    return null;
  }
  return {
    id: Number(row.id),
    branchId: Number(row.branch_id),
    fullName: row.full_name,
  };
}

function toIsoString(val: Date | string | null | undefined): string | null {
  if (!val) {
    return null;
  }
  const d = val instanceof Date ? val : new Date(val);
  return Number.isNaN(d.getTime()) ? String(val) : d.toISOString();
}

async function loadMeetingRoomSnapshot(
  executor: DbExecutor,
  id: number,
): Promise<Record<string, unknown> | null> {
  const row = await executor
    .selectFrom('meeting_rooms')
    .select([
      'id',
      'branch_id',
      'code',
      'name',
      'name_en',
      'floor',
      'capacity',
      'equipment_json',
      'description',
      'is_active',
      'deleted_at',
    ])
    .where('id', '=', id)
    .executeTakeFirst();

  if (!row) {
    return null;
  }
  return {
    id: Number(row.id),
    branchId: Number(row.branch_id),
    code: row.code,
    name: row.name,
    nameEn: row.name_en ?? null,
    floor: row.floor ?? null,
    capacity: Number(row.capacity),
    equipment: parseEquipmentJson(row.equipment_json),
    description: row.description ?? null,
    isActive: Number(row.is_active) === 1,
    deletedAt: toIsoString(row.deleted_at),
  };
}

async function loadRoomBookingSnapshot(
  executor: DbExecutor,
  id: number,
): Promise<Record<string, unknown> | null> {
  const row = await executor
    .selectFrom('room_bookings')
    .select([
      'id',
      'room_id',
      'booked_by_employee_id',
      'title',
      'start_time',
      'end_time',
      'attendees_count',
      'status',
      'cancel_reason',
      'cancelled_by',
      'cancelled_at',
      'note',
      'deleted_at',
    ])
    .where('id', '=', id)
    .executeTakeFirst();

  if (!row) {
    return null;
  }
  return {
    id: Number(row.id),
    roomId: Number(row.room_id),
    bookedByEmployeeId: Number(row.booked_by_employee_id),
    title: row.title,
    startTime: toIsoString(row.start_time),
    endTime: toIsoString(row.end_time),
    attendeesCount: Number(row.attendees_count),
    status: row.status,
    cancelReason: row.cancel_reason ?? null,
    cancelledBy: row.cancelled_by !== null ? Number(row.cancelled_by) : null,
    cancelledAt: toIsoString(row.cancelled_at),
    note: row.note ?? null,
    deletedAt: toIsoString(row.deleted_at),
  };
}

export async function listMeetingRooms(
  auth: AuthContext,
  query: {
    branchId?: string | null;
    isActive?: string | null;
    minCapacity?: string | null;
    search?: string | null;
    page?: string | null;
    limit?: string | null;
  },
): Promise<{ items: MeetingRoomItem[]; stats: MeetingRoomStats; meta: PaginationMeta }> {
  const db = getDb();
  const pagination = parsePaginationParams(
    { page: query.page, limit: query.limit },
    { defaultLimit: 50, maxLimit: 100 },
  );

  const requestedBranchId = query.branchId ? Number(query.branchId) : null;
  if (
    requestedBranchId &&
    Number.isInteger(requestedBranchId) &&
    requestedBranchId > 0 &&
    !canAccessBranch(auth, requestedBranchId)
  ) {
    return {
      items: [],
      stats: { total: 0, active: 0, inactive: 0, todayBookings: 0 },
      meta: buildPaginationMeta(0, pagination.page, pagination.limit),
    };
  }

  let baseQuery = db
    .selectFrom('meeting_rooms')
    .innerJoin('branches', 'branches.id', 'meeting_rooms.branch_id')
    .where('meeting_rooms.deleted_at', 'is', null);

  const branchScopeIds = getBranchScopeIds(auth);
  if (branchScopeIds !== null) {
    baseQuery = baseQuery.where('meeting_rooms.branch_id', 'in', branchScopeIds);
  }

  if (requestedBranchId && Number.isInteger(requestedBranchId) && requestedBranchId > 0) {
    baseQuery = baseQuery.where('meeting_rooms.branch_id', '=', requestedBranchId);
  }

  if (query.isActive === 'true' || query.isActive === '1') {
    baseQuery = baseQuery.where('meeting_rooms.is_active', '=', 1);
  } else if (query.isActive === 'false' || query.isActive === '0') {
    baseQuery = baseQuery.where('meeting_rooms.is_active', '=', 0);
  }

  const minCap = query.minCapacity ? Number(query.minCapacity) : null;
  if (minCap && Number.isInteger(minCap) && minCap > 0) {
    baseQuery = baseQuery.where('meeting_rooms.capacity', '>=', minCap);
  }

  const keyword = query.search?.trim();
  if (keyword) {
    const like = `%${keyword}%`;
    baseQuery = baseQuery.where((eb) =>
      eb.or([
        eb('meeting_rooms.code', 'like', like),
        eb('meeting_rooms.name', 'like', like),
        eb('meeting_rooms.floor', 'like', like),
      ]),
    );
  }

  const now = new Date();
  await syncRoomBookingStatuses(now);
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
  const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);

  let statsRoomsQuery = db
    .selectFrom('meeting_rooms')
    .where('meeting_rooms.deleted_at', 'is', null);
  let todayBookingsQuery = db
    .selectFrom('room_bookings')
    .innerJoin('meeting_rooms', 'meeting_rooms.id', 'room_bookings.room_id')
    .where('room_bookings.deleted_at', 'is', null)
    .where('meeting_rooms.deleted_at', 'is', null)
    .where('room_bookings.status', '!=', 'CANCELLED')
    .where('room_bookings.start_time', '<=', formatMysqlDateTime(todayEnd))
    .where('room_bookings.end_time', '>=', formatMysqlDateTime(todayStart));

  if (branchScopeIds !== null) {
    statsRoomsQuery = statsRoomsQuery.where('meeting_rooms.branch_id', 'in', branchScopeIds);
    todayBookingsQuery = todayBookingsQuery.where('meeting_rooms.branch_id', 'in', branchScopeIds);
  }
  if (requestedBranchId && Number.isInteger(requestedBranchId) && requestedBranchId > 0) {
    statsRoomsQuery = statsRoomsQuery.where('meeting_rooms.branch_id', '=', requestedBranchId);
    todayBookingsQuery = todayBookingsQuery.where('meeting_rooms.branch_id', '=', requestedBranchId);
  }

  const [countRow, rows, allRoomStatusRows, todayCountRow] = await Promise.all([
    baseQuery.select((eb) => eb.fn.count<number>('meeting_rooms.id').as('total')).executeTakeFirst(),
    baseQuery
      .select([
        'meeting_rooms.id',
        'meeting_rooms.branch_id',
        'branches.code as branch_code',
        'branches.name as branch_name',
        'branches.name_en as branch_name_en',
        'meeting_rooms.code',
        'meeting_rooms.name',
        'meeting_rooms.name_en',
        'meeting_rooms.floor',
        'meeting_rooms.capacity',
        'meeting_rooms.equipment_json',
        'meeting_rooms.description',
        'meeting_rooms.is_active',
        'meeting_rooms.created_at',
      ])
      .orderBy('meeting_rooms.is_active', 'desc')
      .orderBy('meeting_rooms.code', 'asc')
      .limit(pagination.limit)
      .offset(pagination.offset)
      .execute(),
    statsRoomsQuery.select(['meeting_rooms.is_active']).execute(),
    todayBookingsQuery
      .select((eb) => eb.fn.count<number>('room_bookings.id').as('total'))
      .executeTakeFirst(),
  ]);

  const roomIds = rows.map((r) => Number(r.id));
  const upcomingMap = new Map<number, number>();
  if (roomIds.length > 0) {
    const upcomingRows = await db
      .selectFrom('room_bookings')
      .select(['room_id', (eb) => eb.fn.count<number>('id').as('cnt')])
      .where('room_id', 'in', roomIds)
      .where('status', 'in', ['PENDING', 'IN_PROGRESS'])
      .where('deleted_at', 'is', null)
      .where('end_time', '>', formatMysqlDateTime(now))
      .groupBy('room_id')
      .execute();
    for (const u of upcomingRows) {
      upcomingMap.set(Number(u.room_id), Number(u.cnt));
    }
  }

  const activeCount = allRoomStatusRows.filter((r) => Number(r.is_active) === 1).length;
  const totalRooms = allRoomStatusRows.length;

  const items: MeetingRoomItem[] = rows.map((r) => ({
    id: Number(r.id),
    branchId: Number(r.branch_id),
    branchCode: r.branch_code,
    branchName: r.branch_name,
    branchNameEn: r.branch_name_en ?? null,
    code: r.code,
    name: r.name,
    nameEn: r.name_en ?? null,
    floor: r.floor,
    capacity: Number(r.capacity),
    equipment: parseEquipmentJson(r.equipment_json),
    description: r.description,
    isActive: Number(r.is_active) === 1,
    upcomingBookingsCount: upcomingMap.get(Number(r.id)) ?? 0,
    createdAt: toIsoString(r.created_at) ?? new Date().toISOString(),
  }));

  return {
    items,
    stats: {
      total: totalRooms,
      active: activeCount,
      inactive: totalRooms - activeCount,
      todayBookings: Number(todayCountRow?.total ?? 0),
    },
    meta: buildPaginationMeta(Number(countRow?.total ?? 0), pagination.page, pagination.limit),
  };
}

export async function listAvailableMeetingRooms(
  auth: AuthContext,
  query: {
    startTime: string;
    endTime: string;
    branchId?: string | null;
    excludeBookingId?: string | null;
  },
): Promise<{
  availableRooms: MeetingRoomItem[];
  totalActiveRooms: number;
  busyRoomsCount: number;
}> {
  const { start, end } = validateBookingTimeRange(query.startTime, query.endTime);
  const db = getDb();
  const now = new Date();
  await syncRoomBookingStatuses(now);

  const requestedBranchId = query.branchId ? Number(query.branchId) : null;
  if (
    requestedBranchId &&
    Number.isInteger(requestedBranchId) &&
    requestedBranchId > 0 &&
    !canAccessBranch(auth, requestedBranchId)
  ) {
    return { availableRooms: [], totalActiveRooms: 0, busyRoomsCount: 0 };
  }

  let validatedExcludeId: number | null = null;
  const rawExcludeId = query.excludeBookingId ? Number(query.excludeBookingId) : null;
  if (rawExcludeId && Number.isInteger(rawExcludeId) && rawExcludeId > 0) {
    const excludeRow = await db
      .selectFrom('room_bookings')
      .innerJoin('meeting_rooms', 'meeting_rooms.id', 'room_bookings.room_id')
      .select(['room_bookings.id', 'room_bookings.booked_by_employee_id', 'meeting_rooms.branch_id'])
      .where('room_bookings.id', '=', rawExcludeId)
      .where('room_bookings.deleted_at', 'is', null)
      .executeTakeFirst();

    if (excludeRow) {
      const selfEmp = await resolveSelfEmployee(auth.userId, db);
      if (
        canManageBooking(
          auth,
          selfEmp?.id ?? null,
          Number(excludeRow.booked_by_employee_id),
          Number(excludeRow.branch_id),
        )
      ) {
        validatedExcludeId = Number(excludeRow.id);
      }
    }
  }

  let roomsQuery = db
    .selectFrom('meeting_rooms')
    .innerJoin('branches', 'branches.id', 'meeting_rooms.branch_id')
    .where('meeting_rooms.deleted_at', 'is', null)
    .where('meeting_rooms.is_active', '=', 1);

  const branchScopeIds = getBranchScopeIds(auth);
  if (branchScopeIds !== null) {
    roomsQuery = roomsQuery.where('meeting_rooms.branch_id', 'in', branchScopeIds);
  }

  if (requestedBranchId && Number.isInteger(requestedBranchId) && requestedBranchId > 0) {
    roomsQuery = roomsQuery.where('meeting_rooms.branch_id', '=', requestedBranchId);
  }

  const activeRooms = await roomsQuery
    .select([
      'meeting_rooms.id',
      'meeting_rooms.branch_id',
      'branches.code as branch_code',
      'branches.name as branch_name',
      'branches.name_en as branch_name_en',
      'meeting_rooms.code',
      'meeting_rooms.name',
      'meeting_rooms.name_en',
      'meeting_rooms.floor',
      'meeting_rooms.capacity',
      'meeting_rooms.equipment_json',
      'meeting_rooms.description',
      'meeting_rooms.is_active',
      'meeting_rooms.created_at',
    ])
    .orderBy('meeting_rooms.code', 'asc')
    .execute();

  if (activeRooms.length === 0) {
    return { availableRooms: [], totalActiveRooms: 0, busyRoomsCount: 0 };
  }

  const roomIds = activeRooms.map((r) => Number(r.id));
  const startSql = formatMysqlDateTime(start);
  const endSql = formatMysqlDateTime(end);

  let conflictQuery = db
    .selectFrom('room_bookings')
    .select(['room_id'])
    .distinct()
    .where('room_id', 'in', roomIds)
    .where('status', '!=', 'CANCELLED')
    .where('deleted_at', 'is', null)
    .where('start_time', '<', endSql)
    .where('end_time', '>', startSql);

  if (validatedExcludeId !== null) {
    conflictQuery = conflictQuery.where('id', '!=', validatedExcludeId);
  }

  const busyRows = await conflictQuery.execute();
  const busyRoomIdSet = new Set(busyRows.map((b) => Number(b.room_id)));

  const availableRooms: MeetingRoomItem[] = activeRooms
    .filter((r) => !busyRoomIdSet.has(Number(r.id)))
    .map((r) => ({
      id: Number(r.id),
      branchId: Number(r.branch_id),
      branchCode: r.branch_code,
      branchName: r.branch_name,
      branchNameEn: r.branch_name_en ?? null,
      code: r.code,
      name: r.name,
      nameEn: r.name_en ?? null,
      floor: r.floor,
      capacity: Number(r.capacity),
      equipment: parseEquipmentJson(r.equipment_json),
      description: r.description,
      isActive: true,
      upcomingBookingsCount: 0,
      createdAt: toIsoString(r.created_at) ?? new Date().toISOString(),
    }));

  return {
    availableRooms,
    totalActiveRooms: activeRooms.length,
    busyRoomsCount: busyRoomIdSet.size,
  };
}

export async function getMeetingRoomDetail(
  id: number,
  auth: AuthContext,
  options?: { skipSync?: boolean },
): Promise<MeetingRoomItem> {
  const db = getDb();
  const row = await db
    .selectFrom('meeting_rooms')
    .innerJoin('branches', 'branches.id', 'meeting_rooms.branch_id')
    .select([
      'meeting_rooms.id',
      'meeting_rooms.branch_id',
      'branches.code as branch_code',
      'branches.name as branch_name',
      'branches.name_en as branch_name_en',
      'meeting_rooms.code',
      'meeting_rooms.name',
      'meeting_rooms.name_en',
      'meeting_rooms.floor',
      'meeting_rooms.capacity',
      'meeting_rooms.equipment_json',
      'meeting_rooms.description',
      'meeting_rooms.is_active',
      'meeting_rooms.created_at',
    ])
    .where('meeting_rooms.id', '=', id)
    .where('meeting_rooms.deleted_at', 'is', null)
    .executeTakeFirst();

  if (!row) {
    throw new AppError('MEETING_ROOM_NOT_FOUND', 'Không tìm thấy phòng họp.', 404);
  }

  assertBranchAllowed(auth, Number(row.branch_id));

  const now = new Date();
  if (!options?.skipSync) {
    await syncRoomBookingStatuses(now);
  }

  const upcomingRow = await db
    .selectFrom('room_bookings')
    .select((eb) => eb.fn.count<number>('id').as('total'))
    .where('room_id', '=', id)
    .where('status', 'in', ['PENDING', 'IN_PROGRESS'])
    .where('deleted_at', 'is', null)
    .where('end_time', '>', formatMysqlDateTime(now))
    .executeTakeFirst();

  return {
    id: Number(row.id),
    branchId: Number(row.branch_id),
    branchCode: row.branch_code,
    branchName: row.branch_name,
    branchNameEn: row.branch_name_en ?? null,
    code: row.code,
    name: row.name,
    nameEn: row.name_en ?? null,
    floor: row.floor,
    capacity: Number(row.capacity),
    equipment: parseEquipmentJson(row.equipment_json),
    description: row.description,
    isActive: Number(row.is_active) === 1,
    upcomingBookingsCount: Number(upcomingRow?.total ?? 0),
    createdAt: toIsoString(row.created_at) ?? new Date().toISOString(),
  };
}

export async function createMeetingRoom(
  input: CreateMeetingRoomInput,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<MeetingRoomItem> {
  assertBranchAllowed(auth, input.branchId);
  const db = getDb();

  const normalizedCode = input.code.trim().toUpperCase();
  const equipment = normalizeEquipmentList(input.equipment);

  const roomId = await db.transaction().execute(async (trx) => {
    const branch = await trx
      .selectFrom('branches')
      .select(['id'])
      .where('id', '=', input.branchId)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    if (!branch) {
      throw new AppError('BRANCH_NOT_FOUND', 'Chi nhánh không tồn tại.', 404);
    }

    const duplicate = await trx
      .selectFrom('meeting_rooms')
      .select(['id'])
      .where('code', '=', normalizedCode)
      .executeTakeFirst();
    if (duplicate) {
      throw new AppError(
        'MEETING_ROOM_CODE_EXISTS',
        `Mã phòng họp "${normalizedCode}" đã tồn tại trong hệ thống.`,
        409,
      );
    }

    const inserted = await trx
      .insertInto('meeting_rooms')
      .values({
        branch_id: input.branchId,
        code: normalizedCode,
        name: input.name.trim(),
        name_en: input.nameEn?.trim() || null,
        floor: input.floor?.trim() || null,
        capacity: input.capacity,
        equipment_json: JSON.stringify(equipment),
        description: input.description?.trim() || null,
        is_active: input.isActive ? 1 : 0,
        created_by: auth.userId,
        updated_by: auth.userId,
      })
      .executeTakeFirstOrThrow();

    const createdId = Number(inserted.insertId);
    const snapshotAfter = await loadMeetingRoomSnapshot(trx, createdId);

    await recordAuditLog({
      userId: auth.userId,
      moduleCode: 'hrm',
      action: 'MEETING_ROOM_CREATE',
      actionType: 'CREATE',
      entityType: 'meeting_rooms',
      entityId: String(createdId),
      entityCode: normalizedCode,
      entityLabel: input.name.trim(),
      oldValues: null,
      newValues: snapshotAfter,
      ipAddress,
      trx,
    });

    return createdId;
  });

  return getMeetingRoomDetail(roomId, auth, { skipSync: true });
}

export async function updateMeetingRoom(
  id: number,
  input: UpdateMeetingRoomInput,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<MeetingRoomItem> {
  const db = getDb();
  const now = new Date();
  await syncRoomBookingStatuses(now, { force: true });

  await db.transaction().execute(async (trx) => {
    const locked = await trx
      .selectFrom('meeting_rooms')
      .select([
        'id',
        'branch_id',
        'code',
        'name',
        'name_en',
        'floor',
        'capacity',
        'equipment_json',
        'description',
        'is_active',
      ])
      .where('id', '=', id)
      .where('deleted_at', 'is', null)
      .forUpdate()
      .executeTakeFirst();

    if (!locked) {
      throw new AppError('MEETING_ROOM_NOT_FOUND', 'Không tìm thấy phòng họp.', 404);
    }

    assertBranchAllowed(auth, Number(locked.branch_id));
    const snapshotBefore = await loadMeetingRoomSnapshot(trx, id);

    if (input.branchId !== undefined && input.branchId !== Number(locked.branch_id)) {
      assertBranchAllowed(auth, input.branchId);
      const branch = await trx
        .selectFrom('branches')
        .select(['id'])
        .where('id', '=', input.branchId)
        .where('deleted_at', 'is', null)
        .executeTakeFirst();
      if (!branch) {
        throw new AppError('BRANCH_NOT_FOUND', 'Chi nhánh đích không tồn tại.', 404);
      }

      const upcomingRow = await trx
        .selectFrom('room_bookings')
        .select((eb) => eb.fn.count<number>('id').as('total'))
        .where('room_id', '=', id)
        .where('status', 'in', ['PENDING', 'IN_PROGRESS'])
        .where('deleted_at', 'is', null)
        .where('end_time', '>', formatMysqlDateTime(now))
        .executeTakeFirst();
      if (Number(upcomingRow?.total ?? 0) > 0) {
        throw new AppError(
          'ROOM_HAS_UPCOMING_BOOKINGS',
          'Không thể chuyển chi nhánh phòng họp khi đang có lịch đặt sắp tới hoặc đang diễn ra.',
          409,
        );
      }
    }

    if (input.capacity !== undefined && input.capacity < Number(locked.capacity)) {
      const maxBookedRow = await trx
        .selectFrom('room_bookings')
        .select((eb) => eb.fn.max<number>('attendees_count').as('max_attendees'))
        .where('room_id', '=', id)
        .where('status', 'in', ['PENDING', 'IN_PROGRESS'])
        .where('deleted_at', 'is', null)
        .where('end_time', '>', formatMysqlDateTime(now))
        .executeTakeFirst();
      const maxAttendees = Number(maxBookedRow?.max_attendees ?? 0);
      if (maxAttendees > input.capacity) {
        throw new AppError(
          'ROOM_CAPACITY_CONFLICT',
          `Không thể giảm sức chứa xuống ${input.capacity} người vì phòng đang có lịch đặt sắp tới với ${maxAttendees} người tham dự.`,
          409,
        );
      }
    }

    let normalizedCode = locked.code;
    if (input.code !== undefined) {
      normalizedCode = input.code.trim().toUpperCase();
      if (normalizedCode !== locked.code) {
        const dup = await trx
          .selectFrom('meeting_rooms')
          .select(['id'])
          .where('code', '=', normalizedCode)
          .where('id', '!=', id)
          .executeTakeFirst();
        if (dup) {
          throw new AppError(
            'MEETING_ROOM_CODE_EXISTS',
            `Mã phòng họp "${normalizedCode}" đã được sử dụng.`,
            409,
          );
        }
      }
    }

    const nextName = input.name !== undefined ? input.name.trim() : locked.name;
    await trx
      .updateTable('meeting_rooms')
      .set({
        branch_id: input.branchId ?? Number(locked.branch_id),
        code: normalizedCode,
        name: nextName,
        name_en: input.nameEn !== undefined ? input.nameEn?.trim() || null : locked.name_en,
        floor: input.floor !== undefined ? input.floor?.trim() || null : locked.floor,
        capacity: input.capacity ?? Number(locked.capacity),
        equipment_json:
          input.equipment !== undefined
            ? JSON.stringify(normalizeEquipmentList(input.equipment))
            : JSON.stringify(parseEquipmentJson(locked.equipment_json)),
        description:
          input.description !== undefined ? input.description?.trim() || null : locked.description,
        is_active:
          input.isActive !== undefined ? (input.isActive ? 1 : 0) : Number(locked.is_active),
        updated_by: auth.userId,
      })
      .where('id', '=', id)
      .where('deleted_at', 'is', null)
      .execute();

    const snapshotAfter = await loadMeetingRoomSnapshot(trx, id);
    await recordAuditLog({
      userId: auth.userId,
      moduleCode: 'hrm',
      action: 'MEETING_ROOM_UPDATE',
      actionType: 'UPDATE',
      entityType: 'meeting_rooms',
      entityId: String(id),
      entityCode: normalizedCode,
      entityLabel: nextName,
      oldValues: snapshotBefore,
      newValues: snapshotAfter,
      ipAddress,
      trx,
    });
  });

  return getMeetingRoomDetail(id, auth, { skipSync: true });
}

export async function deleteMeetingRoom(
  id: number,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<void> {
  const db = getDb();
  const now = new Date();
  await syncRoomBookingStatuses(now, { force: true });

  await db.transaction().execute(async (trx) => {
    const locked = await trx
      .selectFrom('meeting_rooms')
      .select(['id', 'branch_id', 'code', 'name'])
      .where('id', '=', id)
      .where('deleted_at', 'is', null)
      .forUpdate()
      .executeTakeFirst();

    if (!locked) {
      throw new AppError('MEETING_ROOM_NOT_FOUND', 'Không tìm thấy phòng họp.', 404);
    }

    assertBranchAllowed(auth, Number(locked.branch_id));
    const snapshotBefore = await loadMeetingRoomSnapshot(trx, id);

    const upcoming = await trx
      .selectFrom('room_bookings')
      .select((eb) => eb.fn.count<number>('id').as('total'))
      .where('room_id', '=', id)
      .where('status', 'in', ['PENDING', 'IN_PROGRESS'])
      .where('deleted_at', 'is', null)
      .where('end_time', '>', formatMysqlDateTime(now))
      .executeTakeFirst();

    const upcomingCount = Number(upcoming?.total ?? 0);
    if (upcomingCount > 0) {
      throw new AppError(
        'ROOM_HAS_UPCOMING_BOOKINGS',
        `Không thể xóa phòng họp đang có ${upcomingCount} lịch đặt sắp tới. Vui lòng hủy các lịch đó hoặc tạm ngưng hoạt động phòng.`,
        409,
      );
    }

    await trx
      .updateTable('meeting_rooms')
      .set({
        deleted_at: new Date(),
        is_active: 0,
        updated_by: auth.userId,
      })
      .where('id', '=', id)
      .where('deleted_at', 'is', null)
      .execute();

    const snapshotAfter = await loadMeetingRoomSnapshot(trx, id);
    await recordAuditLog({
      userId: auth.userId,
      moduleCode: 'hrm',
      action: 'MEETING_ROOM_DELETE',
      actionType: 'DELETE',
      entityType: 'meeting_rooms',
      entityId: String(id),
      entityCode: locked.code,
      entityLabel: locked.name,
      oldValues: snapshotBefore,
      newValues: snapshotAfter,
      ipAddress,
      trx,
    });
  });
}

function canManageBooking(
  auth: AuthContext,
  selfEmployeeId: number | null,
  bookingOwnerEmployeeId: number,
  bookingBranchId: number,
): boolean {
  if (selfEmployeeId !== null && bookingOwnerEmployeeId === selfEmployeeId) {
    return true;
  }
  if (!hasRequiredPermission(auth, 'hrm.rooms.manage')) {
    return false;
  }
  return canAccessBranch(auth, bookingBranchId);
}

export async function listRoomBookings(
  auth: AuthContext,
  query: {
    branchId?: string | null;
    roomId?: string | null;
    status?: string | null;
    dateFrom?: string | null;
    dateTo?: string | null;
    year?: string | null;
    mineOnly?: string | null;
    search?: string | null;
    page?: string | null;
    limit?: string | null;
  },
): Promise<{ items: RoomBookingItem[]; meta: PaginationMeta }> {
  const db = getDb();
  const now = new Date();
  await syncRoomBookingStatuses(now);

  const pagination = parsePaginationParams(
    { page: query.page, limit: query.limit },
    { defaultLimit: 100, maxLimit: 500 },
  );

  const requestedBranchId = query.branchId ? Number(query.branchId) : null;
  if (
    requestedBranchId &&
    Number.isInteger(requestedBranchId) &&
    requestedBranchId > 0 &&
    !canAccessBranch(auth, requestedBranchId)
  ) {
    return {
      items: [],
      meta: buildPaginationMeta(0, pagination.page, pagination.limit),
    };
  }

  const selfEmployee = await resolveSelfEmployee(auth.userId);
  const mineOnly = query.mineOnly === 'true' || query.mineOnly === '1';

  if (mineOnly && !selfEmployee) {
    return {
      items: [],
      meta: buildPaginationMeta(0, pagination.page, pagination.limit),
    };
  }

  let baseQuery = db
    .selectFrom('room_bookings')
    .innerJoin('meeting_rooms', 'meeting_rooms.id', 'room_bookings.room_id')
    .innerJoin('branches', 'branches.id', 'meeting_rooms.branch_id')
    .innerJoin('employees', 'employees.id', 'room_bookings.booked_by_employee_id')
    .innerJoin('departments', 'departments.id', 'employees.department_id')
    .leftJoin('users as canceller', 'canceller.id', 'room_bookings.cancelled_by')
    .where('room_bookings.deleted_at', 'is', null);

  const branchScopeIds = getBranchScopeIds(auth);
  if (branchScopeIds !== null) {
    baseQuery = baseQuery.where('meeting_rooms.branch_id', 'in', branchScopeIds);
  }

  if (requestedBranchId && Number.isInteger(requestedBranchId) && requestedBranchId > 0) {
    baseQuery = baseQuery.where('meeting_rooms.branch_id', '=', requestedBranchId);
  }

  const roomIdNum = query.roomId ? Number(query.roomId) : null;
  if (roomIdNum && Number.isInteger(roomIdNum) && roomIdNum > 0) {
    baseQuery = baseQuery.where('room_bookings.room_id', '=', roomIdNum);
  }

  if (
    query.status === 'PENDING' ||
    query.status === 'IN_PROGRESS' ||
    query.status === 'CANCELLED' ||
    query.status === 'DONE'
  ) {
    baseQuery = baseQuery.where('room_bookings.status', '=', query.status);
  } else if (query.status === 'ACTIVE') {
    baseQuery = baseQuery.where('room_bookings.status', '!=', 'CANCELLED');
  }

  if (query.dateFrom && /^\d{4}-\d{2}-\d{2}$/.test(query.dateFrom.trim())) {
    baseQuery = baseQuery.where('room_bookings.end_time', '>=', `${query.dateFrom.trim()} 00:00:00`);
  }

  if (query.dateTo && /^\d{4}-\d{2}-\d{2}$/.test(query.dateTo.trim())) {
    baseQuery = baseQuery.where('room_bookings.start_time', '<=', `${query.dateTo.trim()} 23:59:59`);
  }

  const parsedYear = parseOptionalYearParam(query.year);
  if (parsedYear !== null && !query.dateFrom && !query.dateTo) {
    const bounds = getCalendarYearBounds(parsedYear);
    baseQuery = baseQuery
      .where('room_bookings.end_time', '>=', `${bounds.startDate} 00:00:00`)
      .where('room_bookings.start_time', '<=', `${bounds.endDate} 23:59:59`);
  }

  if (mineOnly && selfEmployee) {
    baseQuery = baseQuery.where('room_bookings.booked_by_employee_id', '=', selfEmployee.id);
  }

  const keyword = query.search?.trim();
  if (keyword) {
    const like = `%${keyword}%`;
    baseQuery = baseQuery.where((eb) =>
      eb.or([
        eb('room_bookings.title', 'like', like),
        eb('meeting_rooms.name', 'like', like),
        eb('meeting_rooms.code', 'like', like),
        eb('employees.full_name', 'like', like),
      ]),
    );
  }

  const [countRow, rows] = await Promise.all([
    baseQuery.select((eb) => eb.fn.count<number>('room_bookings.id').as('total')).executeTakeFirst(),
    baseQuery
      .select([
        'room_bookings.id',
        'room_bookings.room_id',
        'meeting_rooms.code as room_code',
        'meeting_rooms.name as room_name',
        'meeting_rooms.name_en as room_name_en',
        'meeting_rooms.floor as room_floor',
        'meeting_rooms.capacity as room_capacity',
        'meeting_rooms.branch_id',
        'branches.code as branch_code',
        'branches.name as branch_name',
        'branches.name_en as branch_name_en',
        'room_bookings.booked_by_employee_id',
        'employees.employee_code as booked_by_employee_code',
        'employees.full_name as booked_by_employee_name',
        'employees.user_id as booked_by_user_id',
        'departments.name as booked_by_department_name',
        'departments.name_en as booked_by_department_name_en',
        'room_bookings.title',
        'room_bookings.start_time',
        'room_bookings.end_time',
        'room_bookings.attendees_count',
        'room_bookings.status',
        'room_bookings.cancel_reason',
        'canceller.full_name as cancelled_by_name',
        'room_bookings.cancelled_at',
        'room_bookings.note',
        'room_bookings.created_at',
      ])
      .orderBy('room_bookings.start_time', 'asc')
      .orderBy('room_bookings.id', 'asc')
      .limit(pagination.limit)
      .offset(pagination.offset)
      .execute(),
  ]);

  const selfEmpId = selfEmployee?.id ?? null;
  const items: RoomBookingItem[] = rows.map((row) => {
    const effectiveStatus = resolveBookingLifecycleStatus(
      row.status,
      row.start_time,
      row.end_time,
      now,
    );
    const hasManageRights = canManageBooking(
      auth,
      selfEmpId,
      Number(row.booked_by_employee_id),
      Number(row.branch_id),
    );
    const canEdit = effectiveStatus === 'PENDING' && hasManageRights;
    const canCancel =
      (effectiveStatus === 'PENDING' || effectiveStatus === 'IN_PROGRESS') && hasManageRights;

    return {
      id: Number(row.id),
      roomId: Number(row.room_id),
      roomCode: row.room_code,
      roomName: row.room_name,
      roomNameEn: row.room_name_en ?? null,
      roomFloor: row.room_floor,
      roomCapacity: Number(row.room_capacity),
      branchId: Number(row.branch_id),
      branchCode: row.branch_code,
      branchName: row.branch_name,
      branchNameEn: row.branch_name_en ?? null,
      bookedByEmployeeId: Number(row.booked_by_employee_id),
      bookedByEmployeeCode: row.booked_by_employee_code,
      bookedByEmployeeName: row.booked_by_employee_name,
      bookedByDepartmentName: row.booked_by_department_name,
      bookedByDepartmentNameEn: row.booked_by_department_name_en ?? null,
      bookedByUserId: row.booked_by_user_id !== null ? Number(row.booked_by_user_id) : null,
      title: row.title,
      startTime: toIsoString(row.start_time) ?? '',
      endTime: toIsoString(row.end_time) ?? '',
      attendeesCount: Number(row.attendees_count),
      status: effectiveStatus,
      cancelReason: row.cancel_reason,
      cancelledByName: row.cancelled_by_name,
      cancelledAt: toIsoString(row.cancelled_at),
      note: row.note,
      canEdit,
      canCancel,
      canEditOrCancel: canEdit || canCancel,
      createdAt: toIsoString(row.created_at) ?? new Date().toISOString(),
    };
  });

  return {
    items,
    meta: buildPaginationMeta(Number(countRow?.total ?? 0), pagination.page, pagination.limit),
  };
}

export async function getRoomBookingDetail(
  id: number,
  auth: AuthContext,
  options?: { skipSync?: boolean },
): Promise<RoomBookingItem> {
  const db = getDb();
  const now = new Date();
  if (!options?.skipSync) {
    await syncRoomBookingStatuses(now);
  }

  const [selfEmployee, row] = await Promise.all([
    resolveSelfEmployee(auth.userId),
    db
      .selectFrom('room_bookings')
      .innerJoin('meeting_rooms', 'meeting_rooms.id', 'room_bookings.room_id')
      .innerJoin('branches', 'branches.id', 'meeting_rooms.branch_id')
      .innerJoin('employees', 'employees.id', 'room_bookings.booked_by_employee_id')
      .innerJoin('departments', 'departments.id', 'employees.department_id')
      .leftJoin('users as canceller', 'canceller.id', 'room_bookings.cancelled_by')
      .select([
        'room_bookings.id',
        'room_bookings.room_id',
        'meeting_rooms.code as room_code',
        'meeting_rooms.name as room_name',
        'meeting_rooms.name_en as room_name_en',
        'meeting_rooms.floor as room_floor',
        'meeting_rooms.capacity as room_capacity',
        'meeting_rooms.branch_id',
        'branches.code as branch_code',
        'branches.name as branch_name',
        'branches.name_en as branch_name_en',
        'room_bookings.booked_by_employee_id',
        'employees.employee_code as booked_by_employee_code',
        'employees.full_name as booked_by_employee_name',
        'employees.user_id as booked_by_user_id',
        'departments.name as booked_by_department_name',
        'departments.name_en as booked_by_department_name_en',
        'room_bookings.title',
        'room_bookings.start_time',
        'room_bookings.end_time',
        'room_bookings.attendees_count',
        'room_bookings.status',
        'room_bookings.cancel_reason',
        'canceller.full_name as cancelled_by_name',
        'room_bookings.cancelled_at',
        'room_bookings.note',
        'room_bookings.created_at',
      ])
      .where('room_bookings.id', '=', id)
      .where('room_bookings.deleted_at', 'is', null)
      .executeTakeFirst(),
  ]);

  if (!row) {
    throw new AppError('ROOM_BOOKING_NOT_FOUND', 'Không tìm thấy lịch đặt phòng họp.', 404);
  }

  assertBranchAllowed(auth, Number(row.branch_id));

  const effectiveStatus = resolveBookingLifecycleStatus(
    row.status,
    row.start_time,
    row.end_time,
    now,
  );
  const hasManageRights = canManageBooking(
    auth,
    selfEmployee?.id ?? null,
    Number(row.booked_by_employee_id),
    Number(row.branch_id),
  );
  const canEdit = effectiveStatus === 'PENDING' && hasManageRights;
  const canCancel =
    (effectiveStatus === 'PENDING' || effectiveStatus === 'IN_PROGRESS') && hasManageRights;

  return {
    id: Number(row.id),
    roomId: Number(row.room_id),
    roomCode: row.room_code,
    roomName: row.room_name,
    roomNameEn: row.room_name_en ?? null,
    roomFloor: row.room_floor,
    roomCapacity: Number(row.room_capacity),
    branchId: Number(row.branch_id),
    branchCode: row.branch_code,
    branchName: row.branch_name,
    branchNameEn: row.branch_name_en ?? null,
    bookedByEmployeeId: Number(row.booked_by_employee_id),
    bookedByEmployeeCode: row.booked_by_employee_code,
    bookedByEmployeeName: row.booked_by_employee_name,
    bookedByDepartmentName: row.booked_by_department_name,
    bookedByDepartmentNameEn: row.booked_by_department_name_en ?? null,
    bookedByUserId: row.booked_by_user_id !== null ? Number(row.booked_by_user_id) : null,
    title: row.title,
    startTime: toIsoString(row.start_time) ?? '',
    endTime: toIsoString(row.end_time) ?? '',
    attendeesCount: Number(row.attendees_count),
    status: effectiveStatus,
    cancelReason: row.cancel_reason,
    cancelledByName: row.cancelled_by_name,
    cancelledAt: toIsoString(row.cancelled_at),
    note: row.note,
    canEdit,
    canCancel,
    canEditOrCancel: canEdit || canCancel,
    createdAt: toIsoString(row.created_at) ?? new Date().toISOString(),
  };
}

export async function createRoomBooking(
  input: CreateRoomBookingInput,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<RoomBookingItem> {
  const { start, end } = validateBookingTimeRange(input.startTime, input.endTime);
  const db = getDb();

  let bookedByEmployeeId: number;
  if (input.bookedByEmployeeId && hasRequiredPermission(auth, 'hrm.rooms.manage')) {
    const targetEmp = await db
      .selectFrom('employees')
      .select(['id', 'branch_id'])
      .where('id', '=', input.bookedByEmployeeId)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    if (!targetEmp) {
      throw new AppError('EMPLOYEE_NOT_FOUND', 'Không tìm thấy nhân viên đặt phòng.', 404);
    }
    assertBranchAllowed(auth, Number(targetEmp.branch_id));
    bookedByEmployeeId = Number(targetEmp.id);
  } else {
    const selfEmp = await resolveSelfEmployee(auth.userId);
    if (!selfEmp) {
      throw new AppError(
        'EMPLOYEE_PROFILE_REQUIRED',
        'Tài khoản của bạn chưa được liên kết với hồ sơ nhân viên để đặt phòng họp.',
        400,
      );
    }
    bookedByEmployeeId = selfEmp.id;
  }

  const startSql = formatMysqlDateTime(start);
  const endSql = formatMysqlDateTime(end);
  const trimmedTitle = input.title.trim();

  const createdBookingId = await db.transaction().execute(async (trx) => {
    const lockedRoom = await trx
      .selectFrom('meeting_rooms')
      .select(['id', 'branch_id', 'code', 'name', 'capacity', 'is_active'])
      .where('id', '=', input.roomId)
      .where('deleted_at', 'is', null)
      .forUpdate()
      .executeTakeFirst();

    if (!lockedRoom) {
      throw new AppError('MEETING_ROOM_NOT_FOUND', 'Phòng họp không tồn tại.', 404);
    }

    assertBranchAllowed(auth, Number(lockedRoom.branch_id));

    if (Number(lockedRoom.is_active) !== 1) {
      throw new AppError(
        'ROOM_INACTIVE',
        `Phòng họp "${lockedRoom.name}" hiện đang tạm ngưng hoạt động.`,
        400,
      );
    }

    validateRoomCapacity(input.attendeesCount, Number(lockedRoom.capacity));

    const conflicts = await trx
      .selectFrom('room_bookings')
      .select(['id', 'title', 'start_time', 'end_time'])
      .where('room_id', '=', input.roomId)
      .where('status', '!=', 'CANCELLED')
      .where('deleted_at', 'is', null)
      .where('start_time', '<', endSql)
      .where('end_time', '>', startSql)
      .orderBy('start_time', 'asc')
      .execute();

    if (conflicts.length > 0) {
      const details = conflicts.map((c) => ({
        field: 'timeRange',
        message: `"${c.title}" (${formatDateTimeVN(c.start_time)} – ${formatDateTimeVN(c.end_time)})`,
      }));
      throw new AppError(
        'ROOM_BOOKING_CONFLICT',
        `Phòng "${lockedRoom.name}" đã có lịch đặt trùng trong khung giờ này. Vui lòng chọn phòng hoặc khung giờ khác.`,
        409,
        details,
      );
    }

    const inserted = await trx
      .insertInto('room_bookings')
      .values({
        room_id: input.roomId,
        booked_by_employee_id: bookedByEmployeeId,
        title: trimmedTitle,
        start_time: startSql,
        end_time: endSql,
        attendees_count: input.attendeesCount,
        status: 'PENDING',
        note: input.note?.trim() || null,
        created_by: auth.userId,
        updated_by: auth.userId,
      })
      .executeTakeFirstOrThrow();

    const newBookingId = Number(inserted.insertId);
    const snapshotAfter = await loadRoomBookingSnapshot(trx, newBookingId);

    await recordAuditLog({
      userId: auth.userId,
      moduleCode: 'hrm',
      action: 'ROOM_BOOKING_CREATE',
      actionType: 'CREATE',
      entityType: 'room_bookings',
      entityId: String(newBookingId),
      entityCode: `BK-${newBookingId}`,
      entityLabel: trimmedTitle,
      oldValues: null,
      newValues: snapshotAfter,
      ipAddress,
      trx,
    });

    return newBookingId;
  });

  resetRoomBookingSyncCooldown();
  return getRoomBookingDetail(createdBookingId, auth, { skipSync: true });
}

export async function updateRoomBooking(
  id: number,
  input: UpdateRoomBookingInput,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<RoomBookingItem> {
  const db = getDb();
  const selfEmployee = await resolveSelfEmployee(auth.userId, db);

  await db.transaction().execute(async (trx) => {
    const now = new Date();
    // Pre-read room_id unlocked so we enforce strict global lock order:
    // meeting_rooms (ORDER BY id ASC) -> room_bookings -> entity_versions (100% deadlock-free)
    const preBooking = await trx
      .selectFrom('room_bookings')
      .select(['id', 'room_id'])
      .where('id', '=', id)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();

    if (!preBooking) {
      throw new AppError('ROOM_BOOKING_NOT_FOUND', 'Không tìm thấy lịch đặt phòng họp.', 404);
    }

    const lockRoomIds = Array.from(
      new Set([Number(preBooking.room_id), ...(input.roomId ? [input.roomId] : [])]),
    ).sort((a, b) => a - b);

    const lockedRooms = await trx
      .selectFrom('meeting_rooms')
      .select(['id', 'branch_id', 'name', 'capacity', 'is_active', 'deleted_at'])
      .where('id', 'in', lockRoomIds)
      .orderBy('id', 'asc')
      .forUpdate()
      .execute();

    const lockedBooking = await trx
      .selectFrom('room_bookings')
      .select([
        'id',
        'room_id',
        'booked_by_employee_id',
        'title',
        'start_time',
        'end_time',
        'attendees_count',
        'status',
        'note',
      ])
      .where('id', '=', id)
      .where('deleted_at', 'is', null)
      .forUpdate()
      .executeTakeFirst();

    if (!lockedBooking) {
      throw new AppError('ROOM_BOOKING_NOT_FOUND', 'Không tìm thấy lịch đặt phòng họp.', 404);
    }

    const currentRoom = lockedRooms.find((r) => Number(r.id) === Number(lockedBooking.room_id));
    if (!currentRoom) {
      throw new AppError('MEETING_ROOM_NOT_FOUND', 'Phòng họp không tồn tại.', 404);
    }

    assertBranchAllowed(auth, Number(currentRoom.branch_id));

    const effectiveStatus = resolveBookingLifecycleStatus(
      lockedBooking.status,
      lockedBooking.start_time,
      lockedBooking.end_time,
      now,
    );

    if (effectiveStatus === 'CANCELLED') {
      throw new AppError('BOOKING_ALREADY_CANCELLED', 'Không thể chỉnh sửa lịch họp đã hủy.', 409);
    }
    if (effectiveStatus === 'DONE') {
      throw new AppError('BOOKING_ALREADY_DONE', 'Không thể chỉnh sửa lịch họp đã hoàn thành.', 409);
    }
    if (effectiveStatus === 'IN_PROGRESS') {
      throw new AppError(
        'BOOKING_ALREADY_STARTED',
        'Không thể chỉnh sửa lịch họp đang diễn ra. Nếu cần dừng cuộc họp, hãy sử dụng chức năng Hủy lịch.',
        409,
      );
    }

    const hasManageRights = canManageBooking(
      auth,
      selfEmployee?.id ?? null,
      Number(lockedBooking.booked_by_employee_id),
      Number(currentRoom.branch_id),
    );
    if (!hasManageRights) {
      throw new AppError(
        'FORBIDDEN_BOOKING_ACTION',
        'Bạn chỉ có thể chỉnh sửa lịch phòng họp do chính mình đặt.',
        403,
      );
    }

    const nextRoomId = input.roomId ?? Number(lockedBooking.room_id);
    const nextStartRaw = input.startTime ?? lockedBooking.start_time;
    const nextEndRaw = input.endTime ?? lockedBooking.end_time;
    const nextAttendees = input.attendeesCount ?? Number(lockedBooking.attendees_count);
    const nextTitle = input.title !== undefined ? input.title.trim() : lockedBooking.title;

    const { start, end } = validateBookingTimeRange(nextStartRaw, nextEndRaw, { now });
    const startSql = formatMysqlDateTime(start);
    const endSql = formatMysqlDateTime(end);

    const lockedRoom = lockedRooms.find(
      (r) => Number(r.id) === nextRoomId && r.deleted_at === null,
    );

    if (!lockedRoom) {
      throw new AppError('MEETING_ROOM_NOT_FOUND', 'Phòng họp không tồn tại.', 404);
    }

    assertBranchAllowed(auth, Number(lockedRoom.branch_id));

    if (Number(lockedRoom.is_active) !== 1) {
      throw new AppError(
        'ROOM_INACTIVE',
        `Phòng họp "${lockedRoom.name}" hiện đang tạm ngưng hoạt động.`,
        400,
      );
    }

    validateRoomCapacity(nextAttendees, Number(lockedRoom.capacity));

    const conflicts = await trx
      .selectFrom('room_bookings')
      .select(['id', 'title', 'start_time', 'end_time'])
      .where('room_id', '=', nextRoomId)
      .where('id', '!=', id)
      .where('status', '!=', 'CANCELLED')
      .where('deleted_at', 'is', null)
      .where('start_time', '<', endSql)
      .where('end_time', '>', startSql)
      .orderBy('start_time', 'asc')
      .execute();

    if (conflicts.length > 0) {
      const details = conflicts.map((c) => ({
        field: 'timeRange',
        message: `"${c.title}" (${formatDateTimeVN(c.start_time)} – ${formatDateTimeVN(c.end_time)})`,
      }));
      throw new AppError(
        'ROOM_BOOKING_CONFLICT',
        `Phòng "${lockedRoom.name}" bị trùng lịch với cuộc họp khác trong khung giờ đã chọn.`,
        409,
        details,
      );
    }

    const snapshotBefore = await loadRoomBookingSnapshot(trx, id);

    await trx
      .updateTable('room_bookings')
      .set({
        room_id: nextRoomId,
        title: nextTitle,
        start_time: startSql,
        end_time: endSql,
        attendees_count: nextAttendees,
        note: input.note !== undefined ? input.note?.trim() || null : lockedBooking.note,
        updated_by: auth.userId,
      })
      .where('id', '=', id)
      .where('deleted_at', 'is', null)
      .execute();

    const snapshotAfter = await loadRoomBookingSnapshot(trx, id);

    await recordAuditLog({
      userId: auth.userId,
      moduleCode: 'hrm',
      action: 'ROOM_BOOKING_UPDATE',
      actionType: 'UPDATE',
      entityType: 'room_bookings',
      entityId: String(id),
      entityCode: `BK-${id}`,
      entityLabel: nextTitle,
      oldValues: snapshotBefore,
      newValues: snapshotAfter,
      ipAddress,
      trx,
    });
  });

  resetRoomBookingSyncCooldown();
  return getRoomBookingDetail(id, auth, { skipSync: true });
}

export async function cancelRoomBooking(
  id: number,
  input: CancelRoomBookingInput,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<RoomBookingItem> {
  const db = getDb();
  const selfEmployee = await resolveSelfEmployee(auth.userId, db);
  const trimmedReason = input.cancelReason.trim();

  const notifyInfo = await db.transaction().execute(async (trx) => {
    const now = new Date();
    const preBooking = await trx
      .selectFrom('room_bookings')
      .select(['id', 'room_id'])
      .where('id', '=', id)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();

    if (!preBooking) {
      throw new AppError('ROOM_BOOKING_NOT_FOUND', 'Không tìm thấy lịch đặt phòng họp.', 404);
    }

    // Enforce global lock order: meeting_rooms -> room_bookings -> entity_versions
    const room = await trx
      .selectFrom('meeting_rooms')
      .select(['id', 'branch_id', 'name'])
      .where('id', '=', Number(preBooking.room_id))
      .forUpdate()
      .executeTakeFirst();

    if (!room) {
      throw new AppError('MEETING_ROOM_NOT_FOUND', 'Phòng họp không tồn tại.', 404);
    }

    const lockedBooking = await trx
      .selectFrom('room_bookings')
      .select([
        'id',
        'room_id',
        'booked_by_employee_id',
        'title',
        'start_time',
        'end_time',
        'status',
      ])
      .where('id', '=', id)
      .where('deleted_at', 'is', null)
      .forUpdate()
      .executeTakeFirst();

    if (!lockedBooking) {
      throw new AppError('ROOM_BOOKING_NOT_FOUND', 'Không tìm thấy lịch đặt phòng họp.', 404);
    }

    assertBranchAllowed(auth, Number(room.branch_id));

    const effectiveStatus = resolveBookingLifecycleStatus(
      lockedBooking.status,
      lockedBooking.start_time,
      lockedBooking.end_time,
      now,
    );

    if (effectiveStatus === 'CANCELLED') {
      throw new AppError('BOOKING_ALREADY_CANCELLED', 'Lịch họp này đã được hủy trước đó.', 409);
    }
    if (effectiveStatus === 'DONE') {
      throw new AppError('BOOKING_ALREADY_DONE', 'Không thể hủy lịch họp đã hoàn thành.', 409);
    }

    const hasManageRights = canManageBooking(
      auth,
      selfEmployee?.id ?? null,
      Number(lockedBooking.booked_by_employee_id),
      Number(room.branch_id),
    );
    if (!hasManageRights) {
      throw new AppError(
        'FORBIDDEN_BOOKING_ACTION',
        'Bạn chỉ có thể hủy lịch phòng họp do chính mình đặt.',
        403,
      );
    }

    const snapshotBefore = await loadRoomBookingSnapshot(trx, id);

    await trx
      .updateTable('room_bookings')
      .set({
        status: 'CANCELLED',
        cancel_reason: trimmedReason,
        cancelled_by: auth.userId,
        cancelled_at: now,
        updated_by: auth.userId,
      })
      .where('id', '=', id)
      .where('deleted_at', 'is', null)
      .execute();

    const snapshotAfter = await loadRoomBookingSnapshot(trx, id);

    await recordAuditLog({
      userId: auth.userId,
      moduleCode: 'hrm',
      action: 'ROOM_BOOKING_CANCEL',
      actionType: 'CANCEL',
      entityType: 'room_bookings',
      entityId: String(id),
      entityCode: `BK-${id}`,
      entityLabel: lockedBooking.title,
      oldValues: snapshotBefore,
      newValues: snapshotAfter,
      changeReason: trimmedReason,
      ipAddress,
      trx,
    });

    const ownerEmp = await trx
      .selectFrom('employees')
      .select(['user_id'])
      .where('id', '=', Number(lockedBooking.booked_by_employee_id))
      .executeTakeFirst();

    return {
      bookedByUserId: ownerEmp?.user_id !== null && ownerEmp?.user_id !== undefined ? Number(ownerEmp.user_id) : null,
      title: lockedBooking.title,
      roomName: room.name,
      startTime: toIsoString(lockedBooking.start_time) ?? '',
    };
  });

  if (notifyInfo.bookedByUserId !== null && notifyInfo.bookedByUserId !== auth.userId) {
    await createNotification({
      userId: notifyInfo.bookedByUserId,
      moduleCode: 'hrm',
      type: 'ROOM_BOOKING_CANCELLED',
      title: `Lịch phòng họp "${notifyInfo.title}" đã bị hủy`,
      message: `${auth.fullName} đã hủy lịch đặt phòng ${notifyInfo.roomName} (${formatDateTimeVN(notifyInfo.startTime)}). Lý do: ${trimmedReason}`,
      linkUrl: '/hrm/office/meeting-rooms',
    });
  }

  resetRoomBookingSyncCooldown();
  return getRoomBookingDetail(id, auth, { skipSync: true });
}
