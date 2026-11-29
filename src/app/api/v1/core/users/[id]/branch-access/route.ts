import { getRequestIp, withAuth } from '@/middlewares/auth';
import { updateUserBranchAccessSchema } from '@/modules/users/users.schema';
import { getUserBranchAccess, updateUserBranchAccess } from '@/modules/users/users.service';
import { AppError, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

function parseUserId(rawId: string): number {
  const userId = Number(rawId);
  if (!Number.isInteger(userId) || userId <= 0) {
    throw new AppError('INVALID_ID', 'Mã ID người dùng không hợp lệ.', 400);
  }
  return userId;
}

export const GET = withAuth<{ id: string }>(
  async (_request, context, auth) => {
    const { id: rawId } = await context.params;
    const userId = parseUserId(rawId);
    const result = await getUserBranchAccess(userId, auth);
    return ok(result);
  },
  { permission: 'core.users.update' },
);

export const PUT = withAuth<{ id: string }>(
  async (request, context, auth) => {
    const { id: rawId } = await context.params;
    const userId = parseUserId(rawId);

    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') {
      throw new AppError('INVALID_JSON', 'Dữ liệu yêu cầu không đúng định dạng JSON.', 400);
    }

    const input = updateUserBranchAccessSchema.parse(rawBody);
    const result = await updateUserBranchAccess(
      userId,
      input.branchIds,
      auth,
      getRequestIp(request),
    );
    return ok(result);
  },
  { permission: 'core.users.update' },
);
