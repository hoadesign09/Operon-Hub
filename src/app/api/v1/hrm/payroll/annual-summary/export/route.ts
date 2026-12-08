import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '@/middlewares/auth';
import { hasRequiredPermission } from '@/modules/auth/auth.service';
import { exportAnnualPayrollSummaryExcel } from '@/modules/hrm/payroll/payroll.service';
import { AppError } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const GET = withAuth(async (request: NextRequest, _context, auth) => {
  if (
    !hasRequiredPermission(auth, 'hrm.payroll.annual_report') &&
    !hasRequiredPermission(auth, 'hrm.payroll.export')
  ) {
    throw new AppError(
      'FORBIDDEN',
      'Bạn không có quyền xuất Excel báo cáo tổng hợp thu nhập & thuế TNCN năm.',
      403,
    );
  }
  const sp = request.nextUrl.searchParams;
  const { buffer, filename } = await exportAnnualPayrollSummaryExcel(auth, {
    year: sp.get('year'),
    branchId: sp.get('branchId'),
    departmentId: sp.get('departmentId'),
    search: sp.get('search'),
    includeApproved: sp.get('includeApproved'),
  });

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  });
});
