import { getRequestIp, withAuth } from '@/middlewares/auth';
import { contractStatusSchema } from '@/modules/crm/contracts/contracts.schema';
import { changeContractStatus } from '@/modules/crm/contracts/contracts.service';
import { AppError, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(
  async (request, context, auth) => {
    const { id } = await context.params;
    const num = Number(id);
    if (!Number.isInteger(num) || num <= 0) throw new AppError('INVALID_ID', 'Mã hợp đồng không hợp lệ.', 400);
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') throw new AppError('INVALID_JSON', 'JSON không hợp lệ.', 400);
    return ok(await changeContractStatus(num, contractStatusSchema.parse(rawBody), auth, getRequestIp(request)));
  },
  { permission: 'crm.contracts.manage' },
);
