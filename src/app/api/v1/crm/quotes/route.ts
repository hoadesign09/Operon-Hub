import { getRequestIp, withAuth } from '@/middlewares/auth';
import { createQuoteSchema } from '@/modules/crm/quotes/quotes.schema';
import { createQuote, listQuotes } from '@/modules/crm/quotes/quotes.service';
import { AppError, created, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async (request, _context, auth) => {
    const sp = request.nextUrl.searchParams;
    const result = await listQuotes(auth, {
      segment: sp.get('segment'),
      status: sp.get('status'),
      accountId: sp.get('accountId'),
      dealId: sp.get('dealId'),
      branchId: sp.get('branchId'),
      year: sp.get('year'),
      search: sp.get('search'),
      page: sp.get('page'),
      limit: sp.get('limit'),
    });
    return ok(result.items, result.meta);
  },
  { permission: 'crm.quotes.read' },
);

export const POST = withAuth(
  async (request, _context, auth) => {
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') throw new AppError('INVALID_JSON', 'JSON không hợp lệ.', 400);
    return created(await createQuote(createQuoteSchema.parse(rawBody), auth, getRequestIp(request)));
  },
  { permission: 'crm.quotes.write' },
);
