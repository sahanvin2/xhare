import { NextRequest, NextResponse } from 'next/server';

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
    const exchangeRes = await fetch(`${apiInternal}/api/v1/auth/oauth/google/exchange`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, redirectUri }),
    });

    const json = await exchangeRes.json();
    const payload = json?.data ?? json;

    if (!exchangeRes.ok || !payload?.user) {
      return NextResponse.redirect(`${origin}/login?error=google_exchange_failed`);
    }

    const res = NextResponse.redirect(`${origin}/auth/callback`);
    res.cookies.delete('xhare_oauth_state');
    res.cookies.delete('xhare_oauth_redirect_uri');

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
