import { withAuth } from '@/middlewares/auth';
import { getQuoteDetail } from '@/modules/crm/quotes/quotes.service';
import { AppError, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(
  async (_request, context, auth) => {
    const { id } = await context.params;
    const num = Number(id);
    if (!Number.isInteger(num) || num <= 0) throw new AppError('INVALID_ID', 'Mã báo giá không hợp lệ.', 400);
    return ok(await getQuoteDetail(auth, num));
  },
  { permission: 'crm.quotes.read' },
);
