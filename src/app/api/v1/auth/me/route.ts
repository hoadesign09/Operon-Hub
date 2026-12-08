import { withAuth } from '@/middlewares/auth';
import { listFiscalYears } from '@/modules/fiscal-years/fiscal-years.service';
import { getAuthorizedModules } from '@/modules/registry';
import { ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const GET = withAuth(async (_request, _context, auth) => {
  const modules = getAuthorizedModules(auth.permissions, auth.isSuperAdmin);
  const { items: fiscalYears, defaultYear: defaultFiscalYear } = await listFiscalYears();
  return ok({
    user: auth,
    modules,
    fiscalYears,
    defaultFiscalYear,
  });
});
