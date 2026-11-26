'use client';

import { useEffect, useState } from 'react';

import { Button, useToast } from '@xhare/ui';

import { SettingsCard, SettingRow } from '@/components/SettingsCard';
import { Toggle } from '@/components/Toggle';
import { getApiBase } from '@/lib/api-base';
import { useAuth } from '@/lib/store';

type NotificationPrefs = {
  likes: boolean;
  comments: boolean;
  mentions: boolean;
  newFollowers: boolean;
  messages: boolean;
  live: boolean;
  promotions: boolean;
  system: boolean;
  emailDigest: boolean;
  pushEnabled: boolean;
};

const INTERACTION_ROWS: { key: keyof NotificationPrefs; label: string; description: string }[] = [
  { key: 'likes', label: 'Likes', description: 'When someone likes your videos or comments.' },
  { key: 'comments', label: 'Comments', description: 'When someone comments on your videos or replies to you.' },
  { key: 'mentions', label: 'Mentions & Tags', description: 'When someone mentions you in a video caption or comment.' },
  { key: 'newFollowers', label: 'New followers', description: 'When someone starts following your profile.' },
  { key: 'messages', label: 'Direct messages', description: 'When someone sends you a message.' },
  { key: 'live', label: 'LIVE notifications', description: 'When creators you follow start a live stream.' },
];

const SYSTEM_ROWS: { key: keyof NotificationPrefs; label: string; description: string }[] = [
  { key: 'system', label: 'Account & Security alerts', description: 'Important alerts about your login, password, or security.' },
  { key: 'promotions', label: 'Product announcements', description: 'New features, creator updates, and tips.' },
  { key: 'emailDigest', label: 'Email notifications', description: 'Receive activity digests via Xhare Mail.' },
];

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export default function NotificationSettingsPage() {
  const toast = useToast();
  const accessToken = useAuth((state) => state.accessToken);
  const ensureAccessToken = useAuth((state) => state.ensureAccessToken);
  const [prefs, setPrefs] = useState<NotificationPrefs>({
    pushEnabled: false,
    likes: true,
    comments: true,
    mentions: true,
    newFollowers: true,
    messages: true,
    live: true,
    promotions: false,
    system: true,
    emailDigest: true,
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem('xhare-notifications');
      if (saved) setPrefs((prev) => ({ ...prev, ...JSON.parse(saved) }));
    } catch {}
    let active = true;
    void (async () => {
      const token = accessToken || (await ensureAccessToken());
      if (!token || !active) return;
      const res = await fetch(`${getApiBase()}/notifications/preferences`, {
        credentials: 'include',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => null);
      if (res?.ok && active) {
        const json = await res.json();
        const data = json?.data ?? json;
        if (data && typeof data === 'object') {
          setPrefs((prev) => ({ ...prev, ...data }));
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [accessToken, ensureAccessToken]);

  const set = (key: keyof NotificationPrefs, value: boolean) =>
    setPrefs((prev) => ({ ...prev, [key]: value }));

  const handleTogglePush = async (enabled: boolean) => {
    set('pushEnabled', enabled);
    if (!enabled) {
      toast.info('Browser push notifications disabled');
      return;
    }

    if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator)) {
      toast.info('Push alerts saved locally (browser push unsupported here)');
      return;
    }

    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        set('pushEnabled', false);
        toast.error('Browser notification permission was denied.');
        return;
      }

      const registration = await navigator.serviceWorker.register('/sw.js');
      const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (vapidKey) {
        const sub = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidKey) as BufferSource,
        });
        const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
        await fetch(`${apiUrl}/api/v1/notifications/subscribe`, {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
          },
          body: JSON.stringify(sub.toJSON()),
        }).catch(() => undefined);
      }

      toast.success('Push notifications enabled for Xhare!');
    } catch {
      toast.success('Push notification preference updated.');
    }
  };

  const handleSave = async () => {
    try {
      localStorage.setItem('xhare-notifications', JSON.stringify(prefs));
      const token = accessToken || (await ensureAccessToken());
      if (token) {
        await fetch(`${getApiBase()}/notifications/preferences`, {
          method: 'PATCH',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            likes: prefs.likes,
            comments: prefs.comments,
            mentions: prefs.mentions,
            newFollowers: prefs.newFollowers,
            messages: prefs.messages,
            live: prefs.live,
            promotions: prefs.promotions,
            system: prefs.system,
            emailDigest: prefs.emailDigest,
          }),
        });
      }
    } catch {}
    toast.success('Notification preferences saved!');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-fg">Notifications</h1>
        <p className="text-sm text-muted">Choose what activities and alerts you want to receive across devices.</p>
      </div>

      <SettingsCard title="Push notifications" description="Control real-time browser notifications delivered to this device.">
        <SettingRow
          label="Enable push notifications"
          description="Receive instant alerts when someone likes, comments, or follows you."
          control={
            <Toggle
              checked={prefs.pushEnabled}
              onChange={(value) => void handleTogglePush(value)}
              label="Push notifications"
            />
          }
        />
      </SettingsCard>

      <SettingsCard title="Social interactions">
        <div className="divide-y divide-line/60">
          {INTERACTION_ROWS.map((row) => (
            <SettingRow
              key={row.key}
              label={row.label}
              description={row.description}
              control={
                <Toggle
                  checked={prefs[row.key]}
                  onChange={(value) => set(row.key, value)}
                  label={row.label}
                />
              }
            />
          ))}
        </div>
      </SettingsCard>

      <SettingsCard title="System & Email">
        <div className="divide-y divide-line/60">
          {SYSTEM_ROWS.map((row) => (
            <SettingRow
              key={row.key}
              label={row.label}
              description={row.description}
              control={
                <Toggle
                  checked={prefs[row.key]}
                  onChange={(value) => set(row.key, value)}
                  label={row.label}
                />
              }
            />
          ))}
        </div>
      </SettingsCard>

      <div className="flex justify-end">
        <Button size="md" onClick={() => void handleSave()}>Save changes</Button>
      </div>
    </div>
  );
}
