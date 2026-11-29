import { withAuth } from '@/middlewares/auth';
import { submitCarBooking } from '@/modules/car-booking/car-bookings.service';
import { AppError, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(
  async (_request, context, auth) => {
    const { id } = await context.params;
    const bookingId = Number(id);
    if (!Number.isInteger(bookingId) || bookingId <= 0) {
      throw new AppError('INVALID_ID', 'ID phiếu đặt xe không hợp lệ.', 400);
    }
    const updated = await submitCarBooking(auth, bookingId);
    return ok(updated);
  },
  { permission: 'car_booking.create' },
);
