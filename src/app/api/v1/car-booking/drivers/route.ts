import { withAuth } from '@/middlewares/auth';
import { createDriverSchema } from '@/modules/car-booking/car-booking.schema';
import { createDriver, listDrivers } from '@/modules/car-booking/drivers.service';
import { AppError, created, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async (request, _context, auth) => {
    const sp = request.nextUrl.searchParams;
    const result = await listDrivers(auth, {
      page: sp.get('page'),
      limit: sp.get('limit'),
      branchId: sp.get('branchId'),
      status: sp.get('status'),
      search: sp.get('search'),
    });
    return ok(result.items, result.meta);
  },
  { permission: 'car_booking.read' },
);

export const POST = withAuth(
  async (request, _context, auth) => {
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') {
      throw new AppError('INVALID_JSON', 'Dữ liệu tạo tài xế không đúng định dạng JSON.', 400);
    }
    const input = createDriverSchema.parse(rawBody);
    const driver = await createDriver(auth, input);
    return created(driver);
  },
  { permission: 'car_booking.manage' },
);
