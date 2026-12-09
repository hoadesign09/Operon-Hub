import { getRequestIp, withAuth } from '@/middlewares/auth';
import { transferAccountOwnerSchema } from '@/modules/crm/accounts/accounts.schema';
import { transferAccountOwner } from '@/modules/crm/accounts/accounts.service';
import { AppError, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(
  async (request, context, auth) => {
    const { id } = await context.params;
    const accountId = Number(id);
    if (!Number.isInteger(accountId) || accountId <= 0) {
      throw new AppError('INVALID_ID', 'Mã khách hàng không hợp lệ.', 400);
    }
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') {
      throw new AppError('INVALID_JSON', 'Dữ liệu yêu cầu không đúng định dạng JSON.', 400);
    }
    const input = transferAccountOwnerSchema.parse(rawBody);
    return ok(await transferAccountOwner(accountId, input, auth, getRequestIp(request)));
  },
  { permission: 'crm.accounts.manage' },
);
