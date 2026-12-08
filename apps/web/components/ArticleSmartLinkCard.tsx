'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from '@xhare/ui';
import { buildSmartLinkUrl, serveAd, trackAdEvent, type ServedAd } from '@/lib/ads';

interface ArticleSmartLinkCardProps {
  postId: string;
  previewCampaignId?: string;
  initialAd?: ServedAd | null;
}

/**
 * Editorial SmartLink sponsored callout mounted inside `/posts/[id]`.
 * Records an IAB-viewable impression (50% visible >= 1s) and routes clicks through the server-verified
 * `GET /api/v1/ads/go/:campaignId` 302 redirect endpoint with anti-fraud deduplication & creator rev-share.
 */
export function ArticleSmartLinkCard({ postId, previewCampaignId, initialAd }: ArticleSmartLinkCardProps) {
  const [ad, setAd] = useState<ServedAd | null>(initialAd ?? null);
  const hostRef = useRef<HTMLElement>(null);
  const reportedRef = useRef(false);

  useEffect(() => {
    if (initialAd) {
      setAd(initialAd);
      return;
    }
    const controller = new AbortController();
    void serveAd('SMARTLINK', { postId, previewCampaignId, signal: controller.signal }).then((res) => {
      if (!controller.signal.aborted) setAd(res);
    });
    return () => controller.abort();
  }, [postId, previewCampaignId, initialAd]);

  useEffect(() => {
    const node = hostRef.current;
    if (!ad || !node || typeof IntersectionObserver === 'undefined') return;
    reportedRef.current = false;
    let timer: number | undefined;
    const observer = new IntersectionObserver(
      ([entry]) => {
        window.clearTimeout(timer);
        if (entry?.isIntersecting && !reportedRef.current) {
          timer = window.setTimeout(() => {
            reportedRef.current = true;
            trackAdEvent(ad.impressionId, 'IMPRESSION');
            observer.disconnect();
          }, 1000);
        }
      },
      { threshold: 0.5 },
    );
    observer.observe(node);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [ad]);

  if (!ad) return null;

  let displayHost = '';
  try {
    displayHost = new URL(ad.clickUrl).hostname.replace(/^www\./i, '');
  } catch {
    displayHost = ad.advertiser;
  }

  const goHref = buildSmartLinkUrl(ad.campaignId, {
    impressionId: ad.impressionId,
    preview: ad.preview,
    postId,
  });

  return (
    <aside
      ref={hostRef}
      aria-label="Sponsored partner link"
      className="my-7 overflow-hidden rounded-2xl border border-line bg-gradient-to-r from-surface-1 via-surface-1 to-surface-2 p-4 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-black">
              <Icon name="link" size={10} />
              SmartLink · Sponsored
            </span>
            <span className="font-semibold text-muted">{ad.advertiser}</span>
            {displayHost && <span className="text-muted/70">· {displayHost}</span>}
            {ad.preview && (
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-500">
                Live Preview
              </span>
            )}
          </div>
          <p className="text-sm font-extrabold text-fg sm:text-base">{ad.headline || ad.name}</p>
        </div>
        <a
          href={goHref}
          target="_blank"
          rel="noopener noreferrer sponsored"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-extrabold text-white shadow-sm transition hover:scale-[1.02] hover:opacity-95 active:scale-[0.98]"
        >
          {ad.ctaLabel || 'Visit link'}
          <Icon name="link" size={12} />
        </a>
      </div>
    </aside>
  );
}
