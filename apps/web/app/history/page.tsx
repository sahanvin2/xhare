'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

import { Button, EmptyState, IconButton, useToast } from '@xhare/ui';

import { PageShell } from '@/components/PageShell';
import { Toggle } from '@/components/Toggle';
import { getApiBase } from '@/lib/api-base';
import { DATA_LAYER, getForYouFeed, getUserById } from '@/lib/mock/db';
import type { VideoView } from '@/lib/mock/types';
import { useAuth } from '@/lib/store';
import { formatCount, timeAgo } from '@/lib/utils';

const HISTORY_STORAGE_KEY = 'xhare_watch_history_v1';

/**
 * Watch history synced with PostgreSQL (`/users/me/activity` + `/users/me/history`)
 * with localStorage fallback for guests.
 */
export default function HistoryPage() {
  const toast = useToast();
  const accessToken = useAuth((s) => s.accessToken);
  const isLoggedIn = useAuth((s) => s.isLoggedIn);
  const [paused, setPaused] = useState(false);
  const [items, setItems] = useState<VideoView[]>(() =>
    DATA_LAYER === 'api' ? [] : getForYouFeed().items.slice(0, 10),
  );

  useEffect(() => {
    if (DATA_LAYER !== 'api') return;
    let localItems: VideoView[] = [];
    try {
      const saved = JSON.parse(localStorage.getItem(HISTORY_STORAGE_KEY) || '[]') as VideoView[];
      if (Array.isArray(saved)) localItems = saved;
    } catch {}

    if (!isLoggedIn) {
      setItems(localItems);
      return;
    }

    fetch(`${getApiBase()}/users/me/activity`, {
      credentials: 'include',
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        const payload = json?.data ?? json;
        const rows = Array.isArray(payload?.watchHistory) ? payload.watchHistory : [];
        const serverItems: VideoView[] = rows.map((h: any) => ({
          id: h.video.id,
          title: h.video.title || 'Untitled Video',
          thumbUrl: h.video.thumbUrl?.startsWith('http') || h.video.thumbUrl?.startsWith('/')
            ? h.video.thumbUrl
            : h.video.thumbUrl
              ? `${getApiBase()}/media/view?key=${encodeURIComponent(h.video.thumbUrl)}&w=400`
              : '/images/og-image.jpg',
          viewCount: Number(h.video.viewCount) || 0,
          publishedAt: h.watchedAt || h.video.createdAt || new Date().toISOString(),
          authorId: h.video.author?.id || '',
          author: h.video.author || undefined,
        })) as VideoView[];
        const seen = new Set(serverItems.map((v) => v.id));
        const merged = [...serverItems, ...localItems.filter((v) => !seen.has(v.id))];
        setItems(merged);
      })
      .catch(() => setItems(localItems));
  }, [accessToken, isLoggedIn]);

  const remove = (id: string) => {
    if (isLoggedIn) {
      fetch(`${getApiBase()}/users/me/history/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
      }).catch(() => {});
    }
    setItems((prev) => {
      const next = prev.filter((video) => video.id !== id);
      if (DATA_LAYER === 'api') {
        try {
          localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
        } catch {}
      }
      return next;
    });
  };

  return (
    <PageShell className="max-w-[900px]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-fg">Watch history</h1>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted">{paused ? 'Paused' : 'Recording'}</span>
            <Toggle checked={!paused} onChange={(value) => setPaused(!value)} label="Pause watch history" />
          </div>
          <Button
            variant="secondary"
            size="sm"
            leftIcon="trash"
            disabled={items.length === 0}
            onClick={() => {
              if (isLoggedIn) {
                fetch(`${getApiBase()}/users/me/history`, {
                  method: 'DELETE',
                  credentials: 'include',
                  headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
                }).catch(() => {});
              }
              setItems([]);
              if (DATA_LAYER === 'api') {
                try {
                  localStorage.removeItem(HISTORY_STORAGE_KEY);
                } catch {}
              }
              toast.success('Watch history cleared');
            }}
          >
            Clear all
          </Button>
        </div>
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon="history"
          title="No watch history"
          description="Videos you watch will appear here."
        />
      ) : (
        <div className="mt-6 divide-y divide-line rounded-lg border border-line bg-surface-1">
          {items.map((video) => {
            const author = video.author || (DATA_LAYER !== 'api' ? getUserById(video.authorId) : undefined);
            return (
              <div key={video.id} className="flex items-center gap-3 p-3">
                <Link href={`/watch/${encodeURIComponent(video.id)}`} className="flex min-w-0 flex-1 items-center gap-3">
                  <img
                    src={video.thumbUrl}
                    alt=""
                    className="h-16 w-12 shrink-0 rounded object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-1 text-sm font-semibold text-fg">{video.title}</p>
                    <p className="text-xs text-muted">
                      @{author?.username ?? 'creator'} · {formatCount(video.viewCount)} views ·{' '}
                      {timeAgo(video.publishedAt)}
                    </p>
                  </div>
                </Link>
                <IconButton icon="close" label="Remove from history" size="sm" onClick={() => remove(video.id)} />
              </div>
            );
          })}
        </div>
      )}
    </PageShell>
  );
}