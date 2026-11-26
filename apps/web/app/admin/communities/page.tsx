'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Badge, Button, Icon, Skeleton, useToast } from '@xhare/ui';
import { getApiBase } from '@/lib/api-base';
import { useAuth } from '@/lib/store';
import { cn, formatCount, timeAgo } from '@/lib/utils';

interface AdminCommunityRow {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: string;
  privacy: string;
  avatarUrl?: string | null;
  bannerUrl?: string | null;
  creatorUsername: string;
  memberCount: number;
  postCount: number;
  approvalStatus: 'APPROVED' | 'PENDING_APPROVAL' | 'REJECTED' | string;
  requireRuleAcceptance?: boolean;
  requirePostApproval?: boolean;
  createdAt: string;
}

export default function AdminCommunitiesPage() {
  const me = useAuth((s) => s.me);
  const toast = useToast();
  const [items, setItems] = useState<AdminCommunityRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'ALL' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED'>('ALL');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = me?.id ? `?userId=${encodeURIComponent(me.id)}` : '';
      const res = await fetch(`${getApiBase()}/communities/admin/all${qs}`, {
        credentials: 'include',
        cache: 'no-store',
      });
      if (res.ok) {
        const raw = await res.json();
        setItems((raw?.data?.items || raw?.items || []) as AdminCommunityRow[]);
      }
    } finally {
      setLoading(false);
    }
  }, [me?.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const setApproval = async (id: string, status: 'APPROVED' | 'REJECTED' | 'PENDING_APPROVAL') => {
    const res = await fetch(`${getApiBase()}/communities/${encodeURIComponent(id)}/approval`, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: me?.id ?? 'usr_sahan', status }),
    });
    if (res.ok) {
      toast.success(`Community marked as ${status.replace('_', ' ')}`);
      await load();
    } else {
      toast.error('Failed to update community approval status.');
    }
  };

  const removeCommunity = async (id: string, slug: string) => {
    const res = await fetch(
      `${getApiBase()}/communities/${encodeURIComponent(id)}?userId=${encodeURIComponent(me?.id ?? 'usr_sahan')}`,
      { method: 'DELETE', credentials: 'include' },
    );
    if (res.ok) {
      toast.success(`Deleted r/${slug}`);
      await load();
    }
  };

  const pendingCount = items.filter((c) => c.approvalStatus === 'PENDING_APPROVAL').length;
  const shown =
    filter === 'ALL' ? items : items.filter((c) => c.approvalStatus === filter);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-fg">Community Approvals &amp; Governance</h1>
          <p className="text-sm text-muted">
            Super Admin &amp; Officer review queue for newly created communities, privacy auditing, and group moderation.
          </p>
        </div>
        <Button size="sm" variant="secondary" leftIcon="repost" onClick={() => void load()}>
          Refresh Queue
        </Button>
      </div>

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'ALL', label: `All (${items.length})` },
            { id: 'PENDING_APPROVAL', label: `Pending Approval (${pendingCount})` },
            {
              id: 'APPROVED',
              label: `Approved (${items.filter((c) => c.approvalStatus === 'APPROVED').length})`,
            },
            {
              id: 'REJECTED',
              label: `Rejected (${items.filter((c) => c.approvalStatus === 'REJECTED').length})`,
            },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={cn(
              'rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors',
              filter === tab.id
                ? 'bg-primary text-white'
                : 'border border-line bg-surface-1 text-muted hover:text-fg',
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full rounded-2xl" />
          <Skeleton className="h-24 w-full rounded-2xl" />
        </div>
      ) : shown.length === 0 ? (
        <div className="rounded-2xl border border-line bg-surface-1 p-10 text-center text-xs text-muted">
          No communities match this approval filter.
        </div>
      ) : (
        <div className="space-y-3">
          {shown.map((c) => (
            <div
              key={c.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-surface-1 p-4"
            >
              <div className="flex items-start gap-3 min-w-0 flex-1">
                {c.avatarUrl ? (
                  <img
                    src={c.avatarUrl}
                    alt={c.name}
                    className="h-12 w-12 shrink-0 rounded-xl border border-line object-cover"
                  />
                ) : (
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-primary">
                    <Icon name="communities" size="md" />
                  </span>
                )}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/communities?group=${encodeURIComponent(c.slug)}`}
                      className="text-sm font-extrabold text-fg hover:text-primary"
                    >
                      {c.name}
                    </Link>
                    <span className="text-xs font-semibold text-accent">r/{c.slug}</span>
                    <Badge icon={c.privacy === 'PRIVATE' ? 'lock' : 'globe'}>{c.privacy}</Badge>
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase',
                        c.approvalStatus === 'APPROVED'
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : c.approvalStatus === 'REJECTED'
                            ? 'bg-danger/15 text-danger'
                            : 'bg-amber-500/20 text-amber-300',
                      )}
                    >
                      {c.approvalStatus.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-muted">{c.description}</p>
                  <p className="mt-1 text-[11px] text-muted">
                    Founder: <strong>@{c.creatorUsername}</strong> · {c.category} ·{' '}
                    {formatCount(c.memberCount)} members · {c.postCount} posts · Created{' '}
                    {timeAgo(c.createdAt)}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {c.approvalStatus !== 'APPROVED' && (
                  <Button
                    size="sm"
                    variant="primary"
                    leftIcon="check"
                    onClick={() => void setApproval(c.id, 'APPROVED')}
                  >
                    Approve
                  </Button>
                )}
                {c.approvalStatus !== 'REJECTED' && (
                  <Button
                    size="sm"
                    variant="secondary"
                    leftIcon="close"
                    onClick={() => void setApproval(c.id, 'REJECTED')}
                  >
                    Reject
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  leftIcon="trash"
                  onClick={() => void removeCommunity(c.id, c.slug)}
                >
                  Delete
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
