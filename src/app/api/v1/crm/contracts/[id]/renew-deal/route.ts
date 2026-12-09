import { getRequestIp, withAuth } from '@/middlewares/auth';
import { createRenewalDealFromContract } from '@/modules/crm/contracts/contracts.service';
import { AppError, created } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(
  async (request, context, auth) => {
    const { id } = await context.params;
    const num = Number(id);
    if (!Number.isInteger(num) || num <= 0) throw new AppError('INVALID_ID', 'Mã hợp đồng không hợp lệ.', 400);
    return created(await createRenewalDealFromContract(num, auth, getRequestIp(request)));
  },
  { permission: 'crm.contracts.manage' },
);
