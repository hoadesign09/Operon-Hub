import { getRequestIp, withAuth } from '@/middlewares/auth';
import { createFiscalYearSchema } from '@/modules/fiscal-years/fiscal-years.schema';
import { createFiscalYear, listFiscalYears } from '@/modules/fiscal-years/fiscal-years.service';
import { AppError, created, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const GET = withAuth(async () => {
  const result = await listFiscalYears();
  return ok(result);
});

export const POST = withAuth(
  async (request, _context, auth) => {
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') {
      throw new AppError('INVALID_JSON', 'Dữ liệu yêu cầu không đúng định dạng JSON.', 400);
    }

    const input = createFiscalYearSchema.parse(rawBody);
    const createdYear = await createFiscalYear(input, auth, getRequestIp(request));
    return created(createdYear);
  },
  { permission: 'core.fiscal_years.manage' },
);
