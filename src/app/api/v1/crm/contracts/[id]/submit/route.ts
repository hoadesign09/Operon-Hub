import { getRequestIp, withAuth } from '@/middlewares/auth';
import { submitContract } from '@/modules/crm/contracts/contracts.service';
import { AppError, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(
  async (request, context, auth) => {
    const { id } = await context.params;
    const num = Number(id);
    if (!Number.isInteger(num) || num <= 0) throw new AppError('INVALID_ID', 'Mã hợp đồng không hợp lệ.', 400);
    return ok(await submitContract(num, auth, getRequestIp(request)));
  },
  { permission: 'crm.contracts.write' },
);
