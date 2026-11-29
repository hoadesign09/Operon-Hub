import { withAuth } from '@/middlewares/auth';
import { createVehicleSchema } from '@/modules/car-booking/car-booking.schema';
import { createVehicle, listVehicles } from '@/modules/car-booking/vehicles.service';
import { AppError, created, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async (request, _context, auth) => {
    const sp = request.nextUrl.searchParams;
    const result = await listVehicles(auth, {
      page: sp.get('page'),
      limit: sp.get('limit'),
      branchId: sp.get('branchId'),
      status: sp.get('status'),
      vehicleType: sp.get('vehicleType'),
      search: sp.get('search'),
      complianceAlertOnly: sp.get('complianceAlertOnly'),
    });
    return ok(result.items, result.meta);
  },
  { permission: 'car_booking.read' },
);

export const POST = withAuth(
  async (request, _context, auth) => {
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') {
      throw new AppError('INVALID_JSON', 'Dữ liệu tạo xe không đúng định dạng JSON.', 400);
    }
    const input = createVehicleSchema.parse(rawBody);
    const vehicle = await createVehicle(auth, input);
    return created(vehicle);
  },
  { permission: 'car_booking.manage' },
);
