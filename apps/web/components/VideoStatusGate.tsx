'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Badge, Button, Icon } from '@xhare/ui';
import type { VideoView } from '@/lib/mock/types';

function formatCountdown(targetIso: string | null | undefined, nowMs: number) {
  if (!targetIso) return null;
  const diff = Math.max(0, new Date(targetIso).getTime() - nowMs);
  const days = Math.floor(diff / 86_400_000);
  const hours = Math.floor((diff % 86_400_000) / 3_600_000);
  const mins = Math.floor((diff % 3_600_000) / 60_000);
  const secs = Math.floor((diff % 60_000) / 1000);
  return { diff, days, hours, mins, secs };
}

interface VideoStatusGateProps {
  video: VideoView;
  onRefresh?: () => void;
  onPublishNow?: () => void;
  publishingNow?: boolean;
  onEditSchedule?: () => void;
}

/**
 * Enforces strict media readiness & schedule gates:
 * - Blocks playback while adaptive HD processing is still in progress (live 0-100% ring)
 * - Displays a cinematic premiere countdown for scheduled videos before launch
 */
export function VideoStatusGate({
  video,
  onRefresh,
  onPublishNow,
  publishingNow,
  onEditSchedule,
}: VideoStatusGateProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const isProcessing =
    video.status === 'PROCESSING' || (video.encoding !== undefined && !video.encoding.isReady);
  const isScheduled = video.status === 'SCHEDULED' && !isProcessing;
  const progress = Math.max(4, Math.min(99, video.encoding?.encodeProgress ?? 18));
  const countdown = formatCountdown(video.scheduledAt, nowMs);
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (progress / 100) * circumference;

  return (
    <div className="relative flex aspect-video w-full flex-col items-center justify-center overflow-hidden rounded-2xl border border-line bg-surface-1 px-6 py-10 text-center">
      {video.thumbUrl && (
        <img
          src={video.thumbUrl}
          alt={video.title}
          className="pointer-events-none absolute inset-0 h-full w-full scale-105 object-cover opacity-25 blur-xl"
        />
      )}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-black/65 to-black/45" />

      <div className="relative z-10 flex max-w-lg flex-col items-center">
        {isProcessing ? (
          <>
            <div className="relative mb-4 flex h-24 w-24 items-center justify-center">
              <svg className="h-24 w-24 -rotate-90" viewBox="0 0 80 80">
                <circle
                  cx="40"
                  cy="40"
                  r={radius}
                  fill="none"
                  stroke="rgba(255,255,255,0.14)"
                  strokeWidth="6"
                />
                <circle
                  cx="40"
                  cy="40"
                  r={radius}
                  fill="none"
                  stroke="var(--primary, #ff2c55)"
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  className="transition-all duration-700"
                />
              </svg>
              <span className="absolute text-base font-bold tabular-nums text-white">
                {progress}%
              </span>
            </div>

            <Badge variant="live" className="mb-2">
              Processing HD Video
            </Badge>
            <h2 className="text-xl font-bold text-white sm:text-2xl">{video.title}</h2>
            <p className="mt-2 text-sm text-white/75">
              Your video is being optimized for smooth adaptive playback across every connection speed.
              Playback unlocks automatically as soon as processing completes.
            </p>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-3 py-1 font-medium text-emerald-300">
                <Icon name="check" size={14} /> Uploaded
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/25 px-3 py-1 font-medium text-white">
                <span className="h-2 w-2 animate-pulse rounded-full bg-primary" /> Encoding Adaptive HD ({progress}%)
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 font-medium text-white/60">
                Ready to Play
              </span>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
              {onRefresh && (
                <Button size="sm" variant="secondary" leftIcon="repost" onClick={onRefresh}>
                  Check Status
                </Button>
              )}
              <Link href="/studio">
                <Button size="sm" variant="ghost">
                  Back to Studio
                </Button>
              </Link>
            </div>
          </>
        ) : isScheduled ? (
          <>
            <Badge variant="live" className="mb-3">
              Scheduled Premiere
            </Badge>
            <h2 className="text-xl font-bold text-white sm:text-2xl">{video.title}</h2>
            {video.scheduledAt && (
              <p className="mt-1.5 text-sm text-white/80">
                Goes live on{' '}
                <span className="font-semibold text-white">
                  {new Date(video.scheduledAt).toLocaleString(undefined, {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                </span>
              </p>
            )}

            {countdown && countdown.diff > 0 && (
              <div className="mt-5 grid grid-cols-4 gap-2.5">
                {[
                  { label: 'Days', value: countdown.days },
                  { label: 'Hours', value: countdown.hours },
                  { label: 'Mins', value: countdown.mins },
                  { label: 'Secs', value: countdown.secs },
                ].map((unit) => (
                  <div
                    key={unit.label}
                    className="flex min-w-[66px] flex-col items-center rounded-xl border border-white/15 bg-black/50 px-3 py-2.5 backdrop-blur-md"
                  >
                    <span className="text-xl font-bold tabular-nums text-white">
                      {String(unit.value).padStart(2, '0')}
                    </span>
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-white/60">
                      {unit.label}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
              {video.isOwner && onPublishNow && (
                <Button size="sm" variant="primary" loading={publishingNow} onClick={onPublishNow}>
                  Publish Now
                </Button>
              )}
              {video.isOwner && onEditSchedule && (
                <Button size="sm" variant="secondary" leftIcon="edit" onClick={onEditSchedule}>
                  Reschedule
                </Button>
              )}
              <Link href="/explore">
                <Button size="sm" variant="ghost">
                  Explore Videos
                </Button>
              </Link>
            </div>
          </>
        ) : (
          <>
            <Icon name="lock" size="lg" className="mb-3 text-white/70" />
            <h2 className="text-lg font-bold text-white">Video Currently Unavailable</h2>
            <p className="mt-1 text-sm text-white/70">
              This video is still being prepared or restricted by its creator.
            </p>
            <Link href="/explore" className="mt-4">
              <Button size="sm" variant="primary">
                Explore Trending
              </Button>
            </Link>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Compact banner shown above the active player when a creator previews
 * their own fully-encoded scheduled video before its public premiere time.
 */
export function OwnerScheduleBanner({
  video,
  onPublishNow,
  publishingNow,
  onEditSchedule,
}: {
  video: VideoView;
  onPublishNow: () => void;
  publishingNow: boolean;
  onEditSchedule: () => void;
}) {
  if (!video.isOwner || video.status !== 'SCHEDULED') return null;

  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/35 bg-primary/10 px-4 py-2.5">
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="flex h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-primary" />
        <div className="min-w-0">
          <p className="text-xs font-bold text-fg">
            Creator Preview · Scheduled for{' '}
            {video.scheduledAt
              ? new Date(video.scheduledAt).toLocaleString(undefined, {
                  month: 'short',
                  day: 'numeric',
                  hour: 'numeric',
                  minute: '2-digit',
                })
              : 'upcoming launch'}
          </p>
          <p className="text-[11px] text-muted">
            HD streams are 100% ready. Public viewers see a premiere countdown until launch.
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <Button size="sm" variant="secondary" onClick={onEditSchedule}>
          Edit Schedule
        </Button>
        <Button size="sm" variant="primary" loading={publishingNow} onClick={onPublishNow}>
          Publish Now
        </Button>
      </div>
    </div>
  );
}
