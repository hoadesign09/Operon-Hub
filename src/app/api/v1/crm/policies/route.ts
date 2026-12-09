import { getRequestIp, withAuth } from '@/middlewares/auth';
import {
  createApprovalPolicy,
  listApprovalPolicies,
  upsertApprovalPolicySchema,
} from '@/modules/crm/policies/approval-policies.service';
import { AppError, created, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async (request) => {
    const policyType = request.nextUrl.searchParams.get('policyType');
    return ok(await listApprovalPolicies(policyType));
  },
  { permission: 'crm.quotes.read' },
);

export const POST = withAuth(
  async (request, _context, auth) => {
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') throw new AppError('INVALID_JSON', 'JSON không hợp lệ.', 400);
    return created(
      await createApprovalPolicy(upsertApprovalPolicySchema.parse(rawBody), auth, getRequestIp(request)),
    );
  },
  { permission: 'crm.settings.manage' },
);
