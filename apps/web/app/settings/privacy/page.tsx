'use client';

import { useEffect, useState } from 'react';

import { Button, FormField, Select, type SelectOption, useToast } from '@xhare/ui';

import { SettingsCard, SettingRow } from '@/components/SettingsCard';
import { Toggle } from '@/components/Toggle';
import { getApiBase } from '@/lib/api-base';
import { useAuth } from '@/lib/store';

type Privacy = {
  profileVisibility: 'PUBLIC' | 'FRIENDS' | 'PRIVATE';
  allowComments: boolean;
  commentPermission: 'EVERYONE' | 'FOLLOWERS' | 'NO_ONE';
  allowDuet: boolean;
  allowStitch: boolean;
  allowDownload: boolean;
  allowFindByPhone: boolean;
  allowFindByEmail: boolean;
  showLikedVideos: boolean;
  showFollowing: boolean;
  directMessages: 'EVERYONE' | 'FOLLOWERS' | 'NO_ONE';
};

const VISIBILITY_OPTIONS: SelectOption<Privacy['profileVisibility']>[] = [
  { value: 'PUBLIC', label: 'Public', description: 'Anyone on or off Xhare can see your profile and videos' },
  { value: 'FRIENDS', label: 'Friends only', description: 'Only mutual followers can view your videos' },
  { value: 'PRIVATE', label: 'Private', description: 'Only approved followers can see your profile and videos' },
];

const DM_OPTIONS: SelectOption<Privacy['directMessages']>[] = [
  { value: 'EVERYONE', label: 'Everyone', description: 'Anyone can send you direct messages' },
  { value: 'FOLLOWERS', label: 'Followers you follow back', description: 'Only mutual connections can message you' },
  { value: 'NO_ONE', label: 'No one', description: 'No one can send you direct messages' },
];

const COMMENT_OPTIONS: SelectOption<Privacy['commentPermission']>[] = [
  { value: 'EVERYONE', label: 'Everyone', description: 'Anyone can comment on your videos' },
  { value: 'FOLLOWERS', label: 'Followers only', description: 'Only your followers can comment' },
  { value: 'NO_ONE', label: 'No one', description: 'Turn off comments on all videos' },
];

/**
 * Privacy settings: private account, discovery, interactions, and DM controls.
 */
export default function PrivacySettingsPage() {
  const toast = useToast();
  const accessToken = useAuth((s) => s.accessToken);
  const ensureAccessToken = useAuth((s) => s.ensureAccessToken);
  const [saving, setSaving] = useState(false);
  const [privacy, setPrivacy] = useState<Privacy>({
    profileVisibility: 'PUBLIC',
    allowComments: true,
    commentPermission: 'EVERYONE',
    allowDuet: true,
    allowStitch: true,
    allowDownload: true,
    allowFindByPhone: false,
    allowFindByEmail: false,
    showLikedVideos: true,
    showFollowing: true,
    directMessages: 'EVERYONE',
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem('xhare-privacy');
      if (saved) setPrivacy((prev) => ({ ...prev, ...JSON.parse(saved) }));
    } catch {}
    let active = true;
    void (async () => {
      const token = accessToken || (await ensureAccessToken());
      if (!token || !active) return;
      const res = await fetch(`${getApiBase()}/settings/privacy`, {
        credentials: 'include',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => null);
      if (res?.ok && active) {
        const json = await res.json();
        const data = json?.data ?? json;
        if (data && typeof data === 'object') {
          setPrivacy((prev) => ({ ...prev, ...data }));
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [accessToken, ensureAccessToken]);

  const set = <K extends keyof Privacy>(key: K, value: Privacy[K]) =>
    setPrivacy((prev) => ({ ...prev, [key]: value }));

  const handleSave = async () => {
    const payload: Privacy = {
      ...privacy,
      allowComments: privacy.commentPermission !== 'NO_ONE',
    };
    setSaving(true);
    try {
      localStorage.setItem('xhare-privacy', JSON.stringify(payload));
      const token = accessToken || (await ensureAccessToken());
      if (token) {
        const res = await fetch(`${getApiBase()}/settings/privacy`, {
          method: 'PATCH',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          toast.error('Could not save privacy settings to server');
          return;
        }
      }
      toast.success('Privacy settings saved to database!');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-fg">Privacy</h1>
        <p className="text-sm text-muted">Control who can see your account, message you, and interact with your content.</p>
      </div>

      <SettingsCard
        title="Account visibility"
        description="A private account requires your manual approval before anyone can follow you."
      >
        <div className="space-y-4">
          <FormField label="Profile visibility" htmlFor="privacy-visibility">
            <Select
              id="privacy-visibility"
              value={privacy.profileVisibility}
              options={VISIBILITY_OPTIONS}
              onChange={(val) => set('profileVisibility', val as Privacy['profileVisibility'])}
              aria-label="Profile visibility"
            />
          </FormField>

          <div className="divide-y divide-line/60 pt-2">
            <SettingRow
              label="Show liked videos tab"
              description="Allow other users to see the videos you have liked on your profile."
              control={
                <Toggle
                  checked={privacy.showLikedVideos}
                  onChange={(v) => set('showLikedVideos', v)}
                  label="Show liked videos"
                />
              }
            />
            <SettingRow
              label="Show following list"
              description="Allow other users to view the list of accounts you follow."
              control={
                <Toggle
                  checked={privacy.showFollowing}
                  onChange={(v) => set('showFollowing', v)}
                  label="Show following list"
                />
              }
            />
          </div>
        </div>
      </SettingsCard>

      <SettingsCard title="Interactions & permissions">
        <div className="space-y-4">
          <FormField label="Who can comment on your videos" htmlFor="privacy-comments">
            <Select
              id="privacy-comments"
              value={privacy.commentPermission}
              options={COMMENT_OPTIONS}
              onChange={(val) => set('commentPermission', val as Privacy['commentPermission'])}
              aria-label="Comment permissions"
            />
          </FormField>

          <div className="divide-y divide-line/60 pt-2">
            <SettingRow
              label="Allow Duet"
              description="Let creators record side-by-side responses with your videos."
              control={
                <Toggle
                  checked={privacy.allowDuet}
                  onChange={(v) => set('allowDuet', v)}
                  label="Allow Duet"
                />
              }
            />
            <SettingRow
              label="Allow Stitch"
              description="Let creators clip and incorporate up to 5 seconds of your videos."
              control={
                <Toggle
                  checked={privacy.allowStitch}
                  onChange={(v) => set('allowStitch', v)}
                  label="Allow Stitch"
                />
              }
            />
            <SettingRow
              label="Allow video downloads"
              description="Allow viewers to download your videos with watermark attribution."
              control={
                <Toggle
                  checked={privacy.allowDownload}
                  onChange={(v) => set('allowDownload', v)}
                  label="Allow video downloads"
                />
              }
            />
          </div>
        </div>
      </SettingsCard>

      <SettingsCard title="Direct messages">
        <FormField label="Who can message you" htmlFor="privacy-dm">
          <Select
            id="privacy-dm"
            value={privacy.directMessages}
            options={DM_OPTIONS}
            onChange={(val) => set('directMessages', val as Privacy['directMessages'])}
            aria-label="Direct message permissions"
          />
        </FormField>
      </SettingsCard>

      <SettingsCard title="Discoverability">
        <div className="divide-y divide-line/60">
          <SettingRow
            label="Suggest my account to contacts"
            description="Let people who have your phone number find your account."
            control={
              <Toggle
                checked={privacy.allowFindByPhone}
                onChange={(v) => set('allowFindByPhone', v)}
                label="Find by phone"
              />
            }
          />
          <SettingRow
            label="Suggest my account by email"
            description="Let people who have your email address find your account."
            control={
              <Toggle
                checked={privacy.allowFindByEmail}
                onChange={(v) => set('allowFindByEmail', v)}
                label="Find by email"
              />
            }
          />
        </div>
      </SettingsCard>

      <div className="flex justify-end">
        <Button size="md" disabled={saving} onClick={() => void handleSave()}>
          {saving ? 'Saving...' : 'Save changes'}
        </Button>
      </div>
    </div>
  );
}
