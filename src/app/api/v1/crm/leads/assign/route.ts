import { getRequestIp, withAuth } from '@/middlewares/auth';
import { assignLeadsSchema } from '@/modules/crm/leads/leads.schema';
import { assignLeads } from '@/modules/crm/leads/leads.service';
import { AppError, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const POST = withAuth(
  async (request, _context, auth) => {
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') {
      throw new AppError('INVALID_JSON', 'Dữ liệu yêu cầu không đúng định dạng JSON.', 400);
    }
    const input = assignLeadsSchema.parse(rawBody);
    const result = await assignLeads(input, auth, getRequestIp(request));
    return ok(result);
  },
  { permission: 'crm.leads.assign' },
);
