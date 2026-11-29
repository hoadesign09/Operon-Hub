import { withAuth } from '@/middlewares/auth';
import { createMaintenanceLogSchema } from '@/modules/car-booking/car-booking.schema';
import {
  createVehicleMaintenanceLog,
  listVehicleMaintenanceLogs,
} from '@/modules/car-booking/vehicles.service';
import { AppError, created, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

function parseId(raw: string): number {
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0) {
    throw new AppError('INVALID_ID', 'ID phương tiện không hợp lệ.', 400);
  }
  return num;
}

export const GET = withAuth<{ id: string }>(
  async (_request, context, auth) => {
    const { id } = await context.params;
    const logs = await listVehicleMaintenanceLogs(auth, parseId(id));
    return ok(logs);
  },
  { permission: 'car_booking.read' },
);

export const POST = withAuth<{ id: string }>(
  async (request, context, auth) => {
    const { id } = await context.params;
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') {
      throw new AppError('INVALID_JSON', 'Dữ liệu bảo dưỡng không đúng định dạng JSON.', 400);
    }
    const input = createMaintenanceLogSchema.parse(rawBody);
    const log = await createVehicleMaintenanceLog(auth, parseId(id), input);
    return created(log);
  },
  { permission: 'car_booking.manage' },
);
