import { getRequestIp, withAuth } from '@/middlewares/auth';
import { updateFiscalYearSchema } from '@/modules/fiscal-years/fiscal-years.schema';
import {
  getFiscalYearByNumber,
  updateFiscalYear,
} from '@/modules/fiscal-years/fiscal-years.service';
import { AppError, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

function parseYearParam(rawYear: string | undefined): number {
  const parsed = Number(rawYear);
  if (!Number.isInteger(parsed) || parsed < 2020 || parsed > 2100) {
    throw new AppError('INVALID_FISCAL_YEAR', 'Tham số năm làm việc không hợp lệ.', 400);
  }
  return parsed;
}

export const GET = withAuth(async (_request, context) => {
  const params = await context.params;
  const year = parseYearParam(params?.year);
  const item = await getFiscalYearByNumber(year);
  if (!item) {
    throw new AppError('FISCAL_YEAR_NOT_FOUND', `Không tìm thấy năm làm việc ${year}.`, 404);
  }
  return ok(item);
});

export const PATCH = withAuth(
  async (request, context, auth) => {
    const params = await context.params;
    const year = parseYearParam(params?.year);

    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') {
      throw new AppError('INVALID_JSON', 'Dữ liệu yêu cầu không đúng định dạng JSON.', 400);
    }

    const input = updateFiscalYearSchema.parse(rawBody);
    const updated = await updateFiscalYear(year, input, auth, getRequestIp(request));
    return ok(updated);
  },
  { permission: 'core.fiscal_years.manage' },
);
