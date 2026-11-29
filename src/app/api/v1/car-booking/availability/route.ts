import type { CarDriveMode, VehicleType } from '@/config/database';
import { withAuth } from '@/middlewares/auth';
import { VEHICLE_TYPES } from '@/modules/car-booking/car-booking.constants';
import { getFleetAvailability } from '@/modules/car-booking/car-bookings.service';
import { AppError, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async (request, _context, auth) => {
    const sp = request.nextUrl.searchParams;
    const branchId = Number(sp.get('branchId'));
    const startTime = sp.get('startTime') ?? '';
    const endTime = sp.get('endTime') ?? '';

    if (!Number.isInteger(branchId) || branchId <= 0) {
      throw new AppError('INVALID_BRANCH_ID', 'Vui lòng chọn chi nhánh hợp lệ.', 400);
    }
    if (!startTime || !endTime) {
      throw new AppError('MISSING_TIME_RANGE', 'Vui lòng truyền startTime và endTime.', 400);
    }

    const passengerCountRaw = sp.get('passengerCount');
    const excludeBookingIdRaw = sp.get('excludeBookingId');
    const vehicleTypeRaw = sp.get('vehicleType');
    const driveModeRaw = sp.get('driveMode');

    if (
      vehicleTypeRaw &&
      !(VEHICLE_TYPES as readonly string[]).includes(vehicleTypeRaw)
    ) {
      throw new AppError('INVALID_VEHICLE_TYPE', 'Loại phương tiện lọc không hợp lệ.', 400);
    }
    if (driveModeRaw && driveModeRaw !== 'SELF_DRIVE' && driveModeRaw !== 'WITH_DRIVER') {
      throw new AppError('INVALID_DRIVE_MODE', 'Hình thức lái không hợp lệ.', 400);
    }

    const result = await getFleetAvailability(auth, {
      branchId,
      startTime,
      endTime,
      passengerCount:
        passengerCountRaw && Number(passengerCountRaw) > 0 ? Number(passengerCountRaw) : undefined,
      vehicleType: vehicleTypeRaw ? (vehicleTypeRaw as VehicleType) : null,
      driveMode:
        driveModeRaw === 'SELF_DRIVE' || driveModeRaw === 'WITH_DRIVER'
          ? (driveModeRaw as CarDriveMode)
          : undefined,
      excludeBookingId:
        excludeBookingIdRaw && Number(excludeBookingIdRaw) > 0
          ? Number(excludeBookingIdRaw)
          : undefined,
    });

    return ok(result);
  },
  { permission: 'car_booking.read' },
);
