'use client';

import { useEffect, useState } from 'react';

import { EmptyState, IconButton } from '@xhare/ui';

import { PageShell } from '@/components/PageShell';
import { VideoGridCard } from '@/components/VideoGridCard';
import { getApiBase } from '@/lib/api-base';
import { DATA_LAYER, getForYouFeed, getUserById } from '@/lib/mock/db';
import type { VideoView } from '@/lib/mock/types';
import { useAuth } from '@/lib/store';

/**
 * Liked videos grid. Reads authenticated user likes from PostgreSQL in API mode
 * and falls back cleanly when running in mock mode.
 */
export default function LikedPage() {
  const me = useAuth((s) => s.me);
  const accessToken = useAuth((s) => s.accessToken);
  const ensureAccessToken = useAuth((s) => s.ensureAccessToken);
  const [items, setItems] = useState<VideoView[]>(() =>
    DATA_LAYER === 'api' ? [] : getForYouFeed().items.slice(0, 8),
  );
  const [loading, setLoading] = useState(DATA_LAYER === 'api');

  useEffect(() => {
    if (DATA_LAYER !== 'api') return;
    let active = true;
    (async () => {
      if (!me) {
        setItems([]);
        setLoading(false);
        return;
      }
      try {
        const token = accessToken || (await ensureAccessToken());
        const res = await fetch(`${getApiBase()}/likes?limit=40`, {
          credentials: 'include',
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });
        if (res.ok && active) {
          const raw = await res.json();
          const rows = (raw?.data?.items || raw?.items || []) as Array<{ video?: any }>;
          const mapped: VideoView[] = rows
            .map((r) => r.video)
            .filter(Boolean)
            .map((v: any) => ({
              id: v.id,
              title: v.title || 'Untitled Video',
              caption: v.caption || '',
              description: v.description || v.caption || '',
              authorId: v.authorId || v.author?.id || '',
              kind: v.kind || 'SHORT',
              videoUrl: v.hlsKey || '',
              thumbUrl: v.thumbKey || '/images/og-image.jpg',
              durationMs: Number(v.durationMs || 0),
              soundId: v.soundId ?? null,
              isPinned: Boolean(v.isPinned),
              viewCount: Number(v.stats?.viewCount || 0),
              likeCount: Number(v.stats?.likeCount || 0),
              commentCount: Number(v.stats?.commentCount || 0),
              saveCount: Number(v.stats?.saveCount || 0),
              shareCount: Number(v.stats?.shareCount || 0),
              publishedAt: v.publishedAt || v.createdAt || new Date().toISOString(),
              hashtags: [],
              author: v.author,
            }));
          setItems(mapped);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [me, accessToken, ensureAccessToken]);

  const remove = async (id: string) => {
    setItems((prev) => prev.filter((video) => video.id !== id));
    if (DATA_LAYER === 'api' && me) {
      const token = accessToken || (await ensureAccessToken());
      await fetch(`${getApiBase()}/likes/${encodeURIComponent(id)}`, {
        method: 'POST',
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      }).catch(() => {});
    }
  };

  return (
    <PageShell>
      <h1 className="text-2xl font-bold text-fg">Liked</h1>
      <p className="mt-1 text-sm text-muted">Videos you have liked.</p>

      {!loading && items.length === 0 ? (
        <EmptyState
          icon="liked"
          title="No liked videos"
          description="Tap the heart on a video to like it."
        />
      ) : (
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {items.map((video) => (
            <div key={video.id} className="group relative">
              <VideoGridCard
                video={video}
                authorName={(video as any).author?.username || getUserById(video.authorId)?.username}
              />
              <div className="absolute right-2 top-2">
                <IconButton
                  icon="liked"
                  label="Unlike"
                  size="sm"
                  variant="filled"
                  active
                  onClick={() => void remove(video.id)}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </PageShell>
  );
}