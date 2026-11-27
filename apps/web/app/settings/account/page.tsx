'use client';

import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';

import { Avatar, Button, FormField, Icon, Select, controlClass, useToast } from '@xhare/ui';

import { SettingsCard } from '@/components/SettingsCard';
import { BirthdayPicker } from '@/components/BirthdayPicker';
import { getApiBase } from '@/lib/api-base';
import { useAuth } from '@/lib/store';

export default function AccountSettingsPage() {
  const me = useAuth((state) => state.me);
  const accessToken = useAuth((state) => state.accessToken);
  const ensureAccessToken = useAuth((state) => state.ensureAccessToken);
  const updateProfile = useAuth((state) => state.updateProfile);
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bannerInputRef = useRef<HTMLInputElement>(null);

  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [website, setWebsite] = useState('https://xhare.cc');
  const [location, setLocation] = useState('');
  const [birthday, setBirthday] = useState('');
  const [gender, setGender] = useState('');
  const [avatarPreview, setAvatarPreview] = useState<string | undefined>(undefined);
  const [bannerPreview, setBannerPreview] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (me) {
      setDisplayName((prev) => prev || me.displayName || '');
      setUsername((prev) => prev || me.username || '');
      setBio((prev) => prev || me.bio || '');
      setAvatarPreview((prev) => prev ?? me.avatarUrl);
      setBannerPreview((prev) => prev ?? me.bannerUrl);
    }
  }, [me]);

  useEffect(() => {
    let active = true;
    void (async () => {
      const token = accessToken || (await ensureAccessToken());
      if (!token || !active) return;
      const res = await fetch(`${getApiBase()}/users/me`, {
        credentials: 'include',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => null);
      if (res?.ok && active) {
        const json = await res.json();
        const u = json?.data ?? json;
        if (u?.id) {
          setDisplayName(u.displayName ?? '');
          setUsername(u.username ?? '');
          setBio(u.bio ?? u.profile?.bio ?? '');
          setWebsite(u.profile?.websiteUrl ?? 'https://xhare.cc');
          setLocation(u.profile?.location ?? '');
          setBirthday(u.profile?.birthday ? String(u.profile.birthday).slice(0, 10) : '');
          setGender(u.profile?.pronoun ?? '');
          const resolvedAvatar =
            u.avatarKey && u.avatarKey !== '/icon.png'
              ? u.avatarKey
              : (me?.avatarUrl || u.avatarKey || '/icon.png');
          setAvatarPreview(resolvedAvatar);
          if (u.bannerKey) setBannerPreview(u.bannerKey);

          // If client has active OAuth/profile avatar but DB was still default /icon.png, auto-sync DB
          if (me?.avatarUrl && me.avatarUrl !== '/icon.png' && (!u.avatarKey || u.avatarKey === '/icon.png')) {
            void patchApiProfile({ avatarKey: me.avatarUrl });
          } else if (resolvedAvatar && me?.avatarUrl !== resolvedAvatar) {
            updateProfile({ avatarUrl: resolvedAvatar });
          }
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [accessToken, ensureAccessToken, me?.avatarUrl, updateProfile]);

  const patchApiProfile = async (payload: Record<string, unknown>) => {
    const token = accessToken || (await ensureAccessToken());
    if (!token) return { ok: false, error: 'Not signed in' };
    const res = await fetch(`${getApiBase()}/users/me`, {
      method: 'PATCH',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: json?.error?.detail || json?.message || 'Save failed' };
    }
    return { ok: true, data: json?.data ?? json };
  };

  const uploadMediaFile = async (file: File): Promise<string | null> => {
    try {
      const fd = new FormData();
      fd.append('file', file);
      const token = accessToken || (await ensureAccessToken());
      const res = await fetch(`${getApiBase()}/media/upload`, {
        method: 'POST',
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: fd,
      });
      if (!res.ok) return null;
      const raw = await res.json();
      const data = raw?.data ?? raw;
      return data?.url || (data?.key ? `${getApiBase()}/media/view?key=${encodeURIComponent(data.key)}` : null);
    } catch {
      return null;
    }
  };

  const handleAvatarChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Image must be 5 MB or smaller');
      return;
    }
    toast.info('Uploading profile picture...');
    const localPreview = URL.createObjectURL(file);
    setAvatarPreview(localPreview);

    const uploadedUrl = await uploadMediaFile(file);
    const finalUrl = uploadedUrl || localPreview;
    setAvatarPreview(finalUrl);
    updateProfile({ avatarUrl: finalUrl });
    const patchRes = await patchApiProfile({ avatarKey: finalUrl });
    if (patchRes.ok) {
      toast.success('Profile picture saved & synced!');
    } else {
      toast.error(patchRes.error || 'Could not save profile picture');
    }
    event.target.value = '';
  };

  const handleBannerChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      toast.error('Banner image must be 8 MB or smaller');
      return;
    }
    toast.info('Uploading profile banner...');
    const localPreview = URL.createObjectURL(file);
    setBannerPreview(localPreview);

    const uploadedUrl = await uploadMediaFile(file);
    const finalUrl = uploadedUrl || localPreview;
    setBannerPreview(finalUrl);
    updateProfile({ bannerUrl: finalUrl });
    const patchRes = await patchApiProfile({ bannerKey: finalUrl });
    if (patchRes.ok) {
      toast.success('Profile banner saved!');
    } else {
      toast.error(patchRes.error || 'Could not save banner');
    }
    event.target.value = '';
  };

  const handleResetBanner = async () => {
    setBannerPreview('/images/og-image.jpg');
    updateProfile({ bannerUrl: '/images/og-image.jpg' });
    await patchApiProfile({ bannerKey: '/images/og-image.jpg' });
    toast.success('Profile banner reset');
  };

  const handleRemoveAvatar = async () => {
    const fallback = `https://api.dicebear.com/7.x/shapes/svg?seed=${username || 'xhare'}`;
    setAvatarPreview(fallback);
    updateProfile({ avatarUrl: fallback });
    await patchApiProfile({ avatarKey: fallback });
    toast.success('Profile picture reset');
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!displayName.trim()) {
      toast.error('Display name cannot be empty');
      return;
    }
    if (!username.trim()) {
      toast.error('Username cannot be empty');
      return;
    }

    setSaving(true);
    try {
      const res = await patchApiProfile({
        displayName: displayName.trim(),
        username: username.trim().toLowerCase(),
        bio: bio.trim(),
        websiteUrl: website.trim(),
        location: location.trim(),
        birthday: birthday || '',
        gender: gender || '',
      });
      if (!res.ok) {
        toast.error(res.error ?? 'Could not save account changes');
        return;
      }
      updateProfile({
        displayName: displayName.trim(),
        username: username.trim().toLowerCase(),
        bio: bio.trim(),
      });
      toast.success('Account changes saved to database!');
    } finally {
      setSaving(false);
    }
  };

  if (!mounted) {
    return (
      <div className="space-y-6">
        <div className="h-10 w-48 animate-pulse rounded-xl bg-surface-1" />
        <div className="h-44 animate-pulse rounded-2xl border border-line bg-surface-1" />
        <div className="h-64 animate-pulse rounded-2xl border border-line bg-surface-1" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-fg">Account</h1>
        <p className="text-sm text-muted">Manage your public profile information, bio, website, and avatar.</p>
      </div>

      <SettingsCard title="Profile picture">
        <div className="flex flex-col sm:flex-row sm:items-center gap-5">
          <div
            className="group relative cursor-pointer self-start"
            onClick={() => fileInputRef.current?.click()}
            title="Click to change profile picture"
          >
            <Avatar src={avatarPreview} name={displayName} size="xl" className="ring-2 ring-line" />
            <div className="absolute inset-0 flex items-center justify-center rounded-full bg-black/60 opacity-0 backdrop-blur-[2px] transition-opacity group-hover:opacity-100">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-white shadow-lg">
                <Icon name="camera" size="sm" />
              </span>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-semibold text-fg">@{mounted ? (username || me?.username || '') : ''}</p>
            <p className="text-xs text-muted">Supports JPG, PNG, GIF, or WebP. Synced cleanly with your profile.</p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={handleAvatarChange}
                className="hidden"
                aria-label="Upload profile picture"
              />
              <Button
                type="button"
                size="sm"
                variant="secondary"
                leftIcon="camera"
                onClick={() => fileInputRef.current?.click()}
              >
                Change photo
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="text-muted hover:text-danger"
                onClick={() => void handleRemoveAvatar()}
              >
                Reset
              </Button>
            </div>
          </div>
        </div>
      </SettingsCard>

      <SettingsCard title="Profile banner">
        <div className="space-y-3">
          <div
            className="group relative h-32 w-full cursor-pointer overflow-hidden rounded-lg border border-line bg-surface-2"
            onClick={() => bannerInputRef.current?.click()}
            title="Click to upload custom profile banner"
          >
            {bannerPreview ? (
              <img src={bannerPreview} alt="Profile banner" className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-gradient-to-r from-primary/20 via-surface-2 to-accent/20 text-xs text-muted">
                No custom banner set
              </div>
            )}
            <div className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 transition-opacity group-hover:opacity-100">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-1 px-3 py-1.5 text-xs font-semibold text-fg shadow">
                <Icon name="camera" size="sm" />
                Change banner
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={bannerInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={handleBannerChange}
              className="hidden"
              aria-label="Upload profile banner"
            />
            <Button
              type="button"
              size="sm"
              variant="secondary"
              leftIcon="camera"
              onClick={() => bannerInputRef.current?.click()}
            >
              Upload banner
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="text-muted hover:text-danger"
              onClick={() => void handleResetBanner()}
            >
              Reset banner
            </Button>
          </div>
        </div>
      </SettingsCard>

      <SettingsCard title="Profile information">
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Display name" htmlFor="acct-name" required>
              <input
                id="acct-name"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder="Your name"
                className={controlClass}
              />
            </FormField>
            <FormField label="Username" htmlFor="acct-username" required>
              <div className="relative">
                <span className="absolute left-4 top-3.5 text-sm font-medium text-muted">@</span>
                <input
                  id="acct-username"
                  value={username}
                  onChange={(event) => setUsername(event.target.value.toLowerCase().replace(/[^a-z0-9._]/g, ''))}
                  placeholder="username"
                  className={`${controlClass} pl-8`}
                />
              </div>
            </FormField>
          </div>

          <FormField label="Bio" htmlFor="acct-bio" helper={`${bio.length}/200 characters`}>
            <textarea
              id="acct-bio"
              value={bio}
              onChange={(event) => setBio(event.target.value)}
              rows={3}
              maxLength={200}
              placeholder="Tell the world about yourself..."
              className={controlClass}
            />
          </FormField>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Website" htmlFor="acct-website">
              <input
                id="acct-website"
                type="url"
                value={website}
                onChange={(event) => setWebsite(event.target.value)}
                placeholder="https://yourwebsite.com"
                className={controlClass}
              />
            </FormField>
            <FormField label="Location" htmlFor="acct-location">
              <input
                id="acct-location"
                type="text"
                value={location}
                onChange={(event) => setLocation(event.target.value)}
                placeholder="City, Country"
                className={controlClass}
              />
            </FormField>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Date of birth" htmlFor="acct-birthday" helper="Used for age safety & anonymous creator audience insights">
              <BirthdayPicker
                id="acct-birthday"
                value={birthday}
                onChange={setBirthday}
              />
            </FormField>
            <FormField label="Gender" htmlFor="acct-gender" helper="Optional — aggregated anonymously in creator demographics">
              <Select
                id="acct-gender"
                value={gender}
                onChange={setGender}
                options={[
                  { value: '', label: 'Prefer not to say' },
                  { value: 'Male', label: 'Male' },
                  { value: 'Female', label: 'Female' },
                  { value: 'Non-binary', label: 'Non-binary / Other' },
                ]}
              />
            </FormField>
          </div>

          <div className="flex justify-end pt-2">
            <Button type="submit" size="md" disabled={saving}>
              {saving ? 'Saving...' : 'Save changes'}
            </Button>
          </div>
        </form>
      </SettingsCard>
    </div>
  );
}
