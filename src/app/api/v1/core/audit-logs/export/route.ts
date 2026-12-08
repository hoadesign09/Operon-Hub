import { NextResponse } from 'next/server';
import { withAuth } from '@/middlewares/auth';
import { exportAuditReconciliationExcel } from '@/modules/audit/audit-export.service';

export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async (request, _context, auth) => {
    const sp = request.nextUrl.searchParams;
    const rawMode = sp.get('mode');
    const mode = rawMode === 'audit' ? 'audit' : 'versions';

    const { buffer, filename } = await exportAuditReconciliationExcel(auth, {
      mode,
      filter: {
        moduleCode: sp.get('moduleCode'),
        action: sp.get('action'),
        actionType: sp.get('actionType'),
        entityType: sp.get('entityType'),
        entityId: sp.get('entityId'),
        entityCode: sp.get('entityCode'),
        entityRef: sp.get('entityRef'),
        latestOnly: sp.get('latestOnly'),
        actorId: sp.get('actorId'),
        search: sp.get('search'),
        dateFrom: sp.get('dateFrom'),
        dateTo: sp.get('dateTo'),
        year: sp.get('year'),
      },
    });

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type':
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  },
  { permission: 'core.audit_logs.export' },
);
