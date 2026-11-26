'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

import { Button, EmptyState, IconButton, useToast } from '@xhare/ui';

import { PageShell } from '@/components/PageShell';
import { Toggle } from '@/components/Toggle';
import { DATA_LAYER, getForYouFeed, getUserById } from '@/lib/mock/db';
import type { VideoView } from '@/lib/mock/types';
import { formatCount, timeAgo } from '@/lib/utils';

const HISTORY_STORAGE_KEY = 'xhare_watch_history_v1';

/**
 * Watch history with pause toggle and clear action. Reads real watch history
 * entries in API mode and never seeds fake mock videos when NEXT_PUBLIC_DATA_LAYER=api.
 */
export default function HistoryPage() {
  const toast = useToast();
  const [paused, setPaused] = useState(false);
  const [items, setItems] = useState<VideoView[]>(() =>
    DATA_LAYER === 'api' ? [] : getForYouFeed().items.slice(0, 10),
  );

  useEffect(() => {
    if (DATA_LAYER !== 'api') return;
    try {
      const saved = JSON.parse(localStorage.getItem(HISTORY_STORAGE_KEY) || '[]') as VideoView[];
      if (Array.isArray(saved)) setItems(saved);
    } catch {
      setItems([]);
    }
  }, []);

  const remove = (id: string) => {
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