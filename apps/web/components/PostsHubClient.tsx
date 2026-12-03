'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Avatar,
  Button,
  EmptyState,
  Icon,
  Skeleton,
  Tabs,
  useToast,
} from '@xhare/ui';
import { PageShell } from './PageShell';
import { MobileTopTabs } from './MobileTopTabs';
import { ContentOverflowMenu } from './discovery/ContentOverflowMenu';
import { PostCommentsDrawer } from './discovery/PostCommentsDrawer';
import { PostEditorModal } from './discovery/PostEditorModal';
import { stripFormattingForExcerpt } from './discovery/RichArticleContent';
import { TopicFilterBar } from './discovery/TopicFilterBar';
import { getApiBase } from '@/lib/api-base';
import { trackDiscoveryEvent } from '@/lib/discovery-tracker';
import { useAuth, useEngagement, useUI } from '@/lib/store';
import type { XharePostItem } from '@/lib/post-types';
import { cn, formatCount, timeAgo } from '@/lib/utils';

const PROVIDER_BADGE: Record<string, string> = {
  GDRIVE: 'bg-black/80 text-emerald-300 border-emerald-400/35',
  MEGA: 'bg-black/80 text-red-300 border-red-400/35',
  DROPBOX: 'bg-black/80 text-sky-300 border-sky-400/35',
  MEDIAFIRE: 'bg-black/80 text-blue-300 border-blue-400/35',
  GITHUB: 'bg-black/80 text-zinc-200 border-zinc-400/35',
  ONEDRIVE: 'bg-black/80 text-indigo-300 border-indigo-400/35',
  TELEGRAM: 'bg-black/80 text-cyan-300 border-cyan-400/35',
  DIRECT: 'bg-black/80 text-white border-white/25',
};

type FeedFilterTab =
  | 'foryou'
  | 'following'
  | 'trending'
  | 'articles'
  | 'video'
  | 'downloads'
  | 'saved'
  | 'mine';

export function PostsHubClient() {
  const router = useRouter();
  const meStore = useAuth((s) => s.me);
  const accessToken = useAuth((s) => s.accessToken);
  const ensureAccessToken = useAuth((s) => s.ensureAccessToken);
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  const me = mounted ? meStore : null;

  const openShareSheet = useUI((s) => s.openShareSheet);
  const toast = useToast();

  const syncedPosts = useEngagement((s) => s.posts);
  const hydratePost = useEngagement((s) => s.hydratePost);
  const togglePostLikeStore = useEngagement((s) => s.togglePostLike);
  const togglePostSaveStore = useEngagement((s) => s.togglePostSave);
  const hiddenKeys = useEngagement((s) => s.hiddenKeys);
  const mutedCreators = useEngagement((s) => s.mutedCreators);
  const blockedCreators = useEngagement((s) => s.blockedCreators);

  const [posts, setPosts] = useState<XharePostItem[]>([]);
  const [followedCreators, setFollowedCreators] = useState<
    Array<{ id: string; username: string; displayName: string; avatarUrl?: string; verified?: boolean }>
  >([]);
  const [selectedFollowedAuthor, setSelectedFollowedAuthor] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [filterTab, setFilterTab] = useState<FeedFilterTab>('foryou');
  const [selectedTopicSlug, setSelectedTopicSlug] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(24);

  // Industrial Rich Composer / Edit Modal + Right-Side Comments Drawer
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [richEditPost, setRichEditPost] = useState<XharePostItem | null>(null);
  const [commentDrawerPost, setCommentDrawerPost] = useState<XharePostItem | null>(null);

  const fetchPosts = useCallback(async () => {
    setLoading(true);
    try {
      const token = accessToken || (me?.id ? await ensureAccessToken() : null);
      const qs = new URLSearchParams();
      if (filterTab !== 'foryou') qs.set('filter', filterTab);
      if (selectedTopicSlug !== 'all') qs.set('topic', selectedTopicSlug);
      if (filterTab === 'following' && selectedFollowedAuthor) qs.set('authorId', selectedFollowedAuthor);
      if (searchQuery.trim()) qs.set('q', searchQuery.trim());

      const res = await fetch(`${getApiBase()}/posts?${qs.toString()}`, {
        credentials: 'include',
        cache: 'no-store',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (res.ok) {
        const raw = await res.json();
        const items = (raw?.data?.items || raw?.items || []) as XharePostItem[];
        setPosts(items);
        for (const it of items) {
          hydratePost(it.id, {
            liked: Boolean(it.liked),
            saved: Boolean(it.saved),
            likeCount: it.likeCount,
            saveCount: it.saveCount,
            commentCount: it.commentCount,
          });
        }
        const fc = raw?.data?.followedCreators || raw?.followedCreators;
        if (Array.isArray(fc)) setFollowedCreators(fc);
      }
    } catch {
      setPosts([]);
    } finally {
      setLoading(false);
    }
  }, [filterTab, selectedTopicSlug, selectedFollowedAuthor, searchQuery, me?.id, accessToken, hydratePost]);

  // Read initial ?topic= / ?q= / ?post= / ?compose=1 URL params
  const deepLinkedRef = useRef<string | null>(null);
  const composeShortcutRef = useRef(false);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search);
    const topicParam = sp.get('topic');
    const qParam = sp.get('q');
    const postParam = sp.get('post');
    if (topicParam) setSelectedTopicSlug(topicParam.toLowerCase());
    if (qParam) setSearchQuery(qParam);
    if (postParam && deepLinkedRef.current !== postParam) {
      deepLinkedRef.current = postParam;
      router.push(`/posts/${encodeURIComponent(postParam)}?from=posts`);
      return;
    }
    if (!composeShortcutRef.current && sp.get('compose') === '1') {
      composeShortcutRef.current = true;
      setCreateModalOpen(true);
    }
  }, [router]);

  useEffect(() => {
    setVisibleLimit(24);
    const timer = window.setTimeout(() => {
      void fetchPosts();
    }, searchQuery ? 180 : 0);
    return () => window.clearTimeout(timer);
  }, [fetchPosts, searchQuery]);

  const handleToggleLike = async (post: XharePostItem) => {
    if (!me) {
      toast.info('Log in to like posts.');
      return;
    }
    const synced = syncedPosts[post.id];
    const prevLiked = synced?.liked ?? Boolean(post.liked);
    const prevCount = synced?.likeCount ?? post.likeCount;
    const { nextLiked, nextCount } = togglePostLikeStore(post.id, { liked: prevLiked, likeCount: prevCount });
    setPosts((prev) =>
      prev.map((p) => (p.id === post.id ? { ...p, liked: nextLiked, likeCount: nextCount } : p)),
    );
    try {
      const token = accessToken || (await ensureAccessToken());
      const res = await fetch(`${getApiBase()}/posts/${encodeURIComponent(post.id)}/like`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({}),
      });
      if (!res.ok) throw new Error();
      if (nextLiked) {
        trackDiscoveryEvent({
          eventType: 'ARTICLE_LIKED',
          contentKey: `post:${post.id}`,
          sourceId: post.id,
          creatorId: post.authorId,
          surface: 'posts',
        });
      }
    } catch {
      hydratePost(post.id, { liked: prevLiked, likeCount: prevCount });
      setPosts((prev) =>
        prev.map((p) => (p.id === post.id ? { ...p, liked: prevLiked, likeCount: prevCount } : p)),
      );
    }
  };

  const handleToggleSave = async (post: XharePostItem) => {
    if (!me) {
      toast.info('Log in to save posts.');
      return;
    }
    const synced = syncedPosts[post.id];
    const prevSaved = synced?.saved ?? Boolean(post.saved);
    const prevCount = synced?.saveCount ?? post.saveCount;
    const { nextSaved, nextCount } = togglePostSaveStore(post.id, { saved: prevSaved, saveCount: prevCount });
    setPosts((prev) =>
      prev.map((p) => (p.id === post.id ? { ...p, saved: nextSaved, saveCount: nextCount } : p)),
    );
    toast.success(nextSaved ? 'Saved to your bookmarked posts' : 'Removed from saved posts');
    try {
      const token = accessToken || (await ensureAccessToken());
      const res = await fetch(`${getApiBase()}/posts/${encodeURIComponent(post.id)}/save`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({}),
      });
      if (!res.ok) throw new Error();
      if (nextSaved) {
        trackDiscoveryEvent({
          eventType: 'ARTICLE_SAVED',
          contentKey: `post:${post.id}`,
          sourceId: post.id,
          creatorId: post.authorId,
          surface: 'posts',
        });
      }
    } catch {
      hydratePost(post.id, { saved: prevSaved, saveCount: prevCount });
    }
  };

  const handleSharePost = (post: XharePostItem) => {
    const url =
      typeof window !== 'undefined'
        ? `${window.location.origin}/posts/${encodeURIComponent(post.id)}`
        : `/posts/${encodeURIComponent(post.id)}`;
    openShareSheet({
      kind: 'post',
      id: post.id,
      url,
      title: `${post.title} — by @${post.author.username} on Xhare`,
    });
    setPosts((prev) =>
      prev.map((p) => (p.id === post.id ? { ...p, shareCount: p.shareCount + 1 } : p)),
    );
    void fetch(`${getApiBase()}/posts/${encodeURIComponent(post.id)}/share`, {
      method: 'POST',
    }).catch(() => {});
  };

  const handleArchiveToggle = async (post: XharePostItem, nextArchived: boolean) => {
    if (!me) return;
    const token = accessToken || (await ensureAccessToken());
    const res = await fetch(
      `${getApiBase()}/posts/${encodeURIComponent(post.id)}/${nextArchived ? 'archive' : 'restore'}`,
      {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({}),
      },
    );
    if (res.ok) {
      toast.success(nextArchived ? 'Post archived' : 'Post restored');
      void fetchPosts();
    }
  };

  const handleCommentsToggle = async (post: XharePostItem, nextDisabled: boolean) => {
    if (!me) return;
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
      setPosts((prev) =>
        prev.map((p) => (p.id === post.id ? { ...p, commentsDisabled: nextDisabled } : p)),
      );
      toast.success(nextDisabled ? 'Comments disabled' : 'Comments enabled');
    }
  };

  const handleDeletePost = async (post: XharePostItem) => {
    if (!me) return;
    const token = accessToken || (await ensureAccessToken());
    const res = await fetch(`${getApiBase()}/posts/${encodeURIComponent(post.id)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    if (res.ok) {
      setPosts((prev) => prev.filter((p) => p.id !== post.id));
      toast.success('Post deleted');
    } else {
      toast.error('Only the author or an administrator may delete this post.');
    }
  };

  const visiblePosts = posts.filter(
    (p) =>
      !hiddenKeys[`post:${p.id}`] &&
      !mutedCreators[p.authorId] &&
      !blockedCreators[p.authorId],
  );

  return (
    <PageShell className="max-w-[1440px] !pt-12 pb-24 md:!pt-5 md:pb-12">
      <MobileTopTabs variant="bar" />
      {/* Header (Desktop) + Balanced Toolbar (Mobile: compact Search toggle left + Create Post right side-by-side) */}
      <div className="mt-0.5 md:mt-14 space-y-3 md:space-y-4">
        <div className="hidden md:flex flex-wrap items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-line bg-surface-1 text-primary shadow-sm">
            <Icon name="posts" size="md" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-extrabold tracking-tight text-fg sm:text-2xl">
                Posts &amp; Articles
              </h1>
              <span className="rounded-full border border-line bg-surface-1 px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-muted">
                {visiblePosts.length} {visiblePosts.length === 1 ? 'post' : 'posts'}
              </span>
            </div>
            <p className="text-xs text-muted">
              Discover essays, tutorials, video stories, and creator resources across every interest.
            </p>
          </div>
        </div>

        {/* Single-Row Side-by-Side Toolbar on Mobile; Wide Balanced Search + Create on Desktop */}
        <div className="flex items-center justify-between gap-2 md:gap-3">
          <div className={cn('relative', searchFocused || searchQuery ? 'flex-1 md:w-[50%] md:max-w-[540px] md:flex-initial' : 'md:w-[50%] md:max-w-[540px]')}>
            {!(searchFocused || searchQuery) ? (
              <button
                type="button"
                onClick={() => setSearchFocused(true)}
                aria-label="Search posts and articles"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-line/80 bg-surface-1 text-fg transition-colors hover:border-primary md:hidden"
              >
                <Icon name="search" size="sm" />
              </button>
            ) : null}
            <div className={cn('relative w-full', !(searchFocused || searchQuery) && 'hidden md:block')}>
              <Icon
                name="search"
                size="sm"
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"
              />
              <input
                type="text"
                inputMode="search"
                autoFocus={searchFocused}
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => window.setTimeout(() => setSearchFocused(false), 180)}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search posts..."
                aria-label="Search posts and articles"
                className="h-10 w-full rounded-full border border-line/80 bg-surface-1 pl-10 pr-8 text-sm text-fg placeholder:text-muted transition-colors focus:border-accent focus:outline-none md:h-11 md:rounded-2xl md:pl-11"
              />
              {(searchQuery || searchFocused) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSearchFocused(false);
                  }}
                  aria-label="Clear post search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-fg"
                >
                  <Icon name="close" size={13} />
                </button>
              )}
            </div>
            {searchFocused && searchQuery.trim().length > 0 && visiblePosts.length > 0 && (
              <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-40 overflow-hidden rounded-2xl border border-line bg-surface-1 p-2 shadow-2xl">
                <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-muted">
                  Instant Suggestions ({visiblePosts.length})
                </p>
                <div className="max-h-64 space-y-1 overflow-y-auto">
                  {visiblePosts.slice(0, 5).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onMouseDown={(ev) => {
                        ev.preventDefault();
                        setSearchFocused(false);
                        router.push(`/posts/${encodeURIComponent(p.id)}?from=posts`);
                      }}
                      className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-surface-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-fg">{p.title}</p>
                        <p className="truncate text-[10px] text-muted">
                          {p.author.displayName} · {p.category}
                        </p>
                      </div>
                      <span className="shrink-0 text-[10px] font-bold text-primary">Read more</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center justify-end gap-2">
            <Button
              variant="primary"
              size="sm"
              leftIcon="plus"
              className="h-10 rounded-full px-4 text-xs font-extrabold shadow-lg shadow-primary/20 md:h-11 md:px-5 md:text-sm"
              onClick={() => setCreateModalOpen(true)}
            >
              Create Post
            </Button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="overflow-x-auto no-scrollbar pb-1 [&_button]:whitespace-nowrap md:border-b md:border-line md:pb-2.5">
          <Tabs
            tabs={[
              { id: 'foryou', label: 'For You' },
              { id: 'following', label: 'Following' },
              { id: 'trending', label: 'Trending' },
              { id: 'articles', label: 'Articles' },
              { id: 'video', label: 'Video Posts' },
              { id: 'downloads', label: 'Resources' },
              { id: 'saved', label: 'Saved' },
              { id: 'mine', label: 'My Posts' },
            ]}
            activeId={filterTab}
            onChange={(id) => {
              setFilterTab(id as FeedFilterTab);
              if (id !== 'following') setSelectedFollowedAuthor('');
            }}
          />
        </div>

        {/* Optional Bounded Followed-Creator Filter Strip (Following Tab Only) */}
        {filterTab === 'following' && followedCreators.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            <button
              type="button"
              onClick={() => setSelectedFollowedAuthor('')}
              className={cn(
                'shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors',
                !selectedFollowedAuthor
                  ? 'border-primary bg-primary text-white'
                  : 'border-line bg-surface-1 text-muted hover:text-fg',
              )}
            >
              All Following
            </button>
            {followedCreators.slice(0, 14).map((creator) => {
              const active = selectedFollowedAuthor === creator.id;
              return (
                <button
                  key={creator.id}
                  type="button"
                  onClick={() => setSelectedFollowedAuthor(active ? '' : creator.id)}
                  className={cn(
                    'inline-flex shrink-0 items-center gap-2 rounded-full border py-1 pl-1.5 pr-3 text-xs font-semibold transition-colors',
                    active
                      ? 'border-accent bg-accent/15 text-accent'
                      : 'border-line bg-surface-1 text-fg hover:border-fg/30',
                  )}
                >
                  <Avatar src={creator.avatarUrl} name={creator.displayName} size="xs" />
                  <span className="max-w-[110px] truncate">{creator.displayName}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Dynamic Taxonomy Topic Filter Bar */}
        <TopicFilterBar
          selectedSlug={selectedTopicSlug}
          onSelect={(slug) => setSelectedTopicSlug(slug)}
          surface="posts"
        />
      </div>

      {/* 3-Column / 4-Column Multi-Row Discovery Grid (Content-First with Compact Media) */}
      {loading ? (
        <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-64 w-full rounded-2xl" />
          ))}
        </div>
      ) : visiblePosts.length === 0 ? (
        <div className="mt-10">
          <EmptyState
            icon="posts"
            title={
              filterTab === 'following'
                ? 'No posts from creators you follow yet'
                : filterTab === 'saved'
                  ? 'No saved posts yet'
                  : 'No matching articles or posts yet'
            }
            description={
              filterTab === 'following'
                ? 'Follow creators across XHARE to see their latest essays, guides, and posts right here.'
                : 'Write an article, share a video breakdown, or explore another topic from our taxonomy.'
            }
            action={
              filterTab === 'following' ? (
                <Button variant="primary" className="rounded-full" onClick={() => router.push('/explore')}>
                  Discover Creators
                </Button>
              ) : (
                <Button
                  variant="primary"
                  leftIcon="plus"
                  className="rounded-full"
                  onClick={() => setCreateModalOpen(true)}
                >
                  Create Post
                </Button>
              )
            }
          />
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {visiblePosts.slice(0, visibleLimit).map((post) => {
            const hasVideo = Boolean(post.videoId || post.videoUrl);
            const hasVisualMedia = Boolean(post.coverUrl || post.videoPosterUrl || hasVideo);
            const firstAtt = post.attachments?.[0];
            const synced = syncedPosts[post.id];
            const isLiked = synced?.liked ?? Boolean(post.liked);
            const isSaved = synced?.saved ?? Boolean(post.saved);
            const likeCount = synced?.likeCount ?? post.likeCount;
            const commentCount = synced?.commentCount ?? post.commentCount;
            const isAuthorOrAdmin = Boolean(
              me &&
                (me.id === post.authorId ||
                  me.username.toLowerCase() === post.author.username.toLowerCase() ||
                  me.role === 'SUPER_ADMIN' ||
                  me.role === 'ADMIN'),
            );
            const authorAvatar =
              post.author.avatarUrl ||
              (me && (post.authorId === me.id || post.author.username?.toLowerCase() === me.username?.toLowerCase())
                ? me.avatarUrl
                : undefined);
            const previewText = stripFormattingForExcerpt(
              post.subtitle || post.body,
              hasVisualMedia ? 190 : 300,
            );

            return (
              <article
                key={post.id}
                className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-line/80 bg-surface-1 transition-all duration-200 hover:-translate-y-0.5 hover:border-fg/25 hover:shadow-xl"
              >
                <div>
                  {/* Compact Top Media Strip (keeps media smaller so content stays primary) */}
                  {hasVisualMedia && (
                    <Link
                      href={`/posts/${encodeURIComponent(post.id)}?from=posts`}
                      className="relative block h-36 w-full overflow-hidden bg-black"
                    >
                      <img
                        src={post.videoPosterUrl || post.coverUrl || '/images/og-image.jpg'}
                        alt={post.title}
                        loading="eager"
                        onError={(e) => {
                          if (!e.currentTarget.src.endsWith('/images/og-image.jpg')) {
                            e.currentTarget.src = '/images/og-image.jpg';
                          }
                        }}
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-black/10" />

                      <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
                        {post.isArchived ? (
                          <span className="rounded-lg bg-amber-500/90 px-2 py-0.5 text-[10px] font-extrabold text-black">
                            Archived
                          </span>
                        ) : firstAtt?.fileSize ? (
                          <span className="rounded-lg bg-black/80 px-2 py-0.5 text-[10px] font-extrabold tabular-nums text-white backdrop-blur-md">
                            {firstAtt.fileSize}
                          </span>
                        ) : (
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-bold backdrop-blur-md',
                              hasVideo
                                ? 'bg-[#25f4ee] text-black'
                                : post.kind === 'ARTICLE'
                                  ? 'bg-[#fe2c55] text-white'
                                  : 'bg-black/80 text-white border border-white/15',
                            )}
                          >
                            <Icon name={hasVideo ? 'play' : 'article'} size={10} />
                            {hasVideo ? 'Video' : post.kind === 'ARTICLE' ? 'Article' : 'Post'}
                          </span>
                        )}
                      </div>

                      {hasVideo && (
                        <span className="absolute bottom-2.5 right-2.5 flex h-8 w-8 items-center justify-center rounded-full bg-[#fe2c55]/95 text-white shadow-lg transition-transform group-hover:scale-110">
                          <Icon name="play" size={12} />
                        </span>
                      )}

                      <span className="absolute bottom-2.5 left-2.5 rounded-md bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-white/95 backdrop-blur-md">
                        {post.communitySlug ? `r/${post.communitySlug}` : post.category}
                      </span>
                    </Link>
                  )}

                  {/* Primary Content Body (Generous Typography + Inline Red Read More Text) */}
                  <div className="p-4 sm:p-5 pb-3 space-y-3">
                    <div className="flex flex-nowrap items-start justify-between gap-2.5">
                      <Link
                        href={`/@${post.author.username}`}
                        className="flex min-w-0 flex-1 items-center gap-2 group/author"
                      >
                        <Avatar
                          src={authorAvatar}
                          name={post.author.displayName}
                          verified={post.author.verified}
                          size="xs"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-bold text-fg group-hover/author:text-primary">
                            {post.author.displayName}
                          </p>
                          <p className="truncate text-[10px] text-muted">
                            {timeAgo(post.createdAt)} · {post.readTimeMin} min read
                          </p>
                        </div>
                      </Link>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {post.communitySlug ? (
                          <Link
                            href={`/communities?group=${encodeURIComponent(post.communitySlug)}`}
                            className="hidden sm:inline-flex items-center gap-1 rounded-full border border-accent/35 bg-accent/10 px-2.5 py-0.5 text-[10px] font-bold text-accent hover:bg-accent/20"
                          >
                            r/{post.communitySlug}
                          </Link>
                        ) : !hasVisualMedia ? (
                          <span className="hidden sm:inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[10px] font-bold text-primary">
                            {post.category}
                          </span>
                        ) : null}
                        {firstAtt && (
                          <span
                            className={cn(
                              'hidden sm:inline-flex rounded-lg border px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide',
                              PROVIDER_BADGE[firstAtt.provider?.toUpperCase()] || PROVIDER_BADGE.DIRECT,
                            )}
                          >
                            {firstAtt.provider}
                          </span>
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
                          onEdit={isAuthorOrAdmin ? () => setRichEditPost(post) : undefined}
                          onArchiveToggle={
                            isAuthorOrAdmin ? (next) => handleArchiveToggle(post, next) : undefined
                          }
                          onCommentsToggle={
                            isAuthorOrAdmin ? (next) => handleCommentsToggle(post, next) : undefined
                          }
                          onDelete={isAuthorOrAdmin ? () => handleDeletePost(post) : undefined}
                          className="[&_button]:h-7 [&_button]:w-7"
                        />
                      </div>
                    </div>
                    {(!hasVisualMedia || firstAtt || post.communitySlug) && (
                      <div className="flex flex-wrap items-center gap-1.5 sm:hidden">
                        {post.communitySlug ? (
                          <Link
                            href={`/communities?group=${encodeURIComponent(post.communitySlug)}`}
                            className="inline-flex items-center gap-1 rounded-full border border-accent/35 bg-accent/10 px-2.5 py-0.5 text-[10px] font-bold text-accent"
                          >
                            r/{post.communitySlug}
                          </Link>
                        ) : !hasVisualMedia ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[10px] font-bold text-primary">
                            {post.category}
                          </span>
                        ) : null}
                        {firstAtt && (
                          <span
                            className={cn(
                              'rounded-lg border px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide',
                              PROVIDER_BADGE[firstAtt.provider?.toUpperCase()] || PROVIDER_BADGE.DIRECT,
                            )}
                          >
                            {firstAtt.provider}
                          </span>
                        )}
                      </div>
                    )}

                    <Link
                      href={`/posts/${encodeURIComponent(post.id)}?from=posts`}
                      className="block space-y-2 focus:outline-none"
                    >
                      <h2 className="line-clamp-2 text-[17px] font-extrabold leading-snug text-fg transition-colors group-hover:text-primary">
                        {post.title}
                      </h2>
                      <p
                        className={cn(
                          'text-[13.5px] leading-relaxed text-fg/80',
                          hasVisualMedia ? 'line-clamp-3' : 'line-clamp-5',
                        )}
                      >
                        {previewText}
                      </p>
                      <span className="inline-block pt-0.5 text-[13px] font-bold text-primary hover:underline">
                        Read more
                      </span>
                      {post.requiresAuth && (
                        <span className="ml-2 inline-flex items-center gap-1 align-middle text-[12px] font-semibold text-amber-300">
                          <Icon name="lock" size={11} />
                          Sign in to read
                        </span>
                      )}
                    </Link>
                  </div>
                </div>

                {/* Bottom Engagement Row (Like · Comment · Save · Share) */}
                <div className="mt-auto flex items-center justify-between gap-2 border-t border-line/60 px-4 py-2.5 sm:px-5">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleToggleLike(post)}
                      aria-pressed={isLiked}
                      className={cn(
                        'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold transition-colors',
                        isLiked
                          ? 'bg-primary/15 text-primary'
                          : 'text-muted hover:bg-surface-2 hover:text-fg',
                      )}
                    >
                      <Icon name={isLiked ? 'liked' : 'like'} size={13} />
                      <span className="tabular-nums">{formatCount(likeCount)}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setCommentDrawerPost(post)}
                      aria-label="Open post comments"
                      className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold text-muted transition-colors hover:bg-surface-2 hover:text-fg"
                    >
                      <Icon name="comment" size={13} />
                      <span className="tabular-nums">{formatCount(commentCount)}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleToggleSave(post)}
                      aria-pressed={isSaved}
                      aria-label="Save post"
                      className={cn(
                        'inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-bold transition-colors',
                        isSaved
                          ? 'bg-accent/15 text-accent'
                          : 'text-muted hover:bg-surface-2 hover:text-fg',
                      )}
                    >
                      <Icon name={isSaved ? 'saved' : 'save'} size={13} />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSharePost(post)}
                      aria-label="Share post"
                      className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-bold text-muted transition-colors hover:bg-surface-2 hover:text-fg"
                    >
                      <Icon name="share" size={13} />
                    </button>
                  </div>

                  <span className="text-[11px] tabular-nums text-muted">
                    {formatCount(post.viewCount)} views
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {visiblePosts.length > visibleLimit && (
        <div className="mt-8 flex justify-center">
          <Button
            variant="secondary"
            className="rounded-full px-6"
            onClick={() => setVisibleLimit((n) => n + 24)}
          >
            Load More Articles ({visiblePosts.length - visibleLimit} remaining)
          </Button>
        </div>
      )}

      {/* Right-Side Slide-Over Comments Drawer */}
      {commentDrawerPost && (
        <PostCommentsDrawer
          open={Boolean(commentDrawerPost)}
          onClose={() => setCommentDrawerPost(null)}
          postId={commentDrawerPost.id}
          postTitle={commentDrawerPost.title}
          postAuthorId={commentDrawerPost.authorId}
          commentCount={syncedPosts[commentDrawerPost.id]?.commentCount ?? commentDrawerPost.commentCount}
          commentsDisabled={Boolean(commentDrawerPost.commentsDisabled)}
          isAuthor={Boolean(
            me && (me.id === commentDrawerPost.authorId || me.role === 'SUPER_ADMIN' || me.role === 'ADMIN'),
          )}
          onEditPost={() => setRichEditPost(commentDrawerPost)}
          onCountChange={(delta) => {
            const pid = commentDrawerPost.id;
            const cur = syncedPosts[pid]?.commentCount ?? commentDrawerPost.commentCount;
            hydratePost(pid, { commentCount: Math.max(0, cur + delta) });
            setPosts((prev) =>
              prev.map((p) => (p.id === pid ? { ...p, commentCount: Math.max(0, p.commentCount + delta) } : p)),
            );
          }}
        />
      )}

      {/* Industrial Moodle-Grade Create Post Modal */}
      <PostEditorModal
        open={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        post={null}
        onSaved={(created) => {
          setPosts((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
          void fetchPosts();
        }}
      />

      {/* Industrial Moodle-Grade Edit Post Modal */}
      <PostEditorModal
        open={Boolean(richEditPost)}
        onClose={() => setRichEditPost(null)}
        post={richEditPost}
        onSaved={(updated) => {
          setPosts((prev) => prev.map((p) => (p.id === updated.id ? { ...p, ...updated } : p)));
        }}
      />
    </PageShell>
  );
}
