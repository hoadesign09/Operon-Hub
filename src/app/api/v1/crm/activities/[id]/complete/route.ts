import { getRequestIp, withAuth } from '@/middlewares/auth';
import { completeActivity } from '@/modules/crm/activities/activities.service';
import { AppError, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(
  async (request, context, auth) => {
    const { id } = await context.params;
    const num = Number(id);
    if (!Number.isInteger(num) || num <= 0) throw new AppError('INVALID_ID', 'Mã hoạt động không hợp lệ.', 400);
    return ok(await completeActivity(num, auth, getRequestIp(request)));
  },
  { permission: 'crm.activities.write' },
);
