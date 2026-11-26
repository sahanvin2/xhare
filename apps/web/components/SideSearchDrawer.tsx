'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Avatar, Icon, useEscapeKey } from '@xhare/ui';
import { getApiBase } from '@/lib/api-base';
import { getSuggestedAccounts } from '@/lib/mock/db';
import type { PickerVideoItem, XharePostItem } from '@/lib/post-types';
import { useAuth, useEngagement } from '@/lib/store';
import { cn, formatCount, formatDuration } from '@/lib/utils';

interface SideSearchDrawerProps {
  open: boolean;
  onClose: () => void;
  sidebarCollapsed: boolean;
}

interface SearchUserResult {
  id: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  verified?: boolean;
  followerCount?: number;
}

interface SearchCommunityResult {
  id: string;
  slug: string;
  name: string;
  category: string;
  privacy: string;
  memberCount: number;
  avatarUrl?: string | null;
}

const RECENT_KEY = 'xhare_side_search_recent_v1';
const TRENDING_NICHES = ['xhare', 'cinema', 'srilanka', 'luts', 'tech', 'woodworking'];

/**
 * TikTok / Instagram-style slide-out Side Search Drawer anchored beside LeftSidebar.
 * Delivers instant live suggestions (Profiles, Videos, Posts, Communities),
 * plus a rich default discovery panel showing your Friends & Following profiles.
 */
export function SideSearchDrawer({
  open,
  onClose,
  sidebarCollapsed,
}: SideSearchDrawerProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const me = useAuth((s) => s.me);
  const followingMap = useEngagement((s) => s.following);
  const toggleFollow = useEngagement((s) => s.toggleFollow);

  const [query, setQuery] = useState('');
  const [recent, setRecent] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  const [usersRes, setUsersRes] = useState<SearchUserResult[]>([]);
  const [videosRes, setVideosRes] = useState<PickerVideoItem[]>([]);
  const [postsRes, setPostsRes] = useState<XharePostItem[]>([]);
  const [commsRes, setCommsRes] = useState<SearchCommunityResult[]>([]);
  const [allCreators, setAllCreators] = useState<SearchUserResult[]>([]);

  useEscapeKey(onClose, open);

  // Load recent search chips from localStorage + real creator directory on open
  useEffect(() => {
    if (!open) return;
    try {
      const saved = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
      if (Array.isArray(saved)) setRecent(saved.slice(0, 6));
    } catch {}
    window.setTimeout(() => inputRef.current?.focus(), 60);

    // Hydrate real creators & communities for default view
    const api = getApiBase();
    Promise.all([
      fetch(`${api}/search?q=&type=users&limit=12`, { credentials: 'include' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch(`${api}/communities`, { credentials: 'include' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]).then(([uRaw, cRaw]) => {
      const apiUsers =
        uRaw?.data?.users || uRaw?.users || uRaw?.data?.items || [];
      if (Array.isArray(apiUsers) && apiUsers.length > 0) {
        setAllCreators(
          apiUsers.map((u: any) => ({
            id: u.id,
            username: u.username,
            displayName: u.displayName || u.username,
            avatarUrl: u.avatarKey || u.avatarUrl || '',
            verified: Boolean(u.isVerified ?? u.verified),
            followerCount: Number(u.followerCount ?? u._count?.followers ?? 0),
          })),
        );
      } else {
        setAllCreators(
          getSuggestedAccounts().map((u) => ({
            id: u.id,
            username: u.username,
            displayName: u.displayName,
            avatarUrl: u.avatarUrl,
            verified: u.verified,
            followerCount: u.followerCount,
          })),
        );
      }
      const cItems = cRaw?.data?.items || cRaw?.items || [];
      if (Array.isArray(cItems)) setCommsRes(cItems.slice(0, 4));
    });
  }, [open]);

  const saveRecent = useCallback((term: string) => {
    const clean = term.trim();
    if (!clean) return;
    setRecent((prev) => {
      const next = [clean, ...prev.filter((item) => item.toLowerCase() !== clean.toLowerCase())].slice(0, 6);
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  // Live debounced multi-entity autocomplete search
  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setUsersRes([]);
      setVideosRes([]);
      setPostsRes([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const api = getApiBase();
        const encoded = encodeURIComponent(trimmed);
        const [searchRaw, videosRaw, postsRaw, commsRaw] = await Promise.all([
          fetch(`${api}/search?q=${encoded}&limit=6`, { credentials: 'include' })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null),
          fetch(`${api}/posts/video-picker?scope=all&q=${encoded}`, { credentials: 'include' })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null),
          fetch(`${api}/posts?q=${encoded}`, { credentials: 'include' })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null),
          fetch(`${api}/communities?q=${encoded}`, { credentials: 'include' })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null),
        ]);

        const rawUsers =
          searchRaw?.data?.users || searchRaw?.users || [];
        const matchedCreators: SearchUserResult[] = Array.isArray(rawUsers)
          ? rawUsers.map((u: any) => ({
              id: u.id,
              username: u.username,
              displayName: u.displayName || u.username,
              avatarUrl: u.avatarKey || u.avatarUrl || '',
              verified: Boolean(u.isVerified ?? u.verified),
              followerCount: Number(u.followerCount ?? u._count?.followers ?? 0),
            }))
          : [];

        // Also match local creator cache for instant feel
        const lower = trimmed.toLowerCase();
        const extraLocal = allCreators.filter(
          (u) =>
            !matchedCreators.some((m) => m.id === u.id) &&
            (u.username.toLowerCase().includes(lower) ||
              u.displayName.toLowerCase().includes(lower)),
        );

        setUsersRes([...matchedCreators, ...extraLocal].slice(0, 5));
        setVideosRes(((videosRaw?.data?.items || videosRaw?.items || []) as PickerVideoItem[]).slice(0, 4));
        setPostsRes(((postsRaw?.data?.items || postsRaw?.items || []) as XharePostItem[]).slice(0, 4));

        const cList = (commsRaw?.data?.items || commsRaw?.items || []) as SearchCommunityResult[];
        setCommsRes(
          cList
            .filter(
              (c) =>
                c.name.toLowerCase().includes(lower) ||
                c.slug.toLowerCase().includes(lower) ||
                c.category.toLowerCase().includes(lower),
            )
            .slice(0, 3),
        );
      } finally {
        setLoading(false);
      }
    }, 160);

    return () => window.clearTimeout(timer);
  }, [query, open, allCreators]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = query.trim();
    if (!clean) return;
    saveRecent(clean);
    onClose();
    router.push(`/search?q=${encodeURIComponent(clean)}`);
  };

  if (!open) return null;

  const friendsAndFollowing = allCreators.filter(
    (u) => (!me || u.id !== me.id) && Boolean(followingMap[u.id]),
  );
  const suggestedCreators = allCreators
    .filter((u) => (!me || u.id !== me.id) && !followingMap[u.id])
    .slice(0, 5);

  return (
    <>
      {/* Subtle click-away backdrop */}
      <div
        className="fixed inset-0 z-[170] bg-black/50 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Slide-out Side Search Panel right beside LeftSidebar */}
      <aside
        role="dialog"
        aria-label="Search Xhare"
        className={cn(
          'fixed top-0 bottom-0 z-[180] flex w-[360px] max-w-[calc(100vw-76px)] flex-col border-r border-line bg-bg/98 shadow-[18px_0_50px_rgba(0,0,0,0.65)] backdrop-blur-xl transition-all duration-200',
          sidebarCollapsed ? 'left-[76px]' : 'left-[240px]',
        )}
      >
        {/* Top Search Header */}
        <div className="border-b border-line p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/15 text-primary">
                <Icon name="search" size="sm" />
              </span>
              <h2 className="text-base font-extrabold text-fg">Search Xhare</h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close search panel"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-2 text-muted transition-colors hover:bg-surface-3 hover:text-fg"
            >
              <Icon name="close" size="sm" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="relative">
            <Icon
              name="search"
              size="sm"
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"
            />
            <input
              ref={inputRef}
              type="text"
              inputMode="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search creators, friends, videos, posts..."
              className="h-11 w-full rounded-2xl border border-line bg-surface-2 pl-10 pr-9 text-sm text-fg placeholder:text-muted focus:border-accent focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-fg"
                aria-label="Clear search"
              >
                <Icon name="close" size={12} />
              </button>
            )}
          </form>
        </div>

        {/* Scrollable Suggestions / Friends & Followers Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-5">
          {query.trim() ? (
            <>
              {loading && (
                <p className="py-3 text-center text-xs text-muted">Searching Xhare...</p>
              )}

              {/* Matching Profiles & Creators */}
              {usersRes.length > 0 && (
                <section className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted">
                    Creators &amp; Profiles
                  </p>
                  <div className="space-y-1.5">
                    {usersRes.map((u) => {
                      const isFollowing = Boolean(followingMap[u.id]);
                      return (
                        <div
                          key={u.id}
                          className="flex items-center justify-between gap-2 rounded-2xl border border-line/60 bg-surface-1/80 p-2.5 transition-colors hover:border-fg/25"
                        >
                          <Link
                            href={`/@${u.username}`}
                            onClick={() => {
                              saveRecent(query);
                              onClose();
                            }}
                            className="flex items-center gap-2.5 min-w-0 flex-1"
                          >
                            <Avatar
                              src={u.avatarUrl}
                              name={u.displayName}
                              verified={u.verified}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <p className="truncate text-xs font-bold text-fg">{u.displayName}</p>
                              <p className="truncate text-[11px] text-muted">
                                @{u.username}
                                {typeof u.followerCount === 'number' && u.followerCount > 0
                                  ? ` · ${formatCount(u.followerCount)} followers`
                                  : ''}
                              </p>
                            </div>
                          </Link>
                          <button
                            type="button"
                            onClick={() => toggleFollow(u.id)}
                            className={cn(
                              'shrink-0 rounded-full px-3 py-1 text-[11px] font-bold transition-colors',
                              isFollowing
                                ? 'border border-line bg-surface-2 text-fg'
                                : 'bg-primary text-white hover:bg-primary/90',
                            )}
                          >
                            {isFollowing ? 'Following' : 'Follow'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Matching Videos */}
              {videosRes.length > 0 && (
                <section className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted">
                    Videos
                  </p>
                  <div className="space-y-1.5">
                    {videosRes.map((v) => (
                      <Link
                        key={v.id}
                        href={v.kind === 'LONG' ? `/watch/${v.id}` : `/video/${v.id}`}
                        onClick={() => {
                          saveRecent(query);
                          onClose();
                        }}
                        className="flex items-center gap-2.5 rounded-2xl border border-line/60 bg-surface-1/80 p-2 transition-colors hover:border-primary/40"
                      >
                        <div className="relative h-12 w-20 shrink-0 overflow-hidden rounded-xl bg-black">
                          <img
                            src={v.thumbUrl || '/images/og-image.jpg'}
                            alt={v.title}
                            onError={(e) => {
                              if (!e.currentTarget.src.endsWith('/images/og-image.jpg')) {
                                e.currentTarget.src = '/images/og-image.jpg';
                              }
                            }}
                            className="h-full w-full object-cover"
                          />
                          {v.durationMs > 0 && (
                            <span className="absolute bottom-0.5 right-0.5 rounded bg-black/80 px-1 text-[9px] font-bold text-white">
                              {formatDuration(v.durationMs)}
                            </span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-1 text-xs font-bold text-fg">{v.title}</p>
                          <p className="truncate text-[10px] text-muted">
                            @{v.author.username} · {formatCount(v.views)} views
                          </p>
                        </div>
                      </Link>
                    ))}
                  </div>
                </section>
              )}

              {/* Matching Posts & Articles */}
              {postsRes.length > 0 && (
                <section className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted">
                    Posts &amp; Articles
                  </p>
                  <div className="space-y-1.5">
                    {postsRes.map((p) => (
                      <Link
                        key={p.id}
                        href={`/posts?post=${encodeURIComponent(p.id)}`}
                        onClick={() => {
                          saveRecent(query);
                          onClose();
                        }}
                        className="flex items-center gap-2.5 rounded-2xl border border-line/60 bg-surface-1/80 p-2 transition-colors hover:border-accent/40"
                      >
                        <img
                          src={p.coverUrl || p.videoPosterUrl || '/images/og-image.jpg'}
                          alt={p.title}
                          onError={(e) => {
                            if (!e.currentTarget.src.endsWith('/images/og-image.jpg')) {
                              e.currentTarget.src = '/images/og-image.jpg';
                            }
                          }}
                          className="h-11 w-16 shrink-0 rounded-xl object-cover bg-black"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-1 text-xs font-bold text-fg">{p.title}</p>
                          <p className="truncate text-[10px] text-muted">
                            {p.category} · @{p.author.username}
                          </p>
                        </div>
                      </Link>
                    ))}
                  </div>
                </section>
              )}

              {/* Matching Communities */}
              {commsRes.length > 0 && (
                <section className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted">
                    Communities
                  </p>
                  <div className="space-y-1.5">
                    {commsRes.map((c) => (
                      <Link
                        key={c.id}
                        href={`/communities?group=${encodeURIComponent(c.slug)}`}
                        onClick={() => {
                          saveRecent(query);
                          onClose();
                        }}
                        className="flex items-center justify-between gap-2 rounded-2xl border border-line/60 bg-surface-1/80 p-2.5 transition-colors hover:border-primary/40"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-fg">{c.name}</p>
                          <p className="truncate text-[10px] text-accent">
                            r/{c.slug} · {formatCount(c.memberCount)} members
                          </p>
                        </div>
                        <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[9px] font-bold text-muted">
                          {c.privacy}
                        </span>
                      </Link>
                    ))}
                  </div>
                </section>
              )}

              {!loading &&
                usersRes.length === 0 &&
                videosRes.length === 0 &&
                postsRes.length === 0 &&
                commsRes.length === 0 && (
                  <p className="py-8 text-center text-xs text-muted">
                    No instant matches for &ldquo;{query}&rdquo;. Press Enter to search all of Xhare.
                  </p>
                )}

              <button
                type="button"
                onClick={() => {
                  saveRecent(query);
                  onClose();
                  router.push(`/search?q=${encodeURIComponent(query.trim())}`);
                }}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-primary/35 bg-primary/10 py-2.5 text-xs font-bold text-primary transition-colors hover:bg-primary hover:text-white"
              >
                <Icon name="search" size="sm" />
                See all results for &ldquo;{query.trim()}&rdquo;
              </button>
            </>
          ) : (
            <>
              {/* Recent Searches */}
              {recent.length > 0 && (
                <section className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-muted">
                      Recent Searches
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setRecent([]);
                        try {
                          localStorage.removeItem(RECENT_KEY);
                        } catch {}
                      }}
                      className="text-[11px] font-semibold text-muted hover:text-fg"
                    >
                      Clear
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {recent.map((item) => (
                      <button
                        key={item}
                        type="button"
                        onClick={() => setQuery(item)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-3 py-1 text-xs font-semibold text-fg hover:border-accent hover:text-accent"
                      >
                        <Icon name="clock" size={11} className="text-muted" />
                        {item}
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* Your Friends & Following Profiles */}
              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted">
                    Friends &amp; Following
                  </p>
                  <Link
                    href="/friends"
                    onClick={onClose}
                    className="text-[11px] font-semibold text-accent hover:underline"
                  >
                    View all
                  </Link>
                </div>

                {friendsAndFollowing.length === 0 ? (
                  <p className="rounded-2xl border border-line/60 bg-surface-1/60 p-3 text-xs text-muted">
                    Follow creators below to keep your friends &amp; favorite profiles right here for instant access.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {friendsAndFollowing.slice(0, 5).map((u) => (
                      <div
                        key={u.id}
                        className="flex items-center justify-between gap-2 rounded-2xl border border-line/60 bg-surface-1/80 p-2.5"
                      >
                        <Link
                          href={`/@${u.username}`}
                          onClick={onClose}
                          className="flex items-center gap-2.5 min-w-0 flex-1"
                        >
                          <Avatar
                            src={u.avatarUrl}
                            name={u.displayName}
                            verified={u.verified}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-fg">{u.displayName}</p>
                            <p className="truncate text-[11px] text-muted">@{u.username}</p>
                          </div>
                        </Link>
                        <div className="flex items-center gap-1">
                          <Link
                            href="/messages"
                            onClick={onClose}
                            title="Message"
                            className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-2 text-muted hover:text-accent"
                          >
                            <Icon name="messages" size={12} />
                          </Link>
                          <Link
                            href={`/@${u.username}`}
                            onClick={onClose}
                            className="rounded-full bg-surface-2 px-2.5 py-1 text-[10px] font-bold text-fg hover:bg-primary hover:text-white"
                          >
                            Profile
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Suggested Creators & Profiles */}
              {suggestedCreators.length > 0 && (
                <section className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted">
                    Suggested Creators
                  </p>
                  <div className="space-y-1.5">
                    {suggestedCreators.map((u) => (
                      <div
                        key={u.id}
                        className="flex items-center justify-between gap-2 rounded-2xl border border-line/60 bg-surface-1/70 p-2.5 transition-colors hover:border-fg/25"
                      >
                        <Link
                          href={`/@${u.username}`}
                          onClick={onClose}
                          className="flex items-center gap-2.5 min-w-0 flex-1"
                        >
                          <Avatar
                            src={u.avatarUrl}
                            name={u.displayName}
                            verified={u.verified}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-fg">{u.displayName}</p>
                            <p className="truncate text-[11px] text-muted">@{u.username}</p>
                          </div>
                        </Link>
                        <button
                          type="button"
                          onClick={() => toggleFollow(u.id)}
                          className="shrink-0 rounded-full bg-primary px-3 py-1 text-[11px] font-bold text-white hover:bg-primary/90"
                        >
                          Follow
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Trending Niches */}
              <section className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted">
                  Trending Niches &amp; Tags
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {TRENDING_NICHES.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => setQuery(tag)}
                      className="rounded-full border border-line bg-surface-1 px-3 py-1 text-xs font-semibold text-accent hover:border-accent hover:bg-accent/10"
                    >
                      #{tag}
                    </button>
                  ))}
                </div>
              </section>
            </>
          )}
        </div>
      </aside>
    </>
  );
}
