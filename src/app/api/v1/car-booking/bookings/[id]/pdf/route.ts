import { NextResponse } from 'next/server';
import { withAuth } from '@/middlewares/auth';
import { buildCarBookingDispatchPdf } from '@/modules/car-booking/car-booking-reports.service';
import { AppError } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(
  async (_request, context, auth) => {
    const { id } = await context.params;
    const bookingId = Number(id);
    if (!Number.isInteger(bookingId) || bookingId <= 0) {
      throw new AppError('INVALID_ID', 'ID phiếu đặt xe không hợp lệ.', 400);
    }

    const { buffer, fileName } = await buildCarBookingDispatchPdf(auth, bookingId);
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${fileName}"`,
        'Cache-Control': 'no-store',
      },
    });
  },
  { permission: 'car_booking.export' },
);
