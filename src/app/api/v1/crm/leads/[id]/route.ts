import { getRequestIp, withAuth } from '@/middlewares/auth';
import { updateLeadSchema } from '@/modules/crm/leads/leads.schema';
import { deleteLead, getLeadDetail, updateLead } from '@/modules/crm/leads/leads.service';
import { AppError, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

function parseId(raw: string): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('INVALID_ID', 'Mã định danh Lead không hợp lệ.', 400);
  }
  return id;
}

export const GET = withAuth<{ id: string }>(
  async (_request, context, auth) => {
    const { id } = await context.params;
    const detail = await getLeadDetail(auth, parseId(id));
    return ok(detail);
  },
  { permission: 'crm.leads.read' },
);

export const PATCH = withAuth<{ id: string }>(
  async (request, context, auth) => {
    const { id } = await context.params;
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') {
      throw new AppError('INVALID_JSON', 'Dữ liệu yêu cầu không đúng định dạng JSON.', 400);
    }
    const input = updateLeadSchema.parse(rawBody);
    const updated = await updateLead(parseId(id), input, auth, getRequestIp(request));
    return ok(updated);
  },
  { permission: 'crm.leads.write' },
);

export const DELETE = withAuth<{ id: string }>(
  async (request, context, auth) => {
    const { id } = await context.params;
    await deleteLead(parseId(id), auth, getRequestIp(request));
    return ok({ deleted: true });
  },
  { permission: 'crm.leads.delete' },
);
