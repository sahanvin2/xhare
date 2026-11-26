'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button, Icon, Modal, Select, Skeleton, Tabs, useToast } from '@xhare/ui';
import { getApiBase } from '@/lib/api-base';
import { useAuth } from '@/lib/store';
import { cn, formatCount } from '@/lib/utils';

interface RankingConfigState {
  version: number;
  isActive: boolean;
  weights: {
    interestRelevance: number;
    engagementQuality: number;
    contentQuality: number;
    creatorAffinity: number;
    freshness: number;
    communityRelevance: number;
    trendingRelevance: number;
    discoveryOpportunity: number;
  };
  diversity: {
    personalizedRatio: number;
    followedCommunityRatio: number;
    freshTrendingRatio: number;
    explorationRatio: number;
    maxConsecutiveSameCreator: number;
    maxConsecutiveSameTopic: number;
    maxCreatorPerPage: number;
  };
  decay: {
    shortTermHalfLifeDays: number;
    longTermHalfLifeDays: number;
    explicitInterestBoost: number;
    maxTopicAffinity: number;
  };
  candidateLimit: number;
  updatedBy?: string | null;
  note?: string | null;
  createdAt?: string;
}

const WEIGHT_FIELDS: ReadonlyArray<{ key: keyof RankingConfigState['weights']; label: string }> = [
  { key: 'interestRelevance', label: 'Interest Relevance' },
  { key: 'engagementQuality', label: 'Predicted Engagement Quality' },
  { key: 'contentQuality', label: 'Content Quality' },
  { key: 'creatorAffinity', label: 'Creator & Social Affinity' },
  { key: 'freshness', label: 'Content Freshness' },
  { key: 'communityRelevance', label: 'Community Relevance' },
  { key: 'trendingRelevance', label: 'Trending Relevance' },
  { key: 'discoveryOpportunity', label: 'Discovery Opportunity' },
];

/**
 * XHARE Admin Discovery Engine Console (`/admin/discovery`).
 * Real aggregate metrics, live validated ranking configuration with rollback,
 * and dynamic hierarchical taxonomy administration.
 */
export default function AdminDiscoveryPage() {
  const toast = useToast();
  const accessToken = useAuth((s) => s.accessToken);
  const ensureAccessToken = useAuth((s) => s.ensureAccessToken);

  const [tab, setTab] = useState<'overview' | 'config' | 'taxonomy'>('overview');
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);
  const [draftConfig, setDraftConfig] = useState<RankingConfigState | null>(null);
  const [configNote, setConfigNote] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);
  const [reindexing, setReindexing] = useState(false);

  // Taxonomy creation & merge state
  const [newTopicOpen, setNewTopicOpen] = useState(false);
  const [topicName, setTopicName] = useState('');
  const [topicParentId, setTopicParentId] = useState('');
  const [topicSi, setTopicSi] = useState('');
  const [topicTa, setTopicTa] = useState('');
  const [topicAliases, setTopicAliases] = useState('');
  const [creatingTopic, setCreatingTopic] = useState(false);

  const [mergeSource, setMergeSource] = useState('');
  const [mergeTarget, setMergeTarget] = useState('');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const token = accessToken || (await ensureAccessToken());
      const res = await fetch(`${getApiBase()}/admin/discovery/overview`, {
        credentials: 'include',
        cache: 'no-store',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (res.ok) {
        const raw = await res.json();
        const payload = raw?.data ?? raw;
        setData(payload);
        if (payload?.activeConfig) {
          setDraftConfig(JSON.parse(JSON.stringify(payload.activeConfig)));
        }
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken, ensureAccessToken]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleSaveConfig = async () => {
    if (!draftConfig) return;
    setSavingConfig(true);
    try {
      const token = accessToken || (await ensureAccessToken());
      const res = await fetch(`${getApiBase()}/admin/discovery/config`, {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          weights: draftConfig.weights,
          diversity: draftConfig.diversity,
          decay: draftConfig.decay,
          candidateLimit: draftConfig.candidateLimit,
          note: configNote.trim() || 'Updated via Admin Discovery Console',
        }),
      });
      if (res.ok) {
        toast.success('Ranking configuration saved & normalized to 1.0');
        setConfigNote('');
        void loadOverview();
      } else {
        toast.error('Invalid ranking configuration values');
      }
    } finally {
      setSavingConfig(false);
    }
  };

  const handleRollback = async (version: number) => {
    const token = accessToken || (await ensureAccessToken());
    const res = await fetch(`${getApiBase()}/admin/discovery/config/rollback`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ version }),
    });
    if (res.ok) {
      toast.success(`Rolled back Discovery Engine to v${version}`);
      void loadOverview();
    }
  };

  const handleReindex = async () => {
    setReindexing(true);
    try {
      const token = accessToken || (await ensureAccessToken());
      const res = await fetch(`${getApiBase()}/admin/discovery/reindex`, {
        method: 'POST',
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (res.ok) {
        toast.success('Content Discovery Index re-synchronized');
        void loadOverview();
      }
    } finally {
      setReindexing(false);
    }
  };

  const handleCreateTopic = async () => {
    if (!topicName.trim()) return;
    setCreatingTopic(true);
    try {
      const token = accessToken || (await ensureAccessToken());
      const res = await fetch(`${getApiBase()}/admin/discovery/topics`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          name: topicName.trim(),
          parentId: topicParentId || null,
          labels: {
            en: topicName.trim(),
            ...(topicSi.trim() ? { si: topicSi.trim() } : {}),
            ...(topicTa.trim() ? { ta: topicTa.trim() } : {}),
          },
          aliases: topicAliases
            .split(',')
            .map((a) => a.trim())
            .filter(Boolean),
        }),
      });
      if (res.ok) {
        toast.success(`Added topic "${topicName.trim()}"`);
        setNewTopicOpen(false);
        setTopicName('');
        setTopicParentId('');
        setTopicSi('');
        setTopicTa('');
        setTopicAliases('');
        void loadOverview();
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err?.error?.detail || err?.message || 'Could not create topic');
      }
    } finally {
      setCreatingTopic(false);
    }
  };

  const handleToggleTopicActive = async (id: string, isActive: boolean) => {
    const token = accessToken || (await ensureAccessToken());
    const res = await fetch(`${getApiBase()}/admin/discovery/topics/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ isActive }),
    });
    if (res.ok) {
      toast.success(isActive ? 'Topic reactivated' : 'Topic deactivated');
      void loadOverview();
    }
  };

  const handleMergeTopics = async () => {
    if (!mergeSource || !mergeTarget || mergeSource === mergeTarget) {
      toast.error('Choose two distinct topics to merge.');
      return;
    }
    const token = accessToken || (await ensureAccessToken());
    const res = await fetch(`${getApiBase()}/admin/discovery/topics/merge`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ sourceTopicId: mergeSource, targetTopicId: mergeTarget }),
    });
    if (res.ok) {
      toast.success('Merged topics cleanly');
      setMergeSource('');
      setMergeTarget('');
      void loadOverview();
    } else {
      toast.error('Merge failed');
    }
  };

  const weightSum = draftConfig
    ? Object.values(draftConfig.weights).reduce((a, b) => a + Number(b || 0), 0)
    : 1;

  return (
    <div className="space-y-6 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-extrabold text-fg">XHARE Discovery Engine</h1>
            <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-400">
              {data?.status || 'OPERATIONAL'} · v{data?.activeConfig?.version ?? 1}
            </span>
          </div>
          <p className="mt-1 text-xs text-muted">
            Real-time aggregate recommendation telemetry, versioned hybrid ranking weights, and hierarchical taxonomy governance.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" loading={reindexing} onClick={() => void handleReindex()}>
            Sync Discovery Index
          </Button>
          <Button variant="primary" size="sm" leftIcon="plus" onClick={() => setNewTopicOpen(true)}>
            Add Topic
          </Button>
        </div>
      </div>

      <Tabs
        tabs={[
          { id: 'overview', label: 'System Overview & Performance' },
          { id: 'config', label: 'Ranking Configuration' },
          { id: 'taxonomy', label: `Taxonomy (${data?.overview?.activeTopics ?? 0})` },
        ]}
        activeId={tab}
        onChange={(id) => setTab(id as typeof tab)}
      />

      {loading || !data ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-2xl" />
          ))}
        </div>
      ) : tab === 'overview' ? (
        <div className="space-y-6">
          {/* System KPI Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: 'Eligible Content Items', val: formatCount(data.overview.eligibleTotal), sub: `${data.overview.eligibleVideos} videos · ${data.overview.eligibleArticles} articles · ${data.overview.eligibleCommunityPosts} community` },
              { label: 'Active Interest Profiles', val: formatCount(data.overview.activePersonalizationProfiles), sub: `${data.overview.activeTopics} active topics in taxonomy` },
              { label: 'Feed Latency (p50 / p95)', val: `${data.overview.latencyP50Ms}ms / ${data.overview.latencyP95Ms}ms`, sub: `${formatCount(data.overview.feedRequests7d)} feed requests (7d)` },
              { label: 'Cache Hit / Fallback Rate', val: `${data.overview.cacheHitRatePct}% / ${data.overview.fallbackRatePct}%`, sub: `${formatCount(data.overview.events24h)} validated events (24h)` },
            ].map((k) => (
              <div key={k.label} className="rounded-2xl border border-line bg-surface-1 p-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted">{k.label}</p>
                <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-fg">{k.val}</p>
                <p className="mt-1 text-[11px] text-muted">{k.sub}</p>
              </div>
            ))}
          </div>

          {/* Discovery Performance */}
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-line bg-surface-1 p-5 space-y-4">
              <h2 className="text-sm font-extrabold text-fg">Impressions vs Meaningful Engagement</h2>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl border border-line bg-surface-2/40 p-3">
                  <p className="text-muted">Video Impressions</p>
                  <p className="mt-1 text-lg font-extrabold tabular-nums text-fg">
                    {formatCount(data.performance.videoImpressions)}
                  </p>
                </div>
                <div className="rounded-xl border border-line bg-surface-2/40 p-3">
                  <p className="text-muted">Meaningful Video Views</p>
                  <p className="mt-1 text-lg font-extrabold tabular-nums text-accent">
                    {formatCount(data.performance.meaningfulVideoViews)}
                  </p>
                </div>
                <div className="rounded-xl border border-line bg-surface-2/40 p-3">
                  <p className="text-muted">Article Impressions</p>
                  <p className="mt-1 text-lg font-extrabold tabular-nums text-fg">
                    {formatCount(data.performance.articleImpressions)}
                  </p>
                </div>
                <div className="rounded-xl border border-line bg-surface-2/40 p-3">
                  <p className="text-muted">Meaningful Article Reads</p>
                  <p className="mt-1 text-lg font-extrabold tabular-nums text-primary">
                    {formatCount(data.performance.meaningfulArticleReads)}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2/30 px-4 py-2.5 text-xs">
                <span className="text-muted">
                  Saves: <strong className="text-fg">{formatCount(data.performance.totalSaves)}</strong> ({data.performance.saveRatePct}%)
                </span>
                <span className="text-emerald-400">
                  +{formatCount(data.performance.positiveFeedbackEvents)} positive
                </span>
                <span className="text-danger">
                  -{formatCount(data.performance.negativeFeedbackEvents)} negative
                </span>
              </div>
            </div>

            {/* Topic & Format Distribution */}
            <div className="rounded-2xl border border-line bg-surface-1 p-5 space-y-4">
              <h2 className="text-sm font-extrabold text-fg">Indexed Content by Topic &amp; Format</h2>
              <div className="space-y-2">
                {(data.performance.topicDistribution || []).slice(0, 6).map((row: any) => {
                  const maxCnt = Math.max(1, Number(data.performance.topicDistribution?.[0]?.count || 1));
                  const pct = Math.round((Number(row.count) / maxCnt) * 100);
                  return (
                    <div key={row.slug || row.name} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-fg">{row.name}</span>
                        <span className="tabular-nums text-muted">{row.count} items</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-surface-2">
                        <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                {(data.performance.formatDistribution || []).map((f: any) => (
                  <span
                    key={f.format}
                    className="rounded-full border border-line bg-surface-2 px-3 py-1 text-[11px] font-bold text-fg"
                  >
                    {f.format}: {f.count}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : tab === 'config' && draftConfig ? (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Live Ranking Weights Form */}
          <div className="lg:col-span-2 space-y-5 rounded-2xl border border-line bg-surface-1 p-6">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-fg">Hybrid Ranking Formula Weights</h2>
                <p className="text-xs text-muted">
                  Positive weights auto-normalize to sum to 1.00 on save (current raw sum: {weightSum.toFixed(2)}).
                </p>
              </div>
              <Button variant="primary" loading={savingConfig} onClick={() => void handleSaveConfig()}>
                Save New Version
              </Button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {WEIGHT_FIELDS.map(({ key, label }) => (
                <div key={key} className="rounded-xl border border-line bg-surface-2/40 p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-fg">{label}</span>
                    <span className="font-mono font-extrabold text-accent">
                      {Number(draftConfig.weights[key]).toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="0.6"
                    step="0.01"
                    value={draftConfig.weights[key]}
                    onChange={(e) =>
                      setDraftConfig((prev) =>
                        prev
                          ? {
                              ...prev,
                              weights: { ...prev.weights, [key]: Number(e.target.value) },
                            }
                          : prev,
                      )
                    }
                    className="w-full accent-primary"
                  />
                </div>
              ))}
            </div>

            <div className="grid gap-3 border-t border-line pt-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-fg">Candidate Limit</label>
                <input
                  type="number"
                  min={40}
                  max={500}
                  value={draftConfig.candidateLimit}
                  onChange={(e) =>
                    setDraftConfig((p) => (p ? { ...p, candidateLimit: Number(e.target.value) } : p))
                  }
                  className="h-11 w-full rounded-xl border border-line bg-surface-2 px-3 text-sm text-fg"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-fg">Short-Term Half-Life (days)</label>
                <input
                  type="number"
                  step="0.5"
                  min={0.5}
                  max={30}
                  value={draftConfig.decay.shortTermHalfLifeDays}
                  onChange={(e) =>
                    setDraftConfig((p) =>
                      p ? { ...p, decay: { ...p.decay, shortTermHalfLifeDays: Number(e.target.value) } } : p,
                    )
                  }
                  className="h-11 w-full rounded-xl border border-line bg-surface-2 px-3 text-sm text-fg"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-fg">Max Consecutive Same Creator</label>
                <input
                  type="number"
                  min={1}
                  max={6}
                  value={draftConfig.diversity.maxConsecutiveSameCreator}
                  onChange={(e) =>
                    setDraftConfig((p) =>
                      p
                        ? {
                            ...p,
                            diversity: { ...p.diversity, maxConsecutiveSameCreator: Number(e.target.value) },
                          }
                        : p,
                    )
                  }
                  className="h-11 w-full rounded-xl border border-line bg-surface-2 px-3 text-sm text-fg"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-fg">Change Note (Audit Trail)</label>
              <input
                type="text"
                value={configNote}
                onChange={(e) => setConfigNote(e.target.value)}
                placeholder="e.g. Increased freshness weight for new creator discovery"
                className="h-11 w-full rounded-xl border border-line bg-surface-2 px-3.5 text-sm text-fg"
              />
            </div>
          </div>

          {/* Version History & Rollback */}
          <div className="rounded-2xl border border-line bg-surface-1 p-5 space-y-3">
            <h2 className="text-sm font-extrabold text-fg">Configuration History &amp; Rollback</h2>
            <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
              {(data.configHistory || []).map((cfg: RankingConfigState) => (
                <div
                  key={cfg.version}
                  className={cn(
                    'rounded-xl border p-3.5 text-xs space-y-1.5',
                    cfg.isActive ? 'border-primary/50 bg-primary/10' : 'border-line bg-surface-2/40',
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-fg">Version v{cfg.version}</span>
                    {cfg.isActive ? (
                      <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold text-white">
                        ACTIVE
                      </span>
                    ) : (
                      <Button size="sm" variant="secondary" onClick={() => void handleRollback(cfg.version)}>
                        Rollback
                      </Button>
                    )}
                  </div>
                  {cfg.note && <p className="text-muted">{cfg.note}</p>}
                  <p className="text-[10px] text-muted">
                    Interest {cfg.weights.interestRelevance} · Eng {cfg.weights.engagementQuality} · Fresh {cfg.weights.freshness}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        /* Taxonomy Manager */
        <div className="space-y-6">
          {/* Merge Duplicates Tool */}
          <div className="rounded-2xl border border-line bg-surface-1 p-5 space-y-3">
            <h2 className="text-sm font-extrabold text-fg">Merge Duplicate Topics</h2>
            <div className="grid gap-3 sm:grid-cols-3">
              <Select
                value={mergeSource}
                onChange={setMergeSource}
                options={[
                  { value: '', label: 'Select source topic to merge...' },
                  ...(data.allTopics || [])
                    .filter((t: any) => t.isActive)
                    .map((t: any) => ({ value: t.id, label: `${t.name} (${t.slug})` })),
                ]}
              />
              <Select
                value={mergeTarget}
                onChange={setMergeTarget}
                options={[
                  { value: '', label: 'Select canonical target topic...' },
                  ...(data.allTopics || [])
                    .filter((t: any) => t.isActive)
                    .map((t: any) => ({ value: t.id, label: `${t.name} (${t.slug})` })),
                ]}
              />
              <Button variant="secondary" onClick={() => void handleMergeTopics()} className="h-12 rounded-2xl">
                Merge Topics Safely
              </Button>
            </div>
          </div>

          {/* Domain Hierarchy */}
          <div className="grid gap-4 md:grid-cols-2">
            {(data.taxonomy || []).map((domain: any) => (
              <div key={domain.id} className="rounded-2xl border border-line bg-surface-1 p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-extrabold text-fg">{domain.name}</h3>
                    <p className="text-[11px] text-muted">
                      /{domain.slug} · {domain.labels?.si || ''} {domain.labels?.ta ? `· ${domain.labels.ta}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleToggleTopicActive(domain.id, !domain.isActive)}
                    className={cn(
                      'rounded-full px-2.5 py-1 text-[10px] font-bold',
                      domain.isActive ? 'bg-emerald-500/15 text-emerald-400' : 'bg-danger/15 text-danger',
                    )}
                  >
                    {domain.isActive ? 'Active' : 'Disabled'}
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(domain.children || []).map((child: any) => (
                    <button
                      key={child.id}
                      type="button"
                      onClick={() => void handleToggleTopicActive(child.id, !child.isActive)}
                      title="Click to toggle active status"
                      className={cn(
                        'rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors',
                        child.isActive
                          ? 'border-line bg-surface-2 text-fg hover:border-danger/40'
                          : 'border-danger/30 bg-danger/10 text-danger line-through',
                      )}
                    >
                      {child.name} ({child.contentCount})
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Add Topic Modal */}
      <Modal
        open={newTopicOpen}
        onClose={() => setNewTopicOpen(false)}
        title="Add New Taxonomy Topic"
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setNewTopicOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" loading={creatingTopic} onClick={() => void handleCreateTopic()}>
              Create Topic
            </Button>
          </>
        }
      >
        <div className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-bold text-fg">Topic Name (English) *</label>
            <input
              type="text"
              value={topicName}
              onChange={(e) => setTopicName(e.target.value)}
              placeholder="e.g. Quantum Computing"
              className="h-12 w-full rounded-2xl border border-line bg-surface-2 px-4 text-sm text-fg"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-fg">Parent Domain (optional)</label>
            <Select
              value={topicParentId}
              onChange={setTopicParentId}
              options={[
                { value: '', label: 'Top-Level Domain' },
                ...(data?.taxonomy || []).map((d: any) => ({ value: d.id, label: d.name })),
              ]}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-fg">Sinhala Label (optional)</label>
              <input
                type="text"
                value={topicSi}
                onChange={(e) => setTopicSi(e.target.value)}
                placeholder="සිංහල නාමය"
                className="h-12 w-full rounded-2xl border border-line bg-surface-2 px-4 text-sm text-fg"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-fg">Tamil Label (optional)</label>
              <input
                type="text"
                value={topicTa}
                onChange={(e) => setTopicTa(e.target.value)}
                placeholder="தமிழ் பெயர்"
                className="h-12 w-full rounded-2xl border border-line bg-surface-2 px-4 text-sm text-fg"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-fg">Synonyms / Aliases (comma separated)</label>
            <input
              type="text"
              value={topicAliases}
              onChange={(e) => setTopicAliases(e.target.value)}
              placeholder="qubits, quantum algorithms, quantum physics"
              className="h-12 w-full rounded-2xl border border-line bg-surface-2 px-4 text-sm text-fg"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
