import { getRequestIp, withAuth } from '@/middlewares/auth';
import { createDealSchema } from '@/modules/crm/deals/deals.schema';
import { createDeal, listDeals } from '@/modules/crm/deals/deals.service';
import { AppError, created, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async (request, _context, auth) => {
    const sp = request.nextUrl.searchParams;
    const result = await listDeals(auth, {
      segment: sp.get('segment'),
      pipelineId: sp.get('pipelineId'),
      status: sp.get('status'),
      ownerUserId: sp.get('ownerUserId'),
      branchId: sp.get('branchId'),
      accountId: sp.get('accountId'),
      year: sp.get('year'),
      search: sp.get('search'),
      page: sp.get('page'),
      limit: sp.get('limit'),
    });
    return ok(result.items, result.meta);
  },
  { permission: 'crm.deals.read' },
);

export const POST = withAuth(
  async (request, _context, auth) => {
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') {
      throw new AppError('INVALID_JSON', 'Dữ liệu yêu cầu không đúng định dạng JSON.', 400);
    }
    const input = createDealSchema.parse(rawBody);
    return created(await createDeal(input, auth, getRequestIp(request)));
  },
  { permission: 'crm.deals.write' },
);
