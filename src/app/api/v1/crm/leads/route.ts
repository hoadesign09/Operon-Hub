import { getRequestIp, withAuth } from '@/middlewares/auth';
import { createLeadSchema } from '@/modules/crm/leads/leads.schema';
import { createLead, listLeads } from '@/modules/crm/leads/leads.service';
import { AppError, created, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async (request, _context, auth) => {
    const sp = request.nextUrl.searchParams;
    const result = await listLeads(auth, {
      segment: sp.get('segment'),
      status: sp.get('status'),
      rating: sp.get('rating'),
      sourceCode: sp.get('sourceCode'),
      ownerUserId: sp.get('ownerUserId'),
      branchId: sp.get('branchId'),
      year: sp.get('year'),
      search: sp.get('search'),
      page: sp.get('page'),
      limit: sp.get('limit'),
    });
    return ok({ items: result.items, summary: result.summary }, result.meta);
  },
  { permission: 'crm.leads.read' },
);

export const POST = withAuth(
  async (request, _context, auth) => {
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') {
      throw new AppError('INVALID_JSON', 'Dữ liệu yêu cầu không đúng định dạng JSON.', 400);
    }
    const input = createLeadSchema.parse(rawBody);
    const detail = await createLead(input, auth, getRequestIp(request));
    return created(detail);
  },
  { permission: 'crm.leads.write' },
);
