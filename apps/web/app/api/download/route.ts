import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Downloads are authorized by the API. Never accept a client-selected source URL. */
export async function GET(req: NextRequest) {
  const videoId = req.nextUrl.searchParams.get('videoId');
  const ticket = req.nextUrl.searchParams.get('ticket');
  if (!videoId || !ticket || req.nextUrl.searchParams.has('url')) {
    return NextResponse.json({ error: 'Request a download from the video download page.' }, { status: 400 });
  }
  let base = (process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001').replace(/\/+$/, '');
  if (!base.endsWith('/api/v1')) base += '/api/v1';
  const upstreamUrl = new URL(`${base}/videos/${encodeURIComponent(videoId)}/download`);
  upstreamUrl.searchParams.set('ticket', ticket);
  try {
    const range = req.headers.get('range');
    const upstream = await fetch(upstreamUrl, {
      headers: range ? { Range: range } : {}, cache: 'no-store', redirect: 'error', signal: req.signal,
    });
    const headers = new Headers({ 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' });
    for (const name of ['content-type', 'content-disposition', 'content-length', 'content-range', 'accept-ranges']) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new NextResponse(upstream.body, { status: upstream.status, headers });
  } catch {
    return NextResponse.json({ error: 'Download unavailable. Retry from the download page; an existing unlock is not charged again.' }, { status: 502 });
  }
}
