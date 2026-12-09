import { NextResponse } from 'next/server';
import { getRequestIp, withAuth } from '@/middlewares/auth';
import { exportLeadsToExcel } from '@/modules/crm/leads/leads.service';

export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async (request, _context, auth) => {
    const sp = request.nextUrl.searchParams;
    const buffer = await exportLeadsToExcel(
      auth,
      {
        segment: sp.get('segment'),
        status: sp.get('status'),
        rating: sp.get('rating'),
        sourceCode: sp.get('sourceCode'),
        ownerUserId: sp.get('ownerUserId'),
        branchId: sp.get('branchId'),
        year: sp.get('year'),
        search: sp.get('search'),
      },
      getRequestIp(request),
    );

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="crm-leads-${new Date().toISOString().slice(0, 10)}.xlsx"`,
        'X-Content-Type-Options': 'nosniff',
      },
    });
  },
  { permission: 'crm.export' },
);
