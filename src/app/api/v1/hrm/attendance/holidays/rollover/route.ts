import { NextRequest } from 'next/server';
import { getRequestIp, withAuth } from '@/middlewares/auth';
import { rolloverHolidaysSchema } from '@/modules/hrm/attendance/attendance.schema';
import { rolloverHolidaysToYear } from '@/modules/hrm/attendance/holidays.service';
import { AppError, ok } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const POST = withAuth(
  async (request: NextRequest, _context, auth) => {
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') {
      throw new AppError('INVALID_JSON', 'Dữ liệu gửi lên không đúng định dạng JSON.', 400);
    }

    const input = rolloverHolidaysSchema.parse(rawBody);
    const result = await rolloverHolidaysToYear(input, auth, getRequestIp(request));
    return ok(result);
  },
  { permission: 'hrm.attendance.manage' },
);
