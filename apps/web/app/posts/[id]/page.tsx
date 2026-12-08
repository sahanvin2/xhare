'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Avatar, Button, EmptyState, Icon, Skeleton, useToast } from '@xhare/ui';
import { ArticleSmartLinkCard } from '@/components/ArticleSmartLinkCard';
import { EmbeddedPostVideoPlayer } from '@/components/EmbeddedPostVideoPlayer';
import { PostAuthGate } from '@/components/PostAuthGate';
import { ContentOverflowMenu } from '@/components/discovery/ContentOverflowMenu';
import { PostCommentsDrawer } from '@/components/discovery/PostCommentsDrawer';
import { PostEditorModal } from '@/components/discovery/PostEditorModal';
import {
  RichArticleContent,
  stripFormattingForExcerpt,
  trackOutboundLinkClick,
} from '@/components/discovery/RichArticleContent';
import { getApiBase } from '@/lib/api-base';
import { flushDiscoveryEvents, trackDiscoveryEvent } from '@/lib/discovery-tracker';
import { resolvePostBackTarget, shouldShowSeparateCover } from '@/lib/post-media-utils';
import type { PostAttachmentItem, XharePostItem } from '@/lib/post-types';
import { useAuth, useEngagement, useUI } from '@/lib/store';
import { cn, formatCount, timeAgo } from '@/lib/utils';

/**
 * Professional Editorial Individual Article & Post Reader (`/posts/[id]`):
 * - Open, clean editorial reading surface with NO heavy outer box borders or wasted card margins.
 * - Video or Cover Image placed cleanly at the TOP of the page (deduplicated).
 * - Full industrial rich typography (multiple font families, H1-H3, bold, underline, inline images, Studio-tracked links).
 * - Horizontal `Like · Comment · Save · Share` bar at the BOTTOM of the post above a clean underline.
 * - Clicking `Comment` opens the right-side slide-over Comments Drawer (identical to all other pages).
 */
export default function PostReaderPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const postId = typeof params?.id === 'string' ? params.id : '';
  const fromParam = searchParams?.get('from');
  const [post, setPost] = useState<XharePostItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorState, setErrorState] = useState<{ code: number; message: string } | null>(null);

  const backTarget = fromParam
    ? resolvePostBackTarget(fromParam)
    : post?.communitySlug
      ? { href: '/communities', label: 'Back to Communities' }
      : { href: '/posts', label: 'Back to Posts' };

  const toast = useToast();
  const me = useAuth((s) => s.me);
  const isLoggedIn = useAuth((s) => s.isLoggedIn);
  const accessToken = useAuth((s) => s.accessToken);
  const ensureAccessToken = useAuth((s) => s.ensureAccessToken);
  const openShareSheet = useUI((s) => s.openShareSheet);

  const hydratePost = useEngagement((s) => s.hydratePost);
  const togglePostLike = useEngagement((s) => s.togglePostLike);
  const togglePostSave = useEngagement((s) => s.togglePostSave);
  const syncedPost = useEngagement((s) => (postId ? s.posts[postId] : undefined));
  const followingMap = useEngagement((s) => s.following);
  const setFollowState = useEngagement((s) => s.setFollowState);

  const [commentsOpen, setCommentsOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  const activeSecondsRef = useRef(0);
  const maxScrollRef = useRef(0);
  const sentReadRef = useRef(false);

  const loadPost = useCallback(async () => {
    if (!postId) return;
    setLoading(true);
    setErrorState(null);
    try {
      const token = accessToken || (isLoggedIn ? await ensureAccessToken() : null);
      const qs = me?.id ? `?userId=${encodeURIComponent(me.id)}` : '';
      const res = await fetch(`${getApiBase()}/posts/${encodeURIComponent(postId)}${qs}`, {
        credentials: 'include',
        cache: 'no-store',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setErrorState({
          code: res.status,
          message: err?.error?.detail || err?.message || 'This post is unavailable.',
        });
        setPost(null);
        return;
      }
      const raw = await res.json();
      const data = raw?.data ?? raw;
      const loaded = data?.post as XharePostItem;
      if (loaded) {
        setPost(loaded);
        hydratePost(loaded.id, {
          liked: Boolean(loaded.liked),
          saved: Boolean(loaded.saved),
          likeCount: loaded.likeCount,
          saveCount: loaded.saveCount,
          commentCount: loaded.commentCount,
        });
        if (typeof loaded.isFollowingAuthor === 'boolean') {
          setFollowState(loaded.authorId, loaded.isFollowingAuthor);
        }
        fetch(`${getApiBase()}/posts/${encodeURIComponent(loaded.id)}/view`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        }).catch(() => {});
        trackDiscoveryEvent({
          eventType: 'ARTICLE_OPENED',
          contentKey: `post:${loaded.id}`,
          contentType: loaded.kind,
          sourceId: loaded.id,
          creatorId: loaded.authorId,
          surface: 'article_reader',
        });
      }
    } catch {
      setErrorState({ code: 500, message: 'Failed to load this article.' });
    } finally {
      setLoading(false);
    }
  }, [postId, accessToken, isLoggedIn, ensureAccessToken, me?.id, hydratePost, setFollowState]);

  useEffect(() => {
    void loadPost();
  }, [loadPost]);

  useEffect(() => {
    if (!post) return;
    activeSecondsRef.current = 0;
    maxScrollRef.current = 0;
    sentReadRef.current = false;

    const tick = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        activeSecondsRef.current += 1;
      }
    }, 1000);

    const onScroll = () => {
      const doc = document.documentElement;
      const maxScrollable = Math.max(1, doc.scrollHeight - window.innerHeight);
      const pct = Math.min(1, Math.max(0, window.scrollY / maxScrollable));
      if (pct > maxScrollRef.current) maxScrollRef.current = pct;
    };
    window.addEventListener('scroll', onScroll, { passive: true });

    const flushRead = () => {
      if (sentReadRef.current || activeSecondsRef.current < 4) return;
      sentReadRef.current = true;
      trackDiscoveryEvent({
        eventType: 'MEANINGFUL_ARTICLE_READ',
        contentKey: `post:${post.id}`,
        contentType: post.kind,
        sourceId: post.id,
        creatorId: post.authorId,
        surface: 'article_reader',
        durationMs: activeSecondsRef.current * 1000,
        progress: Math.round(maxScrollRef.current * 100) / 100,
      });
      void flushDiscoveryEvents();
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushRead();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(tick);
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', onVisibility);
      flushRead();
    };
  }, [post]);

  const liked = syncedPost?.liked ?? Boolean(post?.liked);
  const saved = syncedPost?.saved ?? Boolean(post?.saved);
  const likeCount = syncedPost?.likeCount ?? post?.likeCount ?? 0;
  const saveCount = syncedPost?.saveCount ?? post?.saveCount ?? 0;
  const commentCount = syncedPost?.commentCount ?? post?.commentCount ?? 0;
  const isFollowing = post ? Boolean(followingMap[post.authorId] ?? post.isFollowingAuthor) : false;

  const isAuthor = Boolean(
    post &&
      me &&
      (me.id === post.authorId ||
        (me.username && post.author.username && post.author.username.toLowerCase() === me.username.toLowerCase())),
  );

  const isAuthorOrAdmin = Boolean(
    post &&
      me &&
      (me.id === post.authorId ||
        (me.username && post.author.username && post.author.username.toLowerCase() === me.username.toLowerCase()) ||
        me.role === 'SUPER_ADMIN' ||
        me.role === 'ADMIN' ||
        me.role === 'SENIOR_MODERATOR'),
  );

  const authorAvatar = post
    ? post.author.avatarUrl ||
      (me && (post.authorId === me.id || post.author.username?.toLowerCase() === me.username?.toLowerCase())
        ? me.avatarUrl
        : undefined)
    : undefined;

  const handleBack = () => {
    router.push(backTarget.href);
  };

  const handleToggleLike = async () => {
    if (!post) return;
    if (!isLoggedIn || !me) {
      toast.info('Log in to like this post.');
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
      if (!res.ok) throw new Error('Like failed');
      if (nextLiked) {
        trackDiscoveryEvent({
          eventType: 'ARTICLE_LIKED',
          contentKey: `post:${post.id}`,
          sourceId: post.id,
          creatorId: post.authorId,
          surface: 'article_reader',
        });
      }
    } catch {
      hydratePost(post.id, prev);
    }
  };

  const handleToggleSave = async () => {
    if (!post) return;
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
      if (!res.ok) throw new Error('Save failed');
      if (nextSaved) {
        trackDiscoveryEvent({
          eventType: 'ARTICLE_SAVED',
          contentKey: `post:${post.id}`,
          sourceId: post.id,
          creatorId: post.authorId,
          surface: 'article_reader',
        });
        toast.success('Saved to your library');
      } else {
        toast.info('Removed from saved');
      }
    } catch {
      hydratePost(post.id, prev);
    }
  };

  const handleToggleFollow = async () => {
    if (!post) return;
    if (!isLoggedIn || !me) {
      toast.info('Log in to follow creators.');
      return;
    }
    const next = !isFollowing;
    setFollowState(post.authorId, next);
    try {
      const token = accessToken || (await ensureAccessToken());
      const res = await fetch(`${getApiBase()}/follows/${encodeURIComponent(post.authorId)}`, {
        method: next ? 'POST' : 'DELETE',
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) throw new Error('Follow failed');
      toast.success(next ? `Following @${post.author.username}` : `Unfollowed @${post.author.username}`);
    } catch {
      setFollowState(post.authorId, !next);
    }
  };

  const handleShare = () => {
    if (!post) return;
    const shareUrl = `${window.location.origin}/posts/${post.id}`;
    openShareSheet({
      id: post.id,
      title: post.title,
      url: shareUrl,
      kind: 'post',
    });
    fetch(`${getApiBase()}/posts/${encodeURIComponent(post.id)}/share`, { method: 'POST' }).catch(() => {});
  };

  const handleDownloadResource = async (att: PostAttachmentItem) => {
    if (!post) return;
    trackOutboundLinkClick({
      url: att.url,
      label: att.label,
      targetType: 'POST',
      targetId: post.id,
      creatorId: post.authorId,
      surface: 'article_reader',
    });
    const token = accessToken || (isLoggedIn ? await ensureAccessToken() : null);
    window.open(att.url, '_blank', 'noopener,noreferrer');
    fetch(`${getApiBase()}/posts/${encodeURIComponent(post.id)}/attachments/${encodeURIComponent(att.id)}/download`, {
      method: 'POST',
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    }).catch(() => {});
  };

  const handleArchiveToggle = async (nextArchived: boolean) => {
    if (!post || !me) return;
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
      setPost((p) => (p ? { ...p, isArchived: nextArchived } : p));
      toast.success(nextArchived ? 'Post archived' : 'Post restored');
    }
  };

  const handleCommentsToggle = async (nextDisabled: boolean) => {
    if (!post || !me) return;
    const token = accessToken || (await ensureAccessToken());
    const res = await fetch(`${getApiBase()}/posts/${encodeURIComponent(post.id)}/comments-toggle`, {
      method: 'PATCH',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ disabled: nextDisabled }),
    });
    if (res.ok) {
      setPost((p) => (p ? { ...p, commentsDisabled: nextDisabled } : p));
      toast.success(nextDisabled ? 'Comments disabled' : 'Comments enabled');
    }
  };

  const handleDeletePost = async () => {
    if (!post || !me) return;
    const token = accessToken || (await ensureAccessToken());
    const res = await fetch(`${getApiBase()}/posts/${encodeURIComponent(post.id)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    if (res.ok) {
      toast.success('Post deleted');
      router.push(backTarget.href);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 pt-6 md:px-8 md:pt-14 pb-20 space-y-5">
        <Skeleton className="h-8 w-36 rounded-full" />
        <Skeleton className="aspect-video w-full rounded-2xl" />
        <Skeleton className="h-10 w-3/4" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (errorState || !post) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 pt-12 pb-20">
        <EmptyState
          icon={errorState?.code === 403 ? 'lock' : 'posts'}
          title={errorState?.code === 403 ? 'Private community content' : 'Post unavailable'}
          description={errorState?.message || 'This post may have been archived, removed, or restricted.'}
          action={
            <Button variant="primary" onClick={handleBack} className="rounded-full">
              {backTarget.label}
            </Button>
          }
        />
      </div>
    );
  }

  const hasVideo = Boolean(post.videoUrl || post.videoId);
  const showSeparateCover = shouldShowSeparateCover(post);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-4 pb-24 md:px-8 md:pt-[84px]">
      {/* Minimal Return Link */}
      <div className="mb-5 flex items-center gap-2 text-xs text-muted">
        <button
          type="button"
          onClick={handleBack}
          className="inline-flex items-center gap-1.5 font-bold text-fg transition-colors hover:text-primary"
        >
          <Icon name="back" size={14} />
          {backTarget.label}
        </button>
        <span className="text-muted/50">/</span>
        <span>{post.category}</span>
        {post.communitySlug && (
          <>
            <span className="text-muted/50">/</span>
            <Link
              href={`/communities?group=${encodeURIComponent(post.communitySlug)}`}
              className="font-semibold text-accent hover:underline"
            >
              r/{post.communitySlug}
            </Link>
          </>
        )}
      </div>

      {post.isArchived && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-300">
          <span className="font-semibold">
            Archived post — hidden from public feeds. Only you and administrators can view it.
          </span>
          <Button size="sm" variant="secondary" onClick={() => void handleArchiveToggle(false)}>
            Restore Post
          </Button>
        </div>
      )}

      {/* Hero Video Player or Cover Image (At Top of Post, matching Image 1 & 2) */}
      {hasVideo ? (
        <div className="mb-6 w-full overflow-hidden rounded-2xl border border-line bg-black">
          <EmbeddedPostVideoPlayer
            videoId={post.videoId}
            videoUrl={post.videoUrl}
            posterUrl={post.videoPosterUrl || post.coverUrl}
            title={post.videoTitle || post.title}
            availability={post.videoAvailability}
            className="my-0"
          />
        </div>
      ) : showSeparateCover && post.coverUrl ? (
        <div className="mb-6 w-full overflow-hidden rounded-2xl border border-line bg-black">
          <img
            src={post.coverUrl}
            alt={post.title}
            loading="eager"
            className="max-h-[420px] w-full object-cover"
          />
        </div>
      ) : null}

      {/* Open Editorial Article Canvas */}
      <article>
        {/* Clean Single-Row Author Strip (Three-dot menu always right-aligned with Edit inside) */}
        <div className="mb-5 flex flex-nowrap items-start justify-between gap-2.5 border-b border-line/60 pb-4">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <Link href={`/@${post.author.username}`} className="shrink-0">
              <Avatar src={authorAvatar} name={post.author.displayName} size="md" />
            </Link>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/@${post.author.username}`}
                  className="flex items-center gap-1 font-bold text-fg hover:text-primary transition-colors text-sm min-w-0"
                >
                  <span className="truncate">{post.author.displayName}</span>
                  {post.author.verified && <Icon name="verified" size={13} className="text-accent shrink-0" />}
                </Link>
                {post.communitySlug ? (
                  <Link
                    href={`/communities?group=${encodeURIComponent(post.communitySlug)}`}
                    className="inline-flex items-center rounded-full bg-accent/10 px-2 py-0.5 text-[10px] font-bold text-accent hover:bg-accent/20 transition-colors"
                  >
                    r/{post.communitySlug}
                  </Link>
                ) : (
                  <span className="inline-flex items-center rounded-full bg-surface-2 px-2 py-0.5 text-[10px] font-bold text-muted">
                    {post.category}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 text-xs text-muted mt-0.5">
                <span>@{post.author.username}</span>
                <span>·</span>
                <span>{timeAgo(post.createdAt)}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!isAuthor && (
              <Button
                size="sm"
                variant={isFollowing ? 'secondary' : 'primary'}
                onClick={() => void handleToggleFollow()}
                className="rounded-full text-xs font-semibold px-4 h-8"
              >
                {isFollowing ? 'Following' : 'Follow'}
              </Button>
            )}

            <ContentOverflowMenu
              contentKey={`post:${post.id}`}
              sourceId={post.id}
              creatorId={post.authorId}
              creatorUsername={post.author.username}
              topicSlug={post.topicSlugs?.[0] || post.category}
              shareUrl={`/posts/${post.id}`}
              isAuthorOrAdmin={isAuthorOrAdmin}
              isArchived={Boolean(post.isArchived)}
              commentsDisabled={Boolean(post.commentsDisabled)}
              onEdit={isAuthorOrAdmin ? () => setEditOpen(true) : undefined}
              onArchiveToggle={isAuthorOrAdmin ? handleArchiveToggle : undefined}
              onCommentsToggle={isAuthorOrAdmin ? handleCommentsToggle : undefined}
              onDelete={isAuthorOrAdmin ? handleDeletePost : undefined}
              onHidden={() => router.push(backTarget.href)}
            />
          </div>
        </div>

        {/* Topic Title & Subtitle (Now Placed UNDER Creator Name & Profile) */}
        <div className="mb-4 space-y-1.5">
          <h1 className="text-2xl font-extrabold leading-tight tracking-tight text-fg sm:text-3xl md:text-4xl">
            {post.title}
          </h1>
          {post.subtitle && (
            <p className="text-sm italic text-muted sm:text-base leading-relaxed">
              &ldquo;{post.subtitle}&rdquo;
            </p>
          )}
        </div>

        {post.requiresAuth && (
          <PostAuthGate postId={post.id} teaser={post.teaser} from={fromParam} className="my-5" />
        )}

        {/* Full Rich Formatted Article Body */}
        {!post.requiresAuth && post.body && (
          <div className="py-2">
            <RichArticleContent
              body={post.body}
              targetType="POST"
              targetId={post.id}
              creatorId={post.authorId}
              surface="article_reader"
              className="text-[17px] leading-[1.85]"
            />
          </div>
        )}

        {/* Attached Files & Download Vault */}
        {!post.requiresAuth && post.attachments && post.attachments.length > 0 && (
          <div className="mt-7 space-y-2.5 border-t border-line/70 pt-5">
            <p className="text-xs font-extrabold uppercase tracking-wider text-accent">
              Attached Resources &amp; Downloads ({post.attachments.length})
            </p>
            <div className="space-y-2">
              {post.attachments.map((att) => (
                <div
                  key={att.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface-1 px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase text-muted">
                      {att.provider || 'LINK'} {att.fileSize ? `· ${att.fileSize}` : ''} {att.fileType ? `· ${att.fileType}` : ''}
                    </p>
                    <p className="truncate text-sm font-bold text-fg">{att.label}</p>
                  </div>
                  <Button
                    size="sm"
                    variant="primary"
                    leftIcon="download"
                    onClick={() => void handleDownloadResource(att)}
                    className="rounded-full"
                  >
                    Open / Download
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Editorial SmartLink Sponsored Placement (visible to both anonymous teaser visitors and signed-in readers) */}
        <ArticleSmartLinkCard
          postId={post.id}
          previewCampaignId={searchParams?.get('adPreview') || undefined}
        />

        {/* Tags */}
        {post.tags && post.tags.length > 0 && (
          <div className="mt-6 flex flex-wrap gap-2">
            {post.tags.map((tag) => (
              <Link
                key={tag}
                href={`/posts?q=${encodeURIComponent(tag)}`}
                className="rounded-full bg-surface-2 px-3 py-1 text-xs font-semibold text-muted transition-colors hover:text-fg"
              >
                #{tag}
              </Link>
            ))}
          </div>
        )}

        {/* Bottom Engagement Bar (Like · Comment · Save · Share) */}
        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-line/60 py-3.5">
          <div className="flex items-center gap-5 sm:gap-6 text-sm font-bold text-muted">
            <button
              type="button"
              onClick={() => void handleToggleLike()}
              aria-pressed={liked}
              className={cn(
                'inline-flex items-center gap-2 py-1 transition-colors hover:text-primary',
                liked && 'text-primary',
              )}
            >
              <Icon name={liked ? 'liked' : 'like'} size={18} />
              <span className="tabular-nums">{formatCount(likeCount)}</span>
            </button>

            <button
              type="button"
              onClick={() => setCommentsOpen(true)}
              aria-label="Open comments"
              className="inline-flex items-center gap-2 py-1 transition-colors hover:text-accent"
            >
              <Icon name="comment" size={18} />
              <span className="tabular-nums">{formatCount(commentCount)} Comments</span>
            </button>

            <button
              type="button"
              onClick={() => void handleToggleSave()}
              aria-pressed={saved}
              className={cn(
                'inline-flex items-center gap-2 py-1 transition-colors hover:text-accent',
                saved && 'text-accent',
              )}
            >
              <Icon name={saved ? 'saved' : 'save'} size={18} />
              <span className="tabular-nums">{saved ? 'Saved' : 'Save'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleShare}
            className="inline-flex items-center gap-1.5 rounded-full border border-line/80 bg-surface-1/40 px-3.5 py-1.5 text-xs font-semibold text-fg/90 transition-all hover:border-fg/40 hover:bg-surface-2 active:scale-95"
          >
            <Icon name="share" size={14} />
            <span>Share</span>
          </button>
        </div>
      </article>

      {/* Right-Side Slide-Over Comments Drawer (Consistent Across Every Page!) */}
      <PostCommentsDrawer
        open={commentsOpen}
        onClose={() => setCommentsOpen(false)}
        postId={post.id}
        postTitle={post.title}
        postAuthorId={post.authorId}
        commentCount={commentCount}
        commentsDisabled={Boolean(post.commentsDisabled)}
        isAuthor={isAuthorOrAdmin}
        onEditPost={isAuthorOrAdmin ? () => setEditOpen(true) : undefined}
        onCountChange={(delta) => {
          const next = Math.max(0, commentCount + delta);
          hydratePost(post.id, { commentCount: next });
        }}
      />

      {/* Unified Industrial Rich Post Editor */}
      {isAuthorOrAdmin && (
        <PostEditorModal
          open={editOpen}
          onClose={() => setEditOpen(false)}
          post={post}
          onSaved={(updated) => {
            setPost((prev) => (prev ? { ...prev, ...updated } : updated));
          }}
        />
      )}
    </div>
  );
}
