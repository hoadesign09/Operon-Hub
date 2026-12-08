import { withAuth } from '@/middlewares/auth';
import { createCarBookingSchema } from '@/modules/car-booking/car-booking.schema';
import { createCarBooking, listCarBookings } from '@/modules/car-booking/car-bookings.service';
import { AppError, created, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async (request, _context, auth) => {
    const sp = request.nextUrl.searchParams;
    const result = await listCarBookings(auth, {
      page: sp.get('page'),
      limit: sp.get('limit'),
      branchId: sp.get('branchId'),
      status: sp.get('status'),
      tripScope: sp.get('tripScope'),
      vehicleId: sp.get('vehicleId'),
      driverId: sp.get('driverId'),
      fromDate: sp.get('fromDate'),
      toDate: sp.get('toDate'),
      year: sp.get('year'),
      search: sp.get('search'),
      mineOnly: sp.get('mineOnly'),
      pendingDispatchOnly: sp.get('pendingDispatchOnly'),
      calendar: sp.get('calendar'),
    });
    return ok(result.items, result.meta);
  },
  { permission: 'car_booking.read' },
);

export const POST = withAuth(
  async (request, _context, auth) => {
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') {
      throw new AppError('INVALID_JSON', 'Dữ liệu đặt xe không đúng định dạng JSON.', 400);
    }
    const input = createCarBookingSchema.parse(rawBody);
    const result = await createCarBooking(auth, input);
    return created(result);
  },
  { permission: 'car_booking.create' },
);
