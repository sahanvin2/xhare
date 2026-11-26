'use client';

import { useEffect, useState } from 'react';
import { Badge, Button, useToast } from '@xhare/ui';
import { TimeAgo } from '@/components/TimeAgo';
import { adminFetch, useAdminToken } from '@/lib/admin-api';

interface AppealRow {
  id: string;
  status: string;
  reason: string | null;
  decisionNote: string | null;
  createdAt: string;
  user?: { id: string; username: string; displayName: string };
  report?: { id: string; category: string; targetType: string; targetId: string };
}

export default function AppealsPage() {
  const token = useAdminToken();
  const toast = useToast();
  const [items, setItems] = useState<AppealRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    adminFetch<{ items: AppealRow[] }>('/admin/appeals', token)
      .then((res) => setItems(res.items ?? []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [token]);

  const dismissLocal = (id: string, approved: boolean) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
    toast.success(approved ? 'Appeal approved' : 'Appeal denied');
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-fg">Appeals &amp; Reinstatements</h1>
        <p className="text-sm text-muted">Senior Moderator officer queue for user &amp; video appeals.</p>
      </div>

      {loading ? (
        <p className="text-sm text-muted">Loading appeals...</p>
      ) : items.length === 0 ? (
        <p className="rounded-xl border border-line bg-surface-1 p-6 text-sm text-muted">
          No pending appeals in PostgreSQL.
        </p>
      ) : (
        <div className="space-y-3">
          {items.map((appeal) => (
            <div key={appeal.id} className="rounded-xl border border-line bg-surface-1 p-4">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-fg">
                  @{appeal.user?.username ?? 'user'}
                </span>
                <Badge>{appeal.report?.category ?? appeal.status}</Badge>
                <span className="ml-auto text-xs text-muted">
                  <TimeAgo iso={appeal.createdAt} />
                </span>
              </div>
              <p className="mt-2 text-sm text-fg">“{appeal.reason || 'No statement provided'}”</p>
              <div className="mt-3 flex gap-2">
                <Button size="sm" onClick={() => dismissLocal(appeal.id, true)}>
                  Approve
                </Button>
                <Button size="sm" variant="secondary" onClick={() => dismissLocal(appeal.id, false)}>
                  Deny
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
