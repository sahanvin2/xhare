'use client';

import { useCallback, useEffect, useState } from 'react';
import type { KeyboardEvent } from 'react';
import Link from 'next/link';
import {
  Avatar,
  Button,
  FormField,
  Icon,
  Modal,
  Select,
  type SelectOption,
  controlClass,
  useToast,
} from '@xhare/ui';
import { SettingsCard, SettingRow } from '@/components/SettingsCard';
import { Toggle } from '@/components/Toggle';
import { getApiBase } from '@/lib/api-base';
import type { DiscoveryTopicItem } from '@/lib/post-types';
import { useAuth } from '@/lib/store';
import { cn } from '@/lib/utils';

const LANGUAGE_CHOICES = [
  { code: 'en', label: 'English' },
  { code: 'si', label: 'සිංහල (Sinhala)' },
  { code: 'ta', label: 'தமிழ் (Tamil)' },
];

const FORMAT_CHOICES: ReadonlyArray<{ id: 'VIDEO' | 'ARTICLE' | 'COMMUNITY'; label: string; desc: string }> = [
  { id: 'VIDEO', label: 'Videos & Films', desc: 'Short clips, tutorials, and long-form cinema' },
  { id: 'ARTICLE', label: 'Articles & Posts', desc: 'In-depth essays, guides, and resources' },
  { id: 'COMMUNITY', label: 'Public Communities', desc: 'Eligible public discussions and collaborations' },
];

const QUALITY_OPTIONS: SelectOption[] = [
  { value: 'auto', label: 'Auto (Recommended)', description: 'Adjusts based on connection' },
  { value: 'high', label: 'High Definition (1080p)', description: 'Best quality, higher data usage' },
  { value: 'data_saver', label: 'Data Saver (720p/480p)', description: 'Uses less mobile data' },
];

/**
 * Content Preferences & Personalize Your Feed (`/settings/content`).
 * Connects directly to XHARE Discovery Engine (`/api/v1/recommendations/preferences` & `/reset`).
 */
export default function ContentPreferencesPage() {
  const toast = useToast();
  const isLoggedIn = useAuth((s) => s.isLoggedIn);
  const accessToken = useAuth((s) => s.accessToken);
  const ensureAccessToken = useAuth((s) => s.ensureAccessToken);

  // Playback & legacy content settings
  const [restrictedMode, setRestrictedMode] = useState(false);
  const [autoplay, setAutoplay] = useState(true);
  const [videoQuality, setVideoQuality] = useState('auto');
  const [keywords, setKeywords] = useState<string[]>([]);
  const [newKeyword, setNewKeyword] = useState('');

  // Discovery Engine Personalization state
  const [domains, setDomains] = useState<DiscoveryTopicItem[]>([]);
  const [selectedSlugs, setSelectedSlugs] = useState<string[]>([]);
  const [inferredInterests, setInferredInterests] = useState<Array<{ slug: string; name: string; confidence: number }>>([]);
  const [preferredLanguages, setPreferredLanguages] = useState<string[]>(['en', 'si', 'ta']);
  const [preferredFormats, setPreferredFormats] = useState<Array<'VIDEO' | 'ARTICLE' | 'COMMUNITY'>>([
    'VIDEO',
    'ARTICLE',
    'COMMUNITY',
  ]);
  const [personalizationEnabled, setPersonalizationEnabled] = useState(true);
  const [nonPersonalizedMode, setNonPersonalizedMode] = useState(false);
  const [hiddenCount, setHiddenCount] = useState(0);
  const [mutedCreators, setMutedCreators] = useState<Array<{ id: string; username: string; displayName: string; avatarKey?: string | null }>>([]);
  const [blockedCreators, setBlockedCreators] = useState<Array<{ id: string; username: string; displayName: string; avatarKey?: string | null }>>([]);

  const [saving, setSaving] = useState(false);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const saved = localStorage.getItem('xhare-content-prefs');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (typeof parsed.restrictedMode === 'boolean') setRestrictedMode(parsed.restrictedMode);
        if (typeof parsed.autoplay === 'boolean') setAutoplay(parsed.autoplay);
        if (parsed.videoQuality) setVideoQuality(parsed.videoQuality);
        if (Array.isArray(parsed.keywords)) setKeywords(parsed.keywords);
      }
    } catch {}

    const api = getApiBase();
    const token = accessToken || (isLoggedIn ? await ensureAccessToken() : null);
    const headers = token ? { Authorization: `Bearer ${token}` } : undefined;

    const [topicsRes, prefsRes, legacyRes] = await Promise.all([
      fetch(`${api}/topics`, { credentials: 'include', headers }).catch(() => null),
      token ? fetch(`${api}/recommendations/preferences`, { credentials: 'include', headers }).catch(() => null) : Promise.resolve(null),
      token ? fetch(`${api}/settings/content`, { credentials: 'include', headers }).catch(() => null) : Promise.resolve(null),
    ]);

    if (topicsRes?.ok) {
      const raw = await topicsRes.json();
      const data = raw?.data ?? raw;
      if (Array.isArray(data?.domains)) setDomains(data.domains);
    }

    if (prefsRes?.ok) {
      const raw = await prefsRes.json();
      const d = raw?.data ?? raw;
      if (Array.isArray(d?.selectedTopicSlugs)) setSelectedSlugs(d.selectedTopicSlugs);
      if (Array.isArray(d?.inferredInterests)) setInferredInterests(d.inferredInterests);
      if (Array.isArray(d?.preferredLanguages)) setPreferredLanguages(d.preferredLanguages);
      if (Array.isArray(d?.preferredFormats)) setPreferredFormats(d.preferredFormats);
      if (typeof d?.personalizationEnabled === 'boolean') setPersonalizationEnabled(d.personalizationEnabled);
      if (typeof d?.nonPersonalizedMode === 'boolean') setNonPersonalizedMode(d.nonPersonalizedMode);
      if (typeof d?.autoplayEnabled === 'boolean') setAutoplay(d.autoplayEnabled);
      if (typeof d?.hiddenItemsCount === 'number') setHiddenCount(d.hiddenItemsCount);
      if (Array.isArray(d?.mutedCreators)) setMutedCreators(d.mutedCreators);
      if (Array.isArray(d?.blockedCreators)) setBlockedCreators(d.blockedCreators);
    }

    if (legacyRes?.ok) {
      const raw = await legacyRes.json();
      const d = raw?.data ?? raw;
      if (typeof d?.restrictedMode === 'boolean') setRestrictedMode(d.restrictedMode);
      if (d?.videoQuality) setVideoQuality(d.videoQuality);
      if (Array.isArray(d?.keywords)) setKeywords(d.keywords);
    }
  }, [accessToken, isLoggedIn, ensureAccessToken]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const toggleTopic = (slug: string) => {
    setSelectedSlugs((prev) =>
      prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug],
    );
  };

  const toggleLanguage = (code: string) => {
    setPreferredLanguages((prev) => {
      if (prev.includes(code)) {
        return prev.length > 1 ? prev.filter((c) => c !== code) : prev;
      }
      return [...prev, code];
    });
  };

  const toggleFormat = (fmt: 'VIDEO' | 'ARTICLE' | 'COMMUNITY') => {
    setPreferredFormats((prev) => {
      if (prev.includes(fmt)) {
        return prev.length > 1 ? prev.filter((f) => f !== fmt) : prev;
      }
      return [...prev, fmt];
    });
  };

  const handleAddKeyword = () => {
    const trimmed = newKeyword.trim().toLowerCase().replace(/^#/, '');
    if (!trimmed) return;
    if (keywords.includes(trimmed)) {
      toast.error('Keyword is already filtered');
      return;
    }
    setKeywords((prev) => [...prev, trimmed]);
    setNewKeyword('');
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      handleAddKeyword();
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const legacyPayload = {
        restrictedMode,
        autoplay,
        language: preferredLanguages[0] || 'en',
        videoQuality,
        keywords,
      };
      localStorage.setItem('xhare-content-prefs', JSON.stringify(legacyPayload));
      const token = accessToken || (await ensureAccessToken());
      if (token) {
        const api = getApiBase();
        await Promise.all([
          fetch(`${api}/settings/content`, {
            method: 'PATCH',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify(legacyPayload),
          }),
          fetch(`${api}/recommendations/preferences`, {
            method: 'PATCH',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({
              selectedTopicSlugs: selectedSlugs,
              preferredLanguages,
              preferredFormats,
              personalizationEnabled,
              nonPersonalizedMode,
              autoplayEnabled: autoplay,
              onboardingCompleted: selectedSlugs.length > 0,
            }),
          }),
        ]);
      }
      toast.success('Discovery & content preferences saved');
    } finally {
      setSaving(false);
    }
  };

  const handleResetRecommendations = async () => {
    setResetting(true);
    try {
      const token = accessToken || (await ensureAccessToken());
      if (!token) {
        toast.info('Log in to reset your discovery profile.');
        return;
      }
      const res = await fetch(`${getApiBase()}/recommendations/reset`, {
        method: 'POST',
        credentials: 'include',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setSelectedSlugs([]);
        setInferredInterests([]);
        setHiddenCount(0);
        setResetModalOpen(false);
        toast.success('Your personalized discovery profile has been reset to a fresh start.');
      } else {
        toast.error('Could not reset recommendations.');
      }
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-fg">Personalize Your Feed &amp; Content Preferences</h1>
          <p className="mt-1 text-sm text-muted">
            Control your XHARE Discovery Engine interests, content formats, languages, privacy, and playback.
          </p>
        </div>
        <Button variant="primary" loading={saving} onClick={() => void handleSave()} className="rounded-full px-6">
          Save Preferences
        </Button>
      </div>

      {/* Personalization Mode */}
      <SettingsCard
        title="Discovery Personalization"
        description="Choose whether XHARE adapts your For You feed to your interests or serves a non-personalized discovery stream."
      >
        <div className="space-y-4">
          <SettingRow
            label="Personalized Discovery"
            description="Adapt recommendations based on your selected interests and meaningful viewing or reading activity."
            control={
              <Toggle
                checked={personalizationEnabled && !nonPersonalizedMode}
                onChange={(v) => {
                  setPersonalizationEnabled(v);
                  setNonPersonalizedMode(!v);
                }}
                label="Personalized Discovery"
              />
            }
          />
          <SettingRow
            label="Non-Personalized Discovery Mode"
            description="Browse quality-screened trending and fresh content without behavioral profile ranking."
            control={
              <Toggle
                checked={nonPersonalizedMode}
                onChange={(v) => {
                  setNonPersonalizedMode(v);
                  setPersonalizationEnabled(!v);
                }}
                label="Non-Personalized Mode"
              />
            }
          />
          <p className="rounded-xl border border-line bg-surface-2/50 px-3.5 py-2.5 text-xs text-muted">
            Privacy commitment: XHARE never inspects private messages or sensitive personal traits for recommendations.
          </p>
        </div>
      </SettingsCard>

      {/* Explicit & Inferred Interests */}
      <SettingsCard
        title="Your Topics & Interests"
        description="Tap topics to add or remove them from your profile. Interests adapt naturally as your tastes evolve."
      >
        <div className="space-y-5">
          {inferredInterests.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-muted">
                Active Learned Signals
              </p>
              <div className="flex flex-wrap gap-2">
                {inferredInterests.map((item) => (
                  <button
                    key={item.slug}
                    type="button"
                    onClick={() => toggleTopic(item.slug)}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
                      selectedSlugs.includes(item.slug)
                        ? 'border-primary bg-primary text-white'
                        : 'border-accent/35 bg-accent/10 text-accent hover:bg-accent/20',
                    )}
                  >
                    <span>{item.name}</span>
                    <span className="text-[10px] opacity-80">{item.confidence}%</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-4">
            {domains.map((domain) => (
              <div key={domain.slug} className="space-y-2">
                <p className="text-xs font-extrabold text-fg">{domain.name}</p>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => toggleTopic(domain.slug)}
                    className={cn(
                      'rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
                      selectedSlugs.includes(domain.slug)
                        ? 'border-primary bg-primary text-white'
                        : 'border-line bg-surface-2 text-muted hover:text-fg',
                    )}
                  >
                    All {domain.name}
                  </button>
                  {(domain.children || []).map((child) => {
                    const active = selectedSlugs.includes(child.slug);
                    return (
                      <button
                        key={child.slug}
                        type="button"
                        onClick={() => toggleTopic(child.slug)}
                        className={cn(
                          'rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
                          active
                            ? 'border-primary bg-primary text-white'
                            : 'border-line bg-surface-1 text-muted hover:border-fg/30 hover:text-fg',
                        )}
                      >
                        {child.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </SettingsCard>

      {/* Preferred Languages & Content Formats */}
      <SettingsCard title="Preferred Languages & Content Formats">
        <div className="space-y-5">
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">Languages</p>
            <div className="flex flex-wrap gap-2">
              {LANGUAGE_CHOICES.map((lang) => {
                const active = preferredLanguages.includes(lang.code);
                return (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => toggleLanguage(lang.code)}
                    className={cn(
                      'rounded-full border px-4 py-2 text-xs font-bold transition-colors',
                      active
                        ? 'border-accent bg-accent/15 text-accent'
                        : 'border-line bg-surface-2 text-muted hover:text-fg',
                    )}
                  >
                    {lang.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">Formats in For You</p>
            <div className="grid gap-2.5 sm:grid-cols-3">
              {FORMAT_CHOICES.map((fmt) => {
                const active = preferredFormats.includes(fmt.id);
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => toggleFormat(fmt.id)}
                    className={cn(
                      'rounded-2xl border p-3.5 text-left transition-colors',
                      active
                        ? 'border-primary bg-primary/10 text-fg'
                        : 'border-line bg-surface-2/40 text-muted hover:text-fg',
                    )}
                  >
                    <p className="text-sm font-bold">{fmt.label}</p>
                    <p className="mt-0.5 text-[11px] opacity-80">{fmt.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </SettingsCard>

      {/* Playback & Safety */}
      <SettingsCard title="Playback & Keyword Filtering">
        <div className="space-y-4">
          <SettingRow
            label="Autoplay"
            description="Play the next video automatically as you scroll."
            control={<Toggle checked={autoplay} onChange={setAutoplay} label="Autoplay" />}
          />
          <SettingRow
            label="Restricted Mode"
            description="Limits the appearance of videos that may contain sensitive or mature themes."
            control={<Toggle checked={restrictedMode} onChange={setRestrictedMode} label="Restricted Mode" />}
          />
          <FormField label="Default video streaming quality" htmlFor="content-quality">
            <Select
              id="content-quality"
              value={videoQuality}
              options={QUALITY_OPTIONS}
              onChange={setVideoQuality}
              aria-label="Video quality"
            />
          </FormField>

          <div className="pt-2">
            <p className="mb-2 text-xs font-bold text-fg">Filter keywords</p>
            <div className="flex gap-2">
              <input
                type="text"
                value={newKeyword}
                onChange={(e) => setNewKeyword(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Add keyword or hashtag to filter..."
                className={controlClass}
              />
              <Button variant="secondary" onClick={handleAddKeyword}>
                Add
              </Button>
            </div>
            {keywords.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {keywords.map((kw) => (
                  <span
                    key={kw}
                    className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-3 py-1 text-xs font-semibold text-fg"
                  >
                    #{kw}
                    <button
                      type="button"
                      onClick={() => setKeywords((p) => p.filter((x) => x !== kw))}
                      aria-label={`Remove ${kw}`}
                      className="text-muted hover:text-danger"
                    >
                      <Icon name="close" size={11} />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </SettingsCard>

      {/* Muted / Blocked & Reset Personalization */}
      <SettingsCard
        title="Muted Creators, Hidden Items & Reset Profile"
        description="Manage exclusions or completely reset your derived discovery profile."
      >
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3 text-xs">
            <div className="rounded-xl border border-line bg-surface-2/40 p-3">
              <p className="text-muted">Hidden / Not Interested</p>
              <p className="mt-1 text-lg font-extrabold text-fg tabular-nums">{hiddenCount}</p>
            </div>
            <div className="rounded-xl border border-line bg-surface-2/40 p-3">
              <p className="text-muted">Muted Creators</p>
              <p className="mt-1 text-lg font-extrabold text-fg tabular-nums">{mutedCreators.length}</p>
            </div>
            <div className="rounded-xl border border-line bg-surface-2/40 p-3">
              <p className="text-muted">Blocked Creators</p>
              <p className="mt-1 text-lg font-extrabold text-fg tabular-nums">{blockedCreators.length}</p>
            </div>
          </div>

          {(mutedCreators.length > 0 || blockedCreators.length > 0) && (
            <div className="flex flex-wrap gap-2">
              {mutedCreators.map((u) => (
                <Link
                  key={u.id}
                  href={`/@${u.username}`}
                  className="inline-flex items-center gap-2 rounded-full border border-line bg-surface-2 px-3 py-1 text-xs font-semibold text-fg"
                >
                  <Avatar name={u.displayName} size="xs" />
                  <span>@{u.username} (Muted)</span>
                </Link>
              ))}
              {blockedCreators.map((u) => (
                <span
                  key={u.id}
                  className="inline-flex items-center gap-2 rounded-full border border-danger/30 bg-danger/10 px-3 py-1 text-xs font-semibold text-danger"
                >
                  @{u.username} (Blocked)
                </span>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-danger/30 bg-danger/5 p-4">
            <div>
              <p className="text-sm font-bold text-fg">Reset Personalized Recommendations</p>
              <p className="text-xs text-muted">
                Clears your derived interest scores, creator affinities, and hidden-item history on the server (preserves safety blocks &amp; follows).
              </p>
            </div>
            <Button variant="danger" size="sm" onClick={() => setResetModalOpen(true)}>
              Reset Recommendations
            </Button>
          </div>
        </div>
      </SettingsCard>

      <Modal
        open={resetModalOpen}
        onClose={() => setResetModalOpen(false)}
        title="Reset your discovery profile?"
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setResetModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="danger" loading={resetting} onClick={() => void handleResetRecommendations()}>
              Confirm Reset
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">
          This permanently clears your derived interest affinity scores and exposure history in PostgreSQL and restores a fresh cold-start discovery feed.
        </p>
      </Modal>
    </div>
  );
}
