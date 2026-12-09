import { getRequestIp, withAuth } from '@/middlewares/auth';
import { collectMilestoneSchema } from '@/modules/crm/contracts/contracts.schema';
import { recordMilestonePayment } from '@/modules/crm/contracts/contracts.service';
import { AppError, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string; milestoneId: string }>(
  async (request, context, auth) => {
    const { id, milestoneId } = await context.params;
    const cid = Number(id);
    const mid = Number(milestoneId);
    if (!Number.isInteger(cid) || cid <= 0 || !Number.isInteger(mid) || mid <= 0) {
      throw new AppError('INVALID_ID', 'Mã hợp đồng hoặc đợt thanh toán không hợp lệ.', 400);
    }
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') throw new AppError('INVALID_JSON', 'JSON không hợp lệ.', 400);
    return ok(await recordMilestonePayment(cid, mid, collectMilestoneSchema.parse(rawBody), auth, getRequestIp(request)));
  },
  { permission: 'crm.contracts.billing' },
);
