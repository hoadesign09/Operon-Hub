import { NextResponse } from 'next/server';
import { getRequestIp, withAuth } from '@/middlewares/auth';
import { generateQuotePdf } from '@/modules/crm/quotes/quotes.service';
import { AppError } from '@/shared/api-response';

export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(
  async (request, context, auth) => {
    const { id } = await context.params;
    const num = Number(id);
    if (!Number.isInteger(num) || num <= 0) throw new AppError('INVALID_ID', 'Mã báo giá không hợp lệ.', 400);
    const locale = request.nextUrl.searchParams.get('locale') === 'en' ? 'en' : 'vi';
    const buffer = await generateQuotePdf(auth, num, locale, getRequestIp(request));
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="crm-quote-${num}.pdf"`,
        'X-Content-Type-Options': 'nosniff',
      },
    });
  },
  { permission: 'crm.quotes.read' },
);
