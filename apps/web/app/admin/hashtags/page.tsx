'use client';

import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Button, EmptyState, FormField, controlClass, useToast } from '@xhare/ui';
import { adminFetch, useAdminToken } from '@/lib/admin-api';
import { formatCount } from '@/lib/utils';

interface AdminHashtagRow {
  id: string;
  name: string;
  slug: string;
  videoCount: number;
  isBlocked: boolean;
}

/**
 * Live Hashtag Moderation & Blocklist backed by PostgreSQL + Redis (`blocklist:hashtag`).
 */
export default function AdminHashtagsPage() {
  const token = useAdminToken();
  const toast = useToast();
  const [tags, setTags] = useState<AdminHashtagRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [newTag, setNewTag] = useState('');

  const loadTags = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await adminFetch<{ items: AdminHashtagRow[] }>('/admin/hashtags', token);
      setTags(Array.isArray(res?.items) ? res.items : []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load hashtags');
    } finally {
      setLoading(false);
    }
  }, [token, toast]);

  useEffect(() => {
    void loadTags();
  }, [loadTags]);

  const toggleBlock = async (tag: AdminHashtagRow) => {
    try {
      await adminFetch(tag.isBlocked ? '/admin/blocklists/remove' : '/admin/blocklists', token, {
        method: 'POST',
        body: JSON.stringify({ kind: 'hashtag', value: tag.name }),
      });
      setTags((prev) => prev.map((t) => (t.id === tag.id ? { ...t, isBlocked: !t.isBlocked } : t)));
      toast.success(tag.isBlocked ? `Unblocked #${tag.name}` : `Blocked #${tag.name}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update blocklist');
    }
  };

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    const clean = newTag.trim().replace(/^#/, '').toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (!clean) {
      toast.error('Enter a valid hashtag name');
      return;
    }
    try {
      await adminFetch('/admin/blocklists', token, {
        method: 'POST',
        body: JSON.stringify({ kind: 'hashtag', value: clean }),
      });
      setNewTag('');
      toast.success(`Blocked #${clean} in Redis blocklist`);
      await loadTags();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not block hashtag');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-fg">Hashtags</h1>
          <p className="text-sm text-muted">Real PostgreSQL hashtags and Redis trending blocklist.</p>
        </div>
        <Button size="sm" variant="secondary" onClick={() => void loadTags()} loading={loading}>
          Refresh
        </Button>
      </div>

      <form onSubmit={handleAdd} className="flex flex-wrap items-end gap-2">
        <div className="min-w-[220px] flex-1">
          <FormField label="Add to blocklist" htmlFor="hashtag-add">
            <input
              id="hashtag-add"
              type="text"
              value={newTag}
              onChange={(e) => setNewTag(e.target.value)}
              placeholder="#hashtag"
              className={controlClass}
            />
          </FormField>
        </div>
        <Button type="submit" variant="danger">
          Block hashtag
        </Button>
      </form>

      {tags.length === 0 ? (
        <EmptyState
          icon="search"
          title="No hashtags indexed yet"
          description="Hashtags attached to published videos will appear here in real time."
        />
      ) : (
        <div className="divide-y divide-line rounded-xl border border-line bg-surface-1">
          {tags.map((tag) => (
            <div key={tag.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-fg">
                  #{tag.name}
                  {tag.isBlocked && <span className="ml-2 text-xs font-normal text-danger">(Blocked)</span>}
                </p>
                <p className="text-xs text-muted">{formatCount(tag.videoCount)} videos</p>
              </div>
              <Button
                size="sm"
                variant={tag.isBlocked ? 'danger' : 'secondary'}
                onClick={() => void toggleBlock(tag)}
              >
                {tag.isBlocked ? 'Unblock' : 'Block'}
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
