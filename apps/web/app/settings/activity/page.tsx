'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Badge, Button, EmptyState, Icon, useToast } from '@xhare/ui';
import { getApiBase } from '@/lib/api-base';
import { useAuth } from '@/lib/store';
import { cn, timeAgo } from '@/lib/utils';

type TabId = 'history' | 'reports' | 'liked' | 'saved' | 'comments' | 'games' | 'blocked';

interface ActivityPayload {
  watchHistory: Array<{
    id: string;
    videoId: string;
    watchedAt: string;
    watchDurationMs: number;
    progress: number;
    completed: boolean;
    video: { id: string; title: string; thumbUrl: string; kind: string; viewCount: number; author?: { username: string } | null };
  }>;
  reports: Array<{
    id: string;
    targetType: string;
    targetId: string;
    category: string;
    reason: string;
    details?: string | null;
    status: string;
    createdAt: string;
  }>;
  likedVideos: Array<{ likedAt: string; video: { id: string; title: string; thumbUrl: string; kind: string; author?: { username: string } | null } }>;
  likedPosts: Array<{ id: string; title: string; category: string; coverUrl: string; authorUsername: string; likedAt: string }>;
  likedSongs: Array<{ id: string; title: string; artistName: string; coverUrl: string; genre: string; likedAt: string }>;
  savedVideos: Array<{ savedAt: string; video: { id: string; title: string; thumbUrl: string; kind: string; author?: { username: string } | null } }>;
  savedPosts: Array<{ id: string; title: string; category: string; coverUrl: string; authorUsername: string; savedAt: string }>;
  comments: Array<{ id: string; kind: 'VIDEO' | 'POST'; targetId: string; targetTitle: string; body: string; createdAt: string }>;
  gameRecords: Array<{ id: string; gameId: string; score: number; won: boolean; mode: string; team?: string | null; playedAt: string }>;
  blockedUsers: Array<{ id: string; username: string; displayName: string; avatarUrl: string; blockedAt: string }>;
  stats: {
    totalWatched: number;
    totalReports: number;
    totalLiked: number;
    totalSaved: number;
    totalComments: number;
    totalGames: number;
    totalBlocked: number;
    totalSessions: number;
  };
}

function resolveImg(raw?: string | null): string {
  if (!raw) return '/images/og-image.jpg';
  if (raw.startsWith('http://') || raw.startsWith('https://')) {
    if (raw.includes('.backblazeb2.com') || raw.includes('.b-cdn.net')) {
      return `${getApiBase()}/media/image?url=${encodeURIComponent(raw)}&w=400`;
    }
    return raw;
  }
  if (raw.startsWith('/')) return raw;
  return `${getApiBase()}/media/view?key=${encodeURIComponent(raw)}&w=400`;
}

export default function SettingsActivityPage() {
  const toast = useToast();
  const accessToken = useAuth((s) => s.accessToken);
  const isLoggedIn = useAuth((s) => s.isLoggedIn);
  const [tab, setTab] = useState<TabId>('history');
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<ActivityPayload | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${getApiBase()}/users/me/activity`, {
        credentials: 'include',
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
      });
      if (!res.ok) {
        setData(null);
      } else {
        const json = await res.json();
        setData(json?.data ?? json);
      }
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    if (isLoggedIn) void load();
    else setLoading(false);
  }, [isLoggedIn, load]);

  const removeHistory = async (videoId: string) => {
    await fetch(`${getApiBase()}/users/me/history/${encodeURIComponent(videoId)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
    }).catch(() => {});
    setData((prev) =>
      prev
        ? {
            ...prev,
            watchHistory: prev.watchHistory.filter((h) => h.videoId !== videoId),
            stats: { ...prev.stats, totalWatched: Math.max(0, prev.stats.totalWatched - 1) },
          }
        : prev,
    );
    toast.success('Removed from watch history');
  };

  const clearHistory = async () => {
    await fetch(`${getApiBase()}/users/me/history`, {
      method: 'DELETE',
      credentials: 'include',
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
    }).catch(() => {});
    setData((prev) => (prev ? { ...prev, watchHistory: [], stats: { ...prev.stats, totalWatched: 0 } } : prev));
    toast.success('Watch history cleared');
  };

  const unblock = async (targetId: string, username: string) => {
    await fetch(`${getApiBase()}/users/block/${encodeURIComponent(targetId)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
    }).catch(() => {});
    setData((prev) =>
      prev
        ? {
            ...prev,
            blockedUsers: prev.blockedUsers.filter((u) => u.id !== targetId),
            stats: { ...prev.stats, totalBlocked: Math.max(0, prev.stats.totalBlocked - 1) },
          }
        : prev,
    );
    toast.success(`Unblocked @${username}`);
  };

  if (!isLoggedIn) {
    return (
      <div className="rounded-2xl border border-line bg-surface-1 p-8 text-center">
        <h1 className="text-xl font-bold text-fg">Your Activity &amp; Records</h1>
        <p className="mt-2 text-sm text-muted">Sign in to view your watch history, submitted reports, likes, saves, comments, and game records.</p>
        <Link href="/login" className="mt-4 inline-block">
          <Button variant="primary" size="sm">Log in</Button>
        </Link>
      </div>
    );
  }

  const tabs: Array<{ id: TabId; label: string; count: number }> = [
    { id: 'history', label: 'Watch History', count: data?.stats.totalWatched ?? 0 },
    { id: 'reports', label: 'My Reports', count: data?.stats.totalReports ?? 0 },
    { id: 'liked', label: 'Liked', count: data?.stats.totalLiked ?? 0 },
    { id: 'saved', label: 'Saved', count: data?.stats.totalSaved ?? 0 },
    { id: 'comments', label: 'Comments', count: data?.stats.totalComments ?? 0 },
    { id: 'games', label: 'Games', count: data?.stats.totalGames ?? 0 },
    { id: 'blocked', label: 'Blocked', count: data?.stats.totalBlocked ?? 0 },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-fg">Your Activity &amp; Records</h1>
          <p className="mt-0.5 text-xs text-muted">Everything you have watched, reported, liked, saved, commented, and played on XHARE.</p>
        </div>
        <Button size="sm" variant="secondary" onClick={() => void load()}>Refresh</Button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {[
          { label: 'Watched', value: data?.stats.totalWatched ?? 0 },
          { label: 'Reports', value: data?.stats.totalReports ?? 0 },
          { label: 'Likes & Saves', value: (data?.stats.totalLiked ?? 0) + (data?.stats.totalSaved ?? 0) },
          { label: 'Games Played', value: data?.stats.totalGames ?? 0 },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border border-line bg-surface-1 p-3.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted">{s.label}</p>
            <p className="mt-1 text-2xl font-black text-fg">{s.value}</p>
          </div>
        ))}
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-1.5">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              'rounded-full border px-3.5 py-1.5 text-xs font-bold transition-all',
              tab === t.id
                ? 'border-primary bg-primary text-white'
                : 'border-line bg-surface-1 text-muted hover:text-fg',
            )}
          >
            {t.label} ({t.count})
          </button>
        ))}
      </div>

      {loading ? (
        <div className="rounded-2xl border border-line bg-surface-1 p-10 text-center text-sm text-muted">Loading your activity records...</div>
      ) : !data ? (
        <EmptyState icon="history" title="Could not load activity" description="Please refresh or sign in again." />
      ) : tab === 'history' ? (
        <div className="space-y-3">
          {data.watchHistory.length > 0 && (
            <div className="flex justify-end">
              <Button size="sm" variant="secondary" leftIcon="trash" onClick={() => void clearHistory()}>
                Clear Watch History
              </Button>
            </div>
          )}
          {data.watchHistory.length === 0 ? (
            <EmptyState icon="history" title="No watch history yet" description="Videos you watch on Web or Mobile sync here automatically." />
          ) : (
            <div className="divide-y divide-line rounded-2xl border border-line bg-surface-1">
              {data.watchHistory.map((h) => (
                <div key={h.id} className="flex items-center gap-3 p-3">
                  <Link
                    href={h.video.kind === 'LONG' ? `/watch/${h.video.id}` : `/video/${h.video.id}`}
                    className="flex min-w-0 flex-1 items-center gap-3"
                  >
                    <img src={resolveImg(h.video.thumbUrl)} alt="" className="h-14 w-24 shrink-0 rounded-lg object-cover bg-surface-2" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-fg">{h.video.title}</p>
                      <p className="text-xs text-muted">
                        @{h.video.author?.username ?? 'creator'} · Watched {timeAgo(h.watchedAt)} · {Math.round((h.progress || 0) * 100)}%
                      </p>
                    </div>
                  </Link>
                  <button
                    onClick={() => void removeHistory(h.videoId)}
                    className="rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-danger"
                    title="Remove"
                  >
                    <Icon name="close" size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : tab === 'reports' ? (
        data.reports.length === 0 ? (
          <EmptyState icon="shield" title="No reports submitted" description="Any videos, posts, or accounts you report appear here with live moderation status." />
        ) : (
          <div className="space-y-2.5">
            {data.reports.map((r) => (
              <div key={r.id} className="rounded-2xl border border-line bg-surface-1 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="default">{r.targetType.toUpperCase()}</Badge>
                    <span className="text-sm font-bold text-fg">{r.category.replace(/_/g, ' ')}</span>
                  </div>
                  <Badge variant={r.status === 'RESOLVED' ? 'live' : 'creator'}>{r.status}</Badge>
                </div>
                {r.details && <p className="mt-2 text-xs text-muted">{r.details}</p>}
                <p className="mt-2 text-[11px] text-muted">
                  Ref: {r.id.slice(0, 12)} · Submitted {timeAgo(r.createdAt)}
                </p>
              </div>
            ))}
          </div>
        )
      ) : tab === 'liked' ? (
        <div className="space-y-3">
          {data.likedVideos.map((lv) => (
            <Link
              key={`lv-${lv.video.id}`}
              href={lv.video.kind === 'LONG' ? `/watch/${lv.video.id}` : `/video/${lv.video.id}`}
              className="flex items-center gap-3 rounded-2xl border border-line bg-surface-1 p-3 hover:border-primary/40"
            >
              <img src={resolveImg(lv.video.thumbUrl)} alt="" className="h-12 w-20 rounded-lg object-cover bg-surface-2" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-fg">{lv.video.title}</p>
                <p className="text-xs text-muted">Video · Liked {timeAgo(lv.likedAt)}</p>
              </div>
            </Link>
          ))}
          {data.likedPosts.map((lp) => (
            <Link
              key={`lp-${lp.id}`}
              href={`/posts/${lp.id}`}
              className="flex items-center gap-3 rounded-2xl border border-line bg-surface-1 p-3 hover:border-primary/40"
            >
              <img src={resolveImg(lp.coverUrl)} alt="" className="h-12 w-20 rounded-lg object-cover bg-surface-2" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-fg">{lp.title}</p>
                <p className="text-xs text-muted">Post · @{lp.authorUsername} · Liked {timeAgo(lp.likedAt)}</p>
              </div>
            </Link>
          ))}
          {data.likedSongs.map((ls) => (
            <Link
              key={`ls-${ls.id}`}
              href="/music"
              className="flex items-center gap-3 rounded-2xl border border-line bg-surface-1 p-3 hover:border-accent/40"
            >
              <img src={resolveImg(ls.coverUrl)} alt="" className="h-12 w-12 rounded-full object-cover bg-surface-2" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-fg">{ls.title}</p>
                <p className="text-xs text-muted">Song · {ls.artistName} · {ls.genre}</p>
              </div>
            </Link>
          ))}
          {data.likedVideos.length === 0 && data.likedPosts.length === 0 && data.likedSongs.length === 0 && (
            <EmptyState icon="heart" title="No liked items yet" description="Videos, posts, and songs you like will appear here." />
          )}
        </div>
      ) : tab === 'saved' ? (
        <div className="space-y-3">
          {data.savedVideos.map((sv) => (
            <Link
              key={`sv-${sv.video.id}`}
              href={sv.video.kind === 'LONG' ? `/watch/${sv.video.id}` : `/video/${sv.video.id}`}
              className="flex items-center gap-3 rounded-2xl border border-line bg-surface-1 p-3 hover:border-accent/40"
            >
              <img src={resolveImg(sv.video.thumbUrl)} alt="" className="h-12 w-20 rounded-lg object-cover bg-surface-2" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-fg">{sv.video.title}</p>
                <p className="text-xs text-muted">Video · Saved {timeAgo(sv.savedAt)}</p>
              </div>
            </Link>
          ))}
          {data.savedPosts.map((sp) => (
            <Link
              key={`sp-${sp.id}`}
              href={`/posts/${sp.id}`}
              className="flex items-center gap-3 rounded-2xl border border-line bg-surface-1 p-3 hover:border-accent/40"
            >
              <img src={resolveImg(sp.coverUrl)} alt="" className="h-12 w-20 rounded-lg object-cover bg-surface-2" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-fg">{sp.title}</p>
                <p className="text-xs text-muted">Post · @{sp.authorUsername} · Saved {timeAgo(sp.savedAt)}</p>
              </div>
            </Link>
          ))}
          {data.savedVideos.length === 0 && data.savedPosts.length === 0 && (
            <EmptyState icon="saved" title="No saved items yet" description="Bookmarked videos and articles appear here." />
          )}
        </div>
      ) : tab === 'comments' ? (
        data.comments.length === 0 ? (
          <EmptyState icon="comment" title="No comments yet" description="Comments you write on videos and articles appear here." />
        ) : (
          <div className="space-y-2.5">
            {data.comments.map((c) => (
              <Link
                key={c.id}
                href={c.kind === 'POST' ? `/posts/${c.targetId}` : `/watch/${c.targetId}`}
                className="block rounded-2xl border border-line bg-surface-1 p-3.5 hover:border-primary/40"
              >
                <p className="text-xs font-bold text-accent">
                  {c.kind === 'POST' ? 'Post' : 'Video'}: {c.targetTitle}
                </p>
                <p className="mt-1 text-sm text-fg">{c.body}</p>
                <p className="mt-1 text-[11px] text-muted">{timeAgo(c.createdAt)}</p>
              </Link>
            ))}
          </div>
        )
      ) : tab === 'games' ? (
        data.gameRecords.length === 0 ? (
          <EmptyState icon="gamepad" title="No game matches recorded" description="Play any of the 9 games in XHARE Arcade to build your record." />
        ) : (
          <div className="divide-y divide-line rounded-2xl border border-line bg-surface-1">
            {data.gameRecords.map((g) => (
              <div key={g.id} className="flex items-center justify-between p-3.5">
                <div>
                  <p className="text-sm font-extrabold uppercase text-fg">{g.gameId}</p>
                  <p className="text-xs text-muted">
                    {g.mode}{g.team ? ` · Team ${g.team}` : ''} · {timeAgo(g.playedAt)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-mono text-sm font-black text-accent">{g.score} pts</p>
                  <p className={cn('text-[11px] font-bold', g.won ? 'text-emerald-400' : 'text-muted')}>
                    {g.won ? 'Victory' : 'Completed'}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )
      ) : data.blockedUsers.length === 0 ? (
        <EmptyState icon="shield" title="No blocked accounts" description="Accounts you block will appear here so you can unblock them anytime." />
      ) : (
        <div className="divide-y divide-line rounded-2xl border border-line bg-surface-1">
          {data.blockedUsers.map((u) => (
            <div key={u.id} className="flex items-center justify-between p-3.5">
              <div>
                <p className="text-sm font-bold text-fg">{u.displayName}</p>
                <p className="text-xs text-muted">@{u.username} · Blocked {timeAgo(u.blockedAt)}</p>
              </div>
              <Button size="sm" variant="secondary" onClick={() => void unblock(u.id, u.username)}>
                Unblock
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
