import { NextRequest } from 'next/server';
import { withAuth } from '@/middlewares/auth';
import { hasRequiredPermission } from '@/modules/auth/auth.service';
import { getAnnualPayrollSummary } from '@/modules/hrm/payroll/payroll.service';
import { AppError, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const GET = withAuth(async (request: NextRequest, _context, auth) => {
  if (
    !hasRequiredPermission(auth, 'hrm.payroll.annual_report') &&
    !hasRequiredPermission(auth, 'hrm.payroll.read')
  ) {
    throw new AppError(
      'FORBIDDEN',
      'Bạn không có quyền xem báo cáo tổng hợp thu nhập & thuế TNCN năm.',
      403,
    );
  }
  const sp = request.nextUrl.searchParams;
  const result = await getAnnualPayrollSummary(auth, {
    year: sp.get('year'),
    branchId: sp.get('branchId'),
    departmentId: sp.get('departmentId'),
    search: sp.get('search'),
    includeApproved: sp.get('includeApproved'),
  });
  return ok(result);
});
