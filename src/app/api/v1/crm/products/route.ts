import { getRequestIp, withAuth } from '@/middlewares/auth';
import { createProductSchema } from '@/modules/crm/quotes/quotes.schema';
import { createProduct, listProducts } from '@/modules/crm/quotes/quotes.service';
import { AppError, created, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async (request, _context, auth) => {
    const sp = request.nextUrl.searchParams;
    return ok(
      await listProducts(auth, {
        segment: sp.get('segment'),
        category: sp.get('category'),
        search: sp.get('search'),
        activeOnly: sp.get('activeOnly') !== 'false',
      }),
    );
  },
  { permission: 'crm.products.read' },
);

export const POST = withAuth(
  async (request, _context, auth) => {
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') {
      throw new AppError('INVALID_JSON', 'Dữ liệu yêu cầu không đúng định dạng JSON.', 400);
    }
    return created(await createProduct(createProductSchema.parse(rawBody), auth, getRequestIp(request)));
  },
  { permission: 'crm.products.manage' },
);
