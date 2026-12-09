import { withAuth } from '@/middlewares/auth';
import { getCrmDashboard } from '@/modules/crm/dashboard/dashboard.service';
import { ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async (request, _context, auth) => {
    const sp = request.nextUrl.searchParams;
    return ok(
      await getCrmDashboard(auth, {
        segment: sp.get('segment'),
        branchId: sp.get('branchId'),
        year: sp.get('year'),
      }),
    );
  },
  { permission: 'crm.dashboard.read' },
);
