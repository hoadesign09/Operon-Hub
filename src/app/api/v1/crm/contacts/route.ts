import { getRequestIp, withAuth } from '@/middlewares/auth';
import { createContactSchema } from '@/modules/crm/accounts/accounts.schema';
import { createContact } from '@/modules/crm/accounts/accounts.service';
import { AppError, created } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const POST = withAuth(
  async (request, _context, auth) => {
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') {
      throw new AppError('INVALID_JSON', 'Dữ liệu yêu cầu không đúng định dạng JSON.', 400);
    }
    const input = createContactSchema.parse(rawBody);
    const contact = await createContact(input, auth, getRequestIp(request));
    return created(contact);
  },
  { permission: 'crm.accounts.write' },
);
