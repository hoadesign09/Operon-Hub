import { getRequestIp, withAuth } from '@/middlewares/auth';
import { updateProductSchema } from '@/modules/crm/quotes/quotes.schema';
import { deleteProduct, updateProduct } from '@/modules/crm/quotes/quotes.service';
import { AppError, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

function parseId(raw: string): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw new AppError('INVALID_ID', 'Mã sản phẩm không hợp lệ.', 400);
  return id;
}

export const PATCH = withAuth<{ id: string }>(
  async (request, context, auth) => {
    const { id } = await context.params;
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') throw new AppError('INVALID_JSON', 'JSON không hợp lệ.', 400);
    return ok(await updateProduct(parseId(id), updateProductSchema.parse(rawBody), auth, getRequestIp(request)));
  },
  { permission: 'crm.products.manage' },
);

export const DELETE = withAuth<{ id: string }>(
  async (request, context, auth) => {
    const { id } = await context.params;
    await deleteProduct(parseId(id), auth, getRequestIp(request));
    return ok({ deleted: true });
  },
  { permission: 'crm.products.manage' },
);
