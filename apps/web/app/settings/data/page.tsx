'use client';

import { useState } from 'react';

import { Button, FormField, Icon, Select, type SelectOption, useToast } from '@xhare/ui';

import { SettingsCard } from '@/components/SettingsCard';
import { getApiBase } from '@/lib/api-base';
import { useAuth } from '@/lib/store';

const FORMAT_OPTIONS: SelectOption[] = [
  { value: 'json', label: 'Machine-readable (JSON)', description: 'Best for importing into other platforms' },
  { value: 'html', label: 'Human-readable (HTML)', description: 'Easy to browse in any web browser' },
];

export default function DataSettingsPage() {
  const toast = useToast();
  const me = useAuth((s) => s.me);
  const accessToken = useAuth((s) => s.accessToken);
  const ensureAccessToken = useAuth((s) => s.ensureAccessToken);

  const [format, setFormat] = useState('json');
  const [requestStatus, setRequestStatus] = useState<'idle' | 'generating' | 'ready'>('idle');
  const [archiveData, setArchiveData] = useState<Record<string, unknown> | null>(null);
  const [archiveSizeKb, setArchiveSizeKb] = useState('0 KB');
  const [includeProfile, setIncludeProfile] = useState(true);
  const [includeVideos, setIncludeVideos] = useState(true);
  const [includeMessages, setIncludeMessages] = useState(true);
  const [includeHistory, setIncludeHistory] = useState(true);

  const handleRequestData = async () => {
    const token = accessToken || (await ensureAccessToken());
    if (!token) {
      toast.error('Sign in to generate your Xhare data archive.');
      return;
    }
    setRequestStatus('generating');
    toast.info('Compiling your Xhare account archive...');

    try {
      await fetch(`${getApiBase()}/data-requests/export`, {
        method: 'POST',
        credentials: 'include',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});

      const res = await fetch(`${getApiBase()}/data-requests/download-archive`, {
        credentials: 'include',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        setRequestStatus('idle');
        toast.error('Could not compile data archive.');
        return;
      }
      const raw = await res.json();
      const data = (raw?.data ?? raw) as Record<string, unknown>;
      const filtered: Record<string, unknown> = {
        platform: 'Xhare',
        exportedAt: data.exportedAt ?? new Date().toISOString(),
        format,
        ...(includeProfile ? { account: data.account, linkedAccounts: data.linkedAccounts, wallet: data.wallet } : {}),
        ...(includeVideos ? { videos: data.videos } : {}),
        ...(includeMessages || includeHistory ? { stats: data.stats, comments: data.comments } : {}),
      };
      const serialized = JSON.stringify(filtered, null, 2);
      setArchiveData(filtered);
      setArchiveSizeKb(`${Math.max(1, (new Blob([serialized]).size / 1024)).toFixed(1)} KB`);
      setRequestStatus('ready');
      toast.success('Your real Xhare archive is ready for download!');
    } catch {
      setRequestStatus('idle');
      toast.error('Failed to compile archive.');
    }
  };

  const handleDownload = () => {
    const payload = archiveData ?? {
      platform: 'Xhare',
      exportedAt: new Date().toISOString(),
      user: me ? { username: me.username, displayName: me.displayName } : null,
    };

    const content =
      format === 'html'
        ? `<!doctype html><html><head><meta charset="utf-8"><title>Xhare Archive</title></head><body style="font-family:system-ui;background:#0a0a0a;color:#fff;padding:24px;"><h1>Xhare Account Export</h1><pre style="white-space:pre-wrap;background:#141414;padding:16px;border-radius:12px;">${JSON.stringify(payload, null, 2).replace(/</g, '&lt;')}</pre></body></html>`
        : JSON.stringify(payload, null, 2);

    const blob = new Blob([content], { type: format === 'html' ? 'text/html' : 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `xhare-data-${me?.username ?? 'account'}-${Date.now()}.${format === 'json' ? 'json' : 'html'}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success('Archive downloaded to your device!');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-fg">Your data</h1>
        <p className="text-sm text-muted">
          Download a live export of your real Xhare account profile, uploaded videos, comments, wallet ledger, and stats.
        </p>
      </div>

      <SettingsCard
        title="Download your data archive"
        description="Select your export format and categories. Generated directly from your Xhare account."
      >
        <div className="space-y-4">
          <FormField label="File format" htmlFor="data-format">
            <Select
              id="data-format"
              value={format}
              options={FORMAT_OPTIONS}
              onChange={setFormat}
              aria-label="Archive file format"
            />
          </FormField>

          <div>
            <p className="text-sm font-semibold text-fg mb-2">Include data categories</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="flex items-center gap-2.5 rounded-xl border border-line bg-surface-2 p-3 text-sm text-fg cursor-pointer hover:bg-surface-3 transition">
                <input
                  type="checkbox"
                  checked={includeProfile}
                  onChange={(e) => setIncludeProfile(e.target.checked)}
                  className="rounded text-primary focus:ring-primary h-4 w-4"
                />
                Profile, wallet &amp; linked accounts
              </label>
              <label className="flex items-center gap-2.5 rounded-xl border border-line bg-surface-2 p-3 text-sm text-fg cursor-pointer hover:bg-surface-3 transition">
                <input
                  type="checkbox"
                  checked={includeVideos}
                  onChange={(e) => setIncludeVideos(e.target.checked)}
                  className="rounded text-primary focus:ring-primary h-4 w-4"
                />
                Published videos &amp; drafts
              </label>
              <label className="flex items-center gap-2.5 rounded-xl border border-line bg-surface-2 p-3 text-sm text-fg cursor-pointer hover:bg-surface-3 transition">
                <input
                  type="checkbox"
                  checked={includeMessages}
                  onChange={(e) => setIncludeMessages(e.target.checked)}
                  className="rounded text-primary focus:ring-primary h-4 w-4"
                />
                Comments &amp; messaging counts
              </label>
              <label className="flex items-center gap-2.5 rounded-xl border border-line bg-surface-2 p-3 text-sm text-fg cursor-pointer hover:bg-surface-3 transition">
                <input
                  type="checkbox"
                  checked={includeHistory}
                  onChange={(e) => setIncludeHistory(e.target.checked)}
                  className="rounded text-primary focus:ring-primary h-4 w-4"
                />
                Watch &amp; activity summary
              </label>
            </div>
          </div>

          <div className="pt-2">
            {requestStatus === 'idle' && (
              <Button size="md" onClick={() => void handleRequestData()} leftIcon="download">
                Generate archive
              </Button>
            )}

            {requestStatus === 'generating' && (
              <Button size="md" disabled leftIcon="history">
                Compiling archive...
              </Button>
            )}

            {requestStatus === 'ready' && (
              <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-primary/40 bg-primary/10 p-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-white">
                  <Icon name="check" size="md" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-fg">Archive ready ({archiveSizeKb})</p>
                  <p className="text-xs text-muted">Generated live from your Xhare account data.</p>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => void handleRequestData()}>
                    Refresh
                  </Button>
                  <Button size="sm" onClick={handleDownload} leftIcon="download">
                    Download archive
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </SettingsCard>
    </div>
  );
}
