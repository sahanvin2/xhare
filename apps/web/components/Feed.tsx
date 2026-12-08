'use client';

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';

import { Avatar, Button, EmptyState, Icon, Modal, Skeleton, usePrefersReducedMotion } from '@xhare/ui';

import { FeedItem } from './FeedItem';
import { SponsoredBannerCard } from './SponsoredBannerCard';
import { MobileTopTabs } from './MobileTopTabs';
import { EmbeddedPostVideoPlayer } from './EmbeddedPostVideoPlayer';
import { ContentOverflowMenu } from './discovery/ContentOverflowMenu';
import { InterestOnboardingModal } from './discovery/InterestOnboardingModal';
import { MixedArticleFeedCard, MixedLiveFeedCard } from './discovery/MixedFeedCards';
import { getApiBase } from '@/lib/api-base';
import { trackDiscoveryEvent } from '@/lib/discovery-tracker';
import { mapApiVideo, useFeed } from '@/lib/hooks';
import type { FeedKind } from '@/lib/mock/types';
import type { UnifiedFeedItem } from '@/lib/post-types';
import { useAuth, useEngagement, useUI } from '@/lib/store';
import { cn, formatCount, timeAgo } from '@/lib/utils';

const FEED_HEIGHT = 'h-[calc(100dvh-140px)] md:h-[100dvh]';

const SHORTCUTS: ReadonlyArray<[string, string]> = [
  ['J / ↓', 'Next video'],
  ['K / ↑', 'Previous video'],
  ['← / →', 'Seek -5s / +5s'],
  ['L', 'Like'],
  ['S', 'Save'],
  ['C', 'Comments'],
  ['M', 'Mute / unmute'],
  ['Space', 'Play / pause'],
  ['F', 'Fullscreen'],
  ['/', 'Search'],
  ['?', 'This help'],
];

function GoogleLogoSvg() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.3 0 6.08-1.09 8.11-2.96l-3.88-3.05c-1.08.73-2.48 1.16-4.23 1.16-3.26 0-6.02-2.2-7-5.16H1.01v3.14C3.05 21.19 7.22 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5 13.99c-.25-.73-.39-1.52-.39-2.33s.14-1.6.39-2.33V6.19H1.01A11.98 11.98 0 0 0 0 11.66c0 1.93.46 3.76 1.01 5.47L5 13.99Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.8 0 3.41.62 4.68 1.84l3.51-3.51C18.07 1.19 15.3 0 12 0 7.22 0 3.05 2.81 1.01 6.86l3.99 3.14c.98-2.96 3.74-5.25 7-5.25Z"
      />
    </svg>
  );
}

function LoginPromptModal({
  open,
  onClose,
  onLogin,
}: {
  open: boolean;
  onClose: () => void;
  onLogin: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Log in to Xhare to keep exploring"
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Not now
          </Button>
          <Button
            onClick={() => {
              onLogin();
              onClose();
            }}
          >
            Log in
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-muted">
          Sign in to personalize your discovery feed, follow creators, save videos &amp; articles, and join communities on Xhare.
        </p>
        <a
          href="/api/auth/google"
          className="flex h-11 w-full items-center justify-center gap-2.5 rounded-xl border border-line bg-surface-2 px-4 text-sm font-semibold text-fg shadow-sm transition-colors hover:bg-surface-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <GoogleLogoSvg />
          <span>Continue with Google</span>
        </a>
        <div className="text-center text-xs text-muted">
          New to Xhare?{' '}
          <Link href="/signup" className="font-semibold text-accent hover:underline" onClick={onClose}>
            Create an account
          </Link>
        </div>
      </div>
    </Modal>
  );
}

function HelpModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Keyboard shortcuts" size="sm">
      <ul className="space-y-2">
        {SHORTCUTS.map(([keys, description]) => (
          <li key={keys} className="flex items-center justify-between gap-4 text-sm">
            <kbd className="min-w-[70px] rounded bg-surface-2 px-2 py-1 text-center font-mono text-xs text-fg">
              {keys}
            </kbd>
            <span className="text-muted">{description}</span>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

/**
 * Responsive video card used inside unified mixed-content streams (All / Following)
 * so videos and articles scroll smoothly together without jarring scroll-snap jumps.
 */
function MixedVideoFeedCard({
  item,
  surface,
  onHidden,
}: {
  item: UnifiedFeedItem;
  surface: string;
  onHidden: () => void;
}) {
  const video = useMemo(() => (item.video ? mapApiVideo(item.video) : null), [item.video]);
  const me = useAuth((s) => s.me);
  const likedVideos = useEngagement((s) => s.likedVideos);
  const savedVideos = useEngagement((s) => s.savedVideos);
  const toggleLike = useEngagement((s) => s.toggleLike);
  const toggleSave = useEngagement((s) => s.toggleSave);
  const setCommentVideo = useUI((s) => s.setActiveCommentVideoId);
  const openShareSheet = useUI((s) => s.openShareSheet);

  if (!video) return null;
  const liked = likedVideos[video.id] ?? Boolean(item.liked);
  const saved = savedVideos[video.id] ?? Boolean(item.saved);
  const authorName = video.author?.displayName || 'Xhare Creator';
  const authorHandle = video.author?.username || 'creator';
  const isAuthor = Boolean(me && (me.id === video.authorId || me.role === 'SUPER_ADMIN' || me.role === 'ADMIN'));

  const authorAvatar =
    video.author?.avatarUrl ||
    (me && (video.authorId === me.id || authorHandle.toLowerCase() === me.username?.toLowerCase())
      ? me.avatarUrl
      : undefined);

  return (
    <article className="w-full border-b border-line/80 py-7 first:pt-2">
      <div className="mb-3 flex flex-nowrap items-start justify-between gap-2.5">
        <Link href={`/@${authorHandle}`} className="flex min-w-0 flex-1 items-center gap-2.5">
          <Avatar src={authorAvatar} name={authorName} size="sm" className="shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="truncate text-sm font-bold text-fg hover:text-primary">{authorName}</span>
              {video.author?.verified && <Icon name="verified" size={13} className="shrink-0 text-accent" />}
            </div>
            <p className="truncate text-xs text-muted">
              @{authorHandle} · {timeAgo(video.publishedAt)}
              {item.reasonText ? ` · ${item.reasonText}` : ''}
            </p>
          </div>
        </Link>

        <div className="flex shrink-0 items-center gap-1.5">
          <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-[11px] font-bold text-accent">
            {video.kind === 'LONG' ? 'Video' : 'Short'}
          </span>
          <ContentOverflowMenu
            contentKey={`video:${video.id}`}
            sourceId={video.id}
            creatorId={video.authorId}
            creatorUsername={authorHandle}
            topicSlug={item.primaryTopic}
            shareUrl={`/watch/${video.id}`}
            isAuthorOrAdmin={isAuthor}
            onHidden={onHidden}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,1fr)_300px] md:items-start">
        <div className="min-w-0 space-y-2.5">
          <Link href={`/watch/${video.id}`} className="group block">
            <h2 className="text-xl font-extrabold leading-snug tracking-tight text-fg transition-colors group-hover:text-primary sm:text-[22px]">
              {video.title}
            </h2>
          </Link>
          {video.caption && (
            <p className="line-clamp-4 text-[15px] leading-relaxed text-fg/85">{video.caption}</p>
          )}
          <Link href={`/watch/${video.id}`} className="inline-block text-sm font-bold text-primary hover:underline">
            Watch full video
          </Link>
        </div>

        <EmbeddedPostVideoPlayer
          videoId={video.id}
          videoUrl={video.videoUrl}
          posterUrl={video.thumbUrl}
          title={video.title}
          className="my-0"
        />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-5 pt-1 text-xs font-semibold text-muted">
        <button
          type="button"
          onClick={() => {
            toggleLike(video.id);
            trackDiscoveryEvent({
              eventType: 'VIDEO_LIKED',
              contentKey: `video:${video.id}`,
              sourceId: video.id,
              creatorId: video.authorId,
              surface,
            });
          }}
          aria-pressed={liked}
          className={cn(
            'inline-flex items-center gap-1.5 py-1 transition-colors hover:text-primary',
            liked && 'text-primary',
          )}
        >
          <Icon name={liked ? 'liked' : 'like'} size={16} />
          <span className="tabular-nums">{formatCount(video.likeCount + (liked && !item.liked ? 1 : 0))}</span>
        </button>

        <button
          type="button"
          onClick={() => setCommentVideo(video.id)}
          aria-label="Open video comments"
          className="inline-flex items-center gap-1.5 py-1 transition-colors hover:text-accent"
        >
          <Icon name="comment" size={16} />
          <span className="tabular-nums">{formatCount(video.commentCount)}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            toggleSave(video.id);
            trackDiscoveryEvent({
              eventType: 'VIDEO_SAVED',
              contentKey: `video:${video.id}`,
              sourceId: video.id,
              creatorId: video.authorId,
              surface,
            });
          }}
          aria-pressed={saved}
          aria-label="Save video"
          className={cn(
            'inline-flex items-center gap-1.5 py-1 transition-colors hover:text-accent',
            saved && 'text-accent',
          )}
        >
          <Icon name={saved ? 'saved' : 'save'} size={16} />
          <span className="tabular-nums">{formatCount(video.saveCount || 0)}</span>
        </button>

        <button
          type="button"
          onClick={() =>
            openShareSheet({
              id: video.id,
              title: video.title,
              url: `${window.location.origin}/watch/${video.id}`,
              kind: 'video',
            })
          }
          aria-label="Share video"
          className="inline-flex items-center gap-1.5 py-1 transition-colors hover:text-fg"
        >
          <Icon name="share" size={16} />
          <span>Share</span>
        </button>
      </div>
    </article>
  );
}

interface FeedProps {
  kind: FeedKind;
}

/**
 * XHARE Unified Discovery Feed:
 * - For You supports `Videos` (flagship full-viewport vertical theater), `All` (mixed Videos + Articles + Public Community Discussions), and `Articles`.
 * - Following strictly displays ONLY followed creators' Videos & Articles with Chronological / Relevant ordering and authentic empty states.
 */
export function Feed({ kind }: FeedProps) {
  const reduced = usePrefersReducedMotion();
  const containerRef = useRef<HTMLDivElement>(null);

  const isLoggedIn = useAuth((s) => s.isLoggedIn);
  const me = useAuth((s) => s.me);
  const accessToken = useAuth((s) => s.accessToken);
  const toggleLike = useEngagement((s) => s.toggleLike);
  const toggleSave = useEngagement((s) => s.toggleSave);
  const hiddenKeys = useEngagement((s) => s.hiddenKeys);
  const mutedCreators = useEngagement((s) => s.mutedCreators);
  const blockedCreators = useEngagement((s) => s.blockedCreators);
  const toggleMuted = useUI((s) => s.toggleMuted);
  const setCommentVideo = useUI((s) => s.setActiveCommentVideoId);

  const [mounted, setMounted] = useState(false);

  // Format mode: persisted in URL (?tab=articles|all|videos) & sessionStorage so navigating
  // back from an article ALWAYS returns cleanly to Articles & Posts (never drops onto a video).
  const [contentMode, setContentMode] = useState<'videos' | 'all' | 'articles'>(
    kind === 'following' ? 'all' : 'videos',
  );

  useEffect(() => {
    setMounted(true);
    if (kind === 'following' || typeof window === 'undefined') return;
    const applyModeFromLocation = () => {
      const sp = new URLSearchParams(window.location.search);
      const qTab = sp.get('tab');
      if (qTab === 'articles' || qTab === 'all' || qTab === 'videos') {
        setContentMode(qTab);
        try {
          sessionStorage.setItem(`xhare-feed-mode:${kind}`, qTab);
        } catch {}
        return;
      }
      try {
        const saved = sessionStorage.getItem(`xhare-feed-mode:${kind}`);
        if (saved === 'articles' || saved === 'all' || saved === 'videos') {
          setContentMode(saved);
        }
      } catch {}
    };
    applyModeFromLocation();
    const onFeedMode = (ev: Event) => {
      const next = (ev as CustomEvent<'all' | 'videos' | 'articles'>).detail;
      if (next === 'all' || next === 'videos' || next === 'articles') {
        setContentMode(next);
        try {
          sessionStorage.setItem(`xhare-feed-mode:${kind}`, next);
        } catch {}
      }
    };
    window.addEventListener('popstate', applyModeFromLocation);
    window.addEventListener('xhare:feed-mode', onFeedMode);
    return () => {
      window.removeEventListener('popstate', applyModeFromLocation);
      window.removeEventListener('xhare:feed-mode', onFeedMode);
    };
  }, [kind]);

  const handleSelectMode = useCallback(
    (next: 'videos' | 'all' | 'articles') => {
      setContentMode(next);
      if (typeof window !== 'undefined') {
        try {
          sessionStorage.setItem(`xhare-feed-mode:${kind}`, next);
        } catch {}
        if (kind === 'for-you') {
          const url = new URL(window.location.href);
          if (next === 'videos') url.searchParams.delete('tab');
          else url.searchParams.set('tab', next);
          window.history.replaceState({}, '', url.pathname + url.search);
        }
      }
    },
    [kind],
  );
  const [followingSort, setFollowingSort] = useState<'chronological' | 'relevant'>('chronological');
  const [selectedAuthorId, setSelectedAuthorId] = useState<string>('');

  // Unified mixed feed state (/api/v1/feed/for-you or /api/v1/feed/following-unified)
  const [mixedItems, setMixedItems] = useState<UnifiedFeedItem[]>([]);
  const [followedCreators, setFollowedCreators] = useState<
    Array<{ id: string; username: string; displayName: string; avatarUrl?: string; verified?: boolean; isLive?: boolean }>
  >([]);
  const [mixedLoading, setMixedLoading] = useState(false);
  const [mixedLoadingMore, setMixedLoadingMore] = useState(false);
  const [mixedCursor, setMixedCursor] = useState<string | null>(null);
  const [mixedRequestId, setMixedRequestId] = useState<string | null>(null);
  const [mixedHasMore, setMixedHasMore] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);

  const { data, isLoading, isFetchingNextPage, fetchNextPage, hasNextPage } = useFeed(kind);
  const videos = useMemo(() => {
    const seen = new Set<string>();
    const out: ReturnType<typeof mapApiVideo>[] = [];
    for (const page of data?.pages ?? []) {
      for (const v of page.items) {
        if (seen.has(v.id)) continue;
        if (hiddenKeys[`video:${v.id}`] || mutedCreators[v.authorId] || blockedCreators[v.authorId]) continue;
        seen.add(v.id);
        out.push(v);
      }
    }
    return out;
  }, [data, hiddenKeys, mutedCreators, blockedCreators]);

  const mixedLoadMoreRef = useRef<HTMLDivElement>(null);

  const [activeIndex, setActiveIndex] = useState(0);
  const [helpOpen, setHelpOpen] = useState(false);
  const [loginPromptOpen, setLoginPromptOpen] = useState(false);
  const dismissedOnceRef = useRef(false);
  const restoredFeedRef = useRef(false);
  const suppressSaveUntilRef = useRef(0);

  const storageKey = `xhare-feed-pos:${kind}`;

  const fetchUnifiedFeed = useCallback(
    async (cursor?: string | null, append = false) => {
      if (kind === 'friends') return;
      if (append) setMixedLoadingMore(true);
      else setMixedLoading(true);
      try {
        const qs = new URLSearchParams({ limit: '12' });
        if (kind === 'following') {
          qs.set('format', contentMode === 'articles' ? 'article' : contentMode === 'videos' ? 'video' : 'all');
          qs.set('mode', followingSort);
          if (selectedAuthorId) qs.set('authorId', selectedAuthorId);
        } else {
          qs.set('format', contentMode === 'articles' ? 'article' : 'all');
          if (append && mixedRequestId) qs.set('requestId', mixedRequestId);
        }
        if (cursor) qs.set('cursor', cursor);

        const path = kind === 'following' ? 'feed/following-unified' : 'feed/for-you';
        const res = await fetch(`${getApiBase()}/${path}?${qs.toString()}`, {
          credentials: 'include',
          cache: 'no-store',
          headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
        });
        if (res.ok) {
          const raw = await res.json();
          const payload = raw?.data ?? raw;
          const items = (payload?.items || []) as UnifiedFeedItem[];
          setMixedItems((prev) => {
            if (!append) return items;
            const seen = new Set(prev.map((x) => x.contentKey));
            return [...prev, ...items.filter((x) => !seen.has(x.contentKey))];
          });
          setMixedCursor(payload?.nextCursor ?? null);
          setMixedHasMore(Boolean(payload?.hasMore));
          if (payload?.requestId) setMixedRequestId(payload.requestId);
          if (Array.isArray(payload?.followedCreators)) setFollowedCreators(payload.followedCreators);
        }
      } catch {
        if (!append) setMixedItems([]);
      } finally {
        setMixedLoading(false);
        setMixedLoadingMore(false);
      }
    },
    [kind, contentMode, followingSort, selectedAuthorId, accessToken, mixedRequestId],
  );

  useEffect(() => {
    if (!mounted) return;
    if (kind === 'following' || contentMode !== 'videos') {
      if (kind === 'following' && !isLoggedIn) {
        setMixedItems([]);
        setMixedLoading(false);
        return;
      }
      void fetchUnifiedFeed(null, false);
    }
  }, [mounted, kind, isLoggedIn, contentMode, followingSort, selectedAuthorId, accessToken]); // eslint-disable-line react-hooks/exhaustive-deps

  const savePosition = useCallback(
    (index: number) => {
      const activeVid = videos[index];
      if (!activeVid) return;
      try {
        sessionStorage.setItem(storageKey, JSON.stringify({ index, videoId: activeVid.id }));
      } catch {}
    },
    [storageKey, videos],
  );

  const scrollToIndex = useCallback(
    (index: number, instant = false) => {
      const container = containerRef.current;
      if (!container) return;
      const clamped = Math.max(0, Math.min(index, videos.length - 1));
      container.scrollTo({
        top: clamped * Math.max(container.clientHeight, 1),
        behavior: instant || reduced ? 'auto' : 'smooth',
      });
      setActiveIndex(clamped);
      savePosition(clamped);
    },
    [reduced, savePosition, videos.length],
  );

  // Track genuine video impression when active slide changes
  useEffect(() => {
    const activeVid = videos[activeIndex];
    if (!activeVid || contentMode !== 'videos') return;
    const t = setTimeout(() => {
      trackDiscoveryEvent({
        eventType: 'VIDEO_IMPRESSION',
        contentKey: `video:${activeVid.id}`,
        contentType: activeVid.kind === 'LONG' ? 'LONG_VIDEO' : 'SHORT_VIDEO',
        sourceId: activeVid.id,
        creatorId: activeVid.authorId,
        surface: kind === 'following' ? 'following' : 'for_you',
        feedPosition: activeIndex,
      });
    }, 900);
    return () => clearTimeout(t);
  }, [activeIndex, videos, contentMode, kind]);

  useEffect(() => {
    if (restoredFeedRef.current || videos.length === 0 || contentMode !== 'videos') return;
    const container = containerRef.current;
    if (!container) return;
    try {
      const raw = sessionStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as { videoId?: string; index?: number };
        const matchedIdx = parsed.videoId
          ? videos.findIndex((v) => v.id === parsed.videoId)
          : -1;
        const targetIdx =
          matchedIdx >= 0
            ? matchedIdx
            : typeof parsed.index === 'number'
              ? Math.max(0, Math.min(parsed.index, videos.length - 1))
              : 0;
        if (targetIdx > 0) {
          suppressSaveUntilRef.current = Date.now() + 300;
          setActiveIndex(targetIdx);
          requestAnimationFrame(() => {
            container.scrollTo({
              top: targetIdx * Math.max(container.clientHeight, 1),
              behavior: 'auto',
            });
          });
        } else {
          savePosition(0);
        }
      } else {
        savePosition(0);
      }
    } catch {}
    restoredFeedRef.current = true;
  }, [savePosition, storageKey, videos, contentMode]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || contentMode !== 'videos') return;
    const onScroll = () => {
      if (!restoredFeedRef.current || Date.now() < suppressSaveUntilRef.current) return;
      const index = Math.round(container.scrollTop / Math.max(container.clientHeight, 1));
      setActiveIndex(index);
      savePosition(index);
    };
    container.addEventListener('scroll', onScroll, { passive: true });
    return () => container.removeEventListener('scroll', onScroll);
  }, [savePosition, contentMode]);

  useEffect(() => {
    if (isLoggedIn || Boolean(me)) {
      setLoginPromptOpen(false);
      return;
    }
    if (!mounted || activeIndex < 1 || dismissedOnceRef.current || contentMode !== 'videos') {
      return;
    }
    try {
      if (sessionStorage.getItem('xhare-guest-login-dismissed') === '1') {
        dismissedOnceRef.current = true;
        return;
      }
    } catch {}
    setLoginPromptOpen(true);
  }, [mounted, isLoggedIn, me, activeIndex, contentMode]);

  useEffect(() => {
    if (activeIndex >= videos.length - 4 && hasNextPage && !isFetchingNextPage && contentMode === 'videos') {
      void fetchNextPage();
    }
  }, [activeIndex, videos.length, hasNextPage, isFetchingNextPage, fetchNextPage, contentMode]);

  useEffect(() => {
    const el = mixedLoadMoreRef.current;
    if (!el || !mixedHasMore || mixedLoadingMore || !mixedCursor) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && mixedHasMore && !mixedLoadingMore && mixedCursor) {
          void fetchUnifiedFeed(mixedCursor, true);
        }
      },
      { rootMargin: '420px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [mixedHasMore, mixedLoadingMore, mixedCursor, fetchUnifiedFeed]);

  useEffect(() => {
    if (contentMode !== 'videos') return;
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }

      const container = containerRef.current;
      const video = container?.querySelectorAll('video')[activeIndex] as HTMLVideoElement | undefined;
      const current = videos[activeIndex];

      switch (event.key) {
        case 'ArrowDown':
        case 'j':
        case 'J':
          event.preventDefault();
          scrollToIndex(activeIndex + 1);
          break;
        case 'ArrowUp':
        case 'k':
        case 'K':
          event.preventDefault();
          scrollToIndex(activeIndex - 1);
          break;
        case 'ArrowLeft':
          if (video) {
            event.preventDefault();
            video.currentTime = Math.max(0, video.currentTime - 5);
          }
          break;
        case 'ArrowRight':
          if (video && Number.isFinite(video.duration)) {
            event.preventDefault();
            video.currentTime = Math.min(video.duration, video.currentTime + 5);
          }
          break;
        case 'l':
        case 'L':
          if (current) toggleLike(current.id);
          break;
        case 's':
        case 'S':
          if (current) toggleSave(current.id);
          break;
        case 'c':
        case 'C':
          if (current) setCommentVideo(current.id);
          break;
        case 'm':
        case 'M':
          if (container) {
            const item = container.querySelectorAll<HTMLElement>('.feed-snap-item')[activeIndex];
            const muteButton = item?.querySelector<HTMLButtonElement>(
              'button[aria-label="Mute"], button[aria-label="Unmute"]',
            );
            if (muteButton) {
              muteButton.click();
            } else {
              toggleMuted();
            }
          } else {
            toggleMuted();
          }
          break;
        case ' ':
          if (video) {
            event.preventDefault();
            if (video.paused) void video.play();
            else video.pause();
          }
          break;
        case 'f':
        case 'F':
          if (container) {
            const item = container.querySelectorAll<HTMLElement>('.feed-snap-item')[activeIndex];
            const fsButton = item?.querySelector<HTMLButtonElement>(
              'button[aria-label="Fullscreen"], button[aria-label="Exit fullscreen"]',
            );
            if (fsButton) {
              fsButton.click();
            } else if (document.fullscreenElement) {
              void document.exitFullscreen().catch(() => undefined);
            }
          }
          break;
        case '/':
          event.preventDefault();
          (document.getElementById('global-search') as HTMLInputElement | null)?.focus();
          break;
        case '?':
          setHelpOpen(true);
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeIndex, videos, scrollToIndex, toggleLike, toggleSave, toggleMuted, setCommentVideo, contentMode]);

  const visibleMixedItems = mixedItems.filter((it) => {
    const cid = it.video?.authorId || it.post?.authorId || '';
    return !hiddenKeys[it.contentKey] && !mutedCreators[cid] && !blockedCreators[cid];
  });

  const showUnifiedStream = kind === 'following' || contentMode !== 'videos';

  return (
    <div className="relative">
      {/* Desktop Top Discovery Navigation Switcher (On Mobile, single borderless MobileTopTabs handles switching) */}
      {kind === 'for-you' && (
        <div
          className="pointer-events-none fixed left-0 right-0 top-3.5 z-30 hidden items-center px-3 md:left-[240px] md:flex md:justify-start md:pl-5 2xl:justify-center 2xl:pl-0"
        >
          <div className="pointer-events-auto flex max-w-full flex-nowrap items-center gap-1 overflow-x-auto no-scrollbar whitespace-nowrap rounded-full border border-line/80 bg-surface-1/90 p-1 shadow-lg backdrop-blur-md">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'videos', label: 'Videos' },
                { id: 'articles', label: 'Posts' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectMode(tab.id)}
                className={cn(
                  'shrink-0 whitespace-nowrap rounded-full px-3.5 py-1 text-xs font-bold transition-colors',
                  contentMode === tab.id
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-muted hover:text-fg',
                )}
              >
                {tab.label}
              </button>
            ))}

            <div className="ml-1 flex shrink-0 items-center gap-1 border-l border-line pl-2">
              <Link
                href="/communities"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold text-muted transition-colors hover:bg-surface-2 hover:text-fg"
              >
                <Icon name="communities" size="sm" />
                <span>Community</span>
              </Link>
            </div>
          </div>
        </div>
      )}

      {showUnifiedStream ? (
        /* CONTINUOUS BORDERLESS EDITORIAL STREAM (Videos + Posts + LIVE while scrolling) */
        <div className="mx-auto min-h-dvh w-full max-w-[920px] px-4 pt-[46px] pb-24 md:px-8 md:pt-[74px]">
          <MobileTopTabs variant="bar" activeFeedMode={contentMode} />
          {/* Followed Creators Avatar Row on Following Feed (Pick any creator photo or view All) */}
          {kind === 'following' && followedCreators.length > 0 && (
            <div className="mb-3 flex items-start gap-3 overflow-x-auto pb-2 pt-1 no-scrollbar">
              <button
                type="button"
                onClick={() => setSelectedAuthorId('')}
                className="group flex shrink-0 flex-col items-center gap-1.5"
              >
                <span
                  className={cn(
                    'flex h-12 w-12 items-center justify-center rounded-full border-2 text-xs font-extrabold transition-all',
                    !selectedAuthorId
                      ? 'border-primary bg-primary text-white shadow-sm'
                      : 'border-line bg-surface-1 text-muted group-hover:border-fg/40 group-hover:text-fg',
                  )}
                >
                  All
                </span>
                <span className={cn('text-[11px] font-semibold', !selectedAuthorId ? 'text-primary' : 'text-muted')}>
                  All
                </span>
              </button>
              {followedCreators.slice(0, 24).map((creator) => {
                const selected = selectedAuthorId === creator.id;
                return (
                  <button
                    key={creator.id}
                    type="button"
                    onClick={() => setSelectedAuthorId(selected ? '' : creator.id)}
                    className="group flex shrink-0 flex-col items-center gap-1.5"
                  >
                    <div
                      className={cn(
                        'rounded-full p-0.5 transition-all',
                        selected
                          ? 'ring-2 ring-primary ring-offset-2 ring-offset-bg'
                          : creator.isLive
                            ? 'ring-2 ring-red-500 ring-offset-2 ring-offset-bg'
                            : 'opacity-90 group-hover:opacity-100',
                      )}
                    >
                      <Avatar
                        src={creator.avatarUrl}
                        name={creator.displayName}
                        live={Boolean(creator.isLive)}
                        size="lg"
                      />
                    </div>
                    <span
                      className={cn(
                        'max-w-[64px] truncate text-[11px] font-semibold',
                        selected ? 'text-primary' : 'text-muted group-hover:text-fg',
                      )}
                    >
                      {creator.displayName.split(' ')[0] || creator.username}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {mixedLoading ? (
            <div className="space-y-6">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-80 w-full rounded-3xl" />
              ))}
            </div>
          ) : visibleMixedItems.length === 0 ? (
            <div className="flex min-h-[65dvh] items-center justify-center">
              <EmptyState
                icon={kind === 'following' ? 'following' : 'sparkles'}
                title={
                  kind === 'following'
                    ? !(mounted && isLoggedIn)
                      ? 'Sign in to see creators you follow'
                      : 'You are not following anyone yet'
                    : 'No items available for this filter yet'
                }
                description={
                  kind === 'following'
                    ? 'Your Following feed shows only content from creators you choose to follow — never unrelated filler.'
                    : 'Explore topics across science, cinema, coding, crafts, and travel to personalize your feed.'
                }
                action={
                  <Link href={kind === 'following' && !(mounted && isLoggedIn) ? '/login' : '/explore'}>
                    <Button variant="primary" className="rounded-full">
                      {kind === 'following' && !(mounted && isLoggedIn) ? 'Log in' : 'Discover Creators'}
                    </Button>
                  </Link>
                }
              />
            </div>
          ) : (
            <>
              {visibleMixedItems.map((item, idx) => (
                <Fragment key={item.contentKey}>
                  {item.itemType === 'LIVE' && item.liveStream ? (
                    <MixedLiveFeedCard
                      live={item.liveStream}
                      reasonText={item.reasonText}
                    />
                  ) : item.itemType === 'VIDEO' && item.video ? (
                    <MixedVideoFeedCard
                      item={item}
                      surface={kind === 'following' ? 'following' : 'for_you'}
                      onHidden={() =>
                        setMixedItems((prev) => prev.filter((x) => x.contentKey !== item.contentKey))
                      }
                    />
                  ) : item.post ? (
                    <MixedArticleFeedCard
                      post={item.post}
                      reasonText={item.reasonText}
                      surface={kind === 'following' ? 'following' : 'for_you'}
                      fromParam={
                        kind === 'following'
                          ? 'following'
                          : contentMode === 'articles'
                            ? 'feed-articles'
                            : 'feed-all'
                      }
                      feedPosition={idx}
                      requestId={mixedRequestId || undefined}
                      onHidden={() =>
                        setMixedItems((prev) => prev.filter((x) => x.contentKey !== item.contentKey))
                      }
                      onUpdated={(updated) =>
                        setMixedItems((prev) =>
                          prev.map((x) =>
                            x.contentKey === item.contentKey && x.post
                              ? { ...x, post: { ...x.post, ...updated } }
                              : x,
                          ),
                        )
                      }
                    />
                  ) : null}
                  {(idx === 4 || (idx > 4 && (idx - 4) % 7 === 0)) && (
                    <SponsoredBannerCard slot={Math.floor((idx - 4) / 7)} />
                  )}
                </Fragment>
              ))}

              {mixedHasMore && (
                <div ref={mixedLoadMoreRef} className="pt-4 text-center">
                  <Button
                    variant="secondary"
                    loading={mixedLoadingMore}
                    onClick={() => void fetchUnifiedFeed(mixedCursor, true)}
                    className="rounded-full px-6"
                  >
                    {mixedLoadingMore ? 'Loading more...' : 'Load more'}
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        /* FLAGSHIP VERTICAL THEATER FEED */
        <>
          <div ref={containerRef} className={cn('feed-snap', FEED_HEIGHT)}>
            {isLoading ? (
              <div className="flex h-full items-center justify-center">
                <Skeleton variant="video" className="h-[88dvh] max-h-[820px] w-full max-w-[440px]" />
              </div>
            ) : videos.length === 0 ? (
              <div className="flex h-full items-center justify-center px-4">
                {kind === 'friends' ? (
                  <EmptyState
                    icon="friends"
                    title="No Friends videos yet"
                    description="Friends on Xhare are mutual followers — people you follow who also follow you back. Connect with creators to see their latest posts here."
                    action={
                      <Link href="/explore">
                        <Button variant="primary" className="rounded-full">
                          Explore Creators
                        </Button>
                      </Link>
                    }
                  />
                ) : (
                  <EmptyState
                    icon="playCircle"
                    title="Nothing here yet"
                    description="Explore creators and topics to fill up this feed."
                    action={
                      <Link href="/explore">
                        <Button variant="primary" className="rounded-full">
                          Discover Videos
                        </Button>
                      </Link>
                    }
                  />
                )}
              </div>
            ) : (
              videos.map((video, index) => (
                <div
                  key={video.id}
                  className={cn('feed-snap-item flex items-center justify-center md:pr-14', FEED_HEIGHT)}
                >
                  <FeedItem video={video} isActive={index === activeIndex} />
                </div>
              ))
            )}
          </div>

          {/* Desktop Previous / Next floating arrows */}
          {videos.length > 1 && (
            <div className="fixed right-4 top-1/2 z-30 hidden -translate-y-1/2 flex-col gap-2.5 md:flex">
              <button
                type="button"
                aria-label="Previous video"
                disabled={activeIndex <= 0}
                onClick={() => scrollToIndex(activeIndex - 1)}
                style={{
                  backgroundColor: 'var(--menu-bg)',
                  color: 'var(--menu-text)',
                  borderColor: 'var(--menu-border)',
                }}
                className="flex h-10 w-10 items-center justify-center rounded-full border shadow-lg transition-all hover:scale-105 disabled:opacity-30"
              >
                <Icon name="arrowUp" size="sm" />
              </button>
              <button
                type="button"
                aria-label="Next video"
                disabled={activeIndex >= videos.length - 1}
                onClick={() => scrollToIndex(activeIndex + 1)}
                style={{
                  backgroundColor: 'var(--menu-bg)',
                  color: 'var(--menu-text)',
                  borderColor: 'var(--menu-border)',
                }}
                className="flex h-10 w-10 items-center justify-center rounded-full border shadow-lg transition-all hover:scale-105 disabled:opacity-30"
              >
                <Icon name="arrowDown" size="sm" />
              </button>
              <button
                type="button"
                aria-label="Keyboard shortcuts"
                title="Keyboard shortcuts (?)"
                onClick={() => setHelpOpen(true)}
                style={{
                  backgroundColor: 'var(--menu-bg)',
                  color: 'var(--menu-text)',
                  borderColor: 'var(--menu-border)',
                }}
                className="mt-2 flex h-10 w-10 items-center justify-center rounded-full border shadow-lg transition-all hover:scale-105 hover:text-primary"
              >
                <Icon name="keyboard" size="sm" />
              </button>
            </div>
          )}

          <MobileTopTabs variant="overlay" activeFeedMode={contentMode} className="absolute inset-x-0 top-0 z-20" />
        </>
      )}

      <LoginPromptModal
        open={loginPromptOpen}
        onClose={() => {
          dismissedOnceRef.current = true;
          try {
            sessionStorage.setItem('xhare-guest-login-dismissed', '1');
          } catch {}
          setLoginPromptOpen(false);
        }}
        onLogin={() => {
          setLoginPromptOpen(false);
          window.location.href = '/login';
        }}
      />
      <HelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />
      <InterestOnboardingModal
        open={onboardingOpen}
        onClose={() => setOnboardingOpen(false)}
        onSaved={() => {
          if (contentMode !== 'videos') void fetchUnifiedFeed(null, false);
        }}
      />
    </div>
  );
}
