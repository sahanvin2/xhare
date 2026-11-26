'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Avatar, Icon, useToast } from '@xhare/ui';
import { EmbeddedPostVideoPlayer } from '@/components/EmbeddedPostVideoPlayer';
import { ContentOverflowMenu } from '@/components/discovery/ContentOverflowMenu';
import { PostCommentsDrawer } from '@/components/discovery/PostCommentsDrawer';
import { PostEditorModal } from '@/components/discovery/PostEditorModal';
import { RichArticleContent, stripFormattingForExcerpt } from '@/components/discovery/RichArticleContent';
import { getApiBase } from '@/lib/api-base';
import { trackDiscoveryEvent } from '@/lib/discovery-tracker';
import { shouldShowSeparateCover } from '@/lib/post-media-utils';
import type { UnifiedLiveStreamItem, XharePostItem } from '@/lib/post-types';
import { useAuth, useEngagement, useUI } from '@/lib/store';
import { cn, formatCount, timeAgo } from '@/lib/utils';

export function MixedLiveFeedCard({
  live,
  reasonText,
}: {
  live: UnifiedLiveStreamItem;
  reasonText?: string;
}) {
  const isLive = live.status === 'LIVE';
  const cover = live.thumbUrl || '/images/og-image.jpg';
  return (
    <article className="w-full border-b border-line/80 py-6 first:pt-2">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <Link href={`/@${live.author.username}`} className="flex min-w-0 items-center gap-2.5">
          <Avatar src={live.author.avatarUrl} name={live.author.displayName} live={isLive} size="sm" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-sm font-bold text-fg hover:text-primary">{live.author.displayName}</span>
              {live.author.verified && <Icon name="verified" size={13} className="shrink-0 text-accent" />}
            </div>
            <p className="text-xs text-muted">
              @{live.author.username}
              {reasonText ? ` · ${reasonText}` : ''}
            </p>
          </div>
        </Link>

        <span
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase',
            isLive ? 'bg-red-500 text-white' : 'bg-surface-2 text-accent',
          )}
        >
          {isLive && <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />}
          {isLive ? 'LIVE NOW' : 'Scheduled LIVE'}
        </span>
      </div>

      <Link
        href={`/live/${live.id}`}
        className="group grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_300px] md:items-center"
      >
        <div className="min-w-0 space-y-2">
          <h2 className="text-xl font-extrabold leading-snug tracking-tight text-fg transition-colors group-hover:text-primary sm:text-[22px]">
            {live.title}
          </h2>
          {live.description && (
            <p className="line-clamp-3 text-sm leading-relaxed text-fg/80">{live.description}</p>
          )}
          <div className="flex items-center gap-3 text-xs font-semibold text-muted">
            {isLive ? (
              <span className="text-primary font-bold">{formatCount(live.viewerCount)} watching now</span>
            ) : live.scheduledFor ? (
              <span>Scheduled {new Date(live.scheduledFor).toLocaleString()}</span>
            ) : null}
            {live.category?.name && <span>· {live.category.name}</span>}
          </div>
          <span className="inline-flex items-center gap-1.5 text-sm font-bold text-primary">
            {isLive ? 'Join LIVE stream' : 'View scheduled stream'}
          </span>
        </div>

        <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-line bg-black">
          <img
            src={cover}
            alt={live.title}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/25" />
          <div className="absolute bottom-2.5 left-2.5 flex items-center gap-2 rounded-full bg-black/75 px-2.5 py-0.5 text-[11px] font-bold text-white backdrop-blur-sm">
            <Icon name="live" size={12} className="text-red-400" />
            <span>{isLive ? `${formatCount(live.viewerCount)} live` : 'Upcoming'}</span>
          </div>
        </div>
      </Link>
    </article>
  );
}

interface MixedArticleCardProps {
  post: XharePostItem;
  reasonText?: string;
  surface?: string;
  fromParam?: string;
  feedPosition?: number;
  requestId?: string;
  onHidden?: () => void;
  onUpdated?: (updated: XharePostItem) => void;
}

/**
 * Clean, borderless editorial feed item for Articles, Posts, and Public Community Discussions:
 * - No boxed card borders ("sectioning"): separated from the next post solely by a crisp bottom underline.
 * - Content is primary and generous (~72% width) while attached image/video preview stays compact.
 * - Inline red text `Read more` (not a pill button).
 * - Horizontal `Like · Comment · Save · Share` bar at the bottom of the post; clicking Comment opens
 *   the right-side slide-over Comments Drawer.
 */
export function MixedArticleFeedCard({
  post: initialPost,
  reasonText,
  surface = 'for_you',
  fromParam = 'feed-articles',
  feedPosition,
  requestId,
  onHidden,
  onUpdated,
}: MixedArticleCardProps) {
  const toast = useToast();
  const me = useAuth((s) => s.me);
  const isLoggedIn = useAuth((s) => s.isLoggedIn);
  const accessToken = useAuth((s) => s.accessToken);
  const ensureAccessToken = useAuth((s) => s.ensureAccessToken);
  const openShareSheet = useUI((s) => s.openShareSheet);

  const [post, setPost] = useState<XharePostItem>(initialPost);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  useEffect(() => {
    setPost(initialPost);
  }, [initialPost]);

  const synced = useEngagement((s) => s.posts[post.id]);
  const togglePostLike = useEngagement((s) => s.togglePostLike);
  const togglePostSave = useEngagement((s) => s.togglePostSave);
  const hydratePost = useEngagement((s) => s.hydratePost);
  const followingMap = useEngagement((s) => s.following);
  const setFollowState = useEngagement((s) => s.setFollowState);

  const cardRef = useRef<HTMLElement>(null);
  const impressedRef = useRef(false);

  useEffect(() => {
    const el = cardRef.current;
    if (!el || impressedRef.current) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !impressedRef.current) {
          timer = setTimeout(() => {
            if (!impressedRef.current) {
              impressedRef.current = true;
              trackDiscoveryEvent({
                eventType: 'ARTICLE_IMPRESSION',
                contentKey: `post:${post.id}`,
                contentType: post.kind,
                sourceId: post.id,
                creatorId: post.authorId,
                communityId: post.communityId || undefined,
                surface,
                requestId,
                feedPosition,
              });
            }
          }, 800);
        } else if (timer) {
          clearTimeout(timer);
          timer = null;
        }
      },
      { threshold: 0.5 },
    );
    obs.observe(el);
    return () => {
      obs.disconnect();
      if (timer) clearTimeout(timer);
    };
  }, [post.id, post.kind, post.authorId, post.communityId, surface, requestId, feedPosition]);

  const liked = synced?.liked ?? Boolean(post.liked);
  const saved = synced?.saved ?? Boolean(post.saved);
  const likeCount = synced?.likeCount ?? post.likeCount;
  const saveCount = synced?.saveCount ?? post.saveCount;
  const commentCount = synced?.commentCount ?? post.commentCount;
  const isFollowing = Boolean(followingMap[post.authorId]);
  const isAuthor = Boolean(me && (me.id === post.authorId || me.role === 'SUPER_ADMIN' || me.role === 'ADMIN'));

  const authorAvatar =
    post.author.avatarUrl ||
    (me && (post.authorId === me.id || post.author.username?.toLowerCase() === me.username?.toLowerCase())
      ? me.avatarUrl
      : undefined);

  const detailHref = `/posts/${encodeURIComponent(post.id)}?from=${encodeURIComponent(fromParam)}`;

  const handleLike = async () => {
    if (!isLoggedIn || !me) {
      toast.info('Log in to like posts.');
      return;
    }
    const prev = { liked, likeCount };
    const { nextLiked } = togglePostLike(post.id, prev);
    try {
      const token = accessToken || (await ensureAccessToken());
      const res = await fetch(`${getApiBase()}/posts/${encodeURIComponent(post.id)}/like`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ userId: me.id }),
      });
      if (!res.ok) throw new Error();
      if (nextLiked) {
        trackDiscoveryEvent({
          eventType: 'ARTICLE_LIKED',
          contentKey: `post:${post.id}`,
          sourceId: post.id,
          creatorId: post.authorId,
          surface,
        });
      }
    } catch {
      hydratePost(post.id, prev);
    }
  };

  const handleSave = async () => {
    if (!isLoggedIn || !me) {
      toast.info('Log in to save posts.');
      return;
    }
    const prev = { saved, saveCount };
    const { nextSaved } = togglePostSave(post.id, prev);
    try {
      const token = accessToken || (await ensureAccessToken());
      const res = await fetch(`${getApiBase()}/posts/${encodeURIComponent(post.id)}/save`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ userId: me.id }),
      });
      if (!res.ok) throw new Error();
      if (nextSaved) {
        trackDiscoveryEvent({
          eventType: 'ARTICLE_SAVED',
          contentKey: `post:${post.id}`,
          sourceId: post.id,
          creatorId: post.authorId,
          surface,
        });
        toast.success('Saved to your library');
      }
    } catch {
      hydratePost(post.id, prev);
    }
  };

  const handleFollow = async () => {
    if (!isLoggedIn || !me) {
      toast.info('Log in to follow creators.');
      return;
    }
    const next = !isFollowing;
    setFollowState(post.authorId, next);
    const token = accessToken || (await ensureAccessToken());
    await fetch(`${getApiBase()}/follows/${encodeURIComponent(post.authorId)}`, {
      method: next ? 'POST' : 'DELETE',
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    }).catch(() => setFollowState(post.authorId, !next));
  };

  const handleShare = () => {
    openShareSheet({
      id: post.id,
      title: post.title,
      url: `${window.location.origin}/posts/${post.id}`,
      kind: 'post',
    });
    fetch(`${getApiBase()}/posts/${encodeURIComponent(post.id)}/share`, { method: 'POST' }).catch(() => {});
    trackDiscoveryEvent({
      eventType: 'ARTICLE_SHARED',
      contentKey: `post:${post.id}`,
      sourceId: post.id,
      creatorId: post.authorId,
      surface,
    });
  };

  const handleArchiveToggle = async (nextArchived: boolean) => {
    const token = accessToken || (await ensureAccessToken());
    const res = await fetch(
      `${getApiBase()}/posts/${encodeURIComponent(post.id)}/${nextArchived ? 'archive' : 'restore'}`,
      {
        method: 'POST',
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      },
    );
    if (res.ok) {
      toast.success(nextArchived ? 'Post archived' : 'Post restored');
      if (nextArchived) onHidden?.();
    }
  };

  const handleDelete = async () => {
    const token = accessToken || (await ensureAccessToken());
    const res = await fetch(`${getApiBase()}/posts/${encodeURIComponent(post.id)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    if (res.ok) {
      toast.success('Post deleted');
      onHidden?.();
    }
  };

  const hasVideo = Boolean(post.videoUrl || post.videoId);
  const showSeparateCover = shouldShowSeparateCover(post);
  const hasCompactMedia = hasVideo || showSeparateCover;
  const plainBodyLen = stripFormattingForExcerpt(post.body || '', 1000).length;

  return (
    <>
      <article ref={cardRef} className="w-full border-b border-line/80 py-7 first:pt-2">
        {/* Creator & Context Header Row — Three-dot menu anchored right aligned to creator name */}
        <div className="mb-3 flex flex-nowrap items-start justify-between gap-2.5">
          <div className="flex min-w-0 flex-1 items-start gap-2.5">
            <Link href={`/@${post.author.username}`} className="flex min-w-0 flex-1 items-center gap-2.5">
              <Avatar src={authorAvatar} name={post.author.displayName} size="sm" className="shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="truncate text-sm font-bold text-fg hover:text-primary">
                    {post.author.displayName}
                  </span>
                  {post.author.verified && <Icon name="verified" size={13} className="shrink-0 text-accent" />}
                  {me?.id !== post.authorId && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        void handleFollow();
                      }}
                      className="ml-1 shrink-0 text-xs font-bold text-primary hover:underline"
                    >
                      · {isFollowing ? 'Following' : 'Follow'}
                    </button>
                  )}
                </div>
                <p className="truncate text-xs text-muted">
                  @{post.author.username} · {timeAgo(post.createdAt)}
                  {reasonText ? ` · ${reasonText}` : ''}
                </p>
              </div>
            </Link>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {post.communityName ? (
              <Link
                href={`/communities?group=${encodeURIComponent(post.communitySlug || post.communityName)}`}
                className="hidden sm:inline-flex items-center gap-1 rounded-full bg-accent/10 px-2.5 py-0.5 text-[11px] font-bold text-accent"
              >
                r/{post.communitySlug || post.communityName}
              </Link>
            ) : (
              <span className="hidden sm:inline-block rounded-full bg-surface-2 px-2.5 py-0.5 text-[11px] font-bold text-muted">
                {post.category}
              </span>
            )}
            <ContentOverflowMenu
              contentKey={`post:${post.id}`}
              sourceId={post.id}
              creatorId={post.authorId}
              creatorUsername={post.author.username}
              topicSlug={post.topicSlugs?.[0] || post.category}
              shareUrl={`/posts/${post.id}`}
              isAuthorOrAdmin={isAuthor}
              isArchived={Boolean(post.isArchived)}
              commentsDisabled={Boolean(post.commentsDisabled)}
              onEdit={isAuthor ? () => setEditOpen(true) : undefined}
              onArchiveToggle={isAuthor ? handleArchiveToggle : undefined}
              onDelete={isAuthor ? handleDelete : undefined}
              onHidden={onHidden}
            />
          </div>
        </div>
        {post.communityName ? (
          <Link
            href={`/communities?group=${encodeURIComponent(post.communitySlug || post.communityName)}`}
            className="mb-2 inline-flex sm:hidden items-center gap-1 rounded-full bg-accent/10 px-2.5 py-0.5 text-[11px] font-bold text-accent"
          >
            r/{post.communitySlug || post.communityName}
          </Link>
        ) : null}

        {/* Content-First Layout: Big Readable Content Left (~72%) + Compact Media Preview Right */}
        <div
          className={cn(
            'gap-6',
            hasCompactMedia
              ? 'grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_270px] lg:grid-cols-[minmax(0,1fr)_300px] md:items-start'
              : 'block',
          )}
        >
          {/* Large Primary Post Content Section */}
          <div className="min-w-0 space-y-2.5">
            <Link href={detailHref} className="group block">
              <h2 className="text-xl font-extrabold leading-snug tracking-tight text-fg transition-colors group-hover:text-primary sm:text-[23px]">
                {post.title}
              </h2>
            </Link>

            {post.subtitle && (
              <p className="text-[15px] font-medium leading-relaxed text-fg/85">{post.subtitle}</p>
            )}

            {post.body && (
              <div className="max-h-[220px] overflow-hidden text-[15px] leading-[1.75] text-fg/88">
                <RichArticleContent
                  body={post.body}
                  targetType="POST"
                  targetId={post.id}
                  creatorId={post.authorId}
                  surface={surface}
                  className="space-y-2.5 text-[15px] leading-[1.75]"
                />
              </div>
            )}

            <div>
              <Link
                href={detailHref}
                className="inline-block text-sm font-bold text-primary hover:underline"
              >
                {plainBodyLen > 180 ? 'Read more' : 'Read more'}
              </Link>
            </div>

            {post.attachments && post.attachments.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {post.attachments.slice(0, 3).map((att) => (
                  <span
                    key={att.id}
                    className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-1 px-2.5 py-1 text-xs font-semibold text-accent"
                  >
                    <Icon name="download" size={12} />
                    {att.label}
                    {att.fileSize ? ` (${att.fileSize})` : ''}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Compact Media Section (Smaller so Content Remains Most Important!) */}
          {hasCompactMedia && (
            <div className="min-w-0">
              {hasVideo && post.videoUrl ? (
                <EmbeddedPostVideoPlayer
                  videoId={post.videoId}
                  videoUrl={post.videoUrl}
                  posterUrl={post.videoPosterUrl || post.coverUrl}
                  title={post.videoTitle || post.title}
                  className="my-0"
                />
              ) : showSeparateCover && post.coverUrl ? (
                <Link
                  href={detailHref}
                  className="block overflow-hidden rounded-2xl border border-line bg-black"
                >
                  <img
                    src={post.coverUrl}
                    alt={post.title}
                    loading="eager"
                    className="aspect-[16/10] w-full object-cover transition-transform duration-300 hover:scale-[1.02]"
                  />
                </Link>
              ) : null}
            </div>
          )}
        </div>

        {/* Bottom Horizontal Engagement Row (Like · Comment · Save · Share) */}
        <div className="mt-4 flex flex-wrap items-center gap-5 pt-1 text-xs font-semibold text-muted">
          <button
            type="button"
            onClick={() => void handleLike()}
            aria-pressed={liked}
            className={cn(
              'inline-flex items-center gap-1.5 py-1 transition-colors hover:text-primary',
              liked && 'text-primary',
            )}
          >
            <Icon name={liked ? 'liked' : 'like'} size={16} />
            <span className="tabular-nums">{formatCount(likeCount)}</span>
          </button>

          <button
            type="button"
            onClick={() => setCommentsOpen(true)}
            aria-label="Open comments"
            className="inline-flex items-center gap-1.5 py-1 transition-colors hover:text-accent"
          >
            <Icon name="comment" size={16} />
            <span className="tabular-nums">{formatCount(commentCount)}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleSave()}
            aria-pressed={saved}
            aria-label="Save post"
            className={cn(
              'inline-flex items-center gap-1.5 py-1 transition-colors hover:text-accent',
              saved && 'text-accent',
            )}
          >
            <Icon name={saved ? 'saved' : 'save'} size={16} />
            <span className="tabular-nums">{formatCount(saveCount)}</span>
          </button>

          <button
            type="button"
            onClick={handleShare}
            aria-label="Share post"
            className="inline-flex items-center gap-1.5 py-1 transition-colors hover:text-fg"
          >
            <Icon name="share" size={16} />
            <span>Share</span>
          </button>
        </div>
      </article>

      {/* Right-Side Slide-Over Comments Drawer (Closed by Default, Opens on Comment Click) */}
      <PostCommentsDrawer
        open={commentsOpen}
        onClose={() => setCommentsOpen(false)}
        postId={post.id}
        postTitle={post.title}
        postAuthorId={post.authorId}
        commentCount={commentCount}
        commentsDisabled={Boolean(post.commentsDisabled)}
        isAuthor={isAuthor}
        onEditPost={isAuthor ? () => setEditOpen(true) : undefined}
        onCountChange={(delta) => {
          const next = Math.max(0, commentCount + delta);
          hydratePost(post.id, { commentCount: next });
        }}
      />

      {isAuthor && (
        <PostEditorModal
          open={editOpen}
          onClose={() => setEditOpen(false)}
          post={post}
          onSaved={(updated) => {
            setPost((prev) => ({ ...prev, ...updated }));
            onUpdated?.(updated);
          }}
        />
      )}
    </>
  );
}
