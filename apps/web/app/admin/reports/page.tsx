'use client';

import { useEffect, useState } from 'react';
import { Badge, Button, Modal, controlClass, useToast } from '@xhare/ui';
import { TimeAgo } from '@/components/TimeAgo';
import { adminFetch, useAdminToken } from '@/lib/admin-api';
import { cn } from '@/lib/utils';

type ModAction = 'approve' | 'remove' | 'age_restrict' | 'warn' | 'strike' | 'ban' | 'escalate';

interface ReportRow {
  id: string;
  targetType: string;
  targetId: string;
  category: string;
  reason?: string | null;
  details: string | null;
  status: string;
  priority: number;
  resolutionNote: string | null;
  createdAt: string;
  reportedBy?: { id: string; username: string; displayName: string } | null;
  handledBy?: { id: string; username: string } | null;
}

const ACTION_META: Record<ModAction, { label: string; description: string; danger?: boolean }> = {
  approve: { label: 'Approve / Dismiss', description: 'Dismiss report — no policy violation.' },
  remove: { label: 'Remove Content', description: 'Remove reported video or post immediately.', danger: true },
  age_restrict: { label: '18+ Restrict', description: 'Limit reach to verified adult viewers.' },
  warn: { label: 'Warn', description: 'Record formal warning in moderation log.' },
  strike: { label: 'Issue Strike', description: 'Issue formal community strike on target owner.', danger: true },
  ban: { label: 'Suspend User', description: 'Suspend target account immediately.', danger: true },
  escalate: { label: 'Escalate', description: 'Escalate to Senior Moderator.' },
};

const KEY_ACTIONS: Record<string, ModAction> = {
  a: 'approve',
  r: 'remove',
  l: 'age_restrict',
  w: 'warn',
  s: 'strike',
  b: 'ban',
  e: 'escalate',
};

export default function ReportsPage() {
  const token = useAdminToken();
  const toast = useToast();
  const [queue, setQueue] = useState<ReportRow[]>([]);
  const [statusFilter, setStatusFilter] = useState<'PENDING' | 'RESOLVED' | 'ALL'>('PENDING');
  const [index, setIndex] = useState(0);
  const [pendingAction, setPendingAction] = useState<ModAction | null>(null);
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const qs = statusFilter === 'ALL' ? '?status=ALL' : statusFilter === 'RESOLVED' ? '?status=RESOLVED' : '';
      const res = await adminFetch<{ items: ReportRow[] }>(`/admin/moderation/reports${qs}`, token);
      setQueue(res.items ?? []);
      setIndex(0);
    } catch {}
    setLoading(false);
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, statusFilter]);

  const current = queue[index];

  const applyAction = async (action: ModAction) => {
    if (!current) return;
    try {
      await adminFetch(`/admin/moderation/reports/${current.id}/resolve`, token, {
        method: 'POST',
        body: JSON.stringify({ action, reason: note.trim() }),
      });
      toast.success(`${ACTION_META[action].label} saved to PostgreSQL`);
      setPendingAction(null);
      setNote('');
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save resolution');
    }
  };

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT')) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === 'j') {
        setIndex((value) => (queue.length > 0 ? (value + 1) % queue.length : 0));
      } else if (key === 'k') {
        setIndex((value) => (queue.length > 0 ? (value - 1 + queue.length) % queue.length : 0));
      } else if (KEY_ACTIONS[key] && current) {
        event.preventDefault();
        setPendingAction(KEY_ACTIONS[key]!);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [queue.length, current]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-fg">Abuse &amp; Moderation Queue</h1>
          <p className="text-sm text-muted">
            Officer workspace — live PostgreSQL reports submitted from Feed &amp; Watch pages. Shortcuts:{' '}
            <kbd className="rounded bg-surface-2 px-1.5 py-0.5 text-xs">J</kbd>/<kbd className="rounded bg-surface-2 px-1.5 py-0.5 text-xs">K</kbd> navigate,{' '}
            <kbd className="rounded bg-surface-2 px-1.5 py-0.5 text-xs">A</kbd>/<kbd className="rounded bg-surface-2 px-1.5 py-0.5 text-xs">R</kbd>/<kbd className="rounded bg-surface-2 px-1.5 py-0.5 text-xs">S</kbd>/<kbd className="rounded bg-surface-2 px-1.5 py-0.5 text-xs">B</kbd> act.
          </p>
        </div>
        <div className="flex gap-1.5">
          {(['PENDING', 'RESOLVED', 'ALL'] as const).map((st) => (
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
      </div>

      {loading ? (
        <p className="text-sm text-muted">Loading live moderation queue...</p>
      ) : !current ? (
        <div className="rounded-xl border border-line bg-surface-1 p-6">
          <p className="text-sm font-semibold text-fg">Moderation queue is clear.</p>
          <p className="mt-1 text-xs text-muted">
            Any video or account reported via Share -&gt; Report or Watch -&gt; Report appears here automatically.
          </p>
        </div>
      ) : (
        <>
          <div className="rounded-xl border border-line bg-surface-1 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Badge variant={current.priority >= 10 ? 'live' : 'default'}>
                  Priority {current.priority}
                </Badge>
                <Badge variant={current.status === 'RESOLVED' ? 'creator' : 'default'}>
                  {current.status}
                </Badge>
                <span className="text-xs font-mono text-muted">
                  {current.targetType}:{current.targetId}
                </span>
              </div>
              <span className="text-xs text-muted">
                Item {index + 1} of {queue.length}
              </span>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-fg">
                Category: {current.category.replace(/_/g, ' ')}
              </h2>
              {current.reason && (
                <span className="rounded-full bg-primary/15 border border-primary/30 px-2.5 py-0.5 text-xs font-semibold text-primary">
                  {current.reason}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-muted">
              Reported by {current.reportedBy ? `@${current.reportedBy.username}` : 'Guest Visitor'} ·{' '}
              <TimeAgo iso={current.createdAt} />
            </p>
            <div className="mt-4 rounded-lg bg-surface-2 p-3">
              <p className="text-xs font-semibold text-muted">Reporter Details</p>
              <p className="mt-1 text-sm text-fg">{current.details || 'No additional notes provided.'}</p>
              {current.resolutionNote && (
                <p className="mt-2 border-t border-line pt-2 text-xs text-emerald-400">
                  Resolved by @{current.handledBy?.username ?? 'officer'}: {current.resolutionNote}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {(Object.keys(ACTION_META) as ModAction[]).map((action) => {
              const meta = ACTION_META[action];
              return (
                <Button
                  key={action}
                  size="sm"
                  variant={meta.danger ? 'danger' : 'secondary'}
                  onClick={() => setPendingAction(action)}
                >
                  {meta.label}
                </Button>
              );
            })}
          </div>
        </>
      )}

      <Modal
        open={pendingAction !== null}
        onClose={() => setPendingAction(null)}
        title={pendingAction ? ACTION_META[pendingAction].label : ''}
        description={pendingAction ? ACTION_META[pendingAction].description : ''}
        footer={
          <>
            <Button variant="ghost" onClick={() => setPendingAction(null)}>
              Cancel
            </Button>
            <Button
              variant={pendingAction && ACTION_META[pendingAction].danger ? 'danger' : 'primary'}
              disabled={!note.trim()}
              onClick={() => pendingAction && applyAction(pendingAction)}
            >
              Confirm &amp; Log
            </Button>
          </>
        }
      >
        <label htmlFor="mod-note" className="mb-1 block text-sm font-medium text-fg">
          Officer Audit Rationale (required)
        </label>
        <textarea
          id="mod-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={3}
          placeholder="Document the evidence and action taken..."
          className={cn(controlClass, 'resize-none')}
        />
      </Modal>
    </div>
  );
}
