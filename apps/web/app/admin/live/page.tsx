'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Badge, Button, EmptyState, useToast } from '@xhare/ui';
import { adminFetch, useAdminToken } from '@/lib/admin-api';
import { formatCount } from '@/lib/utils';

interface AdminLiveRow {
  id: string;
  title: string;
  status: string;
  viewerCount: number;
  host?: { username: string; displayName: string };
  startedAt?: string | null;
  scheduledAt?: string | null;
}

/**
 * Live stream monitor backed directly by PostgreSQL (`/admin/live`).
 */
export default function AdminLivePage() {
  const token = useAdminToken();
  const toast = useToast();
  const [streams, setStreams] = useState<AdminLiveRow[]>([]);
  const [loading, setLoading] = useState(true);

  const loadStreams = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await adminFetch<AdminLiveRow[] | { items: AdminLiveRow[] }>('/admin/live', token);
      const list = Array.isArray(res) ? res : res?.items ?? [];
      setStreams(list);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load live streams');
    } finally {
      setLoading(false);
    }
  }, [token, toast]);

  useEffect(() => {
    void loadStreams();
  }, [loadStreams]);

  const endStream = async (id: string, username: string) => {
    try {
      await adminFetch(`/admin/live/${id}/end`, token, { method: 'POST' });
      setStreams((prev) => prev.map((s) => (s.id === id ? { ...s, status: 'ENDED' } : s)));
      toast.success(`Ended stream for @${username}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not end live stream');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-fg">Live monitor</h1>
          <p className="text-sm text-muted">Active &amp; scheduled broadcasts directly from PostgreSQL.</p>
        </div>
        <Button size="sm" variant="secondary" onClick={() => void loadStreams()} loading={loading}>
          Refresh
        </Button>
      </div>

      {streams.length === 0 ? (
        <EmptyState
          icon="live"
          title="No active live streams"
          description="Live broadcasts hosted on Xhare appear here in real time."
        />
      ) : (
        <div className="divide-y divide-line rounded-xl border border-line bg-surface-1">
          {streams.map((stream) => {
            const uname = stream.host?.username ?? 'host';
            const isLive = stream.status === 'LIVE';
            return (
              <div key={stream.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <Badge variant={isLive ? 'live' : 'default'}>{stream.status}</Badge>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-fg">@{uname}</p>
                  <p className="truncate text-xs text-muted">{stream.title}</p>
                </div>
                <div className="text-right">
                  <p className="text-sm tabular-nums text-fg">{formatCount(stream.viewerCount)} viewers</p>
                </div>
                <Link href={`/live/${stream.id}`}>
                  <Button size="sm" variant="secondary">
                    Inspect room
                  </Button>
                </Link>
                {isLive && (
                  <Button size="sm" variant="danger" onClick={() => void endStream(stream.id, uname)}>
                    End stream
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
