import { withAuth } from '@/middlewares/auth';
import { getContractDetail } from '@/modules/crm/contracts/contracts.service';
import { AppError, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(
  async (_request, context, auth) => {
    const { id } = await context.params;
    const num = Number(id);
    if (!Number.isInteger(num) || num <= 0) throw new AppError('INVALID_ID', 'Mã hợp đồng không hợp lệ.', 400);
    return ok(await getContractDetail(auth, num));
  },
  { permission: 'crm.contracts.read' },
);
