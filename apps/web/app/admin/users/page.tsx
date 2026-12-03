'use client';

import { useEffect, useMemo, useState } from 'react';
import { Avatar, Badge, Button, FormField, Modal, PasswordInput, Select, controlClass, useToast } from '@xhare/ui';
import { TimeAgo } from '@/components/TimeAgo';
import { RoleKey } from '@xhare/config';
import { adminFetch, useAdminToken } from '@/lib/admin-api';
import { cn } from '@/lib/utils';

const ALL_ROLES = Object.values(RoleKey);

const STAFF_SET = new Set([
  'SUPER_ADMIN',
  'ADMIN',
  'COMMUNITY_MODERATOR',
  'SENIOR_MODERATOR',
  'COPYRIGHT_AGENT',
  'SUPPORT_AGENT',
  'LIVE_MODERATOR',
]);

interface AdminUserRow {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  phone: string | null;
  role: string;
  roles: string[];
  strikes: number;
  videoCount: number;
  followerCount: number;
  isVerified: boolean;
  avatarKey?: string | null;
  isSuspended: boolean;
  createdAt: string;
}

interface UserDetailResponse extends AdminUserRow {
  strikesReceived?: Array<{ id: string; severity: string; reason: string; createdAt: string }>;
  auditLogs?: Array<{ id: string; action: string; createdAt: string }>;
}

export default function AdminUsersPage() {
  const token = useAdminToken();
  const toast = useToast();
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [stats, setStats] = useState<{ total: number; withAvatar: number; verified: number } | null>(null);
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'all' | 'officers'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<UserDetailResponse | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [newOfficer, setNewOfficer] = useState({
    username: '',
    displayName: '',
    email: '',
    password: '',
    role: 'COMMUNITY_MODERATOR',
  });
  const [creating, setCreating] = useState(false);

  const loadUsers = async () => {
    try {
      // Load every page (100 per request) so the list is never capped at 50.
      const list: AdminUserRow[] = [];
      let cursor: string | null = null;
      for (let page = 0; page < 50; page += 1) {
        const qs: string = `/admin/users?limit=100&q=${encodeURIComponent(query)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
        const res: { items: AdminUserRow[]; total?: number; stats?: { total: number; withAvatar: number; verified: number }; nextCursor?: string | null; hasMore?: boolean } = await adminFetch(qs, token);
        list.push(...(res.items ?? []));
        if (page === 0) {
          if (typeof res.total === 'number') setTotal(res.total);
          if (res.stats) setStats(res.stats);
        }
        if (!res.hasMore || !res.nextCursor) break;
        cursor = res.nextCursor;
      }
      setUsers(list);
      if (!selectedId && list[0]) setSelectedId(list[0].id);
    } catch {}
  };

  useEffect(() => {
    void loadUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => {
    if (!selectedId || !token) return;
    adminFetch<UserDetailResponse>(`/admin/users/${selectedId}`, token)
      .then((d) => setDetail(d))
      .catch(() => setDetail(null));
  }, [selectedId, token]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return users.filter((u) => {
      if (tab === 'officers' && !u.roles.some((r) => STAFF_SET.has(r))) return false;
      if (!term) return true;
      return (
        u.username.toLowerCase().includes(term) ||
        u.displayName.toLowerCase().includes(term) ||
        (u.email?.toLowerCase().includes(term) ?? false)
      );
    });
  }, [users, query, tab]);

  const selected = filtered.find((u) => u.id === selectedId) ?? filtered[0] ?? null;

  const handleAssignRole = async (userId: string, role: string) => {
    try {
      await adminFetch(`/admin/users/${userId}/roles`, token, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, role, roles: [role] } : u)));
      toast.success(`Role updated to ${role}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update role');
    }
  };

  const handleKillSessions = async (userId: string) => {
    try {
      await adminFetch(`/admin/users/${userId}/sessions/kill`, token, { method: 'POST' });
      toast.success('All active sessions revoked');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to revoke sessions');
    }
  };

  const handleToggleSuspend = async (user: AdminUserRow) => {
    try {
      const next = !user.isSuspended;
      await adminFetch(`/admin/users/${user.id}/suspend`, token, {
        method: 'PATCH',
        body: JSON.stringify({ suspended: next, reason: next ? 'Admin suspension' : 'Admin reinstate' }),
      });
      setUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, isSuspended: next } : u)));
      toast.success(next ? `Suspended @${user.username}` : `Reinstated @${user.username}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed updating suspension state');
    }
  };

  const handleCreateOfficer = async () => {
    setCreating(true);
    try {
      await adminFetch('/admin/users', token, {
        method: 'POST',
        body: JSON.stringify(newOfficer),
      });
      toast.success(`Created officer @${newOfficer.username} (${newOfficer.role})`);
      setCreateOpen(false);
      setNewOfficer({
        username: '',
        displayName: '',
        email: '',
        password: '',
        role: 'COMMUNITY_MODERATOR',
      });
      await loadUsers();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not create officer');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-fg">Users &amp; Trust / Moderation Officers</h1>
          <p className="text-sm text-muted">
            Manage community members, appoint Moderation / Copyright / Support Officers, suspend accounts, and inspect strikes &amp; audit logs.
          </p>
        </div>
        <Button size="sm" leftIcon="plus" onClick={() => setCreateOpen(true)}>
          Add Officer / User
        </Button>
      </div>

      {stats && (
        <div className="grid grid-cols-3 gap-3">
          {[
            { label: 'Total users', value: stats.total },
            { label: 'With profile photo', value: stats.withAvatar },
            { label: 'Verified', value: stats.verified },
          ].map((c) => (
            <div key={c.label} className="rounded-xl border border-line bg-surface-1 px-4 py-3">
              <p className="text-2xl font-black text-fg">{c.value.toLocaleString()}</p>
              <p className="text-xs text-muted">{c.label}</p>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant={tab === 'all' ? 'primary' : 'secondary'} onClick={() => setTab('all')}>
          All Users ({total ?? users.length})
        </Button>
        <Button size="sm" variant={tab === 'officers' ? 'primary' : 'secondary'} onClick={() => setTab('officers')}>
          Staff &amp; Officers ({users.filter((u) => u.roles.some((r) => STAFF_SET.has(r))).length})
        </Button>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search username or display name..."
          className={`${controlClass} max-w-xs`}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="max-h-[65vh] divide-y divide-line overflow-y-auto rounded-xl border border-line bg-surface-1">
          {filtered.map((user) => (
            <button
              key={user.id}
              type="button"
              onClick={() => setSelectedId(user.id)}
              className={cn(
                'flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-2',
                user.id === selected?.id && 'bg-surface-2',
              )}
            >
              <Avatar src={user.avatarKey ?? undefined} name={user.displayName} verified={user.isVerified} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-fg">
                  {user.displayName} <span className="text-xs font-normal text-muted">@{user.username}</span>
                </p>
                <p className="text-xs text-muted">
                  {user.videoCount} videos · {user.followerCount} followers
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {user.isSuspended && <Badge variant="live">SUSPENDED</Badge>}
                <Badge variant={STAFF_SET.has(user.role) ? 'creator' : 'default'}>{user.role}</Badge>
              </div>
            </button>
          ))}
        </div>

        {selected ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-line bg-surface-1 p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Avatar src={selected.avatarKey ?? undefined} name={selected.displayName} verified={selected.isVerified} size="lg" />
                  <div>
                    <p className="text-base font-bold text-fg">{selected.displayName}</p>
                    <p className="text-xs text-muted">@{selected.username}</p>
                  </div>
                </div>
                {selected.isSuspended && <Badge variant="live">SUSPENDED</Badge>}
              </div>

              <dl className="mt-4 space-y-2 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted">Masked Email</dt>
                  <dd className="text-fg">{selected.email ?? '—'}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">Videos / Strikes</dt>
                  <dd className="text-fg">
                    {selected.videoCount} videos · {selected.strikes} strikes
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">Joined</dt>
                  <dd className="text-fg">
                    <TimeAgo iso={selected.createdAt} />
                  </dd>
                </div>
              </dl>

              <div className="mt-4">
                <label htmlFor="user-role" className="mb-1 block text-xs font-semibold text-muted">
                  Assign Platform Role / Officer Authority
                </label>
                <Select
                  id="user-role"
                  value={selected.role}
                  options={ALL_ROLES.map((r) => ({ value: r, label: r }))}
                  onChange={(role) => handleAssignRole(selected.id, role)}
                  aria-label="User role"
                />
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" onClick={() => handleToggleSuspend(selected)}>
                  {selected.isSuspended ? 'Reinstate Account' : 'Suspend Account'}
                </Button>
                <Button size="sm" variant="danger" onClick={() => handleKillSessions(selected.id)}>
                  Kill Active Sessions
                </Button>
              </div>
            </div>

            <div className="rounded-xl border border-line bg-surface-1 p-4">
              <h2 className="text-sm font-semibold text-fg">Strikes &amp; Audit Events</h2>
              {(detail?.strikesReceived?.length ?? 0) === 0 && (detail?.auditLogs?.length ?? 0) === 0 ? (
                <p className="mt-2 text-xs text-muted">Clean account — zero strikes or audit warnings.</p>
              ) : (
                <div className="mt-2 space-y-2 text-xs">
                  {(detail?.strikesReceived ?? []).map((st) => (
                    <div key={st.id} className="rounded-lg bg-danger/10 p-2">
                      <p className="font-bold text-danger">STRIKE: {st.severity}</p>
                      <p className="text-fg">{st.reason}</p>
                    </div>
                  ))}
                  {(detail?.auditLogs ?? []).slice(0, 6).map((a) => (
                    <div key={a.id} className="rounded-lg bg-surface-2 px-3 py-1.5">
                      <span className="font-semibold text-fg">{a.action}</span>{' '}
                      <span className="text-muted">· <TimeAgo iso={a.createdAt} /></span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-line bg-surface-1 p-6 text-sm text-muted">
            Select a member or officer to manage permissions.
          </div>
        )}
      </div>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Appoint Officer / Create Staff Account"
        description="Creates an account directly in PostgreSQL and sends a Welcome Email."
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button loading={creating} onClick={handleCreateOfficer}>
              Create Officer
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <FormField label="Username" htmlFor="off-user" required>
            <input
              id="off-user"
              value={newOfficer.username}
              onChange={(e) => setNewOfficer((p) => ({ ...p, username: e.target.value.toLowerCase() }))}
              placeholder="mod_kavinda"
              className={controlClass}
            />
          </FormField>
          <FormField label="Display Name" htmlFor="off-name" required>
            <input
              id="off-name"
              value={newOfficer.displayName}
              onChange={(e) => setNewOfficer((p) => ({ ...p, displayName: e.target.value }))}
              placeholder="Kavinda Safety Officer"
              className={controlClass}
            />
          </FormField>
          <FormField label="Email" htmlFor="off-email" required>
            <input
              id="off-email"
              type="email"
              value={newOfficer.email}
              onChange={(e) => setNewOfficer((p) => ({ ...p, email: e.target.value }))}
              placeholder="officer@xhare.cc"
              className={controlClass}
            />
          </FormField>
          <FormField label="Password" htmlFor="off-pass" helper="Minimum 10 characters; generate or enter a unique temporary password." required>
            <div className="flex gap-2">
              <div className="flex-1">
                <PasswordInput
                  id="off-pass"
                  value={newOfficer.password}
                  onChange={(e) => setNewOfficer((p) => ({ ...p, password: e.target.value }))}
                />
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*';
                  const bytes = new Uint8Array(16);
                  window.crypto.getRandomValues(bytes);
                  const generated = Array.from(bytes, (b) => chars[b % chars.length]).join('');
                  setNewOfficer((p) => ({ ...p, password: generated }));
                }}
              >
                Generate
              </Button>
            </div>
          </FormField>
          <div>
            <label htmlFor="off-role" className="mb-1 block text-xs font-semibold text-muted">
              Officer Role
            </label>
            <Select
              id="off-role"
              value={newOfficer.role}
              options={[
                { value: 'COMMUNITY_MODERATOR', label: 'COMMUNITY_MODERATOR' },
                { value: 'SENIOR_MODERATOR', label: 'SENIOR_MODERATOR' },
                { value: 'COPYRIGHT_AGENT', label: 'COPYRIGHT_AGENT (DMCA)' },
                { value: 'SUPPORT_AGENT', label: 'SUPPORT_AGENT' },
                { value: 'LIVE_MODERATOR', label: 'LIVE_MODERATOR' },
                { value: 'ADMIN', label: 'ADMIN' },
              ]}
              onChange={(role) => setNewOfficer((p) => ({ ...p, role }))}
              aria-label="Officer Role"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
