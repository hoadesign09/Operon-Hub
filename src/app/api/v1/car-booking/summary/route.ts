import { withAuth } from '@/middlewares/auth';
import { getCarBookingSummary } from '@/modules/car-booking/car-booking-reports.service';
import { ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async (request, _context, auth) => {
    const branchId = request.nextUrl.searchParams.get('branchId');
    const summary = await getCarBookingSummary(auth, branchId);
    return ok(summary);
  },
  { permission: 'car_booking.read' },
);
