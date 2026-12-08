'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import Hls from 'hls.js';

import {
  Avatar,
  Badge,
  Button,
  CommentThread,
  Composer,
  EmptyState,
  FollowButton,
  Icon,
  Skeleton,
  useToast,
  VerticalPlayer,
  type CommentAuthor,
  type CommentData,
  type VerticalPlayerChapter,
} from '@xhare/ui';

import { EditVideoModal } from '@/components/EditVideoModal';
import { GiftModal } from '@/components/GiftModal';
import { PageShell } from '@/components/PageShell';
import { OwnerScheduleBanner, VideoStatusGate } from '@/components/VideoStatusGate';
import { BrandRecallPrompt } from '@/components/BrandRecallPrompt';
import { PrerollAd } from '@/components/PrerollAd';
import { SponsoredBannerCard } from '@/components/SponsoredBannerCard';
import type { ServedAd } from '@/lib/ads';
import { getApiBase } from '@/lib/api-base';
import {
  buildOptimisticComment,
  insertReplyInTree,
  postCommentToApi,
  toggleCommentLikeApi,
  updateCommentLikeInTree,
} from '@/lib/comment-tree';
import {
  isLandscapeOrLongVideo,
  useComments,
  useFollow,
  useLike,
  useRelated,
  useSave,
  useSharedSubtitles,
  useVideo,
} from '@/lib/hooks';
import { getUserById } from '@/lib/mock/db';
import { useAuth, useUI } from '@/lib/store';
import { cn, formatCount, formatDuration, timeAgo } from '@/lib/utils';

const API_BASE = getApiBase();
const CHAPTER_LABELS = ['Intro', 'Main segment', 'Deep dive', 'Wrap-up'] as const;

interface WatchViewProps {
  id: string;
}

/**
 * Cinema-grade Xhare Watch page:
 * - Strict processing & schedule playback gate (with owner preview + Publish Now)
 * - Theater wide mode, Like/Save/Gift/Share/Download pill bar, interactive Star Rating
 * - Clickable seeking chapters, rich description with hashtags & category chip
 * - Compact horizontal 16:9 Up Next sidebar with filter chips & Autoplay toggle
 */
export function WatchView({ id }: WatchViewProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const toast = useToast();
  const playerHostRef = useRef<HTMLDivElement>(null);

  const me = useAuth((state) => state.me);
  const accessToken = useAuth((state) => state.accessToken);
  const ensureAccessToken = useAuth((state) => state.ensureAccessToken);
  const setShareVideo = useUI((state) => state.setShareSheetVideoId);
  const setReportTarget = useUI((state) => state.setReportTarget);
  const isMuted = useUI((state) => state.isMuted);
  const setIsMuted = useUI((state) => state.setIsMuted);

  const { data: video, isLoading, refetch } = useVideo(id);
  const { data: comments } = useComments(video?.id ?? null);
  const { data: related } = useRelated(video ?? null);
  const { following, toggle: toggleFollow } = useFollow(video?.authorId ?? null);
  const { liked, toggle: toggleLike } = useLike(video ?? null);
  const { saved, toggle: toggleSave } = useSave(video ?? null);
  const { subtitles, uploadSubtitle } = useSharedSubtitles(video?.id ?? null);

  const [descExpanded, setDescExpanded] = useState(false);
  const [theaterMode, setTheaterMode] = useState(false);
  const [autoplayNext, setAutoplayNext] = useState(true);
  const [upNextFilter, setUpNextFilter] = useState<'all' | 'long' | 'creator'>('all');
  const [activeChapterTime, setActiveChapterTime] = useState<number>(0);
  const [draft, setDraft] = useState('');
  const [treeState, setTreeState] = useState<CommentData[]>([]);
  const [giftOpen, setGiftOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [publishingNow, setPublishingNow] = useState(false);
  const [prerollDone, setPrerollDone] = useState(false);
  const [adPreviewId, setAdPreviewId] = useState<string | null>(null);
  const [recallAd, setRecallAd] = useState<ServedAd | null>(null);
  const [ratingSummary, setRatingSummary] = useState<{
    average: number;
    total: number;
    myRating: number | null;
  }>({ average: 0, total: 0, myRating: null });

  useEffect(() => {
    setTreeState(comments ?? []);
  }, [comments]);

  // A new video always gets a fresh chance at one pre-roll slot (or live `?adPreview=<id>` demo).
  useEffect(() => {
    setPrerollDone(false);
    setRecallAd(null);
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search).get('adPreview');
      setAdPreviewId(p ? p.trim().slice(0, 120) : null);
    }
  }, [id]);

  const isOwner = Boolean(video?.isOwner || (me?.id && video?.authorId === me.id));
  const isEncodingReady = video?.encoding ? video.encoding.isReady : true;
  const canPlay = Boolean(
    video &&
      isEncodingReady &&
      video.status !== 'PROCESSING' &&
      (video.playable !== false || isOwner) &&
      video.videoUrl,
  );

  // Resolve creator details from live API first, with graceful local fallback
  const fallbackAuthor = video ? getUserById(video.authorId) : null;
  const author = video?.author
    ? {
        id: video.author.id,
        username: video.author.username,
        displayName: video.author.displayName,
        avatarUrl: video.author.avatarUrl || fallbackAuthor?.avatarUrl || '',
        verified: Boolean(video.author.verified),
        followerCount: video.author.followerCount ?? fallbackAuthor?.followerCount ?? 0,
      }
    : fallbackAuthor;

  useEffect(() => {
    if (!id) return;
    fetch(`${API_BASE}/videos/${encodeURIComponent(id)}/rating`, {
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        const d = json?.data ?? json;
        if (d && typeof d.average === 'number') {
          setRatingSummary({ average: d.average, total: d.total ?? 0, myRating: d.myRating ?? null });
        }
      })
      .catch(() => {});
  }, [id, accessToken]);

  // Only count a view when video is actually playable & published
  useEffect(() => {
    if (!id || !canPlay || video?.status !== 'PUBLISHED') return;
    const timer = window.setTimeout(() => {
      fetch(`${API_BASE}/videos/${encodeURIComponent(id)}/view`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({ watchDurationMs: 5000, completed: false, source: 'watch' }),
      }).catch(() => {});
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [id, canPlay, video?.status, accessToken]);

  const handlePublishNow = async () => {
    if (!video?.id) return;
    const token = accessToken || (await ensureAccessToken());
    if (!token) {
      toast.error('Please sign in again to publish.');
      return;
    }
    setPublishingNow(true);
    try {
      const res = await fetch(`${API_BASE}/videos/${encodeURIComponent(video.id)}/publish-now`, {
        method: 'POST',
        credentials: 'include',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Publish failed');
      toast.success('Video published live on Xhare!');
      await queryClient.invalidateQueries({ queryKey: ['video', id] });
      await queryClient.invalidateQueries({ queryKey: ['feed'] });
      await refetch();
    } catch {
      toast.error('Unable to publish right now.');
    } finally {
      setPublishingNow(false);
    }
  };

  const handlePostComment = async () => {
    const text = draft.trim();
    if (!text || !video?.id) return;
    let savedId = `cmt_${Date.now()}`;
    try {
      const savedComment = await postCommentToApi({
        videoId: video.id,
        body: text,
        accessToken,
        ensureAccessToken,
      });
      if (savedComment?.id) savedId = savedComment.id;
    } catch {}
    setTreeState((prev) => [buildOptimisticComment({ id: savedId, text, me }), ...prev]);
    setDraft('');
    toast.success('Comment posted');
    void queryClient.invalidateQueries({ queryKey: ['comments', video.id] });
  };

  const handleReplyComment = async (parentId: string, text: string, replyToAuthor?: CommentAuthor) => {
    if (!video?.id) return;
    let savedId = `rep_${Date.now()}`;
    try {
      const savedReply = await postCommentToApi({
        videoId: video.id,
        parentId,
        body: text,
        accessToken,
        ensureAccessToken,
      });
      if (savedReply?.id) savedId = savedReply.id;
    } catch {}
    setTreeState((prev) =>
      insertReplyInTree(prev, parentId, buildOptimisticComment({ id: savedId, text, me, replyToAuthor }))[0],
    );
    toast.success('Reply posted');
    void queryClient.invalidateQueries({ queryKey: ['comments', video.id] });
  };

  const handleLikeComment = async (commentId: string) => {
    setTreeState((prev) => updateCommentLikeInTree(prev, commentId));
    try {
      const updated = await toggleCommentLikeApi({ commentId, accessToken, ensureAccessToken });
      if (updated) {
        setTreeState((prev) => updateCommentLikeInTree(prev, commentId, updated));
      }
    } catch {}
  };

  const submitRating = async (stars: number) => {
    try {
      const res = await fetch(`${API_BASE}/videos/${encodeURIComponent(id)}/rate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({ rating: stars }),
      });
      if (res.ok) {
        const json = await res.json();
        const d = json?.data ?? json;
        setRatingSummary({ average: d.average ?? stars, total: d.total ?? 1, myRating: stars });
      } else {
        setRatingSummary((prev) => ({ ...prev, myRating: stars }));
      }
      toast.success(`Rated ${stars} out of 5 stars`);
    } catch {
      toast.error('Unable to submit rating right now');
    }
  };

  const chapters = useMemo<VerticalPlayerChapter[]>(() => {
    if (!video || !video.durationMs || video.durationMs < 20_000) return [];
    const seconds = video.durationMs / 1000;
    return CHAPTER_LABELS.map((label, index) => ({
      time: Math.floor((seconds * index) / CHAPTER_LABELS.length),
      title: label,
    }));
  }, [video]);

  const seekToChapter = (timeSec: number) => {
    setActiveChapterTime(timeSec);
    const vidEl = playerHostRef.current?.querySelector('video');
    if (vidEl) {
      vidEl.currentTime = timeSec;
      vidEl.play().catch(() => {});
    }
  };

  const filteredRelated = useMemo(() => {
    // Watch Theater strictly shows Landscape / Widescreen / Long videos only (never portrait 9:16 shorts)
    const landscapeOnly = (related ?? []).filter((v) => isLandscapeOrLongVideo(v));
    if (upNextFilter === 'long') {
      return landscapeOnly.filter((v) => v.kind === 'LONG' || v.durationMs >= 180_000);
    }
    if (upNextFilter === 'creator' && video) {
      return landscapeOnly.filter((v) => v.authorId === video.authorId);
    }
    return landscapeOnly;
  }, [related, upNextFilter, video]);

  if (isLoading) {
    return (
      <PageShell className="max-w-[1480px]">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-4">
            <Skeleton className="aspect-video w-full rounded-2xl" />
            <Skeleton className="h-7 w-2/3" />
            <Skeleton className="h-14 w-full rounded-xl" />
          </div>
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-24 w-full rounded-xl" />
            ))}
          </div>
        </div>
      </PageShell>
    );
  }

  if (!video) {
    return (
      <PageShell className="max-w-[960px]">
        <EmptyState
          icon="search"
          title="Video unavailable"
          description="This video may be private, still uploading, or no longer available."
          action={
            <Link href="/explore">
              <Button variant="primary">Explore Videos</Button>
            </Link>
          }
        />
      </PageShell>
    );
  }

  const isLongDescription = (video.description || '').length > 220;
  const availableQualities =
    video.availableResolutions && video.availableResolutions.length > 0
      ? video.availableResolutions
      : ['720p', '480p', '360p'];

  const totalLikes = video.likeCount + (liked ? 1 : 0);

  return (
    <PageShell className="max-w-[1480px] md:pt-16">
      {/* Top Back Navigation Bar (Desktop Only) */}
      <div className="mb-4 hidden md:flex items-center justify-between">
        <button
          type="button"
          onClick={() => {
            if (typeof window !== 'undefined' && window.history.length > 1) {
              router.back();
            } else {
              router.push('/');
            }
          }}
          className="inline-flex items-center gap-2 rounded-full border border-line/80 bg-surface-1/90 px-4 py-2 text-xs font-bold text-fg backdrop-blur-md transition-all hover:border-fg/40 hover:bg-surface-2 hover:scale-[1.02] active:scale-[0.98] shadow-sm"
        >
          <Icon name="back" size={14} />
          <span>Back</span>
        </button>
      </div>

      <div
        className={cn(
          'grid gap-6 transition-all',
          theaterMode ? 'grid-cols-1' : 'lg:grid-cols-[minmax(0,1fr)_380px]',
        )}
      >
        {/* Main Player & Details Column */}
        <div className="min-w-0">
          {canPlay && (
            <OwnerScheduleBanner
              video={video}
              onPublishNow={handlePublishNow}
              publishingNow={publishingNow}
              onEditSchedule={() => setEditOpen(true)}
            />
          )}

          <div
            ref={playerHostRef}
            className={cn(
              'overflow-hidden rounded-2xl border border-line/70 bg-black shadow-2xl',
              theaterMode && 'flex items-center justify-center',
            )}
          >
            {canPlay ? (
              !prerollDone && (Boolean(adPreviewId) || (!isOwner && video.status === 'PUBLISHED' && video.durationMs >= 60_000)) ? (
                <PrerollAd
                  key={`${video.id}:${adPreviewId ?? 'live'}`}
                  videoId={video.id}
                  previewCampaignId={adPreviewId ?? undefined}
                  onDone={(served) => {
                    setPrerollDone(true);
                    if (served?.recallEnabled && served.recallOptions?.length) setRecallAd(served);
                  }}
                />
              ) : (
              <VerticalPlayer
                mode="watch"
                className={theaterMode ? 'h-[min(78vh,56.25vw)] max-h-[78vh] w-full aspect-auto' : undefined}
                src={video.videoUrl}
                poster={video.thumbUrl}
                title={video.title}
                hls={Hls as any}
                qualities={video.qualities}
                durationMs={video.durationMs}
                viewCount={video.viewCount}
                sharedSubtitles={subtitles}
                onUploadSharedSubtitle={uploadSubtitle}
                muted={isMuted}
                onMuteChange={setIsMuted}
                initialOrientation="landscape"
                loop={false}
                onEnded={() => {
                  if (autoplayNext && filteredRelated.length > 0) {
                    const nextVid = filteredRelated[0];
                    if (nextVid) {
                      router.push(nextVid.kind === 'LONG' ? `/watch/${nextVid.id}` : `/video/${nextVid.id}`);
                    }
                  }
                }}
              />
              )
            ) : (
              <VideoStatusGate
                video={video}
                onRefresh={() => void refetch()}
                onPublishNow={handlePublishNow}
                publishingNow={publishingNow}
                onEditSchedule={() => setEditOpen(true)}
              />
            )}
          </div>

          {recallAd && prerollDone && (
            <BrandRecallPrompt ad={recallAd} onDismiss={() => setRecallAd(null)} />
          )}

          {/* Title & Category / Status Chips */}
          <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="mb-1.5 flex flex-wrap items-center gap-2">
                {video.category?.name && (
                  <Link
                    href={`/explore?category=${encodeURIComponent(video.category.slug)}`}
                    className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2.5 py-0.5 text-[11px] font-semibold text-primary hover:bg-primary/25 transition-colors"
                  >
                    {video.category.name}
                  </Link>
                )}
                {video.status === 'SCHEDULED' && <Badge variant="live">Scheduled</Badge>}
                {video.status === 'PROCESSING' && <Badge variant="live">Processing HD</Badge>}
                {video.durationMs > 0 && (
                  <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-muted">
                    {formatDuration(video.durationMs)}
                  </span>
                )}
              </div>
              <h1 className="text-xl font-bold leading-snug text-fg sm:text-2xl">{video.title}</h1>
            </div>

            <button
              type="button"
              onClick={() => setTheaterMode((prev) => !prev)}
              className="hidden lg:inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-1 px-3 py-1.5 text-xs font-semibold text-muted transition-colors hover:border-fg/30 hover:text-fg"
              title="Toggle Theater Wide Mode"
            >
              <Icon name={theaterMode ? 'compress' : 'fullscreen'} size={14} />
              {theaterMode ? 'Default View' : 'Theater Mode'}
            </button>
          </div>

          {/* Single Professional Creator + Aligned Actions Row (No Cluttered Separate Boxes) */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-b border-line/70 pb-4">
            <div className="flex min-w-0 items-center gap-3">
              <Avatar
                src={author?.avatarUrl}
                name={author?.displayName || 'Creator'}
                verified={author?.verified}
                size="md"
                onClick={() => router.push(`/@${author?.username ?? 'sahan'}`)}
              />
              <div className="min-w-0">
                <Link
                  href={`/@${author?.username ?? 'sahan'}`}
                  className="truncate text-sm font-bold text-fg transition-colors hover:text-primary"
                >
                  {author?.displayName || 'Xhare Creator'}
                </Link>
                <p className="text-xs text-muted">
                  @{author?.username ?? 'creator'}
                  {author && typeof author.followerCount === 'number'
                    ? ` · ${formatCount(author.followerCount)} followers`
                    : ''}
                </p>
              </div>
              {!isOwner && (
                <div className="ml-2">
                  <FollowButton following={following} onToggle={toggleFollow} />
                </div>
              )}
            </div>

            <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto no-scrollbar sm:gap-2">
              <button
                type="button"
                onClick={toggleLike}
                className={cn(
                  'inline-flex h-8 shrink-0 items-center gap-1 rounded-full border px-2.5 text-[11.5px] font-semibold transition-all sm:h-9 sm:gap-1.5 sm:px-3.5 sm:text-xs',
                  liked
                    ? 'border-primary/40 bg-primary/15 text-primary'
                    : 'border-line bg-surface-1 text-fg hover:bg-surface-2',
                )}
              >
                <Icon name="heart" solid={liked} size={13} />
                <span className="tabular-nums">{formatCount(totalLikes)}</span>
              </button>

              <button
                type="button"
                onClick={toggleSave}
                className={cn(
                  'inline-flex h-8 shrink-0 items-center gap-1 rounded-full border px-2.5 text-[11.5px] font-semibold transition-all sm:h-9 sm:gap-1.5 sm:px-3.5 sm:text-xs',
                  saved
                    ? 'border-accent/40 bg-accent/15 text-accent'
                    : 'border-line bg-surface-1 text-fg hover:bg-surface-2',
                )}
              >
                <Icon name="save" solid={saved} size={13} />
                {saved ? 'Saved' : 'Save'}
              </button>

              {!isOwner && (
                <button
                  type="button"
                  onClick={() => setGiftOpen(true)}
                  className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-line bg-surface-1 px-2.5 text-[11.5px] font-semibold text-fg transition-all hover:bg-surface-2 sm:h-9 sm:gap-1.5 sm:px-3.5 sm:text-xs"
                >
                  <Icon name="gift" size={13} />
                  Gift
                </button>
              )}

              <button
                type="button"
                onClick={() => setShareVideo(video.id)}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-line bg-surface-1 px-2.5 text-[11.5px] font-semibold text-fg transition-all hover:bg-surface-2 sm:h-9 sm:gap-1.5 sm:px-3.5 sm:text-xs"
              >
                <Icon name="share" size={13} />
                Share
              </button>

              {isOwner && (
                <>
                  <Button
                    size="sm"
                    variant="primary"
                    leftIcon="edit"
                    className="h-8 shrink-0 rounded-full px-3 text-xs sm:h-9"
                    onClick={() => setEditOpen(true)}
                  >
                    Edit
                  </Button>
                  <Link href={`/studio?video=${encodeURIComponent(video.id)}`}>
                    <Button size="sm" variant="secondary" leftIcon="analytics" className="h-8 shrink-0 rounded-full px-3 text-xs sm:h-9">
                      Analytics
                    </Button>
                  </Link>
                </>
              )}
            </div>
          </div>

          {/* Clean Streamlined Description + Red "Read more" Toggle directly underneath (No Star Rating, No Chapters) */}
          <div className="mt-3 space-y-2 border-b border-line/70 pb-4">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-muted">
              <span className="tabular-nums text-fg">{formatCount(video.viewCount)} views</span>
              <span>·</span>
              <span>{timeAgo(video.publishedAt)}</span>
              {availableQualities.length > 0 && (
                <>
                  <span>·</span>
                  <span className="text-[11px] font-bold uppercase text-accent">
                    HD {availableQualities[0]}
                  </span>
                </>
              )}
            </div>

            {video.description && (
              <div className="text-sm leading-relaxed text-fg/90 whitespace-pre-line">
                <span>
                  {descExpanded ? video.description : (video.description || '').slice(0, 220)}
                </span>
                {isLongDescription && (
                  <button
                    type="button"
                    onClick={() => setDescExpanded((prev) => !prev)}
                    className="ml-1.5 text-sm font-bold text-primary hover:underline"
                  >
                    {descExpanded ? 'Show less' : 'Read more'}
                  </button>
                )}
              </div>
            )}

            {/* Tracked Clickable Links Detected in Video Description */}
            {(() => {
              const foundUrls = Array.from(
                new Set((video.description || '').match(/https?:\/\/[^\s)<>"']+/gi) || []),
              );
              if (foundUrls.length === 0) return null;
              return (
                <div className="flex flex-wrap gap-2 pt-1">
                  {foundUrls.map((u) => (
                    <a
                      key={u}
                      href={u}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        fetch(`${API_BASE}/analytics/link-click`, {
                          method: 'POST',
                          credentials: 'include',
                          keepalive: true,
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            targetType: 'VIDEO',
                            targetId: video.id,
                            creatorId: video.authorId,
                            url: u,
                            label: u,
                            surface: 'watch_page',
                          }),
                        }).catch(() => {});
                      }}
                      className="inline-flex items-center gap-1 text-xs font-bold text-primary underline hover:text-accent"
                    >
                      <Icon name="link" size={12} />
                      {u}
                    </a>
                  ))}
                </div>
              );
            })()}

            {video.hashtags && video.hashtags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {video.hashtags.slice(0, 10).map((tag) => (
                  <Link
                    key={tag}
                    href={`/explore?category=${encodeURIComponent(tag)}`}
                    className="text-xs font-semibold text-accent hover:underline"
                  >
                    #{tag}
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* Comments Section */}
          <section className="mt-6 rounded-2xl border border-line bg-surface-1 p-4 sm:p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-fg">
                {formatCount(Math.max(video.commentCount, treeState.length))} Comments
              </h2>
              <span className="text-xs text-muted">Threaded replies supported</span>
            </div>
            <Composer
              value={draft}
              onChange={setDraft}
              onSubmit={handlePostComment}
              placeholder="Share your thoughts on this video..."
            />
            <div className="mt-4">
              <CommentThread
                comments={treeState}
                onLike={handleLikeComment}
                onReply={handleReplyComment}
              />
            </div>
          </section>
        </div>

        {/* Sleek Horizontal 16:9 Up Next Sidebar */}
        <aside className={cn('space-y-4', theaterMode && 'lg:grid lg:grid-cols-3 lg:gap-4 lg:space-y-0')}>
          {!theaterMode && <SponsoredBannerCard slot={99} compact />}
          <div className={cn(theaterMode && 'lg:col-span-3', 'rounded-2xl border border-line bg-surface-1 p-4')}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-fg">Up Next</h2>
              <button
                type="button"
                onClick={() => setAutoplayNext((p) => !p)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors',
                  autoplayNext ? 'bg-primary/15 text-primary' : 'bg-surface-2 text-muted',
                )}
              >
                <span className={cn('h-2 w-2 rounded-full', autoplayNext ? 'bg-primary' : 'bg-muted')} />
                Autoplay {autoplayNext ? 'On' : 'Off'}
              </button>
            </div>

            <div className="mt-3 flex gap-1.5">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'long', label: 'Movies & Long' },
                  { id: 'creator', label: 'From Creator' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setUpNextFilter(tab.id)}
                  className={cn(
                    'rounded-full px-3 py-1 text-xs font-semibold transition-colors',
                    upNextFilter === tab.id
                      ? 'bg-fg text-bg'
                      : 'bg-surface-2 text-muted hover:text-fg',
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div
              className={cn(
                'mt-4',
                theaterMode ? 'grid gap-3 sm:grid-cols-2 lg:grid-cols-3' : 'space-y-3',
              )}
            >
              {filteredRelated.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted">
                  No other videos in this filter yet.
                </p>
              ) : (
                filteredRelated.slice(0, 12).map((item) => {
                  const href = `/watch/${item.id}`;
                  const itemAuthor = item.author || getUserById(item.authorId);
                  return (
                    <Link
                      key={item.id}
                      href={href}
                      className="group flex gap-3 rounded-xl p-1.5 transition-colors hover:bg-surface-2"
                    >
                      <div className="relative aspect-video w-36 shrink-0 overflow-hidden rounded-lg bg-surface-2 sm:w-40">
                        <img
                          src={item.thumbUrl || '/images/og-image.jpg'}
                          alt={item.title}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                        {item.durationMs > 0 && (
                          <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white">
                            {formatDuration(item.durationMs)}
                          </span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1 py-0.5">
                        <p className="line-clamp-2 text-xs font-bold leading-snug text-fg group-hover:text-primary transition-colors">
                          {item.title}
                        </p>
                        <p className="mt-1 truncate text-[11px] font-medium text-muted">
                          {itemAuthor?.displayName || itemAuthor?.username || 'Xhare Creator'}
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted tabular-nums">
                          {formatCount(item.viewCount)} views · {timeAgo(item.publishedAt)}
                        </p>
                      </div>
                    </Link>
                  );
                })
              )}
            </div>
          </div>
        </aside>
      </div>

      {author && (
        <GiftModal
          open={giftOpen}
          onClose={() => setGiftOpen(false)}
          defaultCreatorId={author.id}
          defaultCreatorUsername={author.username}
          defaultCreatorDisplayName={author.displayName}
          videoId={video.id}
        />
      )}

      {isOwner && (
        <EditVideoModal
          open={editOpen}
          onClose={() => setEditOpen(false)}
          video={{
            id: video.id,
            title: video.title,
            caption: video.caption,
            hashtags: video.hashtags,
            durationMs: video.durationMs,
            thumbUrl: video.thumbUrl,
            videoUrl: video.videoUrl,
            visibility: video.visibility || 'PUBLIC',
            status: video.status || 'PUBLISHED',
            scheduledAt: video.scheduledAt ?? null,
            soundId: video.soundId ?? null,
            allowComments: true,
            allowDuet: true,
            allowStitch: true,
            allowDownload: video.allowDownload !== false,
            isPinned: video.isPinned,
            seoTitle: video.seoTitle,
            seoDescription: video.seoDescription,
            seoKeywords: video.seoKeywords,
          }}
          onSaved={() => {
            void queryClient.invalidateQueries({ queryKey: ['video', video.id] });
            void queryClient.invalidateQueries({ queryKey: ['feed'] });
            void refetch();
          }}
        />
      )}
    </PageShell>
  );
}
