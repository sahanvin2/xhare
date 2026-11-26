'use client';

import { useCallback, useEffect, useState } from 'react';

import { Button, Icon, Modal, controlClass, useToast, type IconName } from '@xhare/ui';

import { SettingsCard } from '@/components/SettingsCard';
import { getApiBase } from '@/lib/api-base';
import { useAuth } from '@/lib/store';

interface LinkedAccount {
  id: string;
  label: string;
  connected: boolean;
  email: string | null;
  iconLetter: string;
}

const PROVIDER_ICON_MAP: Record<string, IconName> = {
  google: 'brandGoogle',
  apple: 'brandApple',
  facebook: 'brandFacebook',
  twitter: 'brandTwitter',
  tiktok: 'brandTikTok',
};

function maskAccountIdentifier(val: string | null | undefined): string {
  if (!val) return '';
  const str = val.trim();
  if (str.includes('@')) {
    const atIdx = str.indexOf('@');
    const user = str.slice(0, atIdx);
    const domain = str.slice(atIdx);
    if (user.length <= 3) {
      return `${user[0]}***${domain}`;
    }
    const prefix = user.slice(0, 2);
    const suffix = user.slice(-2);
    const stars = '*'.repeat(Math.max(3, user.length - 4));
    return `${prefix}${stars}${suffix}${domain}`;
  }
  const clean = str.startsWith('@') ? str.slice(1) : str;
  if (clean.length <= 3) {
    return `@${clean[0]}***`;
  }
  const prefix = clean.slice(0, 2);
  const suffix = clean.slice(-2);
  const stars = '*'.repeat(Math.max(3, clean.length - 4));
  return `@${prefix}${stars}${suffix}`;
}

const DEFAULT_PROVIDERS: LinkedAccount[] = [
  { id: 'google', label: 'Google', connected: false, email: null, iconLetter: 'G' },
  { id: 'apple', label: 'Apple', connected: false, email: null, iconLetter: 'A' },
  { id: 'facebook', label: 'Facebook', connected: false, email: null, iconLetter: 'f' },
  { id: 'twitter', label: 'X / Twitter', connected: false, email: null, iconLetter: '𝕏' },
  { id: 'tiktok', label: 'TikTok', connected: false, email: null, iconLetter: 'TT' },
];

export default function LinkedAccountsPage() {
  const toast = useToast();
  const accessToken = useAuth((s) => s.accessToken);
  const ensureAccessToken = useAuth((s) => s.ensureAccessToken);

  const [accounts, setAccounts] = useState<LinkedAccount[]>(DEFAULT_PROVIDERS);
  const [loading, setLoading] = useState(true);
  const [connectTarget, setConnectTarget] = useState<LinkedAccount | null>(null);
  const [accountInput, setAccountInput] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadLinked = useCallback(async () => {
    const token = accessToken || (await ensureAccessToken());
    if (!token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${getApiBase()}/users/me/linked-accounts`, {
        credentials: 'include',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const json = await res.json();
        const list = json?.data ?? json;
        if (Array.isArray(list)) setAccounts(list);
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken, ensureAccessToken]);

  useEffect(() => {
    void loadLinked();
  }, [loadLinked]);

  const handleDisconnect = async (account: LinkedAccount) => {
    const token = accessToken || (await ensureAccessToken());
    if (!token) return;
    const res = await fetch(`${getApiBase()}/users/me/linked-accounts/${encodeURIComponent(account.id)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      const json = await res.json();
      const list = json?.data ?? json;
      if (Array.isArray(list)) setAccounts(list);
      toast.info(`${account.label} disconnected from your Xhare account`);
    }
  };

  const handleConnectSubmit = async () => {
    if (!connectTarget || !accountInput.trim()) {
      toast.error('Enter your account email or handle');
      return;
    }
    const token = accessToken || (await ensureAccessToken());
    if (!token) return;
    setSubmitting(true);
    try {
      const res = await fetch(`${getApiBase()}/users/me/linked-accounts`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ provider: connectTarget.id, account: accountInput.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json?.error?.detail || json?.message || 'Could not link account');
        return;
      }
      const list = json?.data ?? json;
      if (Array.isArray(list)) setAccounts(list);
      toast.success(`${connectTarget.label} account linked cleanly!`);
      setConnectTarget(null);
      setAccountInput('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-fg">Linked accounts</h1>
        <p className="text-sm text-muted">
          Only verified or explicitly connected identity providers appear as linked on your Xhare profile.
        </p>
      </div>

      <SettingsCard
        title="Connected identity providers"
        description="Connect external social handles or Google SSO directly to your account."
      >
        <div className="divide-y divide-line/60">
          {accounts.map((account) => (
            <div key={account.id} className="flex flex-wrap items-center justify-between gap-4 py-3.5">
              <div className="flex items-center gap-3.5 min-w-0">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-zinc-950 border border-line shadow-sm">
                  {PROVIDER_ICON_MAP[account.id] ? (
                    <Icon name={PROVIDER_ICON_MAP[account.id]!} size="md" className="leading-none" />
                  ) : (
                    account.iconLetter
                  )}
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-fg">{account.label}</p>
                  <p className="text-xs text-muted truncate">
                    {loading ? (
                      'Checking...'
                    ) : account.connected ? (
                      <span className="text-emerald-400 font-medium">
                        Connected{account.email ? ` · ${maskAccountIdentifier(account.email)}` : ''}
                      </span>
                    ) : (
                      'Not connected'
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {account.connected ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleDisconnect(account)}
                  >
                    Disconnect
                  </Button>
                ) : account.id === 'google' ? (
                  <>
                    <a
                      href="/api/auth/google"
                      className="inline-flex h-8 items-center rounded-lg bg-primary px-3 text-xs font-semibold text-white hover:brightness-110 transition-all"
                    >
                      Connect Google
                    </a>
                  </>
                ) : (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      setConnectTarget(account);
                      setAccountInput('');
                    }}
                  >
                    Connect
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      </SettingsCard>

      <Modal
        open={Boolean(connectTarget)}
        onClose={() => setConnectTarget(null)}
        title={connectTarget ? `Connect ${connectTarget.label}` : 'Connect account'}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConnectTarget(null)}>Cancel</Button>
            <Button disabled={submitting} onClick={() => void handleConnectSubmit()}>
              {submitting ? 'Linking...' : 'Link account'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-muted">
            Enter your {connectTarget?.label} email address or handle to link to your Xhare profile.
          </p>
          <input
            type="text"
            value={accountInput}
            onChange={(e) => setAccountInput(e.target.value)}
            placeholder={
              connectTarget?.id === 'facebook'
                ? 'e.g. your.name@facebook.com or fb.com/username'
                : connectTarget?.id === 'twitter'
                  ? 'e.g. @yourhandle'
                  : 'Email or @handle'
            }
            className={controlClass}
            autoFocus
          />
        </div>
      </Modal>
    </div>
  );
}
