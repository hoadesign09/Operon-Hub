import { getRequestIp, withAuth } from '@/middlewares/auth';
import {
  deleteApprovalPolicy,
  updateApprovalPolicy,
  upsertApprovalPolicySchema,
} from '@/modules/crm/policies/approval-policies.service';
import { AppError, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

function parseId(raw: string): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw new AppError('INVALID_ID', 'Mã chính sách không hợp lệ.', 400);
  return id;
}

export const PATCH = withAuth<{ id: string }>(
  async (request, context, auth) => {
    const { id } = await context.params;
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') throw new AppError('INVALID_JSON', 'JSON không hợp lệ.', 400);
    return ok(
      await updateApprovalPolicy(
        parseId(id),
        upsertApprovalPolicySchema.partial().parse(rawBody),
        auth,
        getRequestIp(request),
      ),
    );
  },
  { permission: 'crm.settings.manage' },
);

export const DELETE = withAuth<{ id: string }>(
  async (request, context, auth) => {
    const { id } = await context.params;
    await deleteApprovalPolicy(parseId(id), auth, getRequestIp(request));
    return ok({ deleted: true });
  },
  { permission: 'crm.settings.manage' },
);
