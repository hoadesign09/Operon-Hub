import { getRequestIp, withAuth } from '@/middlewares/auth';
import { moveDealStageSchema } from '@/modules/crm/deals/deals.schema';
import { moveDealStage } from '@/modules/crm/deals/deals.service';
import { AppError, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const PATCH = withAuth<{ id: string }>(
  async (request, context, auth) => {
    const { id } = await context.params;
    const dealId = Number(id);
    if (!Number.isInteger(dealId) || dealId <= 0) {
      throw new AppError('INVALID_ID', 'Mã cơ hội không hợp lệ.', 400);
    }
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') {
      throw new AppError('INVALID_JSON', 'Dữ liệu yêu cầu không đúng định dạng JSON.', 400);
    }
    const input = moveDealStageSchema.parse(rawBody);
    return ok(await moveDealStage(dealId, input, auth, getRequestIp(request)));
  },
  { permission: 'crm.deals.write' },
);
