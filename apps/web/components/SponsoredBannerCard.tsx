'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from '@xhare/ui';
import { openAdClick, resolveAdAsset, serveAd, trackAdEvent, type ServedAd } from '@/lib/ads';

interface SponsoredBannerCardProps {
  slot: number;
  compact?: boolean;
  previewCampaignId?: string;
  initialAd?: ServedAd | null;
}

/**
 * In-feed & Watch-sidebar sponsored card (`DISPLAY_BANNER`). Always labelled "Sponsored".
 * IAB-viewable billing: the impression is only sent once >= 50% of the card stays in viewport for >= 1,000 ms.
 */
export function SponsoredBannerCard({
  slot,
  compact = false,
  previewCampaignId,
  initialAd,
}: SponsoredBannerCardProps) {
  const [ad, setAd] = useState<ServedAd | null>(initialAd ?? null);
  const [broken, setBroken] = useState(false);
  const hostRef = useRef<HTMLElement>(null);
  const reportedRef = useRef(false);

  useEffect(() => {
    if (initialAd) {
      setAd(initialAd);
      setBroken(false);
      return;
    }
    const controller = new AbortController();
    void serveAd('DISPLAY_BANNER', { previewCampaignId, signal: controller.signal }).then((res) => {
      if (!controller.signal.aborted) {
        setAd(res);
        setBroken(false);
      }
    });
    return () => controller.abort();
  }, [slot, previewCampaignId, initialAd]);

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

  if (!ad || broken) return null;
  const src = resolveAdAsset(ad.creativeUrl);
  const hasMedia = Boolean(src) && (ad.kind === 'video' || ad.kind === 'image');

  return (
    <aside
      ref={hostRef}
      aria-label="Sponsored"
      className={compact ? 'w-full rounded-2xl border border-line bg-surface-1 p-3' : 'w-full border-b border-line/80 py-6'}
    >
      <div className="mb-2.5 flex items-center justify-between gap-2 text-xs">
        <div className="flex min-w-0 items-center gap-2">
          <span className="shrink-0 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-black">
            Sponsored
          </span>
          <span className="truncate font-semibold text-fg">{ad.advertiser}</span>
        </div>
        {ad.preview && (
          <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-500">
            Preview · $0
          </span>
        )}
      </div>

      <button
        type="button"
        onClick={() => openAdClick(ad)}
        className="group block w-full overflow-hidden rounded-xl border border-line bg-surface-2 text-left transition hover:border-fg/30"
      >
        {hasMedia && ad.kind === 'video' ? (
          <video
            src={src}
            autoPlay
            muted
            loop
            playsInline
            preload="metadata"
            onError={() => setBroken(true)}
            className="aspect-video w-full bg-black object-cover"
          />
        ) : hasMedia ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src}
            alt={ad.headline || ad.name}
            loading="lazy"
            onError={() => setBroken(true)}
            className="aspect-video w-full bg-black object-cover transition duration-300 group-hover:scale-[1.015]"
          />
        ) : null}
        <div className="flex items-center justify-between gap-3 bg-surface-1 px-3.5 py-3">
          <div className="min-w-0">
            <p className={compact ? 'truncate text-xs font-bold text-fg' : 'truncate text-sm font-bold text-fg'}>
              {ad.headline || ad.name}
            </p>
            {!compact && <p className="truncate text-[11px] text-muted">{ad.advertiser}</p>}
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary px-3 py-1.5 text-[11px] font-bold text-white transition group-hover:opacity-90">
            {ad.ctaLabel || 'Learn more'}
            <Icon name="link" size={11} />
          </span>
        </div>
      </button>
    </aside>
  );
}
