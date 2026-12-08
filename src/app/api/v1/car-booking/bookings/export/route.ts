import { NextResponse } from 'next/server';
import { withAuth } from '@/middlewares/auth';
import { exportCarBookingsExcel } from '@/modules/car-booking/car-booking-reports.service';

export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async (request, _context, auth) => {
    const sp = request.nextUrl.searchParams;
    const buffer = await exportCarBookingsExcel(auth, {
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
    });

    const stamp = new Date().toISOString().slice(0, 10);
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="Bao-Cao-Dat-Xe-${stamp}.xlsx"`,
        'Cache-Control': 'no-store',
      },
    });
  },
  { permission: 'car_booking.export' },
);
