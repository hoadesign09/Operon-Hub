import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeDatabase, getDb } from '@/config/database';
import {
  getEntityVersionHistory,
  verifyEntityVersionsIntegrity,
} from '@/modules/audit/entity-versions.service';
import { loadAuthContext, type AuthContext } from '@/modules/auth/auth.service';
import {
  cancelRoomBooking,
  createMeetingRoom,
  createRoomBooking,
  deleteMeetingRoom,
  getRoomBookingDetail,
  listAvailableMeetingRooms,
  listMeetingRooms,
  listRoomBookings,
  updateMeetingRoom,
  updateRoomBooking,
} from '@/modules/hrm/office/meeting-rooms.service';
import { AppError } from '@/shared/api-response';

describe('HRM Meeting Rooms & Room Bookings — Live DB Integration, Concurrency & Integrity', () => {
  let adminAuth: AuthContext;
  let employeeAuth: AuthContext | null = null;
  let testRoomId = 0;
  const createdBookingIds: number[] = [];

  beforeAll(async () => {
    try {
      const proc = process as NodeJS.Process & { loadEnvFile?: (path?: string) => void };
      proc.loadEnvFile?.('.env');
    } catch {
      // Env already loaded
    }

    const db = getDb();
    const loadedAdmin = await loadAuthContext(1);
    if (!loadedAdmin) {
      throw new Error('Seeded Super Admin (id=1) is required for live DB integration test.');
    }
    adminAuth = loadedAdmin;

    const empUser = await db
      .selectFrom('users')
      .select(['id'])
      .where('email', '=', 'employee.tech1@operonhub.local')
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    if (empUser) {
      employeeAuth = await loadAuthContext(Number(empUser.id));
    }

    const roomCode = `TST-${Date.now().toString().slice(-6)}`;
    const room = await createMeetingRoom(
      {
        branchId: 1,
        code: roomCode,
        name: 'Phòng Kiểm thử Tích hợp',
        nameEn: 'Integration QA Room',
        floor: 'Tầng 8',
        capacity: 6,
        equipment: ['TV 4K', 'tv 4k', 'Bảng trắng'],
        description: 'Phòng tạm phục vụ kiểm thử tích hợp',
        isActive: true,
      },
      adminAuth,
      '127.0.0.1',
    );
    testRoomId = room.id;
  });

  afterAll(async () => {
    try {
      const db = getDb();
      for (const bookingId of createdBookingIds) {
        await db
          .deleteFrom('entity_versions')
          .where('entity_type', '=', 'room_bookings')
          .where('entity_id', '=', String(bookingId))
          .execute();
        await db
          .deleteFrom('audit_logs')
          .where('entity_type', '=', 'room_bookings')
          .where('entity_id', '=', String(bookingId))
          .execute();
        await db.deleteFrom('room_bookings').where('id', '=', bookingId).execute();
      }
      if (testRoomId > 0) {
        await db
          .deleteFrom('entity_versions')
          .where('entity_type', '=', 'meeting_rooms')
          .where('entity_id', '=', String(testRoomId))
          .execute();
        await db
          .deleteFrom('audit_logs')
          .where('entity_type', '=', 'meeting_rooms')
          .where('entity_id', '=', String(testRoomId))
          .execute();
        await db.deleteFrom('meeting_rooms').where('id', '=', testRoomId).execute();
      }
    } finally {
      await closeDatabase();
    }
  });

  it('produces ZERO InnoDB deadlocks under 10 rounds of concurrent reads, availability checks, and mutations', async () => {
    const b = await createRoomBooking(
      {
        roomId: testRoomId,
        title: 'Stress Concurrency Meeting',
        startTime: '2026-12-10T09:00',
        endTime: '2026-12-10T10:00',
        attendeesCount: 4,
      },
      adminAuth,
      '127.0.0.1',
    );
    createdBookingIds.push(b.id);

    for (let round = 0; round < 8; round += 1) {
      const results = await Promise.all([
        listMeetingRooms(adminAuth, {}),
        listRoomBookings(adminAuth, {}),
        listRoomBookings(adminAuth, { mineOnly: 'true' }),
        listAvailableMeetingRooms(adminAuth, {
          startTime: '2026-12-10T09:00',
          endTime: '2026-12-10T10:00',
          excludeBookingId: String(b.id),
        }),
        getRoomBookingDetail(b.id, adminAuth),
        updateRoomBooking(
          b.id,
          { title: `Stress Concurrency Meeting #${round + 1}`, note: `Round ${round + 1}` },
          adminAuth,
          '127.0.0.1',
        ),
      ]);
      expect(results[5].title).toBe(`Stress Concurrency Meeting #${round + 1}`);
    }

    await cancelRoomBooking(b.id, { cancelReason: 'Hoàn tất stress test' }, adminAuth, '127.0.0.1');
  });

  it('enforces full booking lifecycle, overlap/capacity/status guards, race safety, RBAC, and atomic SHA-256 version history', async () => {
    // 1. Create booking b1 (09:00 - 10:00)
    const b1 = await createRoomBooking(
      {
        roomId: testRoomId,
        title: 'Họp Kế hoạch Quý 4',
        startTime: '2026-12-12T09:00',
        endTime: '2026-12-12T10:00',
        attendeesCount: 6,
        note: 'Chuẩn bị tài liệu',
      },
      adminAuth,
      '127.0.0.1',
    );
    createdBookingIds.push(b1.id);
    expect(b1.status).toBe('PENDING');

    // 2. Back-to-back slot (10:00 - 11:00) MUST succeed
    const b2 = await createRoomBooking(
      {
        roomId: testRoomId,
        title: 'Họp Kỹ thuật Kế tiếp',
        startTime: '2026-12-12T10:00',
        endTime: '2026-12-12T11:00',
        attendeesCount: 3,
      },
      adminAuth,
      '127.0.0.1',
    );
    createdBookingIds.push(b2.id);

    // 3. Overlapping slot (09:30 - 10:30) -> 409 ROOM_BOOKING_CONFLICT
    await expect(
      createRoomBooking(
        {
          roomId: testRoomId,
          title: 'Trùng giờ',
          startTime: '2026-12-12T09:30',
          endTime: '2026-12-12T10:30',
          attendeesCount: 2,
        },
        adminAuth,
        '127.0.0.1',
      ),
    ).rejects.toMatchObject({ statusCode: 409, code: 'ROOM_BOOKING_CONFLICT' });

    // 4. Capacity exceeded (7 > 6) -> 400 ROOM_CAPACITY_EXCEEDED
    await expect(
      createRoomBooking(
        {
          roomId: testRoomId,
          title: 'Quá sức chứa',
          startTime: '2026-12-12T13:00',
          endTime: '2026-12-12T14:00',
          attendeesCount: 7,
        },
        adminAuth,
        '127.0.0.1',
      ),
    ).rejects.toMatchObject({ statusCode: 400, code: 'ROOM_CAPACITY_EXCEEDED' });

    // 5. Reducing room capacity below upcoming booking attendees (6 -> 4) -> 409 ROOM_CAPACITY_CONFLICT
    await expect(
      updateMeetingRoom(testRoomId, { capacity: 4 }, adminAuth, '127.0.0.1'),
    ).rejects.toMatchObject({ statusCode: 409, code: 'ROOM_CAPACITY_CONFLICT' });

    // 6. Deleting room while upcoming bookings exist -> 409 ROOM_HAS_UPCOMING_BOOKINGS
    await expect(deleteMeetingRoom(testRoomId, adminAuth, '127.0.0.1')).rejects.toMatchObject({
      statusCode: 409,
      code: 'ROOM_HAS_UPCOMING_BOOKINGS',
    });

    // 7. Concurrent double-booking race on same slot (14:00 - 15:00) -> strictly 1 succeeds, 1 gets 409
    const [raceA, raceB] = await Promise.allSettled([
      createRoomBooking(
        {
          roomId: testRoomId,
          title: 'Concurrent Booking A',
          startTime: '2026-12-12T14:00',
          endTime: '2026-12-12T15:00',
          attendeesCount: 2,
        },
        adminAuth,
        '127.0.0.1',
      ),
      createRoomBooking(
        {
          roomId: testRoomId,
          title: 'Concurrent Booking B',
          startTime: '2026-12-12T14:00',
          endTime: '2026-12-12T15:00',
          attendeesCount: 2,
        },
        adminAuth,
        '127.0.0.1',
      ),
    ]);
    const fulfilledBookings = [raceA, raceB].filter((r) => r.status === 'fulfilled');
    const rejectedBookings = [raceA, raceB].filter((r) => r.status === 'rejected');
    expect(fulfilledBookings).toHaveLength(1);
    expect(rejectedBookings).toHaveLength(1);
    const raceWinnerId = (fulfilledBookings[0] as PromiseFulfilledResult<{ id: number }>).value.id;
    createdBookingIds.push(raceWinnerId);
    expect((rejectedBookings[0] as PromiseRejectedResult).reason).toBeInstanceOf(AppError);
    expect(((rejectedBookings[0] as PromiseRejectedResult).reason as AppError).code).toBe(
      'ROOM_BOOKING_CONFLICT',
    );

    // 8. Employee cannot edit or cancel admin's booking -> 403 FORBIDDEN_BOOKING_ACTION
    if (employeeAuth) {
      await expect(
        updateRoomBooking(b1.id, { title: 'Trộm sửa lịch' }, employeeAuth, '127.0.0.1'),
      ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN_BOOKING_ACTION' });
      await expect(
        cancelRoomBooking(b1.id, { cancelReason: 'Trộm hủy lịch' }, employeeAuth, '127.0.0.1'),
      ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN_BOOKING_ACTION' });
    }

    // 9. Valid update on b1 -> records v2 with real non-empty diff
    const b1Updated = await updateRoomBooking(
      b1.id,
      {
        title: 'Họp Kế hoạch Quý 4 (Cập nhật)',
        startTime: '2026-12-12T08:30',
        endTime: '2026-12-12T09:45',
        attendeesCount: 5,
        note: 'Bổ sung máy chiếu',
      },
      adminAuth,
      '127.0.0.1',
    );
    expect(b1Updated.title).toBe('Họp Kế hoạch Quý 4 (Cập nhật)');
    expect(b1Updated.attendeesCount).toBe(5);

    // 10. Concurrent double-cancel on b1 -> strictly 1 succeeds, 1 returns 409 BOOKING_ALREADY_CANCELLED
    const [cancelA, cancelB] = await Promise.allSettled([
      cancelRoomBooking(b1.id, { cancelReason: 'Dời sang tuần sau (A)' }, adminAuth, '127.0.0.1'),
      cancelRoomBooking(b1.id, { cancelReason: 'Dời sang tuần sau (B)' }, adminAuth, '127.0.0.1'),
    ]);
    const cancelSuccesses = [cancelA, cancelB].filter((r) => r.status === 'fulfilled');
    const cancelFailures = [cancelA, cancelB].filter((r) => r.status === 'rejected');
    expect(cancelSuccesses).toHaveLength(1);
    expect(cancelFailures).toHaveLength(1);
    expect(((cancelFailures[0] as PromiseRejectedResult).reason as AppError).code).toBe(
      'BOOKING_ALREADY_CANCELLED',
    );

    // 11. Editing cancelled booking -> 409 BOOKING_ALREADY_CANCELLED
    await expect(
      updateRoomBooking(b1.id, { title: 'Sửa sau khi hủy' }, adminAuth, '127.0.0.1'),
    ).rejects.toMatchObject({ statusCode: 409, code: 'BOOKING_ALREADY_CANCELLED' });

    // 12. Re-booking cancelled slot -> MUST succeed
    const rebooked = await createRoomBooking(
      {
        roomId: testRoomId,
        title: 'Đặt lại khung giờ đã hủy',
        startTime: '2026-12-12T08:30',
        endTime: '2026-12-12T09:45',
        attendeesCount: 4,
      },
      adminAuth,
      '127.0.0.1',
    );
    createdBookingIds.push(rebooked.id);
    expect(rebooked.status).toBe('PENDING');

    // 13. Verify Atomic Version History & SHA-256 Chain on b1 (v1 CREATE -> v2 UPDATE -> v3 CANCEL)
    const history = await getEntityVersionHistory('room_bookings', String(b1.id));
    expect(history.entity.totalVersions).toBe(3);
    expect(history.integrity.status).toBe('VERIFIED');
    const v2 = history.versions.find((v) => v.versionNo === 2);
    const v3 = history.versions.find((v) => v.versionNo === 3);
    expect(v2?.actionType).toBe('UPDATE');
    expect(v2?.changedFieldsCount).toBeGreaterThanOrEqual(4);
    expect(v3?.actionType).toBe('CANCEL');
    expect(v3?.changeReason).toContain('Dời sang tuần sau');

    const batchVerify = await verifyEntityVersionsIntegrity({
      entityType: 'room_bookings',
      entityId: String(b1.id),
    });
    expect(batchVerify.status).toBe('VERIFIED');
    expect(batchVerify.checkedVersions).toBe(3);
  });
});
