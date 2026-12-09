import { getRequestIp, withAuth } from '@/middlewares/auth';
import { updateDealSchema } from '@/modules/crm/deals/deals.schema';
import { deleteDeal, getDealDetail, updateDeal } from '@/modules/crm/deals/deals.service';
import { AppError, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

function parseId(raw: string): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('INVALID_ID', 'Mã cơ hội không hợp lệ.', 400);
  }
  return id;
}

export const GET = withAuth<{ id: string }>(
  async (_request, context, auth) => {
    const { id } = await context.params;
    return ok(await getDealDetail(auth, parseId(id)));
  },
  { permission: 'crm.deals.read' },
);

export const PATCH = withAuth<{ id: string }>(
  async (request, context, auth) => {
    const { id } = await context.params;
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') {
      throw new AppError('INVALID_JSON', 'Dữ liệu yêu cầu không đúng định dạng JSON.', 400);
    }
    const input = updateDealSchema.parse(rawBody);
    return ok(await updateDeal(parseId(id), input, auth, getRequestIp(request)));
  },
  { permission: 'crm.deals.write' },
);

export const DELETE = withAuth<{ id: string }>(
  async (request, context, auth) => {
    const { id } = await context.params;
    await deleteDeal(parseId(id), auth, getRequestIp(request));
    return ok({ deleted: true });
  },
  { permission: 'crm.deals.manage' },
);
