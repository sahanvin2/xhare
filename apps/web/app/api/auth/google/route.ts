import { NextRequest, NextResponse } from 'next/server';
import { randomBytes } from 'node:crypto';

import { safeNextPath } from '@/lib/safe-next';

function getOrigin(req: NextRequest): string {
  const proto = req.headers.get('x-forwarded-proto') || req.nextUrl.protocol.replace(':', '') || 'http';
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

export async function GET(req: NextRequest) {
  const origin = getOrigin(req);
  const clientId = process.env.GOOGLE_CLIENT_ID || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '';
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET || '';

  if (!clientId) {
    return NextResponse.redirect(`${origin}/login?error=google_client_missing`);
  }
  if (!clientSecret) {
    return NextResponse.redirect(`${origin}/login?error=google_secret_missing`);
  }

  // Matches exact origins configured in Google Cloud Console (`https://xhare.cc`,
  // `https://www.xhare.cc`, `http://localhost:3000`) while middleware routes the
  // callback cleanly to `/api/auth/callback/google`.
  const state = `xhareg_${randomBytes(16).toString('hex')}`;
  const redirectUri = origin;

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    access_type: 'offline',
    prompt: 'select_account',
    state,
  });

  const rawNext = (req.nextUrl.searchParams.get('next') || '').trim();
  const isMobileWeb = rawNext === '/mobile/' || rawNext === 'mobile';
  const isNativeApp = rawNext === 'app';
  const nextTarget = isMobileWeb || isNativeApp ? rawNext : rawNext ? safeNextPath(rawNext) : '';

  const res = NextResponse.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
  const secure = origin.startsWith('https://');
  if (nextTarget) {
    res.cookies.set('xhare_oauth_next', nextTarget, {
      httpOnly: true,
      sameSite: 'lax',
      secure,
      path: '/',
      maxAge: 600,
    });
  } else {
    res.cookies.delete('xhare_oauth_next');
  }
  res.cookies.set('xhare_oauth_state', state, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: 600,
  });
  res.cookies.set('xhare_oauth_redirect_uri', redirectUri, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: 600,
  });
  return res;
}
