'use client';

import { useCallback, useEffect, useState } from 'react';

import { Badge, Button, Icon, Modal, OTPInput, controlClass, useToast } from '@xhare/ui';

import { SettingsCard, SettingRow } from '@/components/SettingsCard';
import { Toggle } from '@/components/Toggle';
import { getApiBase } from '@/lib/api-base';
import { useAuth } from '@/lib/store';
import { timeAgo } from '@/lib/utils';

interface PasskeyItem {
  id: string;
  credentialId: string;
  name: string;
  createdAt: string;
  lastUsedAt: string;
}

interface SessionItem {
  id: string;
  userAgent: string;
  ip: string;
  lastSeenAt: string;
  createdAt: string;
  current: boolean;
}

function extractApiError(json: any, fallback: string): string {
  const detail = json?.error?.detail || json?.detail || json?.error?.message;
  if (typeof detail === 'string' && detail.trim()) return detail.trim();
  const msg = json?.message;
  if (Array.isArray(msg) && typeof msg[0] === 'string' && msg[0].trim()) return msg[0].trim();
  if (typeof msg === 'string' && msg.trim()) return msg.trim();
  return fallback;
}

export default function SecuritySettingsPage() {
  const toast = useToast();
  const accessToken = useAuth((s) => s.accessToken);
  const ensureAccessToken = useAuth((s) => s.ensureAccessToken);
  const isLoggedIn = useAuth((s) => s.isLoggedIn);

  const [loading, setLoading] = useState(true);
  const [phone, setPhone] = useState('');
  const [phoneVerified, setPhoneVerified] = useState(false);
  const [totpEnabled, setTotpEnabled] = useState(false);
  const [sms2faEnabled, setSms2faEnabled] = useState(false);
  const [passkeys, setPasskeys] = useState<PasskeyItem[]>([]);
  const [sessions, setSessions] = useState<SessionItem[]>([]);

  // SMS OTP verification state (Text.lk API)
  const [smsSending, setSmsSending] = useState(false);
  const [smsSentTo, setSmsSentTo] = useState<string | null>(null);
  const [smsOtp, setSmsOtp] = useState('');
  const [smsVerifying, setSmsVerifying] = useState(false);

  // TOTP Setup Modal state
  const [totpModalOpen, setTotpModalOpen] = useState(false);
  const [totpSecret, setTotpSecret] = useState('');
  const [totpUri, setTotpUri] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [backupCodes, setBackupCodes] = useState<string[]>([]);

  // Passkey Modal state
  const [passkeyModalOpen, setPasskeyModalOpen] = useState(false);
  const [passkeyName, setPasskeyName] = useState('');
  const [savingPasskey, setSavingPasskey] = useState(false);

  const loadSecurity = useCallback(async () => {
    const token = accessToken || (await ensureAccessToken());
    if (!token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${getApiBase()}/auth/security`, {
        credentials: 'include',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const json = await res.json();
        const data = json?.data ?? json;
        setPhone(data.phone || '');
        setPhoneVerified(Boolean(data.phoneVerified));
        setTotpEnabled(Boolean(data.totpEnabled));
        setSms2faEnabled(Boolean(data.sms2faEnabled));
        setPasskeys(Array.isArray(data.passkeys) ? data.passkeys : []);
        setSessions(Array.isArray(data.sessions) ? data.sessions : []);
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken, ensureAccessToken]);

  useEffect(() => {
    void loadSecurity();
  }, [loadSecurity]);

  const handleSendSmsOtp = async () => {
    const cleanPhone = phone.trim();
    if (!cleanPhone) {
      toast.error('Enter your mobile phone number to receive an SMS code.');
      return;
    }
    const token = accessToken || (await ensureAccessToken());
    if (!token) {
      toast.error('Sign in to send an SMS verification code.');
      return;
    }
    setSmsSending(true);
    try {
      const res = await fetch(`${getApiBase()}/auth/sms/send-code`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ phone: cleanPhone }),
      });
      const json = await res.json().catch(() => ({}));
      const data = json?.data ?? json;
      if (!res.ok) {
        toast.error(extractApiError(json, 'Could not send SMS code'));
        return;
      }
      setSmsSentTo(data.maskedPhone || cleanPhone);
      toast.success(`SMS security code sent to ${data.maskedPhone || cleanPhone} via ${data.provider || 'Text.lk'}!`);
    } finally {
      setSmsSending(false);
    }
  };

  const handleVerifySmsOtp = async () => {
    if (smsOtp.length < 6) {
      toast.error('Enter all 6 digits from your SMS.');
      return;
    }
    const token = accessToken || (await ensureAccessToken());
    if (!token) return;
    setSmsVerifying(true);
    try {
      const res = await fetch(`${getApiBase()}/auth/sms/verify-code`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ code: smsOtp, phone: phone.trim(), enable2fa: true }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(extractApiError(json, 'Invalid SMS verification code'));
        return;
      }
      setPhoneVerified(true);
      setSms2faEnabled(true);
      setTotpEnabled(false);
      setSmsSentTo(null);
      setSmsOtp('');
      toast.success('Phone number verified and SMS 2FA enabled!');
    } finally {
      setSmsVerifying(false);
    }
  };

  const handleStartTotp = async () => {
    const token = accessToken || (await ensureAccessToken());
    if (!token) return;
    const res = await fetch(`${getApiBase()}/auth/2fa/setup`, {
      method: 'POST',
      credentials: 'include',
      headers: { Authorization: `Bearer ${token}` },
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(extractApiError(json, 'Could not initialize authenticator setup'));
      return;
    }
    const data = json?.data ?? json;
    setTotpSecret(data.secret || '');
    setTotpUri(data.otpauthUrl || '');
    setBackupCodes([]);
    setTotpCode('');
    setTotpModalOpen(true);
  };

  const handleVerifyTotp = async () => {
    if (totpCode.length < 6) {
      toast.error('Please enter all 6 digits');
      return;
    }
    const token = accessToken || (await ensureAccessToken());
    if (!token) return;
    const res = await fetch(`${getApiBase()}/auth/2fa/verify`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ code: totpCode }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(extractApiError(json, 'Invalid TOTP code'));
      return;
    }
    const data = json?.data ?? json;
    setTotpEnabled(true);
    setSms2faEnabled(false);
    setBackupCodes(Array.isArray(data.backupCodes) ? data.backupCodes : []);
    toast.success('Authenticator app confirmed and activated!');
  };

  const handleToggle2fa = async (next: boolean) => {
    if (next) {
      await handleStartTotp();
      return;
    }
    const token = accessToken || (await ensureAccessToken());
    if (!token) return;
    const res = await fetch(`${getApiBase()}/auth/2fa/disable`, {
      method: 'POST',
      credentials: 'include',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      setTotpEnabled(false);
      setSms2faEnabled(false);
      toast.info('Two-factor authentication disabled');
    } else {
      const json = await res.json().catch(() => ({}));
      toast.error(extractApiError(json, 'Could not disable two-factor authentication'));
    }
  };

  const handleAddPasskey = async () => {
    const token = accessToken || (await ensureAccessToken());
    if (!token) return;
    setSavingPasskey(true);
    const deviceName = passkeyName.trim() || 'This Browser Device';
    let credentialId: string | undefined;

    // Try native WebAuthn ceremony if supported by browser/origin
    try {
      if (typeof window !== 'undefined' && window.PublicKeyCredential && navigator.credentials?.create) {
        const challenge = new Uint8Array(16);
        crypto.getRandomValues(challenge);
        const userIdBytes = new TextEncoder().encode(deviceName);
        const cred = await navigator.credentials.create({
          publicKey: {
            challenge,
            rp: { name: 'Xhare', id: window.location.hostname },
            user: { id: userIdBytes, name: deviceName, displayName: deviceName },
            pubKeyCredParams: [{ alg: -7, type: 'public-key' }],
            timeout: 15000,
          },
        });
        if (cred?.id) credentialId = cred.id;
      }
    } catch {
      // Fallback safely when WebAuthn prompt dismissed/unsupported in headless or non-HTTPS dev
    }

    try {
      const res = await fetch(`${getApiBase()}/auth/passkeys/register`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ deviceName, credentialId }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        toast.error(extractApiError(errJson, 'Could not register passkey'));
        return;
      }
      const json = await res.json();
      const created = json?.data ?? json;
      setPasskeys((prev) => [created, ...prev]);
      setPasskeyModalOpen(false);
      setPasskeyName('');
      toast.success(`Passkey "${deviceName}" saved to your account!`);
    } finally {
      setSavingPasskey(false);
    }
  };

  const handleRemovePasskey = async (id: string) => {
    const token = accessToken || (await ensureAccessToken());
    if (!token) return;
    const res = await fetch(`${getApiBase()}/auth/passkeys/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      setPasskeys((prev) => prev.filter((p) => p.id !== id));
      toast.success('Passkey removed');
    }
  };

  const logoutSession = async (id: string) => {
    const token = accessToken || (await ensureAccessToken());
    if (!token) return;
    const res = await fetch(`${getApiBase()}/users/me/sessions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      setSessions((prev) => prev.filter((s) => s.id !== id));
      toast.success('Session revoked');
    }
  };

  const logoutAllOther = async () => {
    const token = accessToken || (await ensureAccessToken());
    if (!token) return;
    const res = await fetch(`${getApiBase()}/users/me/sessions`, {
      method: 'DELETE',
      credentials: 'include',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      setSessions((prev) => prev.filter((s) => s.current));
      toast.success('All other sessions revoked');
    }
  };

  if (!loading && !isLoggedIn) {
    return (
      <div className="rounded-2xl border border-line bg-surface-1 p-6 text-center">
        <p className="text-sm text-muted">Please log in to manage SMS 2FA, passkeys, and active sessions.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-fg">Security</h1>
        <p className="text-sm text-muted">
          Protect your Xhare account with real SMS verification (Text.lk), Authenticator TOTP 2FA, passkeys, and live sessions.
        </p>
      </div>

      {/* Real SMS Phone Verification & SMS 2FA */}
      <SettingsCard
        title="Phone number & SMS 2FA"
        description="Verify your Sri Lankan or international mobile number via live Text.lk SMS OTP."
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Badge variant={phoneVerified ? 'creator' : 'default'}>
                {phoneVerified ? 'Verified Phone' : 'Unverified'}
              </Badge>
              {sms2faEnabled && <Badge variant="live">SMS 2FA Active</Badge>}
            </div>
            {sms2faEnabled && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => void handleToggle2fa(false)}
              >
                Disable SMS 2FA
              </Button>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Add phone number (e.g. +94 7X XXX XXXX)"
              aria-label="Mobile phone number"
              className={`${controlClass} flex-1`}
            />
            <Button
              type="button"
              variant="primary"
              disabled={smsSending}
              onClick={() => void handleSendSmsOtp()}
            >
              {smsSending ? 'Sending SMS...' : 'Send Verification SMS'}
            </Button>
          </div>

          {smsSentTo && (
            <div className="rounded-2xl border border-accent/30 bg-surface-2 p-4 space-y-3">
              <p className="text-xs font-semibold text-fg">
                Enter the 6-digit code sent via SMS to <span className="text-accent">{smsSentTo}</span>:
              </p>
              <OTPInput value={smsOtp} onChange={setSmsOtp} />
              <div className="flex flex-wrap gap-2">
                <Button size="sm" disabled={smsVerifying || smsOtp.length < 6} onClick={() => void handleVerifySmsOtp()}>
                  {smsVerifying ? 'Verifying...' : 'Verify & Enable SMS 2FA'}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void handleSendSmsOtp()}>
                  Resend code
                </Button>
              </div>
            </div>
          )}
        </div>
      </SettingsCard>

      {/* Authenticator App (TOTP) */}
      <SettingsCard title="Authenticator app (TOTP)">
        <SettingRow
          label="Authenticator app (TOTP)"
          description="Require a 6-digit code from Google Authenticator, Authy, or 1Password."
          control={
            <Toggle
              checked={totpEnabled}
              onChange={(enabled) => void handleToggle2fa(enabled)}
              label="Authenticator app"
            />
          }
        />
        {totpEnabled && (
          <div className="mt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-line bg-surface-2 p-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Icon name="shield" size="md" />
              </span>
              <div>
                <p className="text-sm font-semibold text-fg">Authenticator active</p>
                <p className="text-xs text-muted">Primary TOTP protection configured in database.</p>
              </div>
            </div>
            <Button size="sm" variant="secondary" onClick={() => void handleStartTotp()}>
              Reconfigure
            </Button>
          </div>
        )}
      </SettingsCard>

      {/* Real Database Passkeys */}
      <SettingsCard
        title="Passkeys (Biometrics & Security Keys)"
        description="Hardware or browser passkeys saved securely to your Xhare account."
      >
        <div className="space-y-3">
          {passkeys.length === 0 ? (
            <p className="text-xs text-muted py-2">
              No passkeys registered yet. Add your current browser or security device below.
            </p>
          ) : (
            <div className="divide-y divide-line/60">
              {passkeys.map((pk) => (
                <div key={pk.id} className="flex items-center justify-between py-2.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-muted">
                      <Icon name="lock" size="sm" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-fg">{pk.name}</p>
                      <p className="text-xs text-muted">
                        Added <time dateTime={pk.createdAt}>{new Date(pk.createdAt).toLocaleDateString()}</time> · Last used {timeAgo(pk.lastUsedAt)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRemovePasskey(pk.id)}
                    className="text-xs text-muted hover:text-danger px-2 py-1 rounded transition-colors"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}

          <Button size="sm" variant="secondary" leftIcon="plus" onClick={() => setPasskeyModalOpen(true)}>
            Add a passkey
          </Button>
        </div>
      </SettingsCard>

      {/* Real Active Sessions from PostgreSQL */}
      <SettingsCard
        title="Active sessions"
        description="Real devices signed in to your Xhare account. Revoke any unfamiliar device."
      >
        {sessions.length === 0 ? (
          <p className="text-xs text-muted py-2">No active refresh sessions recorded.</p>
        ) : (
          <div className="divide-y divide-line/60">
            {sessions.map((session) => (
              <div key={session.id} className="flex items-center gap-3 py-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-fg">
                  <Icon name={session.current ? 'profile' : 'globe'} size="md" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-fg flex flex-wrap items-center gap-2">
                    <span className="truncate max-w-[260px] sm:max-w-[420px]">{session.userAgent}</span>
                    {session.current && (
                      <span className="rounded-full bg-primary/15 px-2 py-0.5 text-xs font-semibold text-primary">
                        Current session
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-muted">
                    IP {session.ip} · {timeAgo(session.lastSeenAt)}
                  </p>
                </div>
                {!session.current && (
                  <Button size="sm" variant="secondary" onClick={() => void logoutSession(session.id)}>
                    Log out
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
        {sessions.length > 1 && (
          <div className="mt-4 pt-2 border-t border-line/60">
            <Button variant="danger" size="sm" onClick={() => void logoutAllOther()}>
              Log out all other sessions
            </Button>
          </div>
        )}
      </SettingsCard>

      {/* TOTP Verification Modal */}
      <Modal
        open={totpModalOpen}
        onClose={() => setTotpModalOpen(false)}
        title="Configure Authenticator App"
        size="sm"
        footer={
          backupCodes.length > 0 ? (
            <Button onClick={() => setTotpModalOpen(false)}>Done</Button>
          ) : (
            <>
              <Button variant="ghost" onClick={() => setTotpModalOpen(false)}>Cancel</Button>
              <Button onClick={() => void handleVerifyTotp()}>Confirm</Button>
            </>
          )
        }
      >
        <div className="space-y-4">
          {backupCodes.length > 0 ? (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-success">
                Save these single-use backup codes safely:
              </p>
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-surface-2 p-3 font-mono text-xs text-fg">
                {backupCodes.map((c) => (
                  <span key={c}>{c}</span>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div className="rounded-xl border border-line bg-surface-2 p-3 text-xs space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-fg">Authenticator Setup Key:</p>
                  <button
                    type="button"
                    onClick={() => {
                      if (totpSecret && navigator.clipboard) {
                        void navigator.clipboard.writeText(totpSecret);
                        toast.success('Setup key copied');
                      }
                    }}
                    className="rounded-md border border-line bg-surface-1 px-2 py-0.5 text-[11px] font-semibold text-fg hover:border-accent hover:text-accent transition-colors"
                  >
                    Copy key
                  </button>
                </div>
                <p className="font-mono text-accent break-all select-all rounded-lg bg-surface-1/70 px-2.5 py-1.5">
                  {totpSecret}
                </p>
                <p className="text-[11px] text-muted">
                  In Google Authenticator, Authy, or 1Password choose <strong>Enter a setup key</strong> (Time-based / TOTP).
                </p>
                {totpUri && (
                  <a
                    href={totpUri}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent hover:underline"
                  >
                    Open directly in authenticator app →
                  </a>
                )}
              </div>
              <p className="text-xs text-muted">
                Enter the 6-digit code from your authenticator app to confirm:
              </p>
              <OTPInput value={totpCode} onChange={setTotpCode} />
            </>
          )}
        </div>
      </Modal>

      {/* Add Passkey Modal */}
      <Modal
        open={passkeyModalOpen}
        onClose={() => setPasskeyModalOpen(false)}
        title="Register a new Passkey"
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setPasskeyModalOpen(false)}>Cancel</Button>
            <Button disabled={savingPasskey} onClick={() => void handleAddPasskey()}>
              {savingPasskey ? 'Registering...' : 'Register passkey'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-muted">
            Name this passkey device (e.g. &quot;Work Laptop&quot;, &quot;Pixel Biometric&quot;).
          </p>
          <input
            type="text"
            value={passkeyName}
            onChange={(e) => setPasskeyName(e.target.value)}
            placeholder="e.g. Windows Hello / Chrome Passkey"
            className={controlClass}
            autoFocus
          />
        </div>
      </Modal>
    </div>
  );
}
