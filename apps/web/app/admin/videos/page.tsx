'use client';

import { useEffect, useState } from 'react';
import { Badge, Button, controlClass, useToast } from '@xhare/ui';
import { adminFetch, useAdminToken } from '@/lib/admin-api';

interface AdminVideoRow {
  id: string;
  title: string;
  caption: string;
  status: 'PUBLISHED' | 'RESTRICTED' | 'UNLISTED' | 'REMOVED' | 'DRAFT';
  visibility: string;
  kind: string;
  author: { id: string; username: string; displayName: string; isVerified: boolean };
  category: string;
  viewCount: number;
  likeCount: number;
  commentCount: number;
  completionRate: number;
  avgRating: number;
  ratingCount: number;
  reportCount: number;
  createdAt: string;
}

export default function AdminVideosPage() {
  const token = useAdminToken();
  const toast = useToast();
  const [items, setItems] = useState<AdminVideoRow[]>([]);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [syncingB2, setSyncingB2] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await adminFetch<{ items: AdminVideoRow[] }>(
        `/admin/videos?q=${encodeURIComponent(query)}&status=${encodeURIComponent(statusFilter)}`,
        token,
      );
      setItems(res.items ?? []);
    } catch {}
    setLoading(false);
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, statusFilter]);

  const setVideoStatus = async (id: string, status: AdminVideoRow['status']) => {
    try {
      await adminFetch(`/admin/videos/${id}/status`, token, {
        method: 'PATCH',
        body: JSON.stringify({ status, reason: `Officer status change -> ${status}` }),
      });
      setItems((prev) => prev.map((v) => (v.id === id ? { ...v, status } : v)));
      toast.success(`Video updated to ${status}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Action failed');
    }
  };

  const handleSyncB2 = async () => {
    setSyncingB2(true);
    try {
      const res = await adminFetch<{ recoveredCount: number }>('/admin/videos/sync-b2', token, {
        method: 'POST',
      });
      toast.success(
        res.recoveredCount > 0
          ? `Synced ${res.recoveredCount} video(s) from Bunny Stream (Library 817612) into PostgreSQL!`
          : 'All Bunny Stream videos are already synced cleanly.',
      );
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Bunny Stream sync failed');
    } finally {
      setSyncingB2(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-fg">Videos &amp; Uploader Governance</h1>
          <p className="text-sm text-muted">
            Inspect every uploaded video, Bunny Stream adaptive HLS qualities, views, star rating, and apply moderation statuses directly in PostgreSQL.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" onClick={handleSyncB2} loading={syncingB2}>
            Sync Bunny Stream
          </Button>
          <Button size="sm" onClick={load} loading={loading}>
            Refresh
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && load()}
          placeholder="Search title, caption, or @uploader..."
          className={`${controlClass} max-w-xs`}
        />
        {['ALL', 'PUBLISHED', 'RESTRICTED', 'UNLISTED', 'REMOVED'].map((st) => (
          <Button
            key={st}
            size="sm"
            variant={statusFilter === st ? 'primary' : 'secondary'}
            onClick={() => setStatusFilter(st)}
          >
            {st}
          </Button>
        ))}
      </div>

      <div className="space-y-3">
        {items.length === 0 ? (
          <p className="rounded-xl border border-line bg-surface-1 p-6 text-sm text-muted">
            No matching videos found.
          </p>
        ) : (
          items.map((video) => (
            <div
              key={video.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-surface-1 p-4"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant={
                      video.status === 'PUBLISHED'
                        ? 'creator'
                        : video.status === 'REMOVED'
                          ? 'live'
                          : 'default'
                    }
                  >
                    {video.status}
                  </Badge>
                  <span className="text-base font-bold text-fg">{video.title}</span>
                  <span className="text-xs text-muted">by @{video.author.username}</span>
                </div>
                <p className="truncate text-xs text-muted">{video.caption}</p>
                <div className="flex flex-wrap gap-3 text-xs text-fg">
                  <span>{video.viewCount.toLocaleString()} views</span>
                  <span>{video.likeCount.toLocaleString()} likes</span>
                  <span>{video.completionRate}% completion</span>
                  <span className="text-amber-400">
                    {video.avgRating > 0 ? `${video.avgRating} ★ (${video.ratingCount})` : 'No ratings'}
                  </span>
                  {video.reportCount > 0 && (
                    <span className="font-bold text-danger">{video.reportCount} report(s)</span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant="secondary" onClick={() => setVideoStatus(video.id, 'PUBLISHED')}>
                  Approve
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setVideoStatus(video.id, 'RESTRICTED')}>
                  18+ Restrict
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setVideoStatus(video.id, 'UNLISTED')}>
                  Unlist
                </Button>
                <Button size="sm" variant="danger" onClick={() => setVideoStatus(video.id, 'REMOVED')}>
                  Remove
                </Button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
