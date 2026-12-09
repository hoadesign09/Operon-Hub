import { NextResponse } from 'next/server';
import { getRequestIp, withAuth } from '@/middlewares/auth';
import { exportAccountsToExcel } from '@/modules/crm/accounts/accounts.service';

export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async (request, _context, auth) => {
    const sp = request.nextUrl.searchParams;
    const buffer = await exportAccountsToExcel(
      auth,
      {
        segment: sp.get('segment'),
        status: sp.get('status'),
        tier: sp.get('tier'),
        ownerUserId: sp.get('ownerUserId'),
        branchId: sp.get('branchId'),
        search: sp.get('search'),
      },
      getRequestIp(request),
    );
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="crm-accounts-${new Date().toISOString().slice(0, 10)}.xlsx"`,
        'X-Content-Type-Options': 'nosniff',
      },
    });
  },
  { permission: 'crm.export' },
);
