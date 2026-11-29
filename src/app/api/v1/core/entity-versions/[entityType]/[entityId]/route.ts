import { withAuth } from '@/middlewares/auth';
import { assertCanReadEntityVersions } from '@/modules/audit/entity-version-access.service';
import { getEntityVersionHistory } from '@/modules/audit/entity-versions.service';
import { ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const GET = withAuth<{ entityType: string; entityId: string }>(
  async (request, context, auth) => {
    const params = await context.params;
    const { normalizedEntityType, normalizedEntityId } = await assertCanReadEntityVersions(
      auth,
      params.entityType,
      params.entityId,
    );

    const sp = request.nextUrl.searchParams;
    const includeSnapshots = sp.get('includeSnapshots') !== 'false';
    const result = await getEntityVersionHistory(normalizedEntityType, normalizedEntityId, {
      page: sp.get('page'),
      limit: sp.get('limit'),
      includeSnapshots,
    });

    return ok(
      {
        entity: result.entity,
        integrity: result.integrity,
        versions: result.versions,
      },
      result.meta,
    );
  },
);
