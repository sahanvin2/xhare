import { NextRequest, NextResponse } from 'next/server';

export function middleware(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  const code = searchParams.get('code');
  const state = searchParams.get('state');
  const error = searchParams.get('error');

  if (pathname === '/' && state?.startsWith('xhareg_') && (code || error)) {
    const target = request.nextUrl.clone();
    target.pathname = '/api/auth/callback/google';
    return NextResponse.redirect(target);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/'],
};
