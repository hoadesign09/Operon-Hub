import { withAuth } from '@/middlewares/auth';
import { assertCanReadEntityVersions } from '@/modules/audit/entity-version-access.service';
import { compareEntityVersions } from '@/modules/audit/entity-versions.service';
import { AppError, ok } from '@/shared/api-response';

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
    const fromVersion = Number(sp.get('from'));
    const toVersion = Number(sp.get('to'));

    if (!Number.isInteger(fromVersion) || fromVersion < 1 || !Number.isInteger(toVersion) || toVersion < 1) {
      throw new AppError(
        'INVALID_VERSION_PARAMS',
        'Tham số from và to phải là số phiên bản nguyên dương.',
        400,
      );
    }

    const result = await compareEntityVersions(
      normalizedEntityType,
      normalizedEntityId,
      fromVersion,
      toVersion,
    );

    return ok(result);
  },
);
