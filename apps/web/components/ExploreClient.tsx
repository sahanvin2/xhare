'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';

import { Avatar, Badge, Button, EmptyState, Icon, Skeleton } from '@xhare/ui';

import { PageShell } from '@/components/PageShell';
import { VideoGridCard } from '@/components/VideoGridCard';
import { ExploreDiscoverySections } from '@/components/discovery/ExploreDiscoverySections';
import { getApiBase } from '@/lib/api-base';
import { mapApiVideo } from '@/lib/hooks';
import type { VideoView } from '@/lib/mock/types';
import { cn, formatCount, formatDuration } from '@/lib/utils';

const API_BASE = getApiBase();

interface ExploreCategory {
  slug: string;
  name: string;
  count: number;
}

interface ExploreShelf {
  slug: string;
  name: string;
  count: number;
  videos: VideoView[];
}

interface ExploreHashtag {
  id: string;
  name: string;
  slug: string;
  postCount: number;
  viewCount: number;
  isTrending?: boolean;
}

interface ExploreSound {
  id: string;
  title: string;
  artist: string;
  useCount: number;
}

interface ExploreCreator {
  id: string;
  username: string;
  displayName: string;
  avatarKey?: string | null;
  isVerified?: boolean;
  followerCount: number;
  videoCount: number;
}

interface SuggestPayload {
  query: string;
  videos: VideoView[];
  users: Array<{
    id: string;
    username: string;
    displayName: string;
    avatarKey?: string | null;
    isVerified?: boolean;
  }>;
  hashtags: ExploreHashtag[];
  isTrendingFallback?: boolean;
}

function resolveAvatarUrl(key?: string | null): string {
  if (!key) return '';
  if (key.startsWith('http://') || key.startsWith('https://') || key.startsWith('/')) return key;
  return `${API_BASE}/media/view?key=${encodeURIComponent(key)}`;
}

const CATEGORY_GRADIENTS: Record<string, string> = {
  'movies-cinema': 'from-surface-1 via-surface-1 to-primary/[0.06] border-line',
  'entertainment-comedy': 'from-surface-1 via-surface-1 to-accent/[0.06] border-line',
  'creative-design': 'from-surface-1 via-surface-1 to-primary/[0.05] border-line',
  tech: 'from-surface-1 via-surface-1 to-accent/[0.05] border-line',
  music: 'from-surface-1 via-surface-1 to-primary/[0.05] border-line',
  'travel-vlogs': 'from-surface-1 via-surface-1 to-accent/[0.05] border-line',
  gaming: 'from-surface-1 via-surface-1 to-primary/[0.05] border-line',
};

export function ExploreClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialCat = searchParams?.get('category') || 'all';

  const [selectedCategory, setSelectedCategory] = useState<string>(initialCat);
  const [sortMode, setSortMode] = useState<'trending' | 'newest' | 'long' | 'short'>('trending');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const [categories, setCategories] = useState<ExploreCategory[]>([]);
  const [shelves, setShelves] = useState<ExploreShelf[]>([]);
  const [trendingVideos, setTrendingVideos] = useState<VideoView[]>([]);
  const [trendingHashtags, setTrendingHashtags] = useState<ExploreHashtag[]>([]);
  const [trendingSounds, setTrendingSounds] = useState<ExploreSound[]>([]);
  const [trendingCreators, setTrendingCreators] = useState<ExploreCreator[]>([]);
  const [allItems, setAllItems] = useState<VideoView[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [nextOffset, setNextOffset] = useState<number | null>(null);

  // Interactive Search Toggle + Instant Thumbnail Suggestions
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestFocused, setSuggestFocused] = useState(false);
  const [suggestLoading, setSuggestLoading] = useState(false);
  const [suggestions, setSuggestions] = useState<SuggestPayload | null>(null);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const loadMoreRef = useRef<HTMLDivElement>(null);

  const fetchExplore = useCallback(
    async (category: string, sort: string, offset = 0, append = false) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      try {
        const qs = new URLSearchParams({
          limit: '20',
          offset: String(offset),
          ...(category && category !== 'all' ? { category } : {}),
          ...(sort !== 'trending' ? { sort } : {}),
        });
        const res = await fetch(`${API_BASE}/feed/explore?${qs.toString()}`, {
          credentials: 'include',
        });
        if (!res.ok) throw new Error('Explore load failed');
        const raw = await res.json();
        const data = raw?.data ?? raw;

        const mappedItems: VideoView[] = Array.isArray(data?.items)
          ? data.items.map(mapApiVideo)
          : [];
        const mappedTrending: VideoView[] = Array.isArray(data?.trendingVideos)
          ? data.trendingVideos.map(mapApiVideo)
          : [];
        const mappedShelves: ExploreShelf[] = Array.isArray(data?.categoryShelves)
          ? data.categoryShelves.map((sh: any) => ({
              slug: sh.slug,
              name: sh.name,
              count: Number(sh.count ?? 0),
              videos: Array.isArray(sh.videos) ? sh.videos.map(mapApiVideo) : [],
            }))
          : [];

        if (!append) {
          setCategories(Array.isArray(data?.categories) ? data.categories : []);
          setShelves(mappedShelves);
          setTrendingVideos(mappedTrending);
          setTrendingHashtags(Array.isArray(data?.trendingHashtags) ? data.trendingHashtags : []);
          setTrendingSounds(Array.isArray(data?.trendingSounds) ? data.trendingSounds : []);
          setTrendingCreators(Array.isArray(data?.trendingCreators) ? data.trendingCreators : []);
          setAllItems(mappedItems);
        } else {
          setAllItems((prev) => {
            const seen = new Set(prev.map((v) => v.id));
            return [...prev, ...mappedItems.filter((v) => !seen.has(v.id))];
          });
        }
        setHasMore(Boolean(data?.hasMore));
        setNextOffset(typeof data?.nextOffset === 'number' ? data.nextOffset : null);
      } catch {
        // Keep existing state safely on transient failure
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [],
  );

  useEffect(() => {
    void fetchExplore(selectedCategory, sortMode, 0, false);
  }, [selectedCategory, sortMode, fetchExplore]);

  // Infinite scroll down observer
  useEffect(() => {
    const sentinel = loadMoreRef.current;
    if (!sentinel || !hasMore || loadingMore || nextOffset === null) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasMore && !loadingMore && nextOffset !== null) {
          void fetchExplore(selectedCategory, sortMode, nextOffset, true);
        }
      },
      { rootMargin: '280px' },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, loadingMore, nextOffset, selectedCategory, sortMode, fetchExplore]);

  // Debounced live thumbnail search suggestions
  useEffect(() => {
    if (!searchOpen && !suggestFocused) return;
    const timer = window.setTimeout(async () => {
      setSuggestLoading(true);
      try {
        const res = await fetch(
          `${API_BASE}/search/suggest?q=${encodeURIComponent(searchQuery.trim())}&limit=6`,
          { credentials: 'include' },
        );
        if (res.ok) {
          const raw = await res.json();
          const data = raw?.data ?? raw;
          setSuggestions({
            query: data?.query || '',
            videos: Array.isArray(data?.videos) ? data.videos.map(mapApiVideo) : [],
            users: Array.isArray(data?.users) ? data.users : [],
            hashtags: Array.isArray(data?.hashtags) ? data.hashtags : [],
            isTrendingFallback: Boolean(data?.isTrendingFallback),
          });
        }
      } catch {
        // ignore transient errors
      } finally {
        setSuggestLoading(false);
      }
    }, 160);
    return () => window.clearTimeout(timer);
  }, [searchQuery, searchOpen, suggestFocused]);

  // Close suggestions dropdown on outside click
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSuggestFocused(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  const handleToggleSearch = () => {
    setSearchOpen((prev) => {
      const next = !prev;
      if (next) {
        setTimeout(() => {
          searchInputRef.current?.focus();
          setSuggestFocused(true);
        }, 40);
      } else {
        setSuggestFocused(false);
        setSearchQuery('');
      }
      return next;
    });
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    setSuggestFocused(false);
    router.push(`/search?q=${encodeURIComponent(q)}`);
  };

  const handleSelectCategory = (slug: string) => {
    setSelectedCategory(slug);
    const url = slug === 'all' ? '/explore' : `/explore?category=${encodeURIComponent(slug)}`;
    window.history.replaceState(null, '', url);
  };

  const activeCategoryLabel =
    selectedCategory === 'all'
      ? 'All Categories'
      : categories.find((c) => c.slug === selectedCategory)?.name || `#${selectedCategory}`;

  return (
    <PageShell className="max-w-[1440px] md:pt-14">
      {/* Discovery Hero Header — Search Placed Cleanly Below Title so Top-Right Nav Pill Never Blocks It */}
      <div className="rounded-2xl border border-line bg-gradient-to-br from-surface-1 via-surface-1 to-primary/5 p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
            <Icon name="explore" size="md" />
          </span>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight text-fg">Discover Xhare</h1>
            <p className="text-xs text-muted">
              Play multiplayer games with friends, stream free music, watch live rooms, browse communities, movies, articles &amp; rising creators
            </p>
          </div>
        </div>

        {/* Clean Borderless 6-Hub Discover Launcher Strip (Big Custom Neon Logo + Larger Bold Name) */}
        <div className="grid grid-cols-3 gap-4 sm:grid-cols-4 xl:grid-cols-7">
          {[
            { label: 'Games', href: '/games', logo: '/logos/hub_games.webp' },
            { label: 'Music', href: '/music', logo: '/logos/hub_music.webp' },
            { label: 'Communities', href: '/communities', logo: '/logos/hub_communities.webp' },
            { label: 'Videos', href: '/?tab=videos', logo: '/logos/hub_videos.webp' },
            { label: 'Posts', href: '/posts', logo: '/logos/hub_posts.webp' },
            { label: 'Bazaar', href: '/bazaar', logo: '/logos/hub_bazaar.webp' },
            { label: 'Live', href: '/live', logo: '/logos/hub_videos.webp' },
          ].map((tile) => (
            <Link
              key={tile.label}
              href={tile.href}
              className="group flex flex-col items-center justify-center gap-2.5 rounded-2xl px-2 py-2.5 text-center transition-transform hover:scale-[1.05]"
            >
              <img
                src={tile.logo}
                alt={tile.label}
                width={76}
                height={76}
                loading="eager"
                className="h-[74px] w-[74px] shrink-0 rounded-[20px] object-cover shadow-xl transition-transform group-hover:scale-105"
              />
              <p className="text-[14px] font-black leading-tight text-fg">{tile.label}</p>
            </Link>
          ))}
        </div>

        {/* Prominent, Unobstructed Explore Search Bar */}
        <div ref={searchBoxRef} className="relative w-full max-w-[560px]">
          <div className="relative flex w-full items-center">
              <form onSubmit={handleSearchSubmit} className="relative flex w-full items-center">
                <Icon
                  name="search"
                  size="sm"
                  className="pointer-events-none absolute left-3.5 text-muted"
                />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onFocus={() => {
                    setSearchOpen(true);
                    setSuggestFocused(true);
                  }}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSuggestFocused(true);
                  }}
                  placeholder="Search videos, movies, #topics, @creators..."
                  aria-label="Search Explore"
                  className="h-10 w-full rounded-full border border-line bg-surface-2 pl-10 pr-20 text-sm text-fg placeholder:text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 transition-all"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => {
                      setSearchQuery('');
                      searchInputRef.current?.focus();
                    }}
                    className="absolute right-11 rounded-full p-1 text-muted hover:text-fg"
                  >
                    <Icon name="close" size={14} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleToggleSearch}
                  aria-label="Toggle search panel"
                  className={cn(
                    'absolute right-1.5 flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold transition-colors',
                    searchOpen
                      ? 'bg-primary text-white'
                      : 'bg-surface-3 text-fg hover:bg-primary hover:text-white',
                  )}
                  title={searchOpen ? 'Collapse search suggestions' : 'Open search suggestions'}
                >
                  <Icon name={searchOpen ? 'close' : 'search'} size={14} />
                </button>
              </form>

              {/* Rich Instant Thumbnail Suggestions Dropdown */}
              {suggestFocused && (
                <div className="absolute left-0 top-12 z-50 w-full min-w-[300px] sm:w-[460px] overflow-hidden rounded-2xl border border-line bg-surface-1 shadow-2xl">
                  <div className="flex items-center justify-between border-b border-line/70 px-4 py-2.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
                      {suggestions?.isTrendingFallback
                        ? 'Trending Suggestions'
                        : `Results for "${searchQuery.trim()}"`}
                    </span>
                    {suggestLoading && (
                      <span className="text-[11px] font-medium text-primary animate-pulse">
                        Searching...
                      </span>
                    )}
                  </div>

                  <div className="max-h-[70vh] overflow-y-auto p-3 space-y-4">
                    {/* Video Thumbnail Suggestions */}
                    {suggestions?.videos && suggestions.videos.length > 0 && (
                      <div>
                        <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-muted">
                          Videos
                        </p>
                        <div className="space-y-1.5">
                          {suggestions.videos.map((v) => {
                            const href = v.kind === 'LONG' ? `/watch/${v.id}` : `/video/${v.id}`;
                            return (
                              <Link
                                key={v.id}
                                href={href}
                                onClick={() => setSuggestFocused(false)}
                                className="group flex items-center gap-3 rounded-xl p-1.5 transition-colors hover:bg-surface-2"
                              >
                                <div className="relative aspect-video w-24 shrink-0 overflow-hidden rounded-lg bg-surface-2">
                                  <img
                                    src={v.thumbUrl || '/images/og-image.jpg'}
                                    alt={v.title}
                                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                                  />
                                  {v.durationMs > 0 && (
                                    <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1 py-0.5 text-[9px] font-bold tabular-nums text-white">
                                      {formatDuration(v.durationMs)}
                                    </span>
                                  )}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className="line-clamp-1 text-xs font-bold text-fg group-hover:text-primary transition-colors">
                                    {v.title}
                                  </p>
                                  <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted">
                                    <span className="truncate">
                                      @{v.author?.username || 'creator'}
                                    </span>
                                    <span>·</span>
                                    <span className="tabular-nums">{formatCount(v.viewCount)} views</span>
                                    {v.category?.name && (
                                      <span className="hidden sm:inline rounded bg-surface-3 px-1.5 py-0.5 text-[10px] text-fg/80">
                                        {v.category.name}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </Link>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Creator Suggestions */}
                    {suggestions?.users && suggestions.users.length > 0 && (
                      <div>
                        <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-muted">
                          Creators
                        </p>
                        <div className="grid grid-cols-2 gap-1.5">
                          {suggestions.users.map((u) => (
                            <Link
                              key={u.id}
                              href={`/@${u.username}`}
                              onClick={() => setSuggestFocused(false)}
                              className="flex items-center gap-2 rounded-xl p-1.5 hover:bg-surface-2 transition-colors"
                            >
                              <Avatar
                                src={resolveAvatarUrl(u.avatarKey)}
                                name={u.displayName}
                                verified={u.isVerified}
                                size="xs"
                              />
                              <div className="min-w-0">
                                <p className="truncate text-xs font-semibold text-fg">{u.displayName}</p>
                                <p className="truncate text-[10px] text-muted">@{u.username}</p>
                              </div>
                            </Link>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Topic / Hashtag Suggestions */}
                    {suggestions?.hashtags && suggestions.hashtags.length > 0 && (
                      <div>
                        <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-muted">
                          Trending Topics
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {suggestions.hashtags.map((tag) => (
                            <button
                              key={tag.id}
                              type="button"
                              onClick={() => {
                                handleSelectCategory(tag.slug || tag.name);
                                setSuggestFocused(false);
                              }}
                              className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2.5 py-1 text-xs font-semibold text-fg hover:border-primary hover:text-primary transition-colors"
                            >
                              <span>#{tag.name}</span>
                              {tag.postCount > 0 && (
                                <span className="text-[10px] text-muted tabular-nums">
                                  {formatCount(tag.postCount)}
                                </span>
                              )}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {suggestions &&
                      suggestions.videos.length === 0 &&
                      suggestions.users.length === 0 &&
                      suggestions.hashtags.length === 0 && (
                        <p className="py-6 text-center text-xs text-muted">
                          No instant matches yet — press Enter for full search.
                        </p>
                      )}
                  </div>

                  {searchQuery.trim() && (
                    <button
                      type="button"
                      onClick={handleSearchSubmit}
                      className="flex w-full items-center justify-center gap-1.5 border-t border-line bg-surface-2/80 py-2.5 text-xs font-bold text-primary hover:bg-surface-2 transition-colors"
                    >
                      <Icon name="search" size={14} />
                      See all results for &ldquo;{searchQuery.trim()}&rdquo;
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

        {/* Multi-Format XHARE Discovery Hub (Dynamic Taxonomy, Articles, Public Communities & Languages) */}
        <div className="mt-6">
          <ExploreDiscoverySections />
        </div>

        {/* Category Filter Pills Row */}
        <div className="mt-6 flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          <button
            type="button"
            onClick={() => handleSelectCategory('all')}
            className={cn(
              'shrink-0 rounded-full px-4 py-1.5 text-xs font-bold transition-all',
              selectedCategory === 'all'
                ? 'bg-primary text-white shadow-sm'
                : 'border border-line bg-surface-2 text-muted hover:text-fg',
            )}
          >
            All Categories
          </button>
          {categories.map((cat) => (
            <button
              key={cat.slug}
              type="button"
              onClick={() => handleSelectCategory(cat.slug)}
              className={cn(
                'inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold transition-all',
                selectedCategory === cat.slug
                  ? 'bg-fg text-bg shadow-sm'
                  : 'border border-line bg-surface-2 text-muted hover:border-fg/30 hover:text-fg',
              )}
            >
              <span>{cat.name}</span>
              {cat.count > 0 && (
                <span
                  className={cn(
                    'rounded-full px-1.5 py-0.5 text-[10px] tabular-nums',
                    selectedCategory === cat.slug ? 'bg-bg/20 text-bg' : 'bg-surface-3 text-muted',
                  )}
                >
                  {cat.count}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Trending Topics Ribbon */}
      {trendingHashtags.length > 0 && (
        <section className="mt-6">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-primary/15 text-primary">
                <Icon name="flame" size={14} />
              </span>
              <h2 className="text-base font-bold text-fg">Trending Topics</h2>
            </div>
            <span className="text-xs text-muted">Tap a topic to explore</span>
          </div>
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            {trendingHashtags.map((tag, idx) => (
              <button
                key={tag.id}
                type="button"
                onClick={() => handleSelectCategory(tag.slug || tag.name)}
                className={cn(
                  'group flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-left transition-all',
                  selectedCategory === (tag.slug || tag.name)
                    ? 'border-primary bg-primary/15 text-fg'
                    : 'border-line bg-surface-1 hover:border-primary/40 hover:bg-surface-2',
                )}
              >
                <span className="text-xs font-extrabold text-primary">#{idx + 1}</span>
                <div>
                  <p className="text-xs font-bold text-fg group-hover:text-primary transition-colors">
                    #{tag.name}
                  </p>
                  <p className="text-[10px] text-muted tabular-nums">
                    {formatCount(Math.max(tag.postCount, 1))} {tag.postCount === 1 ? 'video' : 'videos'}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {loading ? (
        <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {Array.from({ length: 10 }).map((_, i) => (
            <Skeleton key={i} className="aspect-[3/4] w-full rounded-xl" />
          ))}
        </div>
      ) : (
        <>
          {/* Category-Wise Shelves (Shown when "All Categories" is active!) */}
          {selectedCategory === 'all' && shelves.length > 0 && (
            <div className="mt-8 space-y-8">
              {shelves.map((shelf) => {
                const gradient =
                  CATEGORY_GRADIENTS[shelf.slug] ||
                  'from-primary/15 via-accent/10 to-transparent border-line';
                return (
                  <section
                    key={shelf.slug}
                    className={cn(
                      'rounded-2xl border bg-gradient-to-r p-4 sm:p-5',
                      gradient,
                    )}
                  >
                    <div className="mb-4 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <h2 className="text-lg font-bold text-fg">{shelf.name}</h2>
                        <Badge variant="default">
                          {shelf.count} {shelf.count === 1 ? 'video' : 'videos'}
                        </Badge>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleSelectCategory(shelf.slug)}
                        className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline"
                      >
                        See all
                        <Icon name="chevronRight" size={14} />
                      </button>
                    </div>
                    <div className="flex gap-3.5 overflow-x-auto pb-2 scrollbar-none snap-x scroll-smooth">
                      {shelf.videos.map((video) => (
                        <div key={video.id} className="w-[170px] sm:w-[200px] shrink-0 snap-start">
                          <VideoGridCard
                            video={video}
                            authorName={video.author?.username}
                          />
                        </div>
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          )}

          {/* Rising Creators & Trending Sounds Strip (Horizontally Scrollable) */}
          {selectedCategory === 'all' && (trendingCreators.length > 0 || trendingSounds.length > 0) && (
            <div className="mt-8 space-y-6">
              {trendingCreators.length > 0 && (
                <section className="rounded-2xl border border-line bg-surface-1 p-5">
                  <div className="mb-4 flex items-center justify-between">
                    <h2 className="text-base font-bold text-fg">Active Creators</h2>
                    <span className="text-xs text-muted">Scroll side to explore</span>
                  </div>
                  <div className="flex gap-3 overflow-x-auto pb-2 scrollbar-none">
                    {trendingCreators.slice(0, 12).map((c) => (
                      <Link
                        key={c.id}
                        href={`/@${c.username}`}
                        className="group flex w-[210px] shrink-0 items-center gap-3 rounded-xl border border-line/60 bg-surface-2/50 p-2.5 transition-all hover:border-primary/40 hover:bg-surface-2"
                      >
                        <Avatar
                          src={resolveAvatarUrl(c.avatarKey)}
                          name={c.displayName}
                          verified={c.isVerified}
                          size="md"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold text-fg group-hover:text-primary transition-colors">
                            {c.displayName}
                          </p>
                          <p className="truncate text-xs text-muted">
                            @{c.username} · {c.videoCount} {c.videoCount === 1 ? 'video' : 'videos'}
                          </p>
                        </div>
                      </Link>
                    ))}
                  </div>
                </section>
              )}

              {trendingSounds.length > 0 && (
                <section className="rounded-2xl border border-line bg-surface-1 p-5">
                  <div className="mb-4 flex items-center justify-between">
                    <h2 className="text-base font-bold text-fg">Trending Sounds</h2>
                    <span className="text-xs text-muted">Scroll side to explore</span>
                  </div>
                  <div className="flex gap-3 overflow-x-auto pb-2 scrollbar-none">
                    {trendingSounds.slice(0, 12).map((sound) => (
                      <Link
                        key={sound.id}
                        href={`/search?q=${encodeURIComponent(sound.title)}`}
                        className="flex w-[210px] shrink-0 items-center justify-between gap-3 rounded-xl border border-line/60 bg-surface-2/50 px-3 py-2.5 transition-colors hover:border-accent/40 hover:bg-surface-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent">
                            <Icon name="music" size="sm" />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-fg">{sound.title}</p>
                            <p className="truncate text-[11px] text-muted">{sound.artist}</p>
                          </div>
                        </div>
                        <span className="shrink-0 rounded-full bg-surface-3 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-muted">
                          {sound.useCount}
                        </span>
                      </Link>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}

          {/* Scrollable All / Filtered Discovery Feed */}
          <section className="mt-8">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <h2 className="text-lg font-bold text-fg">
                  {selectedCategory === 'all' ? 'Discover More Videos' : activeCategoryLabel}
                </h2>
                {selectedCategory !== 'all' && (
                  <button
                    type="button"
                    onClick={() => handleSelectCategory('all')}
                    className="rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-semibold text-muted hover:text-fg"
                  >
                    Clear filter ×
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'trending', label: 'Trending' },
                    { id: 'newest', label: 'Newest' },
                    { id: 'long', label: 'Movies & Long' },
                    { id: 'short', label: 'Short Clips' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setSortMode(mode.id)}
                    className={cn(
                      'rounded-full px-3 py-1 text-xs font-semibold transition-colors',
                      sortMode === mode.id
                        ? 'bg-primary text-white'
                        : 'bg-surface-1 border border-line text-muted hover:text-fg',
                    )}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            {allItems.length === 0 ? (
              <EmptyState
                icon="explore"
                title="No videos in this category yet"
                description="Try switching categories or browse all trending videos on Xhare."
                action={
                  <Button variant="primary" onClick={() => handleSelectCategory('all')}>
                    View All Categories
                  </Button>
                }
              />
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                  {allItems.map((video) => (
                    <VideoGridCard
                      key={video.id}
                      video={video}
                      authorName={video.author?.username}
                    />
                  ))}
                </div>

                {/* Infinite Scroll Sentinel & Load More Button */}
                <div ref={loadMoreRef} className="mt-8 flex justify-center">
                  {hasMore ? (
                    <Button
                      variant="secondary"
                      loading={loadingMore}
                      onClick={() =>
                        nextOffset !== null &&
                        void fetchExplore(selectedCategory, sortMode, nextOffset, true)
                      }
                    >
                      Load more videos
                    </Button>
                  ) : (
                    <p className="text-xs text-muted">
                      You&apos;ve explored all {allItems.length} published videos in this view.
                    </p>
                  )}
                </div>
              </>
            )}
          </section>
        </>
      )}
    </PageShell>
  );
}
