import { withAuth } from '@/middlewares/auth';
import { checkDuplicateLeadSchema } from '@/modules/crm/leads/leads.schema';
import { checkLeadDuplicates } from '@/modules/crm/leads/leads.service';
import { AppError, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const POST = withAuth(
  async (request, _context, auth) => {
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') {
      throw new AppError('INVALID_JSON', 'Dữ liệu yêu cầu không đúng định dạng JSON.', 400);
    }
    const input = checkDuplicateLeadSchema.parse(rawBody);
    const hits = await checkLeadDuplicates(auth, input);
    return ok({ duplicates: hits });
  },
  { permission: 'crm.leads.read' },
);
