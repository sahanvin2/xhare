'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Button, EmptyState, IconButton, Skeleton, useToast } from '@xhare/ui';
import { PageShell } from '@/components/PageShell';
import { VideoGridCard } from '@/components/VideoGridCard';
import { getApiBase } from '@/lib/api-base';
import type { PickerVideoItem } from '@/lib/post-types';
import type { VideoView } from '@/lib/mock/types';
import { useAuth } from '@/lib/store';

/**
 * Real database-backed Saved Videos page (zero mock/fake feed fallback).
 */
export default function SavedPage() {
  const me = useAuth((s) => s.me);
  const accessToken = useAuth((s) => s.accessToken);
  const toast = useToast();
  const [items, setItems] = useState<PickerVideoItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadSaved = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ scope: 'saved' });
      if (me?.id) qs.set('userId', me.id);
      const res = await fetch(`${getApiBase()}/posts/video-picker?${qs.toString()}`, {
        credentials: 'include',
        cache: 'no-store',
      });
      if (res.ok) {
        const raw = await res.json();
        setItems((raw?.data?.items || raw?.items || []) as PickerVideoItem[]);
      } else {
        setItems([]);
      }
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [me?.id]);

  useEffect(() => {
    void loadSaved();
  }, [loadSaved]);

  const remove = async (videoId: string) => {
    setItems((prev) => prev.filter((video) => video.id !== videoId));
    await fetch(`${getApiBase()}/saves/${encodeURIComponent(videoId)}`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify({}),
    }).catch(() => {});
    toast.success('Removed from saved videos');
  };

  return (
    <PageShell>
      <div className="mt-8 md:mt-12">
        <h1 className="text-2xl font-bold text-fg">Saved Videos</h1>
        <p className="mt-1 text-sm text-muted">
          Videos you have genuinely bookmarked on Xhare — also available when attaching videos to Posts.
        </p>

        {loading ? (
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="aspect-[9/14] w-full rounded-2xl" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="mt-8">
            <EmptyState
              icon="save"
              title="Nothing saved yet"
              description="Tap the bookmark icon on any video in For You or Xhare Watch to save it here."
              action={
                <Link href="/">
                  <Button variant="primary" className="rounded-full">
                    Browse Videos
                  </Button>
                </Link>
              }
            />
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {items.map((item) => {
              const mapped: VideoView = {
                id: item.id,
                authorId: item.author.id,
                title: item.title,
                caption: item.caption || item.title,
                description: item.caption || item.title,
                kind: item.kind === 'LONG' ? 'LONG' : 'SHORT',
                durationMs: item.durationMs,
                width: item.width,
                height: item.height,
                thumbUrl: item.thumbUrl || '/images/og-image.jpg',
                videoUrl: item.videoUrl || '',
                viewCount: item.views,
                likeCount: 0,
                commentCount: 0,
                shareCount: 0,
                saveCount: 1,
                hashtags: [],
                soundId: null,
                publishedAt: new Date().toISOString(),
                isPinned: false,
              };
              return (
                <div key={item.id} className="group relative">
                  <VideoGridCard video={mapped} authorName={item.author.username} />
                  <div className="absolute right-2 top-2">
                    <IconButton
                      icon="saved"
                      label="Remove from saved"
                      size="sm"
                      variant="filled"
                      onClick={() => void remove(item.id)}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </PageShell>
  );
}
