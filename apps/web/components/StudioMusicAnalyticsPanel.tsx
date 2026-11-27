'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Button, Icon } from '@xhare/ui';
import { InlineChart } from '@/components/InlineChart';
import { StatCard } from '@/components/StatCard';
import { getApiBase } from '@/lib/api-base';
import { resolveMusicUrl, useMusicStore } from '@/lib/music-store';
import { useAuth } from '@/lib/store';
import { formatCount } from '@/lib/utils';

interface MusicStudioAnalytics {
  summary: {
    totalTracks: number;
    totalPlays: number;
    totalListenMinutes: number;
    uniqueListeners: number;
    avgCompletionRate: number;
    totalLikes: number;
    totalShares: number;
    playlistCount: number;
  };
  dailySeries: Array<{ date: string; plays: number; listenMinutes: number }>;
  platforms: Array<{ name: string; count: number }>;
  tracks: Array<{
    id: string;
    title: string;
    artistName: string;
    genre: string;
    coverUrl: string;
    audioUrl: string;
    durationSec: number;
    playCount: number;
    likeCount: number;
    shareCount: number;
    listenMinutes: number;
    createdAt: string;
  }>;
}

export function StudioMusicAnalyticsPanel() {
  const accessToken = useAuth((s) => s.accessToken);
  const playTrack = useMusicStore((s) => s.playTrack);
  const [data, setData] = useState<MusicStudioAnalytics | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!accessToken) {
      setLoading(false);
      return;
    }
    fetch(`${getApiBase()}/music/studio/analytics?days=28`, {
      credentials: 'include',
      headers: { Authorization: `Bearer ${accessToken}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => setData(json?.data ?? json ?? null))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [accessToken]);

  if (loading) {
    return <div className="rounded-2xl border border-line bg-surface-1 p-8 text-sm text-muted">Loading Music Analytics...</div>;
  }

  const s = data?.summary;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-fg">Music &amp; Song Analytics</h2>
          <p className="text-xs text-muted">
            Live streams, total listen minutes, listener completion rates &amp; track engagement from XHARE Music (Web + Android App).
          </p>
        </div>
        <Link href="/music">
          <Button size="sm" variant="primary" leftIcon="upload" className="rounded-full">
            Upload New Song
          </Button>
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Total Streams" value={formatCount(s?.totalPlays ?? 0)} icon="headphones" trend={`${s?.totalTracks ?? 0} uploaded songs`} />
        <StatCard label="Listen Time" value={`${s?.totalListenMinutes ?? 0} min`} icon="waveform" trend={`${s?.avgCompletionRate ?? 0}% avg completion`} />
        <StatCard label="Song Likes" value={formatCount(s?.totalLikes ?? 0)} icon="like" trend={`${formatCount(s?.totalShares ?? 0)} shares`} />
        <StatCard label="Unique Listeners" value={formatCount(s?.uniqueListeners ?? 0)} icon="following" trend={`${s?.playlistCount ?? 0} playlists`} />
      </div>

      {data && data.dailySeries.length > 0 && (
        <div className="rounded-2xl border border-line bg-surface-1 p-4">
          <h3 className="mb-3 text-sm font-bold text-fg">14-Day Stream Trajectory</h3>
          <InlineChart
            data={data.dailySeries.map((d) => d.plays)}
            labels={data.dailySeries.map((d) => d.date.slice(5))}
          />
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-line bg-surface-1">
        <div className="border-b border-line px-4 py-3">
          <h3 className="text-sm font-bold text-fg">Your Uploaded Songs ({data?.tracks.length ?? 0})</h3>
        </div>
        {!data || data.tracks.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-semibold text-fg">You haven&apos;t uploaded any songs yet.</p>
            <Link href="/music" className="mt-2 inline-block text-xs font-bold text-primary hover:underline">
              Upload your first free track on XHARE Music →
            </Link>
          </div>
        ) : (
          <div className="divide-y divide-line/60">
            {data.tracks.map((t) => (
              <div key={t.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <img
                    src={resolveMusicUrl(t.coverUrl)}
                    alt={t.title}
                    className="h-11 w-11 rounded-lg border border-line object-cover"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-fg">{t.title}</p>
                    <p className="truncate text-xs text-muted">
                      {t.artistName} · {t.genre}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-4 text-xs">
                  <div className="text-right">
                    <p className="font-bold text-fg">{formatCount(t.playCount)} plays</p>
                    <p className="text-muted">{t.listenMinutes} mins</p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-primary">{formatCount(t.likeCount)} likes</p>
                    <p className="text-muted">{formatCount(t.shareCount)} shares</p>
                  </div>
                  <button
                    onClick={() =>
                      playTrack({
                        ...t,
                        uploaderId: '',
                        uploaderUsername: '',
                        uploaderDisplayName: t.artistName,
                        uploaderAvatarUrl: '',
                        uploaderVerified: false,
                        albumName: 'Single',
                        lyrics: '',
                        totalListenSec: Math.round(t.listenMinutes * 60),
                        liked: false,
                      })
                    }
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-2 text-fg hover:bg-primary hover:text-white"
                    title="Preview song"
                  >
                    <Icon name="play" size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
