'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { Icon } from '@xhare/ui';

import type { VideoView } from '@/lib/mock/types';
import { cn, formatCount, formatDuration } from '@/lib/utils';

interface VideoGridCardProps {
  video: VideoView;
  authorName?: string;
  className?: string;
}

/**
 * High-performance video card featuring real B2 thumbnails, browser-verified real
 * duration badges, hover preview, and right-click download protection.
 */
export function VideoGridCard({ video, authorName, className }: VideoGridCardProps) {
  const href = video.kind === 'LONG' ? `/watch/${video.id}` : `/video/${video.id}`;
  const videoRef = useRef<HTMLVideoElement>(null);
  const [measuredDurationMs, setMeasuredDurationMs] = useState<number>(video.durationMs || 0);
  const [isHovered, setIsHovered] = useState(false);
  const isHlsStream = Boolean(video.videoUrl && video.videoUrl.includes('.m3u8'));

  const handleMouseEnter = () => {
    setIsHovered(true);
    const el = videoRef.current;
    if (el && !isHlsStream) {
      el.play().catch(() => {});
    }
  };

  const handleMouseLeave = () => {
    setIsHovered(false);
    const el = videoRef.current;
    if (el && !isHlsStream) {
      el.pause();
      try {
        el.currentTime = 0.5;
      } catch {}
    }
  };

  const displayDurationMs = measuredDurationMs > 0 ? measuredDurationMs : video.durationMs;
  const activeThumbSrc =
    isHovered && video.previewUrl
      ? video.previewUrl
      : video.thumbUrl || '/images/og-image.jpg';

  return (
    <Link
      href={href}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onContextMenu={(event) => event.preventDefault()}
      className={cn(
        'group relative block overflow-hidden rounded-lg bg-surface-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent transition-colors select-none',
        className,
      )}
    >
      <div className="relative aspect-[3/4] w-full bg-surface-2 overflow-hidden">
        {video.videoUrl && !isHlsStream ? (
          <video
            ref={videoRef}
            src={`${video.videoUrl}#t=0.5`}
            preload="metadata"
            muted
            loop
            playsInline
            controlsList="nodownload"
            disablePictureInPicture
            draggable={false}
            poster={video.thumbUrl !== '/images/og-image.jpg' ? video.thumbUrl : undefined}
            onLoadedMetadata={(e) => {
              const d = e.currentTarget.duration;
              if (Number.isFinite(d) && d > 0) {
                const nextMs = Math.round(d * 1000);
                if (Math.abs(nextMs - (video.durationMs || 0)) > 1000 || !video.durationMs) {
                  setMeasuredDurationMs(nextMs);
                }
              }
            }}
            onContextMenu={(event) => event.preventDefault()}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <img
            src={activeThumbSrc}
            alt={video.title}
            draggable={false}
            onContextMenu={(event) => event.preventDefault()}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        )}

        <span className="absolute inset-0 bg-black/0 transition-colors duration-200 group-hover:bg-black/15 pointer-events-none" />

        <span className="absolute bottom-2 right-2 flex items-center gap-1 rounded bg-black/75 px-1.5 py-0.5 text-xs font-semibold text-white pointer-events-none backdrop-blur-sm">
          <Icon name="play" size="sm" />
          <span className="tabular-nums">{formatCount(video.viewCount)}</span>
        </span>

        {displayDurationMs > 0 && (
          <span className="absolute right-2 top-2 rounded bg-black/75 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-white pointer-events-none backdrop-blur-sm">
            {formatDuration(displayDurationMs)}
          </span>
        )}
      </div>

      <div className="p-2.5">
        <p className="line-clamp-2 text-sm leading-5 font-semibold text-fg group-hover:text-accent transition-colors">
          {video.title}
        </p>
        <div className="mt-1 flex items-center justify-between gap-2 text-xs text-muted">
          {authorName ? <span className="truncate">@{authorName}</span> : <span />}
          <span className="inline-flex shrink-0 items-center gap-1 tabular-nums text-[11px] font-medium text-muted">
            <Icon name="eye" size={12} />
            {formatCount(video.viewCount)} {video.viewCount === 1 ? 'view' : 'views'}
          </span>
        </div>
      </div>
    </Link>
  );
}
