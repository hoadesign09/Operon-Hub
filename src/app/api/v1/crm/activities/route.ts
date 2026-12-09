import { getRequestIp, withAuth } from '@/middlewares/auth';
import {
  createActivity,
  createActivitySchema,
  listActivities,
} from '@/modules/crm/activities/activities.service';
import { AppError, created, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async (request, _context, auth) => {
    const sp = request.nextUrl.searchParams;
    return ok(
      await listActivities(auth, {
        status: sp.get('status'),
        accountId: sp.get('accountId'),
        dealId: sp.get('dealId'),
        branchId: sp.get('branchId'),
      }),
    );
  },
  { permission: 'crm.activities.read' },
);

export const POST = withAuth(
  async (request, _context, auth) => {
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') throw new AppError('INVALID_JSON', 'JSON không hợp lệ.', 400);
    return created(await createActivity(createActivitySchema.parse(rawBody), auth, getRequestIp(request)));
  },
  { permission: 'crm.activities.write' },
);
