import { withAuth } from '@/middlewares/auth';
import {
  lookupPeopleDirectory,
  peopleLookupQuerySchema,
} from '@/modules/users/people-lookup.service';
import { ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

/**
 * GET /api/v1/core/people/lookup
 * Lightweight corporate directory lookup for SharePoint-style People Picker inputs.
 * Accessible to any authenticated active user; exposes non-sensitive directory fields only.
 */
export const GET = withAuth(async (request, _context, auth) => {
  const sp = request.nextUrl.searchParams;
  const parsed = peopleLookupQuerySchema.parse({
    q: sp.get('q') ?? undefined,
    entity: sp.get('entity') ?? 'user',
    ids: sp.get('ids') ?? undefined,
    excludeIds: sp.get('excludeIds') ?? undefined,
    branchId: sp.get('branchId') ?? undefined,
    departmentId: sp.get('departmentId') ?? undefined,
    includeInactive: sp.get('includeInactive') ?? undefined,
    limit: sp.get('limit') ?? undefined,
  });

  const items = await lookupPeopleDirectory(parsed, auth);
  return ok(items);
});
