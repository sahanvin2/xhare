'use client';

import { getApiBase } from '@/lib/api-base';

export type AdFormat = 'VAST_PREROLL' | 'VAST_MIDROLL' | 'SMARTLINK' | 'DISPLAY_BANNER';
export type AdEventType =
  | 'IMPRESSION'
  | 'QUARTILE_25'
  | 'QUARTILE_50'
  | 'QUARTILE_75'
  | 'CLICK'
  | 'COMPLETE'
  | 'SKIP';
export type AdRecallResponse = 'RECALLED' | 'OTHER' | 'UNSURE';

export interface RecallOption {
  label: string;
  value: 'RECALLED' | 'OTHER';
}

export interface ServedAd {
  impressionId: string;
  campaignId: string;
  advertiser: string;
  name: string;
  headline?: string;
  ctaLabel?: string;
  format: AdFormat;
  kind: 'video' | 'image' | 'link' | 'vast';
  creativeUrl: string;
  clickUrl: string;
  smartlinkGoUrl?: string;
  skipAfterSec: number;
  recallEnabled?: boolean;
  recallOptions?: RecallOption[];
  preview?: boolean;
}

/** Anonymous per-tab id used only for frequency capping; it carries no personal data. */
export function adSessionId(): string {
  if (typeof window === 'undefined') return '';
  try {
    let sid = window.sessionStorage.getItem('xhare-ad-sid');
    if (!sid) {
      sid = `s${Math.random().toString(36).slice(2, 12)}${Date.now().toString(36)}`;
      window.sessionStorage.setItem('xhare-ad-sid', sid);
    }
    return sid;
  } catch {
    return '';
  }
}

/** Resolves site-relative creatives (e.g. `/Dark.mp4`) against the current origin. */
export function resolveAdAsset(url: string): string {
  if (!url) return '';
  if (/^https?:\/\//i.test(url)) return url;
  return typeof window !== 'undefined'
    ? `${window.location.origin}${url.startsWith('/') ? '' : '/'}${url}`
    : url;
}

/** Builds a tracked server-side 302 redirect URL for SmartLink / CTA clicks. */
export function buildSmartLinkUrl(
  campaignId: string,
  opts: { impressionId?: string; preview?: boolean; postId?: string; videoId?: string } = {},
): string {
  const qs = new URLSearchParams();
  if (opts.preview) qs.set('preview', '1');
  else if (opts.impressionId) qs.set('imp', opts.impressionId);
  if (opts.postId) qs.set('postId', opts.postId);
  if (opts.videoId) qs.set('videoId', opts.videoId);
  const query = qs.toString();
  return `${getApiBase()}/ads/go/${encodeURIComponent(campaignId)}${query ? `?${query}` : ''}`;
}

export async function serveAd(
  format: AdFormat,
  ctx: { videoId?: string; postId?: string; previewCampaignId?: string; signal?: AbortSignal } = {},
): Promise<ServedAd | null> {
  try {
    const qs = new URLSearchParams({ format, sid: adSessionId() });
    if (ctx.videoId) qs.set('videoId', ctx.videoId);
    if (ctx.postId) qs.set('postId', ctx.postId);
    if (ctx.previewCampaignId) qs.set('previewCampaignId', ctx.previewCampaignId);
    const res = await fetch(`${getApiBase()}/ads/serve?${qs.toString()}`, {
      credentials: 'omit',
      cache: 'no-store',
      signal: ctx.signal,
    });
    if (!res.ok) return null;
    const json = await res.json();
    const data = json?.data ?? json;
    return data?.matched && data.ad ? (data.ad as ServedAd) : null;
  } catch {
    return null;
  }
}

/** Fire-and-forget delivery event; the server decides what (if anything) it costs. */
export function trackAdEvent(impressionId: string, type: AdEventType, watchMs?: number): void {
  if (!impressionId) return;
  void fetch(`${getApiBase()}/ads/event`, {
    method: 'POST',
    credentials: 'omit',
    keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      impressionId,
      type,
      ...(watchMs !== undefined ? { watchMs: Math.round(watchMs) } : {}),
    }),
  }).catch(() => {});
}

/** Submits a blind post-ad Brand Recall survey response bound 1:1 to the verified impression token. */
export async function trackAdRecall(
  impressionId: string,
  response: AdRecallResponse,
): Promise<{ ok: boolean; preview?: boolean; duplicate?: boolean } | null> {
  if (!impressionId) return null;
  try {
    const res = await fetch(`${getApiBase()}/ads/recall`, {
      method: 'POST',
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ impressionId, response }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    return (json?.data ?? json) as { ok: boolean; preview?: boolean; duplicate?: boolean };
  } catch {
    return null;
  }
}

export function openAdClick(ad: ServedAd, ctx: { postId?: string; videoId?: string } = {}): void {
  if (typeof window === 'undefined') return;
  if (ad.format === 'SMARTLINK') {
    const goUrl = buildSmartLinkUrl(ad.campaignId, {
      impressionId: ad.impressionId,
      preview: ad.preview,
      postId: ctx.postId,
      videoId: ctx.videoId,
    });
    window.open(goUrl, '_blank', 'noopener,noreferrer');
    return;
  }
  trackAdEvent(ad.impressionId, 'CLICK');
  if (/^https:\/\//i.test(ad.clickUrl)) {
    window.open(ad.clickUrl, '_blank', 'noopener,noreferrer');
  }
}
