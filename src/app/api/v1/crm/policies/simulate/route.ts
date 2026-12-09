import { withAuth } from '@/middlewares/auth';
import {
  evaluateCrmApprovalPolicyFromDb,
  simulatePolicySchema,
} from '@/modules/crm/policies/approval-policies.service';
import { AppError, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const POST = withAuth(
  async (request) => {
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') throw new AppError('INVALID_JSON', 'JSON không hợp lệ.', 400);
    const input = simulatePolicySchema.parse(rawBody);
    const decision = await evaluateCrmApprovalPolicyFromDb(input);
    return ok(decision);
  },
  { permission: 'crm.quotes.read' },
);
