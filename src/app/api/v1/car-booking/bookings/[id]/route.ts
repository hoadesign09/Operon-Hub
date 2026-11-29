import { withAuth } from '@/middlewares/auth';
import { updateCarBookingSchema } from '@/modules/car-booking/car-booking.schema';
import {
  getCarBookingDetail,
  softDeleteCarBooking,
  updateCarBooking,
} from '@/modules/car-booking/car-bookings.service';
import { AppError, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

function parseId(raw: string): number {
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0) {
    throw new AppError('INVALID_ID', 'ID phiếu đặt xe không hợp lệ.', 400);
  }
  return num;
}

export const GET = withAuth<{ id: string }>(
  async (_request, context, auth) => {
    const { id } = await context.params;
    const detail = await getCarBookingDetail(auth, parseId(id));
    return ok(detail);
  },
  { permission: 'car_booking.read' },
);

export const PATCH = withAuth<{ id: string }>(
  async (request, context, auth) => {
    const { id } = await context.params;
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') {
      throw new AppError('INVALID_JSON', 'Dữ liệu cập nhật không đúng định dạng JSON.', 400);
    }
    const input = updateCarBookingSchema.parse(rawBody);
    const updated = await updateCarBooking(auth, parseId(id), input);
    return ok(updated);
  },
  { permission: 'car_booking.read' },
);

export const DELETE = withAuth<{ id: string }>(
  async (_request, context, auth) => {
    const { id } = await context.params;
    await softDeleteCarBooking(auth, parseId(id));
    return ok({ deleted: true });
  },
  { permission: 'car_booking.create' },
);
