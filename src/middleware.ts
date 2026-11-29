import { NextResponse, type NextRequest } from 'next/server';

const ACCESS_TOKEN_COOKIE = 'operon_access_token';
const REFRESH_TOKEN_COOKIE = 'operon_refresh_token';

const PROTECTED_PREFIXES = [
  '/dashboard',
  '/hrm',
  '/my',
  '/services',
  '/projects',
  '/approvals',
  '/settings',
] as const;

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );

  if (!isProtected) {
    return NextResponse.next();
  }

  const hasAccess = Boolean(request.cookies.get(ACCESS_TOKEN_COOKIE)?.value);
  const hasRefresh = Boolean(request.cookies.get(REFRESH_TOKEN_COOKIE)?.value);

  // Only redirect when BOTH tokens are absent so silent refresh stays seamless.
  if (!hasAccess && !hasRefresh) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/login';
    loginUrl.search = '';
    loginUrl.searchParams.set('next', `${pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/dashboard/:path*',
    '/hrm/:path*',
    '/my/:path*',
    '/services/:path*',
    '/projects/:path*',
    '/approvals/:path*',
    '/settings/:path*',
  ],
};
