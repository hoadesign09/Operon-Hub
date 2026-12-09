import { getRequestIp, withAuth } from '@/middlewares/auth';
import { updateAccountSchema } from '@/modules/crm/accounts/accounts.schema';
import {
  deleteAccount,
  getAccountDetail,
  updateAccount,
} from '@/modules/crm/accounts/accounts.service';
import { AppError, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

function parseId(raw: string): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('INVALID_ID', 'Mã khách hàng không hợp lệ.', 400);
  }
  return id;
}

export const GET = withAuth<{ id: string }>(
  async (_request, context, auth) => {
    const { id } = await context.params;
    return ok(await getAccountDetail(auth, parseId(id)));
  },
  { permission: 'crm.accounts.read' },
);

export const PATCH = withAuth<{ id: string }>(
  async (request, context, auth) => {
    const { id } = await context.params;
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') {
      throw new AppError('INVALID_JSON', 'Dữ liệu yêu cầu không đúng định dạng JSON.', 400);
    }
    const input = updateAccountSchema.parse(rawBody);
    return ok(await updateAccount(parseId(id), input, auth, getRequestIp(request)));
  },
  { permission: 'crm.accounts.write' },
);

export const DELETE = withAuth<{ id: string }>(
  async (request, context, auth) => {
    const { id } = await context.params;
    await deleteAccount(parseId(id), auth, getRequestIp(request));
    return ok({ deleted: true });
  },
  { permission: 'crm.accounts.manage' },
);
