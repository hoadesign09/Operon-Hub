import { withAuth } from '@/middlewares/auth';
import { listAuditLogs } from '@/modules/audit/audit.service';
import { ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async (request, _context, auth) => {
    const sp = request.nextUrl.searchParams;
    const result = await listAuditLogs(
      {
        page: sp.get('page'),
        limit: sp.get('limit'),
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
      auth,
    );
    return ok(result.items, result.meta);
  },
  { permission: 'core.audit_logs.read' },
);
