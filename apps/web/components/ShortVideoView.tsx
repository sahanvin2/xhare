'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@xhare/ui';

import { FeedItem } from './FeedItem';
import { VideoStatusGate } from './VideoStatusGate';
import { useVideo } from '@/lib/hooks';
import { listVideosByUser } from '@/lib/mock/db';
import { cn } from '@/lib/utils';

interface ShortVideoViewProps {
  id: string;
}

const PLAYER_HEIGHT = 'h-[calc(100dvh-112px)] md:h-[100dvh]';

/**
 * Full-viewport video viewer: centers the portrait or landscape player cleanly
 * across the entire viewport (comments stay collapsed behind the Comment icon
 * button until clicked, instead of permanently occupying right sidebar space).
 */
export function ShortVideoView({ id }: ShortVideoViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  const { data: initialVideo, refetch } = useVideo(id);
  const [currentVideoId, setCurrentVideoId] = useState<string>(id);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    setCurrentVideoId(id);
  }, [id]);

  const playlist = useMemo(() => {
    if (!initialVideo) return [];
    const creatorVideos = listVideosByUser(initialVideo.authorId);
    const others = creatorVideos.filter((v) => v.id !== initialVideo.id);
    return [initialVideo, ...others];
  }, [initialVideo]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || playlist.length <= 1) return;

    const onScroll = () => {
      const itemHeight = container.clientHeight || 1;
      const index = Math.round(container.scrollTop / itemHeight);
      const clamped = Math.max(0, Math.min(index, playlist.length - 1));
      setActiveIndex(clamped);
      const target = playlist[clamped];
      if (target && target.id !== currentVideoId) {
        setCurrentVideoId(target.id);
        window.history.replaceState(null, '', `/video/${target.id}`);
      }
    };

    container.addEventListener('scroll', onScroll, { passive: true });
    return () => container.removeEventListener('scroll', onScroll);
  }, [playlist, currentVideoId]);

  const scrollToIndex = useCallback(
    (index: number) => {
      const container = containerRef.current;
      if (!container) return;
      const clamped = Math.max(0, Math.min(index, playlist.length - 1));
      container.scrollTo({
        top: clamped * (container.clientHeight || 1),
        behavior: 'smooth',
      });
    },
    [playlist.length],
  );

  if (!initialVideo) return null;

  const isLocked =
    initialVideo.status === 'PROCESSING' ||
    (initialVideo.encoding && !initialVideo.encoding.isReady) ||
    (initialVideo.status === 'SCHEDULED' && !initialVideo.isOwner);

  if (isLocked) {
    return (
      <div className="mx-auto flex min-h-[calc(100dvh-112px)] max-w-3xl items-center justify-center px-4 py-12 md:min-h-[100dvh]">
        <VideoStatusGate video={initialVideo} onRefresh={() => void refetch()} />
      </div>
    );
  }

  return (
    <div className="relative flex w-full items-center justify-center">
      <div
        ref={containerRef}
        tabIndex={0}
        aria-label="Video Player Scroll Feed"
        className={cn(
          'w-full overflow-y-auto snap-y snap-mandatory no-scrollbar outline-none',
          PLAYER_HEIGHT,
        )}
      >
        {playlist.map((item, idx) => (
          <div
            key={item.id}
            className={cn('snap-start snap-always flex w-full items-center justify-center', PLAYER_HEIGHT)}
          >
            <FeedItem video={item} isActive={idx === activeIndex} />
          </div>
        ))}
      </div>

      {playlist.length > 1 && (
        <div className="fixed right-5 top-1/2 z-30 hidden -translate-y-1/2 flex-col gap-2.5 md:flex">
          <button
            type="button"
            aria-label="Previous video"
            disabled={activeIndex <= 0}
            onClick={() => scrollToIndex(activeIndex - 1)}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/55 text-white backdrop-blur-md transition-all hover:bg-black/80 disabled:opacity-30"
          >
            <Icon name="arrowUp" size="sm" />
          </button>
          <button
            type="button"
            aria-label="Next video"
            disabled={activeIndex >= playlist.length - 1}
            onClick={() => scrollToIndex(activeIndex + 1)}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/55 text-white backdrop-blur-md transition-all hover:bg-black/80 disabled:opacity-30"
          >
            <Icon name="arrowDown" size="sm" />
          </button>
        </div>
      )}
    </div>
  );
}
