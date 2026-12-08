import { withAuth } from '@/middlewares/auth';
import { getFiscalYearReadiness } from '@/modules/fiscal-years/fiscal-years.service';
import { AppError, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async (_request, context) => {
    const params = await context.params;
    const year = Number(params?.year);
    if (!Number.isInteger(year) || year < 2020 || year > 2100) {
      throw new AppError('INVALID_FISCAL_YEAR', 'Tham số năm làm việc không hợp lệ.', 400);
    }

    const readiness = await getFiscalYearReadiness(year);
    return ok(readiness);
  },
  { permission: 'core.fiscal_years.read' },
);
