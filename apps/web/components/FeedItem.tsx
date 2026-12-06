'use client';

import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import Hls from 'hls.js';

import {
  Avatar,
  Icon,
  IconButton,
  LikeButton,
  VerticalPlayer,
  VideoCard,
  type IconName,
} from '@xhare/ui';

import { GiftModal } from './GiftModal';
import { getApiBase } from '@/lib/api-base';
import { useFollow, useLike, useSave, useSharedSubtitles } from '@/lib/hooks';
import { getSound, getUserById } from '@/lib/mock/db';
import type { VideoView } from '@/lib/mock/types';
import { useAuth, useUI } from '@/lib/store';
import { cn, formatCount } from '@/lib/utils';

interface RailActionProps {
  icon: IconName;
  activeIcon?: IconName;
  label: string;
  count: string;
  active?: boolean;
  onClick?: () => void;
}

function RailAction({ icon, activeIcon, label, count, active = false, onClick }: RailActionProps) {
  return (
    <div className="flex flex-col items-center gap-0.5">
      <IconButton
        icon={active && activeIcon ? activeIcon : icon}
        label={label}
        size="md"
        active={active}
        onClick={onClick}
        className="bg-black/45 text-white backdrop-blur-sm hover:bg-black/65"
      />
      <span className="text-[11px] font-semibold tabular-nums text-white drop-shadow">{count}</span>
    </div>
  );
}

function renderCaptionTokens(text: string): ReactNode {
  const parts: ReactNode[] = [];
  const regex = /([@#][\w\u00C0-\uFFFF]+)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    const value = token.slice(1);
    parts.push(
      token.startsWith('@') ? (
        <Link key={`${match.index}-${token}`} href={`/@${value}`} prefetch={false} className="font-semibold hover:underline">
          {token}
        </Link>
      ) : (
        <Link key={`${match.index}-${token}`} href={`/tag/${value}`} prefetch={false} className="font-semibold hover:underline">
          {token}
        </Link>
      ),
    );
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

interface CaptionBlockProps {
  video: VideoView;
  authorName?: string;
}

function CaptionBlock({ video, authorName }: CaptionBlockProps) {
  const router = useRouter();
  const [expanded, setExpanded] = useState(false);
  const sound = video.sound ?? (video.soundId ? getSound(video.soundId) : null);
  const activeText = video.caption;
  const isLong = activeText.length > 90;
  const soundLabel = sound
    ? sound.artist
      ? `${sound.title} · ${sound.artist}`
      : sound.title
    : `Original sound — @${authorName ?? 'you'}`;

  return (
    <div className="text-white">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/@${authorName ?? 'you'}`} className="text-base font-semibold hover:underline">
          @{authorName ?? 'you'}
        </Link>
      </div>
      <div className="mt-0.5 text-sm leading-snug">
        <span>{expanded ? renderCaptionTokens(activeText) : renderCaptionTokens(activeText.slice(0, 90))}</span>
        {isLong && (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="ml-1 font-semibold text-white/70 hover:text-white"
          >
            {expanded ? 'less' : 'more'}
          </button>
        )}
        {/* Inline clickable music track badge integrated directly with description */}
        <div className="mt-1.5 flex items-center">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              router.push(sound ? `/sound/${sound.id}` : `/sound/${video.id}`);
            }}
            className="inline-flex max-w-[85%] items-center gap-1.5 rounded-full border border-white/20 bg-black/40 px-2.5 py-0.5 text-[11px] font-medium text-white/90 backdrop-blur-md transition-all hover:bg-black/60 hover:text-white hover:scale-[1.02] active:scale-95"
            title="Click to view sound and create videos with this track"
          >
            <Icon name="music" size={11} className="shrink-0 text-accent" />
            <span className="truncate">{soundLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

interface FeedItemProps {
  video: VideoView;
  isActive?: boolean;
  className?: string;
}

/**
 * Single vertical feed card with default sound ON (user can mute anytime),
 * centered action rail, gift checkout modal, share sheet (QR, Chat, Download, Report),
 * and live PostgreSQL view telemetry.
 */
export function FeedItem({ video, isActive = true, className }: FeedItemProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const fallbackAuthor = getUserById(video.authorId);
  const author = video.author
    ? {
        id: video.author.id,
        username: video.author.username,
        displayName: video.author.displayName,
        avatarUrl: video.author.avatarUrl || fallbackAuthor?.avatarUrl || '',
        verified: Boolean(video.author.verified),
      }
    : fallbackAuthor;
  const { liked, toggle: toggleLike } = useLike(video);
  const { saved, toggle: toggleSave } = useSave(video);
  const { following, toggle: toggleFollow } = useFollow(video.authorId);
  const { subtitles, uploadSubtitle } = useSharedSubtitles(isActive ? video.id : null);
  const isMuted = useUI((state) => state.isMuted);
  const setIsMuted = useUI((state) => state.setIsMuted);
  const setCommentVideo = useUI((state) => state.setActiveCommentVideoId);
  const setShareVideo = useUI((state) => state.setShareSheetVideoId);
  const [giftOpen, setGiftOpen] = useState(false);
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>(
    video.kind === 'LONG' ? 'landscape' : 'portrait',
  );
  const bgAudioRef = useRef<HTMLAudioElement | null>(null);
  const recordedImpressionRef = useRef<string | null>(null);
  const recordedViewRef = useRef<string | null>(null);
  const playbackStartedRef = useRef<boolean>(false);

  // Only render a separate <audio> overlay when the video uses a non-original external soundtrack
  // (never duplicate the video's own original audio track or HLS stream!)
  const externalAudioUrl =
    video.sound &&
    !video.sound.isOriginal &&
    video.sound.audioUrl &&
    !video.sound.audioUrl.includes('.m3u8') &&
    (!video.videoUrl || !video.sound.audioUrl.includes(video.id))
      ? video.sound.audioUrl
      : null;

  useEffect(() => {
    if (bgAudioRef.current) {
      bgAudioRef.current.muted = isMuted || !isActive;
      if (!isActive) {
        bgAudioRef.current.pause();
      }
    }
  }, [isMuted, isActive]);

  // Automatically poll Bunny Stream encoding status for newly uploaded videos until multi-quality HLS is ready
  useEffect(() => {
    if (!isActive || !video.bunnyGuid) return;
    if (video.qualities && video.qualities.length > 1 && video.videoUrl.includes('.m3u8')) return;

    const apiBase = getApiBase();
    const interval = window.setInterval(async () => {
      try {
        const res = await fetch(`${apiBase}/videos/${encodeURIComponent(video.id)}/encoding-status`);
        if (!res.ok) return;
        const raw = await res.json();
        const data = raw?.data ?? raw;
        if (data?.isReady && Array.isArray(data?.availableResolutions) && data.availableResolutions.length > 0) {
          window.clearInterval(interval);
          void queryClient.invalidateQueries({ queryKey: ['feed'] });
          void queryClient.invalidateQueries({ queryKey: ['video', video.id] });
          void queryClient.invalidateQueries({ queryKey: ['videos'] });
        }
      } catch {}
    }, 4000);

    return () => window.clearInterval(interval);
  }, [isActive, video.id, video.bunnyGuid, video.qualities, video.videoUrl, queryClient]);

  useEffect(() => {
    if (!isActive) return;
    playbackStartedRef.current = false;
    const apiBase = getApiBase();
    const sid = typeof window !== 'undefined' ? sessionStorage.getItem('xhare-visitor-sid') || undefined : undefined;
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    const startedAt = Date.now();
    const token = useAuth.getState().accessToken;
    const authHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
    const source =
      typeof window !== 'undefined'
        ? window.location.pathname.startsWith('/following')
          ? 'following'
          : window.location.pathname.startsWith('/friends')
            ? 'friends'
            : window.location.pathname.startsWith('/explore')
              ? 'explore'
              : 'foryou'
        : 'foryou';
    const surface = source === 'following' ? 'following' : source === 'explore' ? 'explore' : 'for_you';
    const contentType = (video.durationMs || 0) >= 180000 ? 'LONG_VIDEO' : 'SHORT_VIDEO';

    if (recordedImpressionRef.current !== video.id) {
      recordedImpressionRef.current = video.id;
      fetch(`${apiBase}/videos/${encodeURIComponent(video.id)}/impression`, {
        method: 'POST',
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      }).catch(() => {});
      fetch(`${apiBase}/recommendations/events/batch`, {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders,
        body: JSON.stringify({
          events: [
            {
              eventType: 'VIDEO_IMPRESSION',
              sessionId: sid,
              sourceId: video.id,
              creatorId: video.authorId,
              contentKey: `video:${video.id}`,
              contentType,
              surface,
            },
          ],
        }),
      }).catch(() => {});
    }

    const timer = window.setTimeout(() => {
      if (recordedViewRef.current === video.id) return;
      recordedViewRef.current = video.id;
      fetch(`${apiBase}/videos/${encodeURIComponent(video.id)}/view`, {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders,
        body: JSON.stringify({
          watchDurationMs: Math.min(Math.max(video.durationMs || 6000, 3000), 15000),
          completed: (video.durationMs || 6000) <= 10000,
          sessionId: sid,
          source,
          deviceType: isMobile ? 'Mobile' : 'Desktop',
        }),
      }).catch(() => {});
    }, 1500);

    return () => {
      window.clearTimeout(timer);
      const watchedMs = Date.now() - startedAt;
      const dur = video.durationMs || 15000;
      const progress = Math.min(1, Math.max(0, watchedMs / Math.max(dur, 4000)));
      const eventType =
        watchedMs < 2200
          ? 'VIDEO_SKIPPED'
          : progress >= 0.85
            ? 'VIDEO_COMPLETED'
            : watchedMs >= 3000
              ? 'MEANINGFUL_VIDEO_WATCH'
              : null;
      if (eventType) {
        const latestToken = useAuth.getState().accessToken;
        fetch(`${apiBase}/recommendations/events/batch`, {
          method: 'POST',
          credentials: 'include',
          keepalive: true,
          headers: {
            'Content-Type': 'application/json',
            ...(latestToken ? { Authorization: `Bearer ${latestToken}` } : {}),
          },
          body: JSON.stringify({
            events: [
              {
                eventType,
                sessionId: sid,
                sourceId: video.id,
                creatorId: video.authorId,
                contentKey: `video:${video.id}`,
                contentType,
                surface,
                durationMs: watchedMs,
                progress,
                ...(eventType === 'VIDEO_SKIPPED'
                  ? { metadata: { playbackStarted: playbackStartedRef.current } }
                  : {}),
              },
            ],
          }),
        }).catch(() => {});
      }
    };
  }, [isActive, video.id, video.authorId, video.durationMs]);

  return (
    <div
      className={cn('relative mx-auto flex h-full w-full items-center justify-center px-2', className)}
      onPlayCapture={() => {
        playbackStartedRef.current = true;
        if (bgAudioRef.current && externalAudioUrl && isActive) {
          bgAudioRef.current.muted = isMuted;
          void bgAudioRef.current.play().catch(() => {});
        }
      }}
      onPauseCapture={() => {
        bgAudioRef.current?.pause();
      }}
    >
      {externalAudioUrl && (
        <audio
          ref={bgAudioRef}
          data-xhare-bg-audio="true"
          src={externalAudioUrl}
          loop
          muted={isMuted || !isActive}
          preload="none"
        />
      )}
      <VideoCard
        muted={isMuted}
        showMute={false}
        orientation={orientation}
        actionRail={
          <>
            <div className="flex flex-col items-center">
              <Avatar
                src={author?.avatarUrl}
                name={author?.displayName}
                verified={author?.verified}
                size="md"
                onClick={() => router.push(`/@${author?.username ?? 'you'}`)}
              />
              {!following && (
                <button
                  type="button"
                  aria-label="Follow"
                  onClick={toggleFollow}
                  className="-mt-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-white shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <Icon name="plus" size="sm" />
                </button>
              )}
            </div>

            <div className="flex flex-col items-center gap-0.5">
              <LikeButton
                active={liked}
                onToggle={toggleLike}
                size="md"
                className="bg-black/45 text-white backdrop-blur-sm hover:bg-black/65"
              />
              <span className="text-[11px] font-semibold tabular-nums text-white drop-shadow">
                {formatCount(video.likeCount)}
              </span>
            </div>

            <RailAction
              icon="comment"
              label="Comments"
              count={formatCount(video.commentCount)}
              onClick={() => setCommentVideo(video.id)}
            />
            <RailAction
              icon="save"
              activeIcon="saved"
              label="Save"
              count={formatCount(video.saveCount)}
              active={saved}
              onClick={toggleSave}
            />
            <RailAction
              icon="gift"
              label="Send gift"
              count="Gift"
              onClick={() => setGiftOpen(true)}
            />
            <RailAction
              icon="share"
              label="Share"
              count={formatCount(video.shareCount)}
              onClick={() => setShareVideo(video.id)}
            />
          </>
        }
        caption={<CaptionBlock video={video} authorName={author?.username} />}
      >
        <VerticalPlayer
          src={video.videoUrl}
          poster={video.thumbUrl}
          hls={Hls as any}
          qualities={video.qualities}
          durationMs={video.durationMs}
          viewCount={video.viewCount}
          sharedSubtitles={subtitles}
          onUploadSharedSubtitle={uploadSubtitle}
          isActive={isActive}
          initialOrientation={video.kind === 'LONG' ? 'landscape' : 'portrait'}
          loop
          muted={isMuted}
          onMuteChange={setIsMuted}
          onVolumeChange={(v) => {
            if (bgAudioRef.current) bgAudioRef.current.volume = v;
          }}
          onOrientationChange={setOrientation}
          onLike={toggleLike}
        />
      </VideoCard>
      <GiftModal
        open={giftOpen}
        onClose={() => setGiftOpen(false)}
        defaultCreatorId={author?.id}
        defaultCreatorUsername={author?.username}
        defaultCreatorDisplayName={author?.displayName}
        videoId={video.id}
      />
    </div>
  );
}
