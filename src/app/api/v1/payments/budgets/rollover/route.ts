import { NextRequest } from 'next/server';
import { getRequestIp, withAuth } from '@/middlewares/auth';
import { hasRequiredPermission } from '@/modules/auth/auth.service';
import { rolloverBudgetsSchema } from '@/modules/payments/budgets.schema';
import { rolloverBudgetsToYear } from '@/modules/payments/budgets.service';
import { AppError, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const POST = withAuth(async (request: NextRequest, _context, auth) => {
  if (
    !hasRequiredPermission(auth, 'payments.budgets.rollover') &&
    !hasRequiredPermission(auth, 'payments.budgets.manage')
  ) {
    throw new AppError(
      'FORBIDDEN',
      'Bạn không có quyền kết chuyển / nhân bản quỹ ngân sách sang năm mới.',
      403,
    );
  }

  const rawBody = await request.json().catch(() => null);
  if (!rawBody || typeof rawBody !== 'object') {
    throw new AppError('INVALID_JSON', 'Dữ liệu gửi lên không đúng định dạng JSON.', 400);
  }

  const input = rolloverBudgetsSchema.parse(rawBody);
  const result = await rolloverBudgetsToYear(auth, input, getRequestIp(request));
  return ok(result);
});
