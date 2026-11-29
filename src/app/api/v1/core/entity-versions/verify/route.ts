import { z } from 'zod';
import { withAuth } from '@/middlewares/auth';
import { verifyEntityVersionsIntegrity } from '@/modules/audit/entity-versions.service';
import { ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

const verifyRequestSchema = z.object({
  moduleCode: z.string().trim().max(50).optional().nullable(),
  entityType: z.string().trim().max(80).optional().nullable(),
  entityId: z.string().trim().max(64).optional().nullable(),
  dateFrom: z.string().trim().max(40).optional().nullable(),
  dateTo: z.string().trim().max(40).optional().nullable(),
  maxEntities: z.number().int().min(1).max(500).optional(),
});

export const POST = withAuth(
  async (request) => {
    const rawBody = await request.json().catch(() => ({}));
    const payload = verifyRequestSchema.parse(rawBody ?? {});
    const result = await verifyEntityVersionsIntegrity(payload);
    return ok(result);
  },
  { permission: 'core.audit_logs.verify' },
);
