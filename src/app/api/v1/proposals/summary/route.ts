import { withAuth } from '@/middlewares/auth';
import { getProposalsSummary } from '@/modules/proposals/proposals.service';
import { ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async (request, _context, auth) => {
    const summary = await getProposalsSummary(auth, request.nextUrl.searchParams.get('year'));
    return ok(summary);
  },
  { permission: 'proposals.read' },
);
