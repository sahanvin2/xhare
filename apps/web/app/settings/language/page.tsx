'use client';

import { useEffect, useState } from 'react';

import { Button, FormField, Icon, Select, type SelectOption, useToast } from '@xhare/ui';

import { SettingsCard } from '@/components/SettingsCard';
import { getApiBase } from '@/lib/api-base';
import { useLanguage } from '@/lib/i18n';
import { useAuth } from '@/lib/store';

const LANGUAGE_OPTIONS: SelectOption[] = [
  { value: 'en', label: 'English', description: 'English (US)' },
  { value: 'si', label: 'සිංහල', description: 'Sinhala' },
  { value: 'ta', label: 'தமிழ்', description: 'Tamil' },
  { value: 'es', label: 'Español', description: 'Spanish' },
  { value: 'fr', label: 'Français', description: 'French' },
  { value: 'de', label: 'Deutsch', description: 'German' },
  { value: 'pt', label: 'Português', description: 'Portuguese' },
  { value: 'hi', label: 'हिन्दी', description: 'Hindi' },
  { value: 'ja', label: '日本語', description: 'Japanese' },
  { value: 'ko', label: '한국어', description: 'Korean' },
  { value: 'zh', label: '中文 (简体)', description: 'Chinese (Simplified)' },
  { value: 'ar', label: 'العربية', description: 'Arabic' },
];

const REGION_OPTIONS: SelectOption[] = [
  { value: 'LK', label: 'Sri Lanka', description: 'Asia' },
  { value: 'US', label: 'United States', description: 'North America' },
  { value: 'GB', label: 'United Kingdom', description: 'Europe' },
  { value: 'EU', label: 'European Union', description: 'Europe' },
  { value: 'IN', label: 'India', description: 'Asia' },
  { value: 'KR', label: 'South Korea', description: 'Asia' },
  { value: 'JP', label: 'Japan', description: 'Asia' },
  { value: 'AU', label: 'Australia', description: 'Oceania' },
];

export default function LanguageSettingsPage() {
  const toast = useToast();
  const accessToken = useAuth((s) => s.accessToken);
  const ensureAccessToken = useAuth((s) => s.ensureAccessToken);
  const { prefs, setPrefs } = useLanguage();

  const [appLanguage, setAppLanguage] = useState(prefs.appLanguage);
  const [region, setRegion] = useState(prefs.region);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setAppLanguage(prefs.appLanguage);
    setRegion(prefs.region);
  }, [prefs]);

  const handleSave = async () => {
    const nextPrefs = {
      ...prefs,
      appLanguage,
      region,
      autoTranslate: false,
    };
    setPrefs(nextPrefs);
    setSaving(true);
    try {
      const token = accessToken || (await ensureAccessToken());
      if (token) {
        await fetch(`${getApiBase()}/settings/language`, {
          method: 'PATCH',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(nextPrefs),
        });
      }
      toast.success('Language & region preferences saved');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-fg">Language &amp; Subtitles</h1>
        <p className="text-sm text-muted">
          Choose your app display language and content region on Xhare.
        </p>
      </div>

      <SettingsCard title="App language" description="Updates sidebar navigation, labels, and system formatting immediately.">
        <FormField label="Display language" htmlFor="lang-app">
          <Select
            id="lang-app"
            value={appLanguage}
            options={LANGUAGE_OPTIONS}
            onChange={(val) => {
              setAppLanguage(val);
              setPrefs({ ...prefs, appLanguage: val, region, autoTranslate: false });
            }}
            aria-label="Display language"
          />
        </FormField>
      </SettingsCard>

      <SettingsCard title="Content region" description="Personalizes trending sounds, hashtags, and creator recommendations.">
        <FormField label="Region" htmlFor="lang-region">
          <Select
            id="lang-region"
            value={region}
            options={REGION_OPTIONS}
            onChange={setRegion}
            aria-label="Content region"
          />
        </FormField>
      </SettingsCard>

      <SettingsCard
        title="Community Subtitles (.srt / .vtt)"
        description="Viewers can upload and share custom subtitles directly inside any video's CC menu."
      >
        <div className="flex items-start gap-3 rounded-2xl border border-line bg-surface-2/70 p-4 text-xs text-muted">
          <Icon name="info" size="md" className="mt-0.5 shrink-0 text-accent" />
          <p className="leading-relaxed">
            Open the <strong className="text-fg">CC</strong> menu on desktop or the{' '}
            <strong className="text-fg">Playback Options</strong> menu on mobile while watching any
            video to pick available community subtitles (Sinhala, English, Tamil, Hindi) or upload
            your own <code className="text-fg">.srt</code> / <code className="text-fg">.vtt</code>{' '}
            file for everyone to use.
          </p>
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
