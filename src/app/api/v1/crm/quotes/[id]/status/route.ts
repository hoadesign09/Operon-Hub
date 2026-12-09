import { getRequestIp, withAuth } from '@/middlewares/auth';
import { quoteStatusActionSchema } from '@/modules/crm/quotes/quotes.schema';
import { changeQuoteStatus } from '@/modules/crm/quotes/quotes.service';
import { AppError, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(
  async (request, context, auth) => {
    const { id } = await context.params;
    const num = Number(id);
    if (!Number.isInteger(num) || num <= 0) throw new AppError('INVALID_ID', 'Mã báo giá không hợp lệ.', 400);
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') throw new AppError('INVALID_JSON', 'JSON không hợp lệ.', 400);
    return ok(await changeQuoteStatus(num, quoteStatusActionSchema.parse(rawBody), auth, getRequestIp(request)));
  },
  { permission: 'crm.quotes.write' },
);
