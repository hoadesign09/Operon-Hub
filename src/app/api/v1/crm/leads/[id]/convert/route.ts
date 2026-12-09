import { getRequestIp, withAuth } from '@/middlewares/auth';
import { convertLeadSchema } from '@/modules/crm/leads/leads.schema';
import { convertLead } from '@/modules/crm/leads/leads.service';
import { AppError, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(
  async (request, context, auth) => {
    const { id } = await context.params;
    const leadId = Number(id);
    if (!Number.isInteger(leadId) || leadId <= 0) {
      throw new AppError('INVALID_ID', 'Mã định danh Lead không hợp lệ.', 400);
    }
    const rawBody = await request.json().catch(() => ({}));
    const input = convertLeadSchema.parse(rawBody ?? {});
    const result = await convertLead(leadId, input, auth, getRequestIp(request));
    return ok(result);
  },
  { permission: 'crm.leads.write' },
);
