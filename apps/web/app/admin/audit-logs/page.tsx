'use client';

import { useEffect, useState } from 'react';
import { Badge, Button } from '@xhare/ui';
import { TimeAgo } from '@/components/TimeAgo';
import { adminFetch, useAdminToken } from '@/lib/admin-api';

interface AuditResponse {
  audits: Array<{
    id: string;
    action: string;
    entityType: string;
    entityId: string | null;
    ip: string | null;
    createdAt: string;
    actor?: { username: string; displayName: string } | null;
  }>;
  modActions: Array<{
    id: string;
    actionType: string;
    targetType: string;
    targetId: string;
    reason: string | null;
    createdAt: string;
    moderator: { username: string; displayName: string };
  }>;
}

export default function AdminAuditLogsPage() {
  const token = useAdminToken();
  const [data, setData] = useState<AuditResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await adminFetch<AuditResponse>('/admin/audit-logs', token);
      setData(res);
    } catch {}
    setLoading(false);
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-fg">Security Audit &amp; Officer Action Logs</h1>
          <p className="text-sm text-muted">
            Immutable trail of every admin configuration change, role promotion, video takedown, strike, and suspension.
          </p>
        </div>
        <Button size="sm" onClick={load} loading={loading}>
          Refresh
        </Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-line bg-surface-1 p-4">
          <h2 className="mb-3 text-sm font-semibold text-fg">Officer Moderation Actions</h2>
          {!data || data.modActions.length === 0 ? (
            <p className="text-xs text-muted">No moderation actions logged yet.</p>
          ) : (
            <div className="space-y-2">
              {data.modActions.map((m) => (
                <div key={m.id} className="rounded-lg bg-surface-2 px-3 py-2 text-xs">
                  <div className="flex items-center justify-between">
                    <Badge variant="creator">{m.actionType}</Badge>
                    <span className="text-muted"><TimeAgo iso={m.createdAt} /></span>
                  </div>
                  <p className="mt-1 font-semibold text-fg">
                    @{m.moderator.username} -&gt; {m.targetType}:{m.targetId}
                  </p>
                  {m.reason && <p className="text-muted">{m.reason}</p>}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-line bg-surface-1 p-4">
          <h2 className="mb-3 text-sm font-semibold text-fg">System Audit Logs</h2>
          {!data || data.audits.length === 0 ? (
            <p className="text-xs text-muted">No system audit events yet.</p>
          ) : (
            <div className="space-y-2">
              {data.audits.map((a) => (
                <div key={a.id} className="rounded-lg bg-surface-2 px-3 py-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-accent">{a.action}</span>
                    <span className="text-muted"><TimeAgo iso={a.createdAt} /></span>
                  </div>
                  <p className="mt-1 text-fg">
                    @{a.actor?.username ?? 'system'} · {a.entityType} {a.entityId ? `(${a.entityId})` : ''}
                  </p>
                  {a.ip && <p className="font-mono text-[10px] text-muted">IP: {a.ip}</p>}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
