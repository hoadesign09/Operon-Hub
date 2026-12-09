import { getRequestIp, withAuth } from '@/middlewares/auth';
import { createAccountSchema } from '@/modules/crm/accounts/accounts.schema';
import { createAccount, listAccounts } from '@/modules/crm/accounts/accounts.service';
import { AppError, created, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async (request, _context, auth) => {
    const sp = request.nextUrl.searchParams;
    const result = await listAccounts(auth, {
      segment: sp.get('segment'),
      status: sp.get('status'),
      tier: sp.get('tier'),
      ownerUserId: sp.get('ownerUserId'),
      branchId: sp.get('branchId'),
      search: sp.get('search'),
      page: sp.get('page'),
      limit: sp.get('limit'),
    });
    return ok(result.items, result.meta);
  },
  { permission: 'crm.accounts.read' },
);

export const POST = withAuth(
  async (request, _context, auth) => {
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') {
      throw new AppError('INVALID_JSON', 'Dữ liệu yêu cầu không đúng định dạng JSON.', 400);
    }
    const input = createAccountSchema.parse(rawBody);
    const detail = await createAccount(input, auth, getRequestIp(request));
    return created(detail);
  },
  { permission: 'crm.accounts.write' },
);
