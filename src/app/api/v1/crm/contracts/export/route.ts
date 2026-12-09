import { NextResponse } from 'next/server';
import { getRequestIp, withAuth } from '@/middlewares/auth';
import { exportContractsToExcel } from '@/modules/crm/contracts/contracts.service';

export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async (request, _context, auth) => {
    const sp = request.nextUrl.searchParams;
    const buffer = await exportContractsToExcel(
      auth,
      {
        segment: sp.get('segment'),
        status: sp.get('status'),
        branchId: sp.get('branchId'),
        year: sp.get('year'),
      },
      getRequestIp(request),
    );
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="crm-contracts-${new Date().toISOString().slice(0, 10)}.xlsx"`,
        'X-Content-Type-Options': 'nosniff',
      },
    });
  },
  { permission: 'crm.export' },
);
