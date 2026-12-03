'use client';

import { useCallback, useEffect, useId, useState } from 'react';
import Link from 'next/link';
import Hls from 'hls.js';
import { Button, Icon, VerticalPlayer, useToast, type SharedSubtitleTrack } from '@xhare/ui';
import { getApiBase } from '@/lib/api-base';
import { announceActiveMediaPlayer, trackDiscoveryEvent } from '@/lib/discovery-tracker';
import { useAuth } from '@/lib/store';
import { cn, formatDuration } from '@/lib/utils';

interface EmbeddedPostVideoPlayerProps {
  videoUrl?: string | null;
  videoId?: string | null;
  posterUrl?: string | null;
  title?: string | null;
  availability?: { available: boolean; reason?: string };
  autoActivate?: boolean;
  className?: string;
}

function getEmbedIframeUrl(url: string): string | null {
  const trimmed = (url || '').trim();
  if (!trimmed) return null;
  const ytMatch = trimmed.match(
    /(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/,
  );
  if (ytMatch?.[1]) {
    return `https://www.youtube.com/embed/${ytMatch[1]}?rel=0&modestbranding=1&autoplay=1`;
  }
  const vimeoMatch = trimmed.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vimeoMatch?.[1]) {
    return `https://player.vimeo.com/video/${vimeoMatch[1]}?autoplay=1`;
  }
  return null;
}

/**
 * Production-grade media block for video attachments inside Articles, Posts, and Communities.
 * - Lazy poster preview by default (no eager full-video downloading before user chooses to play).
 * - Responsive aspect ratio matching actual video orientation (landscape, portrait, or square).
 * - Global media mutual exclusion (`xhare:media-play`) prevents conflicting simultaneous audio.
 * - Full XHARE VerticalPlayer (adaptive HLS quality, speed, CC subtitles, seek, volume, fullscreen).
 * - Graceful unavailable/error state with retry action and complete unmount cleanup.
 */
export function EmbeddedPostVideoPlayer({
  videoUrl,
  videoId,
  posterUrl,
  title,
  availability,
  autoActivate = false,
  className,
}: EmbeddedPostVideoPlayerProps) {
  const playerUid = useId();
  const toast = useToast();
  const accessToken = useAuth((s) => s.accessToken);

  const [resolvedSrc, setResolvedSrc] = useState<string>(videoUrl || '');
  const [resolvedPoster, setResolvedPoster] = useState<string | undefined>(posterUrl || undefined);
  const [resolvedTitle, setResolvedTitle] = useState<string>(title || 'Attached Video');
  const [durationMs, setDurationMs] = useState<number>(0);
  const [orientation, setOrientation] = useState<'landscape' | 'portrait' | 'square'>('landscape');
  const [subtitles, setSubtitles] = useState<SharedSubtitleTrack[]>([]);
  const [isMuted, setIsMuted] = useState(false);
  const [activated, setActivated] = useState(autoActivate);
  const [loadingMeta, setLoadingMeta] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  // Pause/deactivate this attachment if another player anywhere on XHARE starts playing
  useEffect(() => {
    const onOtherPlay = (ev: Event) => {
      const detail = (ev as CustomEvent<{ playerId?: string }>).detail;
      if (detail?.playerId && detail.playerId !== playerUid) {
        setActivated(false);
      }
    };
    window.addEventListener('xhare:media-play', onOtherPlay);
    return () => {
      window.removeEventListener('xhare:media-play', onOtherPlay);
    };
  }, [playerUid]);

  // Fetch lightweight metadata (poster, orientation, duration, subtitles) without downloading video chunks
  useEffect(() => {
    setResolvedSrc(videoUrl || '');
    setResolvedPoster(posterUrl || undefined);
    setResolvedTitle(title || 'Attached Video');
    setLoadError(null);

    if (!videoId) {
      setSubtitles([]);
      return;
    }
    if (availability && !availability.available) return;

    let alive = true;
    const api = getApiBase();
    setLoadingMeta(true);

    Promise.all([
      fetch(`${api}/videos/${encodeURIComponent(videoId)}`, { credentials: 'include' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch(`${api}/videos/${encodeURIComponent(videoId)}/subtitles`, { credentials: 'include' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ])
      .then(([vRaw, subRaw]) => {
        if (!alive) return;
        const v = vRaw?.data ?? vRaw;
        if (v) {
          if (v.status === 'REMOVED' || v.status === 'RESTRICTED') {
            setLoadError('This referenced video is no longer available.');
          } else {
            const hlsAsset = v.assets?.find((a: any) => a.type === 'hls' || a.type === 'mp4' || a.type === 'raw');
            const stream = videoUrl || v.hlsKey || hlsAsset?.url || '';
            if (stream) setResolvedSrc(stream);
            if (v.title && !title) setResolvedTitle(v.title);
            if (Number(v.durationMs) > 0) setDurationMs(Number(v.durationMs));
            const w = Number(v.width) || 0;
            const h = Number(v.height) || 0;
            if (w > 0 && h > 0) {
              const ratio = w / h;
              if (ratio < 0.85) setOrientation('portrait');
              else if (ratio <= 1.15) setOrientation('square');
              else setOrientation('landscape');
            }
            if (!posterUrl && v.thumbKey) {
              setResolvedPoster(
                v.thumbKey.startsWith('http') || v.thumbKey.startsWith('/')
                  ? v.thumbKey
                  : `${api}/media/view?key=${encodeURIComponent(v.thumbKey)}`,
              );
            }
          }
        }
        const list = subRaw?.data?.items || subRaw?.items || [];
        if (Array.isArray(list)) {
          setSubtitles(
            list.map((s: any) => ({
              id: s.id,
              lang: s.lang || 'en',
              label: s.label || s.lang || 'Subtitles',
              url: s.url?.startsWith('http')
                ? s.url
                : `${api}${s.url?.startsWith('/') ? s.url : `/${s.url}`}`,
              uploaderName: s.uploaderName || s.uploadedBy,
              originalFilename: s.originalFilename,
            })),
          );
        }
      })
      .finally(() => {
        if (alive) setLoadingMeta(false);
      });

    return () => {
      alive = false;
    };
  }, [videoId, videoUrl, posterUrl, title, availability, retryNonce]);

  const handleUploadSubtitle = useCallback(
    async (payload: {
      lang: string;
      label: string;
      filename: string;
      content: string;
    }): Promise<SharedSubtitleTrack | null> => {
      if (!videoId) return null;
      const res = await fetch(`${getApiBase()}/videos/${encodeURIComponent(videoId)}/subtitles`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const raw = await res.json();
        const created = raw?.data ?? raw;
        if (created?.id) {
          const track: SharedSubtitleTrack = {
            id: created.id,
            lang: created.lang || payload.lang,
            label: created.label || payload.label,
            url: created.url?.startsWith('http')
              ? created.url
              : `${getApiBase()}${created.url?.startsWith('/') ? created.url : `/${created.url}`}`,
            uploaderName: created.uploaderName || created.uploadedBy,
            originalFilename: created.originalFilename || payload.filename,
          };
          setSubtitles((prev) => [...prev, track]);
          toast.success(`Added "${payload.label}" subtitles to video`);
          return track;
        }
      }
      return null;
    },
    [videoId, accessToken, toast],
  );

  const handleActivate = () => {
    announceActiveMediaPlayer(playerUid);
    setActivated(true);
    if (videoId) {
      trackDiscoveryEvent({
        eventType: 'PLAYBACK_REQUESTED',
        contentKey: `video:${videoId}`,
        sourceId: videoId,
        surface: 'article_reader',
      });
    }
  };

  // Unavailable referenced video state
  if (availability && !availability.available) {
    return (
      <div
        className={cn(
          'flex flex-col items-center justify-center gap-2 rounded-2xl border border-line bg-surface-2/60 p-8 text-center',
          className,
        )}
      >
        <Icon name="videoFile" size="lg" className="text-muted" />
        <p className="text-sm font-bold text-fg">Attached video unavailable</p>
        <p className="max-w-md text-xs text-muted">
          {availability.reason || 'This referenced video was archived, removed, or restricted.'}
        </p>
      </div>
    );
  }

  if (loadError) {
    return (
      <div
        className={cn(
          'flex flex-col items-center justify-center gap-3 rounded-2xl border border-line bg-surface-2/60 p-8 text-center',
          className,
        )}
      >
        <Icon name="videoFile" size="lg" className="text-muted" />
        <p className="text-sm font-bold text-fg">{loadError}</p>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            setLoadError(null);
            setRetryNonce((n) => n + 1);
          }}
        >
          Retry loading video
        </Button>
      </div>
    );
  }

  if (!resolvedSrc && !videoId) return null;

  const embedSrc = resolvedSrc ? getEmbedIframeUrl(resolvedSrc) : null;
  const frameSizeClass =
    orientation === 'portrait'
      ? 'mx-auto aspect-[9/16] max-h-[540px] w-full max-w-[320px]'
      : orientation === 'square'
        ? 'mx-auto aspect-square max-h-[520px] w-full max-w-[520px]'
        : 'aspect-video w-full';

  return (
    <figure
      className={cn(
        'my-2 overflow-hidden rounded-2xl border border-line bg-black shadow-xl',
        className,
      )}
    >
      <div className="relative flex w-full items-center justify-center bg-black">
        {!activated ? (
          <button
            type="button"
            onClick={handleActivate}
            aria-label={`Play ${resolvedTitle}`}
            className={cn(
              'group relative flex items-center justify-center overflow-hidden bg-black text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
              frameSizeClass,
            )}
          >
            <img
              src={resolvedPoster || '/images/og-image.jpg'}
              alt={resolvedTitle}
              loading="eager"
              onError={(e) => {
                if (!e.currentTarget.src.endsWith('/images/og-image.jpg')) {
                  e.currentTarget.src = '/images/og-image.jpg';
                }
              }}
              className="absolute inset-0 h-full w-full object-contain bg-black transition-transform duration-500 group-hover:scale-[1.02]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-black/15" />

            <span className="relative z-10 flex h-16 w-16 items-center justify-center rounded-full bg-primary text-white shadow-[0_0_28px_rgba(254,44,85,0.55)] transition-transform duration-200 group-hover:scale-110">
              <Icon name="play" size="lg" />
            </span>

            {durationMs > 0 && (
              <span className="absolute right-3 top-3 rounded-lg bg-black/80 px-2.5 py-1 text-xs font-bold tabular-nums text-white backdrop-blur-md">
                {formatDuration(durationMs)}
              </span>
            )}

            <div className="absolute bottom-3 left-3.5 right-3.5">
              <p className="truncate text-sm font-bold text-white drop-shadow">{resolvedTitle}</p>
              <p className="mt-0.5 text-[11px] font-medium text-white/75">
                {loadingMeta
                  ? 'Preparing stream metadata...'
                  : embedSrc
                    ? 'Click to play external video'
                    : 'Click to stream on XHARE Player (Adaptive HLS, Speed & CC)'}
              </p>
            </div>
          </button>
        ) : embedSrc ? (
          <div className={cn('relative bg-black', frameSizeClass)}>
            <iframe
              src={embedSrc}
              title={resolvedTitle}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
              allowFullScreen
              className="h-full w-full border-0"
            />
          </div>
        ) : resolvedSrc ? (
          <div className={cn('relative bg-black', frameSizeClass)}>
            <VerticalPlayer
              key={`${resolvedSrc}-${retryNonce}`}
              mode="embedded"
              src={resolvedSrc}
              poster={resolvedPoster || '/images/og-image.jpg'}
              title={resolvedTitle}
              hls={Hls as any}
              durationMs={durationMs}
              sharedSubtitles={subtitles}
              onUploadSharedSubtitle={videoId ? handleUploadSubtitle : undefined}
              muted={isMuted}
              onMuteChange={setIsMuted}
              initialOrientation={orientation === 'portrait' ? 'portrait' : 'landscape'}
              loop={false}
              className="h-full w-full"
            />
          </div>
        ) : (
          <div className="flex aspect-video w-full flex-col items-center justify-center gap-2 bg-black p-6 text-center">
            <Icon name="videoFile" size="lg" className="text-muted" />
            <p className="text-xs font-semibold text-fg">Loading video stream...</p>
            <Button size="sm" variant="secondary" onClick={() => setRetryNonce((n) => n + 1)}>
              Retry
            </Button>
          </div>
        )}
      </div>

      {/* Footer Metadata & Full Theater Action */}
      <figcaption className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-surface-1 px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
            <Icon name="playCircle" size="sm" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-fg">{resolvedTitle}</p>
            <p className="text-[11px] text-muted">
              {videoId ? 'XHARE Adaptive Stream · Quality, Speed & CC' : 'External Video Attachment'}
              {durationMs > 0 ? ` · ${formatDuration(durationMs)}` : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {activated && (
            <button
              type="button"
              onClick={() => setActivated(false)}
              className="rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[11px] font-semibold text-muted hover:text-fg"
            >
              Collapse
            </button>
          )}
          {videoId && (
            <Link
              href={`/watch/${videoId}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-3 py-1 text-[11px] font-bold text-fg transition-colors hover:border-primary hover:text-primary"
            >
              <Icon name="fullscreen" size={11} />
              Open Full Theater
            </Link>
          )}
        </div>
      </figcaption>
    </figure>
  );
}
