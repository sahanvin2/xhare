'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';

import { Avatar, Badge, Button, EmptyState, Icon, Skeleton } from '@xhare/ui';

import { PageShell } from '@/components/PageShell';
import { useSharedSubtitles, useVideo } from '@/lib/hooks';
import { getUserById } from '@/lib/mock/db';
import { useAuth, useUI } from '@/lib/store';
import { getApiBase } from '@/lib/api-base';
import { cn, formatCount, formatDuration, timeAgo } from '@/lib/utils';

interface QualityMeta {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  bitrateMbps: number;
  highlight?: boolean;
  costCoins: number | null;
  unlocked: boolean;
  available: boolean;
}

interface DownloadAudioOption {
  lang: string;
  label: string;
  isDefault: boolean;
}

interface DownloadOptions {
  balanceCoins: number;
  audioTracks?: DownloadAudioOption[];
  qualities: Array<{ quality: string; costCoins: number | null; unlocked: boolean; available: boolean }>;
}

const QUALITY_INFO: Record<string, Omit<QualityMeta, 'id' | 'costCoins' | 'unlocked' | 'available'>> = {
  '2160p': { title: '2160p 4K Ultra HD', subtitle: 'Maximum cinema detail', badge: '4K', bitrateMbps: 14, highlight: true },
  '1440p': { title: '1440p 2K QHD', subtitle: 'Ultra crisp high resolution', badge: '2K', bitrateMbps: 8.5, highlight: true },
  '1080p': { title: '1080p Full HD', subtitle: 'Best clarity for desktop & TV', badge: 'Full HD', bitrateMbps: 4.2, highlight: true },
  '720p': { title: '720p HD', subtitle: 'Sharp quality with balanced size', badge: 'HD', bitrateMbps: 2.2 },
  '480p': { title: '480p Standard', subtitle: 'Smooth mobile playback & fast save', badge: 'SD', bitrateMbps: 1.1 },
  '360p': { title: '360p Data Saver', subtitle: 'Lighter download for mobile data', badge: 'Lite', bitrateMbps: 0.65 },
  '240p': { title: '240p Ultra Lite', subtitle: 'Smallest file size for quick save', badge: 'Mini', bitrateMbps: 0.35 },
  original: { title: 'Original Quality', subtitle: 'Direct source video file', badge: 'MP4', bitrateMbps: 2.5, highlight: true },
};

function estimateSizeLabel(durationMs: number, bitrateMbps: number): string {
  if (!durationMs || durationMs <= 0) return 'MP4 Video';
  const seconds = Math.max(1, durationMs / 1000);
  const bytes = (seconds * bitrateMbps * 1_000_000) / 8;
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `~${(mb / 1024).toFixed(2)} GB`;
  if (mb >= 1) return `~${mb.toFixed(1)} MB`;
  return `~${Math.max(120, Math.round(bytes / 1024))} KB`;
}

export function VideoDownloaderView({ id }: { id: string }) {
  const openShareSheet = useUI((s) => s.openShareSheet);
  const { data: video, isLoading } = useVideo(id);
  const { subtitles } = useSharedSubtitles(video?.id ?? null);
  const accessToken = useAuth((s) => s.accessToken);
  const isLoggedIn = useAuth((s) => s.isLoggedIn);

  const [downloadOptions, setDownloadOptions] = useState<DownloadOptions | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [probing, setProbing] = useState(false);
  const [activeQuality, setActiveQuality] = useState<string | null>(null);
  const [selectedAudioLang, setSelectedAudioLang] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    let alive = true;
    const abort = new AbortController();
    setProbing(true);
    setDownloadOptions(null);
    setDownloadError(null);
    void (async () => {
      const token = isLoggedIn ? await useAuth.getState().ensureAccessToken() : null;
      return fetch(`${getApiBase()}/videos/${encodeURIComponent(id)}/download-options`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}, credentials: 'include', signal: abort.signal,
      });
    })()
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.detail || body.message || 'Downloads are unavailable for this video.');
        return body.data ?? body;
      })
      .then((data: DownloadOptions) => {
        if (!alive) return;
        setDownloadOptions(data);
        const tracks = data.audioTracks || [];
        if (tracks.length > 0) {
          let pref = '';
          try {
            pref = (window.localStorage.getItem('xhare-preferred-audio-lang') || '').toLowerCase();
          } catch {}
          const matched = pref ? tracks.find((t) => t.lang.toLowerCase() === pref) : undefined;
          const fallback = tracks.find((t) => t.isDefault) ?? tracks[0];
          setSelectedAudioLang((matched ?? fallback)?.lang ?? '');
        } else {
          setSelectedAudioLang('');
        }
      })
      .catch((error: Error) => {
        if (alive) setDownloadError(error.message || 'Unable to check download availability.');
      })
      .finally(() => {
        if (alive) setProbing(false);
      });
    return () => {
      alive = false;
      abort.abort();
    };
  }, [id, accessToken, isLoggedIn, retry]);

  const qualityRows = useMemo<QualityMeta[]>(() => {
    return (downloadOptions?.qualities || []).map((option) => {
      const res = option.quality;
      const key = res.toLowerCase();
      const meta = QUALITY_INFO[key] ?? {
        title: `${res} Video`,
        subtitle: 'MP4 high-compatibility stream',
        badge: res.toUpperCase(),
        bitrateMbps: 2.0,
      };
      return {
        id: res,
        ...meta,
        costCoins: option.costCoins,
        unlocked: option.unlocked,
        available: option.available,
        highlight: res === '480p',
      };
    });
  }, [downloadOptions]);

  if (isLoading) {
    return (
      <PageShell className="max-w-4xl">
        <div className="space-y-4">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-52 w-full rounded-3xl" />
          <div className="space-y-3">
            <Skeleton className="h-20 w-full rounded-2xl" />
            <Skeleton className="h-20 w-full rounded-2xl" />
            <Skeleton className="h-20 w-full rounded-2xl" />
          </div>
        </div>
      </PageShell>
    );
  }

  if (!video) {
    return (
      <PageShell className="max-w-3xl">
        <EmptyState
          icon="download"
          title="Video not found"
          description="This video may be private, still processing, or no longer available for download."
          action={
            <Link href="/explore">
              <Button variant="primary">Browse Videos</Button>
            </Link>
          }
        />
      </PageShell>
    );
  }

  const fallbackAuthor = getUserById(video.authorId);
  const author = video.author
    ? {
        username: video.author.username,
        displayName: video.author.displayName,
        avatarUrl: video.author.avatarUrl || fallbackAuthor?.avatarUrl || '',
        verified: Boolean(video.author.verified),
      }
    : fallbackAuthor;

  const watchHref = video.kind === 'LONG' ? `/watch/${video.id}` : `/video/${video.id}`;
  const isReady =
    video.status !== 'PROCESSING' &&
    (!video.encoding || video.encoding.isReady) &&
    Boolean(video.videoUrl);
  const downloadsAllowed = video.allowDownload !== false && isReady;

  const startDownload = async (qualityId: string) => {
    if (activeQuality) return;
    setActiveQuality(qualityId);
    setDownloadError(null);
    try {
      const token = isLoggedIn ? await useAuth.getState().ensureAccessToken() : null;
      const res = await fetch(`${getApiBase()}/videos/${encodeURIComponent(video.id)}/downloads`, {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          quality: qualityId,
          ...(selectedAudioLang && (downloadOptions?.audioTracks?.length ?? 0) > 1 ? { audioLang: selectedAudioLang } : {}),
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.detail || body.message || 'Unable to start download.');
      const grant = body.data ?? body;
      if (!grant.ticket) throw new Error('Unable to issue a download link.');
      if (qualityId === '720p') setDownloadOptions((prev) => prev && ({
        ...prev, balanceCoins: Math.max(0, prev.balanceCoins - grant.chargedCoins),
        qualities: prev.qualities.map((q) => q.quality === '720p' ? { ...q, unlocked: true } : q),
      }));
      const a = document.createElement('a');
      a.href = `/api/download?videoId=${encodeURIComponent(video.id)}&ticket=${encodeURIComponent(grant.ticket)}`;
      const langTag = selectedAudioLang && selectedAudioLang !== 'en' ? `-${selectedAudioLang}` : '';
      a.download = `${video.id}-${qualityId}${langTag}.mp4`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (error) {
      setDownloadError(error instanceof Error ? error.message : 'Unable to start download.');
    } finally { setActiveQuality(null); }
  };

  return (
    <PageShell className="max-w-4xl pb-16">
      {/* Top breadcrumb & actions */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Link
          href={watchHref}
          className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-1 px-4 py-2 text-xs font-bold text-fg transition-all hover:border-fg/30 hover:bg-surface-2 active:scale-95 shadow-sm"
        >
          <Icon name="back" size="sm" />
          Back to video
        </Link>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(window.location.href);
                setCopiedLink(true);
                window.setTimeout(() => setCopiedLink(false), 2000);
              } catch {}
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-1 px-3.5 py-1.5 text-xs font-semibold text-fg transition-colors hover:bg-surface-2"
          >
            <Icon name={copiedLink ? 'check' : 'copy'} size="sm" className={copiedLink ? 'text-emerald-400' : undefined} />
            {copiedLink ? 'Link Copied' : 'Copy Link'}
          </button>
          <Button
            size="sm"
            variant="secondary"
            leftIcon="share"
            className="rounded-full"
            onClick={() =>
              openShareSheet({
                kind: 'video',
                id: video.id,
                url: typeof window !== 'undefined' ? `${window.location.origin}${watchHref}` : watchHref,
                title: video.title,
              })
            }
          >
            Share
          </Button>
        </div>
      </div>

      {/* Hero Video Preview Card */}
      <div className="overflow-hidden rounded-3xl border border-line bg-surface-1 shadow-xl">
        <div className="grid gap-5 p-5 sm:grid-cols-[260px_minmax(0,1fr)] sm:p-6">
          <Link
            href={watchHref}
            className="group relative aspect-video w-full overflow-hidden rounded-2xl bg-black"
          >
            <img
              src={video.thumbUrl || '/images/og-image.jpg'}
              alt={video.title}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
            <div className="absolute inset-0 flex items-center justify-center bg-black/25 transition-colors group-hover:bg-black/40">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/70 text-white backdrop-blur-sm">
                <Icon name="play" size="md" className="translate-x-0.5" />
              </span>
            </div>
            {video.durationMs > 0 && (
              <span className="absolute bottom-2 right-2 rounded-md bg-black/80 px-2 py-0.5 text-[11px] font-bold tabular-nums text-white">
                {formatDuration(video.durationMs)}
              </span>
            )}
          </Link>

          <div className="flex min-w-0 flex-col justify-between gap-3">
            <div>
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-400">
                  <Icon name="download" size={12} />
                  Xhare Downloader
                </span>
                {video.category?.name && <Badge>{video.category.name}</Badge>}
                {qualityRows[0] && (
                  <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-[11px] font-bold text-accent">
                    Up to {qualityRows[0].id}
                  </span>
                )}
              </div>

              <h1 className="text-xl font-bold leading-snug text-fg sm:text-2xl">{video.title}</h1>

              <div className="mt-3 flex items-center gap-2.5">
                <Avatar
                  src={author?.avatarUrl}
                  name={author?.displayName || 'Creator'}
                  verified={author?.verified}
                  size="sm"
                />
                <div className="min-w-0 text-xs">
                  <Link
                    href={`/@${author?.username ?? 'creator'}`}
                    className="font-semibold text-fg hover:text-primary"
                  >
                    {author?.displayName || `@${author?.username ?? 'creator'}`}
                  </Link>
                  <p className="text-muted">
                    {formatCount(video.viewCount)} views · {timeAgo(video.publishedAt)}
                  </p>
                </div>
              </div>
            </div>

            <p className="text-xs text-muted">
              Choose your preferred MP4 resolution below to download directly to your device.
            </p>
          </div>
        </div>
      </div>

      {/* Video Qualities Download List */}
      <section className="mt-6 rounded-3xl border border-line bg-surface-1 p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-fg">Available Video Qualities</h2>
            <p className="text-xs text-muted">
              480p and below are free. Unlock 720p for 1 coin per started hour. Retries are free after unlocking.
            </p>
          </div>
          {probing && (
            <span className="text-xs font-medium text-accent">Checking stream resolutions...</span>
          )}
        </div>

        <p className="mb-4 text-xs text-muted">
          {isLoggedIn ? `Your balance: ${downloadOptions?.balanceCoins ?? 0} coins.` : 'Log in to unlock 720p downloads.'}
          {' '}30–60 minutes: 1 coin · over 60–120 minutes: 2 coins. Higher playback quality remains free. All MP4 downloads include audio.
        </p>
        {(downloadOptions?.audioTracks?.length ?? 0) > 1 && (
          <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface-2/60 px-3.5 py-2.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-fg">
              <Icon name="volume" size={14} className="text-accent" />
              Audio Track:
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {downloadOptions!.audioTracks!.map((track) => {
                const active = selectedAudioLang === track.lang;
                return (
                  <button
                    key={track.lang}
                    type="button"
                    onClick={() => setSelectedAudioLang(track.lang)}
                    className={cn(
                      'rounded-full px-3 py-1 text-xs font-bold transition-colors',
                      active
                        ? 'bg-accent text-black shadow-sm'
                        : 'border border-line bg-surface-1 text-fg hover:border-fg/30',
                    )}
                  >
                    {track.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {!isLoggedIn && <Link href="/login" className="mb-4 inline-block text-sm font-semibold text-primary">Log in</Link>}
        {downloadError && (
          <div role="alert" className="mb-4 rounded-xl border border-line bg-surface-2 p-4 text-sm">
            <p>{downloadError}</p>
            <button type="button" onClick={() => setRetry((value) => value + 1)} className="mt-2 text-primary">Try again</button>
          </div>
        )}
        {!probing && downloadOptions && qualityRows.length === 0 && (
          <p className="py-4 text-sm text-muted">Download renditions are still being prepared. Please check back later.</p>
        )}

        {!downloadsAllowed ? (
          <div className="rounded-2xl border border-line bg-surface-2/70 p-6 text-center">
            <Icon name="lock" size="lg" className="mx-auto mb-2 text-muted" />
            <p className="text-sm font-semibold text-fg">
              {video.allowDownload === false
                ? 'Downloads disabled by creator'
                : 'Video is still processing'}
            </p>
            <p className="mt-1 text-xs text-muted">
              {video.allowDownload === false
                ? 'The creator of this video has restricted offline downloads.'
                : 'Please check back in a moment once HD processing completes.'}
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {qualityRows.map((q) => {
              const isDownloading = activeQuality === q.id;
              const needsCoins = q.id === '720p' && !q.unlocked;
              const insufficient = needsCoins && (!isLoggedIn || q.costCoins === null || (downloadOptions?.balanceCoins ?? 0) < q.costCoins);
              return (
                <div
                  key={q.id}
                  className={cn(
                    'flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 transition-colors',
                    q.highlight
                      ? 'border-primary/35 bg-primary/5'
                      : 'border-line bg-surface-2/50 hover:bg-surface-2',
                  )}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span
                      className={cn(
                        'flex h-11 min-w-[60px] items-center justify-center rounded-xl px-2.5 text-xs font-extrabold tracking-tight',
                        q.highlight
                          ? 'bg-primary text-white shadow-sm'
                          : 'bg-surface-3 text-fg',
                      )}
                    >
                      {q.id}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-fg">{q.title}</span>
                        <span className="rounded-md bg-surface-3 px-1.5 py-0.5 text-[10px] font-bold uppercase text-muted">
                          {q.badge}
                        </span>
                        {q.highlight && (
                          <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-400">
                            Recommended
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-muted">
                        {q.subtitle} · MP4 · {estimateSizeLabel(video.durationMs, q.bitrateMbps)}
                      </p>
                      <p className="mt-1 text-xs font-semibold text-accent">
                        {q.unlocked ? 'Unlocked · download again for free' : q.costCoins === 0 ? 'Free download' :
                          q.costCoins === null ? 'Checking duration' : `${q.costCoins} coin${q.costCoins === 1 ? '' : 's'} to unlock`}
                      </p>
                    </div>
                  </div>

                  <Button
                    size="sm"
                    variant={q.highlight ? 'primary' : 'secondary'}
                    leftIcon={isDownloading ? 'check' : 'download'}
                    className="rounded-full shrink-0"
                    disabled={Boolean(activeQuality) || insufficient || !q.available}
                    onClick={() => startDownload(q.id)}
                  >
                    {isDownloading ? 'Preparing...' : insufficient ? (isLoggedIn ? 'Not enough coins' : 'Log in for 720p') :
                      needsCoins ? `Unlock 720p · ${q.costCoins} coin${q.costCoins === 1 ? '' : 's'}` : `Download ${q.id}`}
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Downloadable Community Subtitles (if available) */}
      {subtitles.length > 0 && (
        <section className="mt-6 rounded-3xl border border-line bg-surface-1 p-5 sm:p-6">
          <div className="mb-3">
            <h2 className="text-base font-bold text-fg">
              Available Subtitles ({subtitles.length})
            </h2>
            <p className="text-xs text-muted">
              Community-contributed subtitle tracks (.vtt) ready to save with your video.
            </p>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {subtitles.map((track) => (
              <div
                key={track.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface-2/60 px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-fg">{track.label}</p>
                  <p className="truncate text-xs text-muted">
                    {track.uploaderName ? `Shared by ${track.uploaderName}` : 'WebVTT subtitle'}
                  </p>
                </div>
                <a
                  href={track.url}
                  download={`${video.id}-${track.lang}.vtt`}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface-1 px-3 text-xs font-semibold text-fg transition-colors hover:border-primary hover:text-primary"
                >
                  <Icon name="download" size={12} />
                  .vtt
                </a>
              </div>
            ))}
          </div>
        </section>
      )}
    </PageShell>
  );
}
