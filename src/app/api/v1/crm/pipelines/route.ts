import { getRequestIp, withAuth } from '@/middlewares/auth';
import { createPipelineSchema } from '@/modules/crm/deals/deals.schema';
import { createPipeline, listPipelines } from '@/modules/crm/deals/deals.service';
import { AppError, created, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async (request) => {
    const segment = request.nextUrl.searchParams.get('segment');
    return ok(await listPipelines(segment));
  },
  { permission: 'crm.deals.read' },
);

export const POST = withAuth(
  async (request, _context, auth) => {
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') {
      throw new AppError('INVALID_JSON', 'Dữ liệu yêu cầu không đúng định dạng JSON.', 400);
    }
    const input = createPipelineSchema.parse(rawBody);
    return created(await createPipeline(input, auth, getRequestIp(request)));
  },
  { permission: 'crm.settings.manage' },
);
