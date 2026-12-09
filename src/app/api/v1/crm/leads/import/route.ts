import { getRequestIp, withAuth } from '@/middlewares/auth';
import { importLeadsFromExcel } from '@/modules/crm/leads/leads.service';
import { AppError, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const POST = withAuth(
  async (request, _context, auth) => {
    const formData = await request.formData().catch(() => null);
    if (!formData) {
      throw new AppError('INVALID_FORM', 'Vui lòng gửi dữ liệu multipart/form-data.', 400);
    }
    const file = formData.get('file');
    if (!(file instanceof File)) {
      throw new AppError('FILE_REQUIRED', 'Vui lòng chọn tệp Excel (.xlsx).', 400);
    }
    if (file.size > 5 * 1024 * 1024) {
      throw new AppError('FILE_TOO_LARGE', 'Kích thước file import tối đa 5MB.', 400);
    }
    const rawSegment = String(formData.get('segment') ?? 'B2B').toUpperCase();
    const segment = rawSegment === 'B2C' ? 'B2C' : 'B2B';
    const commit = String(formData.get('commit') ?? 'false') === 'true';

    const buffer = Buffer.from(await file.arrayBuffer());
    const result = await importLeadsFromExcel(buffer, segment, commit, auth, getRequestIp(request));
    return ok(result);
  },
  { permission: 'crm.import' },
);
