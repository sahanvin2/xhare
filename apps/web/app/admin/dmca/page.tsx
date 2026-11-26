'use client';

import { useEffect, useState } from 'react';
import { Badge, Button, EmptyState, useToast } from '@xhare/ui';
import { TimeAgo } from '@/components/TimeAgo';
import { adminFetch, useAdminToken } from '@/lib/admin-api';

interface DmcaRow {
  id: string;
  videoId: string | null;
  workTitle: string | null;
  description: string | null;
  status: string;
  createdAt: string;
  claimant?: { id: string; username: string; displayName: string };
  video?: { id: string; title: string | null } | null;
}

export default function DmcaAdminPage() {
  const token = useAdminToken();
  const toast = useToast();
  const [claims, setClaims] = useState<DmcaRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    adminFetch<{ items: DmcaRow[] }>('/admin/dmca', token)
      .then((res) => setClaims(res.items ?? []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [token]);

  const updateLocal = (id: string, status: string) => {
    setClaims((prev) => prev.map((c) => (c.id === id ? { ...c, status } : c)));
    toast.success(`DMCA Claim marked ${status}`);
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-fg">DMCA &amp; Copyright Claims</h1>
        <p className="text-sm text-muted">
          Copyright Agent queue for takedown notices &amp; counter-claims (copyright@xhare.cc).
        </p>
      </div>

      {loading ? (
        <p className="text-sm text-muted">Loading copyright claims...</p>
      ) : claims.length === 0 ? (
        <EmptyState
          icon="shield"
          title="No DMCA claims"
          description="Submitted copyright notices and counter-claims will appear here."
        />
      ) : (
        <div className="divide-y divide-line rounded-xl border border-line bg-surface-1">
          {claims.map((claim) => (
            <div key={claim.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-fg">
                  {claim.workTitle || claim.description || 'Copyright Claim'}
                </p>
                <p className="text-xs text-muted">
                  Claimant: @{claim.claimant?.username ?? 'claimant'} · Video {claim.video?.title || claim.videoId || 'N/A'} ·{' '}
                  <TimeAgo iso={claim.createdAt} />
                </p>
              </div>
              <Badge variant={claim.status === 'RESOLVED' ? 'creator' : 'default'}>{claim.status}</Badge>
              <div className="flex gap-1.5">
                <Button size="sm" variant="secondary" onClick={() => updateLocal(claim.id, 'RESOLVED')}>
                  Resolve
                </Button>
                <Button size="sm" variant="ghost" onClick={() => updateLocal(claim.id, 'REJECTED')}>
                  Reject
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
