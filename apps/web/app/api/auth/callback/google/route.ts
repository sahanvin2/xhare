import { NextRequest, NextResponse } from 'next/server';

import { safeNextPath } from '@/lib/safe-next';

function getOrigin(req: NextRequest): string {
  const proto = req.headers.get('x-forwarded-proto') || req.nextUrl.protocol.replace(':', '') || 'http';
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

export async function GET(req: NextRequest) {
  const origin = getOrigin(req);
  const code = req.nextUrl.searchParams.get('code');
  const state = req.nextUrl.searchParams.get('state');
  const error = req.nextUrl.searchParams.get('error');

  if (error || !code) {
    return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(error || 'google_cancelled')}`);
  }

  const savedState = req.cookies.get('xhare_oauth_state')?.value;
  if (!savedState || savedState !== state) {
    return NextResponse.redirect(`${origin}/login?error=google_state_mismatch`);
  }

  const apiInternal = process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
  const redirectUri = req.cookies.get('xhare_oauth_redirect_uri')?.value || origin;

  try {
    const fwdHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
    const ua = req.headers.get('user-agent');
    const fwdFor = req.headers.get('x-forwarded-for') || req.headers.get('cf-connecting-ip');
    if (ua) fwdHeaders['user-agent'] = ua;
    if (fwdFor) fwdHeaders['x-forwarded-for'] = fwdFor;
    const exchangeRes = await fetch(`${apiInternal}/api/v1/auth/oauth/google/exchange`, {
      method: 'POST',
      headers: fwdHeaders,
      body: JSON.stringify({ code, redirectUri }),
    });

    const json = await exchangeRes.json();
    const payload = json?.data ?? json;

    if (!exchangeRes.ok || !payload?.user) {
      return NextResponse.redirect(`${origin}/login?error=google_exchange_failed`);
    }

    const oauthNext = req.cookies.get('xhare_oauth_next')?.value || '';
    const isMobileWeb = oauthNext === '/mobile/' || oauthNext === 'mobile';
    const isNativeApp = oauthNext === 'app';
    const safeNext = safeNextPath(oauthNext);

    const targetRedirect = isMobileWeb
      ? `${origin}/mobile/?oauth_token=${encodeURIComponent(payload.accessToken ?? '')}&oauth_refresh=${encodeURIComponent(payload.refreshToken ?? '')}`
      : isNativeApp
        ? `xhare://auth/callback?accessToken=${encodeURIComponent(payload.accessToken ?? '')}&refreshToken=${encodeURIComponent(payload.refreshToken ?? '')}`
        : `${origin}/auth/callback?next=${encodeURIComponent(safeNext)}`;

    const res = NextResponse.redirect(targetRedirect);
    res.cookies.delete('xhare_oauth_state');
    res.cookies.delete('xhare_oauth_redirect_uri');
    res.cookies.delete('xhare_oauth_next');

    if (payload.accessToken) {
      res.cookies.set('access_token', payload.accessToken, {
        httpOnly: true,
        sameSite: 'lax',
        secure: origin.startsWith('https://'),
        path: '/',
        maxAge: 7 * 24 * 60 * 60,
      });
    }

    if (payload.refreshToken) {
      res.cookies.set('refresh_token', payload.refreshToken, {
        httpOnly: true,
        sameSite: 'lax',
        secure: origin.startsWith('https://'),
        path: '/',
        maxAge: 30 * 24 * 60 * 60,
      });
    }

    res.cookies.set(
      'xhare_oauth_bootstrap',
      JSON.stringify({
        user: payload.user,
        accessToken: payload.accessToken ?? '',
      }),
      {
        httpOnly: false,
        sameSite: 'lax',
        secure: origin.startsWith('https://'),
        path: '/',
        maxAge: 120,
      },
    );

    return res;
  } catch {
    return NextResponse.redirect(`${origin}/login?error=api_unreachable`);
  }
}
