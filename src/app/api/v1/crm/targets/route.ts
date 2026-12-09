import { getRequestIp, withAuth } from '@/middlewares/auth';
import {
  createSalesTarget,
  listSalesTargets,
  upsertSalesTargetSchema,
} from '@/modules/crm/dashboard/dashboard.service';
import { AppError, created, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async (request, _context, auth) => {
    const rawYear = Number(request.nextUrl.searchParams.get('year') ?? new Date().getFullYear());
    const year = Number.isInteger(rawYear) && rawYear >= 2020 && rawYear <= 2100 ? rawYear : new Date().getFullYear();
    return ok(await listSalesTargets(auth, year));
  },
  { permission: 'crm.dashboard.read' },
);

export const POST = withAuth(
  async (request, _context, auth) => {
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') throw new AppError('INVALID_JSON', 'JSON không hợp lệ.', 400);
    return created(await createSalesTarget(upsertSalesTargetSchema.parse(rawBody), auth, getRequestIp(request)));
  },
  { permission: 'crm.targets.manage' },
);
