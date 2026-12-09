import { getRequestIp, withAuth } from '@/middlewares/auth';
import { updateContactSchema } from '@/modules/crm/accounts/accounts.schema';
import { deleteContact, updateContact } from '@/modules/crm/accounts/accounts.service';
import { AppError, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

function parseId(raw: string): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('INVALID_ID', 'Mã người liên hệ không hợp lệ.', 400);
  }
  return id;
}

export const PATCH = withAuth<{ id: string }>(
  async (request, context, auth) => {
    const { id } = await context.params;
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') {
      throw new AppError('INVALID_JSON', 'Dữ liệu yêu cầu không đúng định dạng JSON.', 400);
    }
    const input = updateContactSchema.parse(rawBody);
    return ok(await updateContact(parseId(id), input, auth, getRequestIp(request)));
  },
  { permission: 'crm.accounts.write' },
);

export const DELETE = withAuth<{ id: string }>(
  async (request, context, auth) => {
    const { id } = await context.params;
    await deleteContact(parseId(id), auth, getRequestIp(request));
    return ok({ deleted: true });
  },
  { permission: 'crm.accounts.write' },
);
