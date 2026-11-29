import { withAuth } from '@/middlewares/auth';
import { startTripSchema } from '@/modules/car-booking/car-booking.schema';
import { startCarTrip } from '@/modules/car-booking/car-bookings.service';
import { AppError, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(
  async (request, context, auth) => {
    const { id } = await context.params;
    const bookingId = Number(id);
    if (!Number.isInteger(bookingId) || bookingId <= 0) {
      throw new AppError('INVALID_ID', 'ID phiếu đặt xe không hợp lệ.', 400);
    }
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') {
      throw new AppError('INVALID_JSON', 'Dữ liệu xuất phát không đúng định dạng JSON.', 400);
    }
    const input = startTripSchema.parse(rawBody);
    const updated = await startCarTrip(auth, bookingId, input);
    return ok(updated);
  },
  { permission: 'car_booking.dispatch' },
);
