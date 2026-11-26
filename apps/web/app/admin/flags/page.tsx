'use client';

import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Button, EmptyState, FormField, controlClass, useToast } from '@xhare/ui';
import { Toggle } from '@/components/Toggle';
import { adminFetch, useAdminToken } from '@/lib/admin-api';

interface ApiFeatureFlag {
  id: string;
  key: string;
  description: string | null;
  enabled: boolean;
  rolloutPercentage: number;
  updatedAt: string;
}

/**
 * Live PostgreSQL Feature Flags manager (`/admin/feature-flags`).
 */
export default function AdminFlagsPage() {
  const token = useAdminToken();
  const toast = useToast();
  const [flags, setFlags] = useState<ApiFeatureFlag[]>([]);
  const [loading, setLoading] = useState(true);
  const [newKey, setNewKey] = useState('');
  const [newDesc, setNewDesc] = useState('');

  const loadFlags = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const list = await adminFetch<ApiFeatureFlag[]>('/admin/feature-flags', token);
      setFlags(Array.isArray(list) ? list : []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load feature flags');
    } finally {
      setLoading(false);
    }
  }, [token, toast]);

  useEffect(() => {
    void loadFlags();
  }, [loadFlags]);

  const setEnabled = async (flag: ApiFeatureFlag, enabled: boolean) => {
    try {
      const updated = await adminFetch<ApiFeatureFlag>('/admin/feature-flags', token, {
        method: 'POST',
        body: JSON.stringify({
          key: flag.key,
          enabled,
          description: flag.description || undefined,
          rolloutPercentage: flag.rolloutPercentage,
        }),
      });
      setFlags((prev) => prev.map((f) => (f.key === flag.key ? { ...f, ...updated, enabled } : f)));
      toast.success(`${flag.key} ${enabled ? 'enabled' : 'disabled'} in PostgreSQL`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update flag');
    }
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    const cleanKey = newKey.trim().toLowerCase().replace(/[^a-z0-9_.-]/g, '_');
    if (!cleanKey) {
      toast.error('Enter a valid flag key');
      return;
    }
    try {
      await adminFetch('/admin/feature-flags', token, {
        method: 'POST',
        body: JSON.stringify({
          key: cleanKey,
          enabled: true,
          description: newDesc.trim() || 'Platform feature toggle',
          rolloutPercentage: 100,
        }),
      });
      setNewKey('');
      setNewDesc('');
      toast.success(`Saved feature flag "${cleanKey}"`);
      await loadFlags();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save flag');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-fg">Feature flags</h1>
          <p className="text-sm text-muted">Persisted directly in PostgreSQL (`feature_flags` table).</p>
        </div>
        <Button size="sm" variant="secondary" onClick={() => void loadFlags()} loading={loading}>
          Refresh
        </Button>
      </div>

      <form onSubmit={handleCreate} className="grid gap-3 rounded-xl border border-line bg-surface-1 p-4 sm:grid-cols-[1fr_1fr_auto] items-end">
        <FormField label="Flag key" htmlFor="flag-key">
          <input
            id="flag-key"
            value={newKey}
            onChange={(e) => setNewKey(e.target.value)}
            placeholder="e.g. bunny_tus_direct_upload"
            className={controlClass}
          />
        </FormField>
        <FormField label="Description" htmlFor="flag-desc">
          <input
            id="flag-desc"
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="What this feature controls"
            className={controlClass}
          />
        </FormField>
        <Button type="submit">Add / Save flag</Button>
      </form>

      {flags.length === 0 ? (
        <EmptyState
          icon="settings"
          title="No feature flags created yet"
          description="Create a feature flag above to persist real rollout switches in PostgreSQL."
        />
      ) : (
        <div className="divide-y divide-line rounded-xl border border-line bg-surface-1">
          {flags.map((flag) => (
            <div key={flag.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-fg font-mono">{flag.key}</p>
                <p className="text-xs text-muted">{flag.description || 'Active platform toggle'}</p>
              </div>
              <span className="text-xs tabular-nums text-muted">{flag.rolloutPercentage}%</span>
              <Toggle checked={flag.enabled} onChange={(val) => void setEnabled(flag, val)} label={flag.key} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
