import { getRequestIp, withAuth } from '@/middlewares/auth';
import { createContractSchema } from '@/modules/crm/contracts/contracts.schema';
import { createContract, listContracts } from '@/modules/crm/contracts/contracts.service';
import { AppError, created, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async (request, _context, auth) => {
    const sp = request.nextUrl.searchParams;
    const result = await listContracts(auth, {
      segment: sp.get('segment'),
      status: sp.get('status'),
      branchId: sp.get('branchId'),
      year: sp.get('year'),
      search: sp.get('search'),
      page: sp.get('page'),
      limit: sp.get('limit'),
    });
    return ok(result.items, result.meta);
  },
  { permission: 'crm.contracts.read' },
);

export const POST = withAuth(
  async (request, _context, auth) => {
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') throw new AppError('INVALID_JSON', 'JSON không hợp lệ.', 400);
    return created(await createContract(createContractSchema.parse(rawBody), auth, getRequestIp(request)));
  },
  { permission: 'crm.contracts.write' },
);
