'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import { Icon } from '@xhare/ui';
import { openAdClick, resolveAdAsset, serveAd, trackAdEvent, type AdFormat, type ServedAd } from '@/lib/ads';

interface PrerollAdProps {
  videoId?: string;
  format?: Extract<AdFormat, 'VAST_PREROLL' | 'VAST_MIDROLL'>;
  /** Optional campaign ID for zero-spend live vendor/investor demo previews (`?adPreview=<id>`). */
  previewCampaignId?: string;
  /** Pre-served ad override (used by Admin Live Preview Sandbox). */
  initialAd?: ServedAd | null;
  /** Called when the ad finishes, is skipped, fails, or none is available — the video must always play. */
  onDone: (completedAd?: ServedAd | null) => void;
}

/**
 * In-stream video sponsor slot (Pre-Roll / Mid-Roll). Supports MP4, WebM, MOV, HLS (`.m3u8`), and image slate
 * creatives with Q25 / Q50 / Q75 / 100% quartile funnel tracking. Always fails open so the main video plays.
 */
export function PrerollAd({
  videoId,
  format = 'VAST_PREROLL',
  previewCampaignId,
  initialAd,
  onDone,
}: PrerollAdProps) {
  const [ad, setAd] = useState<ServedAd | null>(initialAd ?? null);
  const [loaded, setLoaded] = useState(Boolean(initialAd));
  const [elapsed, setElapsed] = useState(0);
  const [durationSec, setDurationSec] = useState(15);
  const [progressPct, setProgressPct] = useState(0);
  const [muted, setMuted] = useState(true);
  const videoRef = useRef<HTMLVideoElement>(null);
  const startedRef = useRef(false);
  const finishedRef = useRef(false);
  const startAtRef = useRef(0);
  const quartilesRef = useRef({ q25: false, q50: false, q75: false });
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  const finish = useCallback((type: 'COMPLETE' | 'SKIP' | 'NONE', served: ServedAd | null, watchMs: number) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    const sawAd = Boolean(served && startedRef.current && type !== 'NONE');
    if (served && startedRef.current && type !== 'NONE') trackAdEvent(served.impressionId, type, watchMs);
    doneRef.current(sawAd ? served : null);
  }, []);

  useEffect(() => {
    if (initialAd) {
      setAd(initialAd);
      setLoaded(true);
      return;
    }
    const controller = new AbortController();
    const failOpen = window.setTimeout(() => {
      if (!startedRef.current) finish('NONE', null, 0);
    }, 9000);
    void serveAd(format, { videoId, previewCampaignId, signal: controller.signal }).then((served) => {
      if (!served || (served.kind !== 'video' && served.kind !== 'image' && !served.preview)) {
        return finish('NONE', null, 0);
      }
      setAd(served);
      setLoaded(true);
    });
    return () => {
      controller.abort();
      window.clearTimeout(failOpen);
    };
  }, [videoId, format, previewCampaignId, initialAd, finish]);

  const markStarted = useCallback(() => {
    if (startedRef.current || !ad) return;
    startedRef.current = true;
    startAtRef.current = Date.now();
    trackAdEvent(ad.impressionId, 'IMPRESSION');
  }, [ad]);

  // Attach HLS.js automatically if the ad creative is an `.m3u8` adaptive stream.
  useEffect(() => {
    const el = videoRef.current;
    if (!ad || ad.kind !== 'video' || !el) return;
    const src = resolveAdAsset(ad.creativeUrl);
    const isHls = src.split('?')[0]!.toLowerCase().endsWith('.m3u8');
    if (!isHls) return;
    if (el.canPlayType('application/vnd.apple.mpegurl')) {
      el.src = src;
      void el.play().catch(() => {});
      return;
    }
    if (!Hls.isSupported()) {
      finish('NONE', ad, 0);
      return;
    }
    const hls = new Hls({ enableWorker: true });
    hls.loadSource(src);
    hls.attachMedia(el);
    hls.on(Hls.Events.MANIFEST_PARSED, () => {
      void el.play().catch(() => {});
    });
    hls.on(Hls.Events.ERROR, (_evt, data) => {
      if (data.fatal) finish('NONE', ad, 0);
    });
    return () => {
      hls.destroy();
    };
  }, [ad, finish]);

  // Image / link preview slates run on a smooth 8-second timer with quartile tracking.
  useEffect(() => {
    if (!ad || ad.kind === 'video') return;
    const total = 8;
    setDurationSec(total);
    markStarted();
    const timer = window.setInterval(() => {
      setElapsed((value) => {
        const next = value + 1;
        const pct = Math.min(100, (next / total) * 100);
        setProgressPct(pct);
        if (pct >= 25 && !quartilesRef.current.q25) {
          quartilesRef.current.q25 = true;
          trackAdEvent(ad.impressionId, 'QUARTILE_25', next * 1000);
        }
        if (pct >= 50 && !quartilesRef.current.q50) {
          quartilesRef.current.q50 = true;
          trackAdEvent(ad.impressionId, 'QUARTILE_50', next * 1000);
        }
        if (pct >= 75 && !quartilesRef.current.q75) {
          quartilesRef.current.q75 = true;
          trackAdEvent(ad.impressionId, 'QUARTILE_75', next * 1000);
        }
        if (next >= total) finish('COMPLETE', ad, total * 1000);
        return next;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [ad, finish, markStarted]);

  if (!loaded || !ad) {
    return (
      <div className="flex aspect-video w-full items-center justify-center bg-black" role="status" aria-label="Loading video">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-white" />
      </div>
    );
  }

  const src = resolveAdAsset(ad.creativeUrl);
  const isHls = src.split('?')[0]!.toLowerCase().endsWith('.m3u8');
  const skipTarget = Math.max(3, Math.min(15, ad.skipAfterSec || 5));
  const canSkip = elapsed >= skipTarget;
  const watchMs = () => (startAtRef.current ? Date.now() - startAtRef.current : 0);
  const remainingSec = Math.max(0, Math.ceil(durationSec - elapsed));

  const handleVideoTimeUpdate = (el: HTMLVideoElement) => {
    const cur = el.currentTime || 0;
    const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 15;
    setElapsed(Math.floor(cur));
    setDurationSec(dur);
    const pct = Math.min(100, (cur / dur) * 100);
    setProgressPct(pct);
    if (!startedRef.current) return;
    if (pct >= 25 && !quartilesRef.current.q25) {
      quartilesRef.current.q25 = true;
      trackAdEvent(ad.impressionId, 'QUARTILE_25', watchMs());
    }
    if (pct >= 50 && !quartilesRef.current.q50) {
      quartilesRef.current.q50 = true;
      trackAdEvent(ad.impressionId, 'QUARTILE_50', watchMs());
    }
    if (pct >= 75 && !quartilesRef.current.q75) {
      quartilesRef.current.q75 = true;
      trackAdEvent(ad.impressionId, 'QUARTILE_75', watchMs());
    }
  };

  return (
    <div className="relative aspect-video w-full overflow-hidden bg-black select-none" aria-label="Sponsored video">
      {ad.kind === 'video' ? (
        <video
          ref={videoRef}
          src={isHls ? undefined : src}
          autoPlay
          muted={muted}
          playsInline
          preload="auto"
          className="h-full w-full cursor-pointer object-contain"
          onPlaying={markStarted}
          onTimeUpdate={(e) => handleVideoTimeUpdate(e.currentTarget)}
          onEnded={() => finish('COMPLETE', ad, watchMs())}
          onError={() => finish('NONE', ad, 0)}
          onClick={() => openAdClick(ad, { videoId })}
        />
      ) : ad.kind === 'image' && src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={ad.headline || ad.name}
          className="h-full w-full cursor-pointer object-contain"
          onError={() => finish('NONE', ad, 0)}
          onClick={() => openAdClick(ad, { videoId })}
        />
      ) : (
        <div
          onClick={() => openAdClick(ad, { videoId })}
          className="flex h-full w-full cursor-pointer flex-col items-center justify-center bg-gradient-to-br from-zinc-900 via-black to-zinc-900 px-6 text-center text-white"
        >
          <span className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 px-3 py-1 text-xs font-bold text-amber-300 ring-1 ring-amber-400/40">
            <Icon name="link" size={12} />
            Sponsored Brand Spotlight
          </span>
          <h3 className="max-w-lg text-2xl font-extrabold tracking-tight">{ad.headline || ad.name}</h3>
          <p className="mt-2 text-sm text-white/70">{ad.advertiser}</p>
        </div>
      )}

      {/* Top attribution bar */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between gap-3 bg-gradient-to-b from-black/80 via-black/35 to-transparent px-3.5 py-3 text-xs text-white">
        <div className="flex min-w-0 items-center gap-2">
          <span className="shrink-0 rounded-full bg-amber-400 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-black">
            Ad · {remainingSec}s
          </span>
          <span className="truncate font-semibold drop-shadow">
            {ad.advertiser}
            {ad.headline && ad.headline !== ad.advertiser ? ` · ${ad.headline}` : ''}
          </span>
        </div>
        {ad.preview && (
          <span className="shrink-0 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300 ring-1 ring-emerald-400/50">
            Live Preview · Zero Spend
          </span>
        )}
      </div>

      {/* Bottom controls & CTA */}
      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-black/90 via-black/45 to-transparent px-3.5 pb-4 pt-10">
        <button
          type="button"
          onClick={() => openAdClick(ad, { videoId })}
          className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-1.5 text-xs font-extrabold text-black shadow-lg transition hover:scale-[1.02] hover:bg-white/90 active:scale-[0.98]"
        >
          {ad.ctaLabel || 'Visit advertiser'}
          <Icon name="link" size={12} />
        </button>
        <div className="flex items-center gap-2">
          {ad.kind === 'video' && (
            <button
              type="button"
              aria-label={muted ? 'Unmute ad' : 'Mute ad'}
              onClick={() => setMuted((value) => !value)}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-black/65 text-white ring-1 ring-white/25 backdrop-blur-sm transition hover:bg-black"
            >
              <Icon name={muted ? 'mute' : 'volume'} size={14} />
            </button>
          )}
          <button
            type="button"
            disabled={!canSkip}
            onClick={() => finish('SKIP', ad, watchMs())}
            className="rounded-full bg-black/75 px-4 py-1.5 text-xs font-bold text-white ring-1 ring-white/30 backdrop-blur-sm transition enabled:hover:bg-black disabled:opacity-75"
          >
            {canSkip ? 'Skip ad ›' : `Skip in ${Math.max(1, skipTarget - elapsed)}s`}
          </button>
        </div>
      </div>

      {/* Amber progress bar along bottom edge */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-white/15">
        <div
          className="h-full bg-amber-400 transition-[width] duration-300 ease-linear"
          style={{ width: `${progressPct}%` }}
        />
      </div>
    </div>
  );
}
