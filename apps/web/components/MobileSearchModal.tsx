'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Avatar, Icon } from '@xhare/ui';

import { getApiBase } from '@/lib/api-base';
import { mapApiVideo, type SearchCommunityItem, type SearchPostItem } from '@/lib/hooks';
import { hashtags as mockHashtags, users as mockUsers } from '@/lib/mock/data';
import { search as mockSearch } from '@/lib/mock/db';
import type { HashtagView, UserView, VideoView } from '@/lib/mock/types';
import { cn, formatCount } from '@/lib/utils';

const RECENT_KEY = 'xhare_recent_searches_v2';

type MobileSearchScope = 'all' | 'people' | 'communities' | 'videos' | 'posts';

interface MobileSearchModalProps {
  open: boolean;
  onClose: () => void;
}

interface SearchBucketState {
  users: UserView[];
  communities: SearchCommunityItem[];
  videos: VideoView[];
  posts: SearchPostItem[];
  hashtags: HashtagView[];
}

export function MobileSearchModal({ open, onClose }: MobileSearchModalProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<MobileSearchScope>('all');
  const [recent, setRecent] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  const [suggestState, setSuggestState] = useState<SearchBucketState>({
    users: [],
    communities: [],
    videos: [],
    posts: [],
    hashtags: [],
  });
  const [resultsState, setResultsState] = useState<SearchBucketState | null>(null);

  useEffect(() => {
    if (!open) return;
    try {
      const saved = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
      if (Array.isArray(saved)) setRecent(saved.slice(0, 8));
    } catch {}
    const timer = setTimeout(() => inputRef.current?.focus(), 80);

    // Fetch live trending people, communities, hashtags, posts, videos from Postgres
    const abort = new AbortController();
    fetch(`${getApiBase()}/search/suggest?limit=6`, { signal: abort.signal, credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((raw) => {
        const d = raw?.data ?? raw;
        if (!d) return;
        setSuggestState({
          users: Array.isArray(d.users)
            ? d.users.map((u: any) => ({
                id: u.id,
                username: u.username,
                displayName: u.displayName || u.username,
                bio: '',
                avatarUrl: u.avatarUrl || '',
                bannerUrl: '/images/og-image.jpg',
                verified: Boolean(u.verified ?? u.isVerified),
                followerCount: 0,
                followingCount: 0,
                likeCount: 0,
                videoCount: 0,
              }))
            : [],
          communities: Array.isArray(d.communities) ? d.communities : [],
          videos: Array.isArray(d.videos) ? d.videos.map(mapApiVideo) : [],
          posts: Array.isArray(d.posts) ? d.posts : [],
          hashtags: Array.isArray(d.hashtags)
            ? d.hashtags.map((h: any) => ({
                id: h.id,
                name: h.name,
                slug: h.slug,
                videoCount: Number(h.postCount ?? h.viewCount ?? 0),
                viewCount: Number(h.viewCount ?? 0),
                isTrending: true,
              }))
            : [],
        });
      })
      .catch(() => {});

    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [open]);

  // Debounced live DB search as user types
  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setResultsState(null);
      setLoading(false);
      return;
    }

    const abort = new AbortController();
    setLoading(true);
    const timer = window.setTimeout(() => {
      fetch(`${getApiBase()}/search?q=${encodeURIComponent(trimmed)}&limit=10`, {
        signal: abort.signal,
        credentials: 'include',
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((raw) => {
          const d = raw?.data ?? raw;
          if (!d) throw new Error('empty');
          setResultsState({
            users: Array.isArray(d.users)
              ? d.users.map((u: any) => ({
                  id: u.id,
                  username: u.username,
                  displayName: u.displayName || u.username,
                  bio: '',
                  avatarUrl: u.avatarUrl || '',
                  bannerUrl: '/images/og-image.jpg',
                  verified: Boolean(u.verified ?? u.isVerified),
                  followerCount: 0,
                  followingCount: 0,
                  likeCount: 0,
                  videoCount: 0,
                }))
              : [],
            communities: Array.isArray(d.communities) ? d.communities : [],
            videos: Array.isArray(d.videos) ? d.videos.map(mapApiVideo) : [],
            posts: Array.isArray(d.posts) ? d.posts : [],
            hashtags: Array.isArray(d.hashtags)
              ? d.hashtags.map((h: any) => ({
                  id: h.id,
                  name: h.name,
                  slug: h.slug,
                  videoCount: Number(h.postCount ?? h.viewCount ?? 0),
                  viewCount: Number(h.viewCount ?? 0),
                  isTrending: true,
                }))
              : [],
          });
        })
        .catch(() => {
          if (process.env.NEXT_PUBLIC_DATA_LAYER !== 'api') {
            const fallback = mockSearch(trimmed);
            setResultsState({ ...fallback, communities: [], posts: [] });
          } else {
            setResultsState({ users: [], communities: [], videos: [], posts: [], hashtags: [] });
          }
        })
        .finally(() => setLoading(false));
    }, 180);

    return () => {
      window.clearTimeout(timer);
      abort.abort();
    };
  }, [open, query]);

  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [open]);

  if (!open) return null;

  const saveRecent = (term: string) => {
    const cleaned = term.trim();
    if (!cleaned) return;
    try {
      const existing = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]') as string[];
      const updated = [cleaned, ...existing.filter((item) => item !== cleaned)].slice(0, 10);
      localStorage.setItem(RECENT_KEY, JSON.stringify(updated));
      setRecent(updated);
    } catch {}
  };

  const clearRecent = () => {
    try {
      localStorage.removeItem(RECENT_KEY);
      setRecent([]);
    } catch {}
  };

  const handleSearch = (termToSearch?: string) => {
    const finalTerm = (termToSearch ?? query).trim();
    if (!finalTerm) return;
    saveRecent(finalTerm);
    onClose();
    router.push(`/search?q=${encodeURIComponent(finalTerm)}`);
  };

  const activeData = query.trim().length > 0 ? resultsState : suggestState;
  const displayUsers =
    (activeData?.users.length ? activeData.users : query.trim() ? [] : mockUsers.slice(0, 5));
  const displayCommunities = activeData?.communities ?? [];
  const displayVideos = activeData?.videos ?? [];
  const displayPosts = activeData?.posts ?? [];
  const displayTags =
    (activeData?.hashtags.length ? activeData.hashtags : query.trim() ? [] : mockHashtags.filter((h) => h.isTrending).slice(0, 8));

  const showSection = (key: Exclude<MobileSearchScope, 'all'>) =>
    scope === 'all' || scope === key;

  const hasAnyResults =
    displayUsers.length > 0 ||
    displayCommunities.length > 0 ||
    displayVideos.length > 0 ||
    displayPosts.length > 0 ||
    displayTags.length > 0;

  return (
    <div className="fixed inset-0 z-[150] flex flex-col bg-bg text-fg md:hidden">
      {/* Comfortable reachable header bar with safe-area top breathing room */}
      <header className="flex min-h-[72px] shrink-0 items-end gap-2 bg-bg/98 px-3 pt-[max(0.85rem,env(safe-area-inset-top))] pb-2.5">
        <button
          type="button"
          onClick={onClose}
          aria-label="Back"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-2 text-fg hover:bg-surface-3 active:scale-95 transition-transform"
        >
          <Icon name="chevronLeft" size="md" />
        </button>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSearch();
          }}
          className="flex h-11 flex-1 items-center gap-2 rounded-full border border-line bg-surface-2 px-3.5 focus-within:border-primary focus-within:ring-1 focus-within:ring-primary"
        >
          <Icon name="search" size="sm" className="shrink-0 text-muted" />
          <input
            ref={inputRef}
            type="text"
            inputMode="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search people, communities, videos, posts..."
            aria-label="Search Xhare"
            autoComplete="off"
            autoCorrect="off"
            spellCheck="false"
            className="w-full bg-transparent text-sm text-fg placeholder:text-muted focus:outline-none"
          />
          {query.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface-3 text-muted hover:text-fg"
            >
              <Icon name="close" size={10} />
            </button>
          )}
        </form>

        <button
          type="button"
          onClick={() => handleSearch()}
          disabled={!query.trim()}
          className="flex h-10 shrink-0 items-center rounded-full bg-primary px-3.5 text-xs font-bold text-white disabled:bg-surface-2 disabled:text-muted"
        >
          Go
        </button>
      </header>

      {/* Filter Category Tabs (People, Communities, Videos, Posts) */}
      <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto no-scrollbar px-3.5 pb-2.5">
        {(
          [
            { id: 'all', label: 'All' },
            { id: 'people', label: `People${displayUsers.length ? ` (${displayUsers.length})` : ''}` },
            { id: 'communities', label: `Community${displayCommunities.length ? ` (${displayCommunities.length})` : ''}` },
            { id: 'videos', label: `Videos${displayVideos.length ? ` (${displayVideos.length})` : ''}` },
            { id: 'posts', label: `Posts${displayPosts.length ? ` (${displayPosts.length})` : ''}` },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setScope(item.id)}
            className={cn(
              'shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-bold transition-colors',
              scope === item.id
                ? 'bg-primary text-white shadow-sm'
                : 'bg-surface-2 text-muted hover:text-fg',
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Scrollable Results & Suggestions */}
      <div className="flex-1 space-y-5 overflow-y-auto px-4 pb-8 pt-1">
        {query.trim().length > 0 && (
          <button
            type="button"
            onClick={() => handleSearch()}
            className="flex w-full items-center gap-3 rounded-2xl border border-primary/35 bg-primary/10 px-3.5 py-2.5 text-left text-sm font-semibold text-primary transition-colors hover:bg-primary/15"
          >
            <Icon name="search" size="sm" />
            <span className="flex-1 truncate">Search everything for &quot;{query}&quot;</span>
            <Icon name="chevronRight" size="sm" />
          </button>
        )}

        {query.trim().length === 0 && recent.length > 0 && scope === 'all' && (
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted">Recent</span>
              <button type="button" onClick={clearRecent} className="text-xs font-medium text-muted hover:text-fg">
                Clear all
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {recent.map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => setQuery(term)}
                  className="flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-3 py-1.5 text-xs font-medium text-fg hover:border-primary"
                >
                  <Icon name="search" size={11} className="text-muted" />
                  <span>{term}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {loading && (
          <div className="space-y-2.5">
            <div className="h-14 animate-pulse rounded-2xl bg-surface-1" />
            <div className="h-14 animate-pulse rounded-2xl bg-surface-1" />
          </div>
        )}

        {/* PEOPLE SECTION */}
        {showSection('people') && displayUsers.length > 0 && (
          <div>
            <span className="mb-2 block text-xs font-bold uppercase tracking-wider text-muted">
              {query.trim() ? 'People' : 'Popular Creators'}
            </span>
            <div className="divide-y divide-line/60 rounded-2xl border border-line bg-surface-1">
              {displayUsers.slice(0, scope === 'people' ? 20 : 4).map((user) => (
                <button
                  key={user.id}
                  type="button"
                  onClick={() => {
                    saveRecent(user.displayName);
                    onClose();
                    router.push(`/@${user.username}`);
                  }}
                  className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left hover:bg-surface-2 transition-colors first:rounded-t-2xl last:rounded-b-2xl"
                >
                  <Avatar src={user.avatarUrl} name={user.displayName} verified={user.verified} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-fg">{user.displayName}</p>
                    <p className="truncate text-xs text-muted">@{user.username}</p>
                  </div>
                  <span className="text-xs font-semibold text-primary">View</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* COMMUNITIES SECTION */}
        {showSection('communities') && displayCommunities.length > 0 && (
          <div>
            <span className="mb-2 block text-xs font-bold uppercase tracking-wider text-muted">
              Communities
            </span>
            <div className="space-y-2">
              {displayCommunities.slice(0, scope === 'communities' ? 20 : 4).map((comm) => (
                <button
                  key={comm.id}
                  type="button"
                  onClick={() => {
                    saveRecent(comm.name);
                    onClose();
                    router.push(`/communities?group=${encodeURIComponent(comm.slug)}`);
                  }}
                  className="flex w-full items-center gap-3 rounded-2xl border border-line bg-surface-1 p-2.5 text-left hover:bg-surface-2 transition-colors"
                >
                  <Avatar src={comm.avatarUrl} name={comm.name} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-fg">{comm.name}</p>
                    <p className="truncate text-xs text-muted">
                      r/{comm.slug} · {formatCount(comm.memberCount)} members
                    </p>
                  </div>
                  <Icon name="chevronRight" size="sm" className="shrink-0 text-muted" />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* VIDEOS SECTION */}
        {showSection('videos') && displayVideos.length > 0 && (
          <div>
            <span className="mb-2 block text-xs font-bold uppercase tracking-wider text-muted">
              Videos
            </span>
            <div className="space-y-2">
              {displayVideos.slice(0, scope === 'videos' ? 20 : 4).map((vid) => (
                <button
                  key={vid.id}
                  type="button"
                  onClick={() => {
                    saveRecent(vid.title || vid.caption);
                    onClose();
                    router.push(vid.kind === 'LONG' ? `/watch/${vid.id}` : `/video/${vid.id}`);
                  }}
                  className="flex w-full items-center gap-3 rounded-2xl border border-line bg-surface-1 p-2 text-left hover:bg-surface-2 transition-colors"
                >
                  <div className="relative h-14 w-11 shrink-0 overflow-hidden rounded-xl bg-surface-3">
                    {vid.thumbUrl && (
                      <img src={vid.thumbUrl} alt="" className="h-full w-full object-cover" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-1 text-xs font-bold text-fg">{vid.title || vid.caption}</p>
                    <p className="truncate text-[11px] text-muted">
                      {vid.author?.displayName || 'Creator'} · {formatCount(vid.viewCount)} views
                    </p>
                  </div>
                  <Icon name="play" size={14} className="shrink-0 text-primary" />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* POSTS / ARTICLES SECTION */}
        {showSection('posts') && displayPosts.length > 0 && (
          <div>
            <span className="mb-2 block text-xs font-bold uppercase tracking-wider text-muted">
              Posts &amp; Articles
            </span>
            <div className="space-y-2">
              {displayPosts.slice(0, scope === 'posts' ? 20 : 4).map((post) => (
                <button
                  key={post.id}
                  type="button"
                  onClick={() => {
                    saveRecent(post.title);
                    onClose();
                    router.push(`/posts/${encodeURIComponent(post.id)}`);
                  }}
                  className="flex w-full items-center gap-3 rounded-2xl border border-line bg-surface-1 p-2.5 text-left hover:bg-surface-2 transition-colors"
                >
                  {post.coverUrl ? (
                    <img src={post.coverUrl} alt="" className="h-12 w-14 shrink-0 rounded-xl object-cover bg-surface-3" />
                  ) : (
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <Icon name="posts" size="sm" />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-1 text-xs font-bold text-fg">{post.title}</p>
                    <p className="truncate text-[11px] text-muted">
                      {post.authorName} · {post.category}
                    </p>
                  </div>
                  <span className="shrink-0 text-[11px] font-bold text-primary">Read</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* HASHTAGS SECTION */}
        {scope === 'all' && displayTags.length > 0 && (
          <div>
            <span className="mb-2 block text-xs font-bold uppercase tracking-wider text-muted">
              {query.trim() ? 'Hashtags' : 'Trending Topics'}
            </span>
            <div className="flex flex-wrap gap-2">
              {displayTags.map((tag) => (
                <button
                  key={tag.id}
                  type="button"
                  onClick={() => handleSearch(`#${tag.name}`)}
                  className="flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-3 py-1.5 text-xs font-semibold text-fg hover:border-primary"
                >
                  <span className="text-primary">#</span>
                  <span>{tag.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {!loading && query.trim().length > 0 && !hasAnyResults && (
          <div className="py-10 text-center text-sm text-muted">
            No matches for &quot;{query}&quot; yet. Tap Go to browse all catalog results.
          </div>
        )}
      </div>
    </div>
  );
}
