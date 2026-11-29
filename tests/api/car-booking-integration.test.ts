import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeDatabase, getDb } from '@/config/database';
import { actOnApprovalRequest } from '@/modules/approvals/approvals.service';
import '@/modules/approvals/register-module-hooks';
import {
  getEntityVersionHistory,
  verifyEntityVersionsIntegrity,
} from '@/modules/audit/entity-versions.service';
import { loadAuthContext, type AuthContext } from '@/modules/auth/auth.service';
import {
  buildCarBookingDispatchPdf,
  exportCarBookingsExcel,
  getCarBookingSummary,
} from '@/modules/car-booking/car-booking-reports.service';
import {
  cancelCarBooking,
  completeCarTrip,
  createCarBooking,
  dispatchCarBooking,
  getCarBookingDetail,
  getFleetAvailability,
  listCarBookings,
  rateCarBooking,
  softDeleteCarBooking,
  startCarTrip,
  submitCarBooking,
  updateCarBooking,
} from '@/modules/car-booking/car-bookings.service';
import { createDriver, softDeleteDriver } from '@/modules/car-booking/drivers.service';
import {
  createVehicle,
  createVehicleMaintenanceLog,
  getVehicleDetail,
  softDeleteVehicle,
} from '@/modules/car-booking/vehicles.service';

describe('Company Car Booking & Fleet Dispatch — Live DB Integration, Concurrency & Exports', () => {
  let adminAuth: AuthContext;
  let testDriverId = 0;
  let testVehicleId = 0;
  const createdBookingIds: number[] = [];
  const createdApprovalIds: number[] = [];
  const uniqueSuffix = Date.now().toString().slice(-6);

  beforeAll(async () => {
    try {
      const proc = process as NodeJS.Process & { loadEnvFile?: (path?: string) => void };
      proc.loadEnvFile?.('.env');
    } catch {
      // Env already loaded
    }

    const loadedAdmin = await loadAuthContext(1);
    if (!loadedAdmin) {
      throw new Error('Seeded Super Admin (id=1) is required for live DB integration test.');
    }
    adminAuth = loadedAdmin;

    const drv = await createDriver(adminAuth, {
      branchId: 1,
      driverCode: `DRV-T${uniqueSuffix}`,
      fullName: 'Tài xế Kiểm thử Tích hợp',
      phone: '0909123456',
      licenseNumber: `7909${uniqueSuffix}`,
      licenseClass: 'D',
      licenseExpiryDate: '2029-12-31',
      status: 'AVAILABLE',
      notes: 'Integration QA Driver',
    });
    testDriverId = drv.id;

    const veh = await createVehicle(adminAuth, {
      branchId: 1,
      defaultDriverId: testDriverId,
      plateNumber: `51T-${uniqueSuffix}`,
      name: 'Xe Kiểm thử Tích hợp 7 chỗ',
      nameEn: 'Integration QA 7-Seater',
      brand: 'Toyota',
      model: 'Innova Cross',
      manufactureYear: 2025,
      color: 'Trắng',
      vehicleType: 'MPV_7',
      seatCapacity: 6,
      fuelType: 'HYBRID',
      fuelRatePer100km: 5.5,
      currentOdometerKm: 10000,
      registrationExpiryDate: '2027-06-30',
      insuranceExpiryDate: '2027-06-30',
      nextMaintenanceKm: 15000,
      nextMaintenanceDate: '2027-03-01',
      allowSelfDrive: false,
      features: ['Wi-Fi', 'ETC'],
      status: 'AVAILABLE',
      notes: 'QA test vehicle',
    });
    testVehicleId = veh.id;
  });

  afterAll(async () => {
    const db = getDb();
    try {
      if (createdBookingIds.length > 0) {
        await db.deleteFrom('car_booking_activities').where('booking_id', 'in', createdBookingIds).execute();
        await db.deleteFrom('car_bookings').where('id', 'in', createdBookingIds).execute();
        await db
          .deleteFrom('entity_versions')
          .where('entity_type', '=', 'car_bookings')
          .where('entity_id', 'in', createdBookingIds.map(String))
          .execute();
      }
      if (createdApprovalIds.length > 0) {
        await db.deleteFrom('approval_histories').where('approval_request_id', 'in', createdApprovalIds).execute();
        await db.deleteFrom('approval_requests').where('id', 'in', createdApprovalIds).execute();
      }
      if (testVehicleId > 0) {
        await db.deleteFrom('vehicle_maintenance_logs').where('vehicle_id', '=', testVehicleId).execute();
        await db
          .deleteFrom('entity_versions')
          .where('entity_type', '=', 'company_vehicles')
          .where('entity_id', '=', String(testVehicleId))
          .execute();
        await db.deleteFrom('company_vehicles').where('id', '=', testVehicleId).execute();
      }
      if (testDriverId > 0) {
        await db
          .deleteFrom('entity_versions')
          .where('entity_type', '=', 'company_drivers')
          .where('entity_id', '=', String(testDriverId))
          .execute();
        await db.deleteFrom('company_drivers').where('id', '=', testDriverId).execute();
      }
    } finally {
      await closeDatabase();
    }
  });

  it('logs maintenance and auto-updates vehicle odometer & registration expiry', async () => {
    const log = await createVehicleMaintenanceLog(adminAuth, testVehicleId, {
      logType: 'INSPECTION',
      serviceDate: '2026-11-29',
      odometerKm: 10250,
      cost: 540000,
      vendorName: 'Trung tâm Đăng kiểm 50-03V',
      description: 'Đăng kiểm định kỳ 18 tháng',
      nextDueDate: '2028-05-29',
    });
    expect(log.id).toBeGreaterThan(0);

    const updatedVehicle = await getVehicleDetail(adminAuth, testVehicleId);
    expect(updatedVehicle.currentOdometerKm).toBe(10250);
    expect(updatedVehicle.registrationExpiryDate).toBe('2028-05-29');
  });

  it('runs complete booking lifecycle: DRAFT -> SUBMIT -> APPROVAL HOOK -> DISPATCH -> START -> COMPLETE -> RATE + SHA-256 chain', async () => {
    const start = new Date(Date.now() + 2 * 86_400_000);
    start.setHours(8, 0, 0, 0);
    const end = new Date(start.getTime() + 4 * 3600_000);

    // 1. Create DRAFT
    const draft = await createCarBooking(adminAuth, {
      branchId: 1,
      requestedVehicleType: 'MPV_7',
      driveMode: 'WITH_DRIVER',
      tripScope: 'INNER_CITY',
      tripType: 'ROUND_TRIP',
      priority: 'HIGH',
      purpose: 'Đưa đoàn kiểm thử đi khảo sát đối tác',
      pickupLocation: 'Trụ sở HQ Quận 1',
      destination: 'Khu Công Nghệ Cao Thủ Đức',
      waypoints: ['Ngã tư Hàng Xanh'],
      startTime: start.toISOString(),
      endTime: end.toISOString(),
      passengerCount: 4,
      passengersSummary: '4 nhân sự kỹ thuật',
      estimatedDistanceKm: 42,
      notes: null,
      dispatchNote: null,
      submitImmediately: false,
      autoDispatch: false,
    });
    createdBookingIds.push(draft.booking.id);
    expect(draft.booking.status).toBe('DRAFT');
    expect(draft.booking.bookingCode).toMatch(/^CAR-\d{6}-\d{4,}$/);

    // 2. Submit to Core Approval Engine
    const submitted = await submitCarBooking(adminAuth, draft.booking.id);
    expect(submitted.booking.status).toBe('PENDING_APPROVAL');
    expect(submitted.booking.approvalRequestId).toBeGreaterThan(0);
    if (submitted.booking.approvalRequestId) {
      createdApprovalIds.push(submitted.booking.approvalRequestId);
    }

    // 3. Approve via Core Approval Engine (using another approver context or superadmin)
    // Note: prevent self-approval by using a different actor id if needed, or verify hook via adminOps user
    const db = getDb();
    const approverUser = await db
      .selectFrom('users')
      .select(['id'])
      .where('id', '!=', adminAuth.userId)
      .where('deleted_at', 'is', null)
      .where('status', '=', 'ACTIVE')
      .executeTakeFirst();

    if (approverUser) {
      const approverCtx = await loadAuthContext(Number(approverUser.id));
      if (approverCtx) {
        const superApproverCtx: AuthContext = {
          ...approverCtx,
          isSuperAdmin: true,
          permissions: Array.from(new Set([...approverCtx.permissions, 'core.approvals.act'])),
        };
        await actOnApprovalRequest(
          submitted.booking.approvalRequestId!,
          superApproverCtx,
          'APPROVE',
          'Đồng ý cấp xe công tác',
          null,
        );
      }
    }

    const afterApproval = await getCarBookingDetail(adminAuth, draft.booking.id);
    expect(afterApproval.booking.status).toBe('APPROVED');

    // 4. Dispatch vehicle & driver
    const dispatched = await dispatchCarBooking(adminAuth, draft.booking.id, {
      vehicleId: testVehicleId,
      driverId: testDriverId,
      dispatchNote: 'Đón tại sảnh A trước 10 phút',
    });
    expect(dispatched.booking.status).toBe('DISPATCHED');
    expect(dispatched.booking.vehicleId).toBe(testVehicleId);
    expect(dispatched.booking.driverId).toBe(testDriverId);

    // 5. Blocks soft-delete on vehicle/driver with active trip
    await expect(softDeleteVehicle(adminAuth, testVehicleId)).rejects.toMatchObject({
      statusCode: 409,
      code: 'VEHICLE_HAS_ACTIVE_TRIPS',
    });
    await expect(softDeleteDriver(adminAuth, testDriverId)).rejects.toMatchObject({
      statusCode: 409,
      code: 'DRIVER_HAS_ACTIVE_TRIPS',
    });

    // 6. Start trip
    const started = await startCarTrip(adminAuth, draft.booking.id, {
      startOdometerKm: 10250,
      tripNotes: 'Xe đầy xăng, xuất phát đúng giờ',
    });
    expect(started.booking.status).toBe('IN_PROGRESS');

    // 7. Complete trip & verify vehicle odometer auto-increment
    const completed = await completeCarTrip(adminAuth, draft.booking.id, {
      endOdometerKm: 10315,
      fuelCost: 150000,
      tollCost: 40000,
      parkingCost: 20000,
      otherCost: 0,
      tripNotes: 'Hoàn thành an toàn',
    });
    expect(completed.booking.status).toBe('COMPLETED');
    expect(completed.booking.actualDistanceKm).toBe(65);
    expect(completed.booking.totalCost).toBe(210000);

    const vehAfterTrip = await getVehicleDetail(adminAuth, testVehicleId);
    expect(vehAfterTrip.currentOdometerKm).toBe(10315);

    // 8. Rate completed trip
    const rated = await rateCarBooking(adminAuth, draft.booking.id, {
      serviceRating: 5,
      serviceFeedback: 'Phục vụ chu đáo',
    });
    expect(rated.booking.serviceRating).toBe(5);
    expect(rated.booking.canRate).toBe(false);

    // 9. Verify SHA-256 Entity Version History chain
    const history = await getEntityVersionHistory('car_bookings', String(draft.booking.id));
    expect(history.versions.length).toBeGreaterThanOrEqual(5);
    const integrity = await verifyEntityVersionsIntegrity({
      entityType: 'car_bookings',
      entityId: String(draft.booking.id),
    });
    expect(integrity.status).toBe('VERIFIED');

    // 10. Verify Excel & PDF export buffers
    const excelBuf = await exportCarBookingsExcel(adminAuth, { branchId: '1' });
    expect(excelBuf.length).toBeGreaterThan(2000);
    expect(excelBuf.subarray(0, 2).toString('utf8')).toBe('PK');

    const pdfRes = await buildCarBookingDispatchPdf(adminAuth, draft.booking.id);
    expect(pdfRes.buffer.length).toBeGreaterThan(2000);
    expect(pdfRes.buffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
  });

  it('prevents concurrent double-booking, enforces 15m turnaround buffer, and releases schedule on cancel', async () => {
    const start = new Date(Date.now() + 5 * 86_400_000);
    start.setHours(9, 0, 0, 0);
    const end = new Date(start.getTime() + 2 * 3600_000);

    // Parallel direct dispatch attempts on the exact same vehicle & time slot
    const results = await Promise.allSettled([
      createCarBooking(adminAuth, {
        branchId: 1,
        vehicleId: testVehicleId,
        driverId: testDriverId,
        driveMode: 'WITH_DRIVER',
        tripScope: 'INNER_CITY',
        tripType: 'ROUND_TRIP',
        priority: 'NORMAL',
        purpose: 'Race condition booking A',
        pickupLocation: 'HQ',
        destination: 'Quận 3',
        startTime: start.toISOString(),
        endTime: end.toISOString(),
        passengerCount: 2,
        waypoints: [],
        passengersSummary: null,
        notes: null,
        dispatchNote: null,
        submitImmediately: false,
        autoDispatch: true,
      }),
      createCarBooking(adminAuth, {
        branchId: 1,
        vehicleId: testVehicleId,
        driverId: testDriverId,
        driveMode: 'WITH_DRIVER',
        tripScope: 'INNER_CITY',
        tripType: 'ROUND_TRIP',
        priority: 'NORMAL',
        purpose: 'Race condition booking B',
        pickupLocation: 'HQ',
        destination: 'Quận 7',
        startTime: start.toISOString(),
        endTime: end.toISOString(),
        passengerCount: 2,
        waypoints: [],
        passengersSummary: null,
        notes: null,
        dispatchNote: null,
        submitImmediately: false,
        autoDispatch: true,
      }),
    ]);

    const fulfilled = results.filter(
      (r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof createCarBooking>>> =>
        r.status === 'fulfilled',
    );
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toMatchObject({ statusCode: 409, code: 'VEHICLE_CONFLICT' });

    const winnerId = fulfilled[0].value.booking.id;
    createdBookingIds.push(winnerId);

    // Check availability reports vehicle unavailable during overlapping + 10m buffer slot
    const bufferStart = new Date(end.getTime() + 10 * 60_000);
    const bufferEnd = new Date(bufferStart.getTime() + 2 * 3600_000);
    const avail = await getFleetAvailability(adminAuth, {
      branchId: 1,
      startTime: bufferStart.toISOString(),
      endTime: bufferEnd.toISOString(),
      passengerCount: 2,
      driveMode: 'WITH_DRIVER',
    });
    const testVehAvail = avail.vehicles.find((v) => v.id === testVehicleId);
    expect(testVehAvail?.isAvailable).toBe(false);

    // Cannot hard/soft delete DISPATCHED booking
    await expect(softDeleteCarBooking(adminAuth, winnerId)).rejects.toMatchObject({
      statusCode: 409,
      code: 'CANNOT_DELETE_NON_DRAFT',
    });

    // Cancel releases vehicle immediately
    const cancelled = await cancelCarBooking(adminAuth, winnerId, {
      cancelReason: 'Đối tác dời lịch họp sang tuần sau',
    });
    expect(cancelled.booking.status).toBe('CANCELLED');

    const availAfterCancel = await getFleetAvailability(adminAuth, {
      branchId: 1,
      startTime: start.toISOString(),
      endTime: end.toISOString(),
      passengerCount: 2,
      driveMode: 'WITH_DRIVER',
    });
    expect(availAfterCancel.vehicles.find((v) => v.id === testVehicleId)?.isAvailable).toBe(true);

    // Summary endpoint works cleanly
    const summary = await getCarBookingSummary(adminAuth, '1');
    expect(summary.totalVehicles).toBeGreaterThanOrEqual(4);

    // Invalid date query param returns 400 (never HTTP 500)
    await expect(listCarBookings(adminAuth, { fromDate: 'not-a-date' })).rejects.toMatchObject({
      statusCode: 400,
      code: 'INVALID_DATE_FILTER',
    });

    // Cannot PATCH a DISPATCHED booking to clear vehicleId
    const dispTrip = await createCarBooking(adminAuth, {
      branchId: 1,
      vehicleId: testVehicleId,
      driverId: testDriverId,
      driveMode: 'WITH_DRIVER',
      tripScope: 'INNER_CITY',
      tripType: 'ONE_WAY',
      priority: 'NORMAL',
      purpose: 'Verify PATCH cannot null dispatched vehicle',
      pickupLocation: 'HQ',
      destination: 'Quận 10',
      startTime: new Date(Date.now() + 9 * 86_400_000).toISOString(),
      endTime: new Date(Date.now() + 9 * 86_400_000 + 2 * 3600_000).toISOString(),
      passengerCount: 2,
      waypoints: [],
      passengersSummary: null,
      notes: null,
      dispatchNote: null,
      submitImmediately: false,
      autoDispatch: true,
    });
    createdBookingIds.push(dispTrip.booking.id);

    await expect(
      updateCarBooking(adminAuth, dispTrip.booking.id, { vehicleId: null }),
    ).rejects.toMatchObject({
      statusCode: 400,
      code: 'VEHICLE_REQUIRED',
    });
  });
});
