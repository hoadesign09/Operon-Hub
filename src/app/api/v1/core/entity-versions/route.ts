import { withAuth } from '@/middlewares/auth';
import { listEntityVersions } from '@/modules/audit/entity-versions.service';
import { ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async (request, _context, auth) => {
    const sp = request.nextUrl.searchParams;
    const result = await listEntityVersions(
      {
        page: sp.get('page'),
        limit: sp.get('limit'),
        moduleCode: sp.get('moduleCode'),
        entityType: sp.get('entityType'),
        entityId: sp.get('entityId'),
        entityCode: sp.get('entityCode'),
        entityRef: sp.get('entityRef'),
        latestOnly: sp.get('latestOnly'),
        actionType: sp.get('actionType'),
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
