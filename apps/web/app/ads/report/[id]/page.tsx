'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Button, Icon } from '@xhare/ui';
import { AdsDailyChart, type DailyAdPoint } from '@/components/AdsDailyChart';
import { SriLankaDottedMap } from '@/components/SriLankaDottedMap';
import { getApiBase } from '@/lib/api-base';

interface CampaignReportPayload {
  campaign: {
    id: string;
    name: string;
    advertiser: string;
    headline?: string;
    format: string;
    status: string;
    pricingModel: 'CPM' | 'CPC' | 'CPV';
    cpmUsd: number;
    cpcUsd?: number;
    cpvUsd?: number;
    destinationUrl: string;
    creativeUrl?: string;
    createdAt: string;
    targeting: {
      countries: string[];
      districts?: string[];
      cities?: string[];
      ageMin: number;
      ageMax: number;
      gender?: string;
      devices: string[];
    };
  };
  summary: {
    impressions: number;
    clicks: number;
    completions: number;
    skips: number;
    q25: number;
    q50: number;
    q75: number;
    ctrPct: number;
    vtrPct: number;
    skipRatePct: number;
    avgWatchTimeSec: number;
    spentUsd: number;
    budgetUsd: number;
    remainingUsd: number;
    budgetUtilPct: number;
    ecpmUsd: number;
    effectiveCpcUsd: number;
    effectiveCpvUsd: number;
    revenueUsd: number;
    creatorUsd: number;
    platformUsd: number;
    creatorPercent: number;
    usdToLkrRate: number;
    spentLkr: number;
    budgetLkr: number;
    revenueLkr: number;
  };
  recall: {
    enabled: boolean;
    totalResponses: number;
    recalledCount: number;
    otherCount: number;
    unsureCount: number;
    recallRatePct: number | null;
    confidenceInterval95: { lowPct: number; highPct: number } | null;
    methodology: string;
    statusLabel: string;
  };
  funnel: Array<{ stage: string; count: number; pct: number }>;
  daily: DailyAdPoint[];
  geo: Array<{ code: string; country: string; impressions: number; clicks: number; sharePct: number }>;
  districts: Array<{ district: string; impressions: number; clicks: number; sharePct: number }>;
  devices: Array<{ device: string; impressions: number; clicks: number; sharePct: number }>;
  providers: Array<{
    provider: string;
    label: string;
    impressions: number;
    clicks: number;
    revenueUsd: number;
    creatorUsd: number;
    platformUsd: number;
  }>;
  verification: {
    ledger: string;
    dedup: string;
    frequencyCapPerHour: number;
    ipCapPerHour: number;
    bannerViewability: string;
    billingRule: string;
  };
  generatedAt: string;
  timezone: string;
  currency: string;
}

const FORMAT_LABELS: Record<string, string> = {
  VAST_PREROLL: 'VAST Video Pre-Roll',
  VAST_MIDROLL: 'VAST Video Mid-Roll',
  SMARTLINK: 'Editorial Article SmartLink',
  DISPLAY_BANNER: 'Native Display Banner',
};

const STATUS_STYLE: Record<string, string> = {
  ACTIVE: 'bg-emerald-500/15 text-emerald-400 ring-emerald-500/30',
  PAUSED: 'bg-amber-400/15 text-amber-400 ring-amber-400/30',
  EXHAUSTED: 'bg-sky-400/15 text-sky-400 ring-sky-400/30',
  ENDED: 'bg-zinc-500/15 text-zinc-400 ring-zinc-500/30',
};

function VendorCampaignReportInner() {
  const params = useParams();
  const searchParams = useSearchParams();
  const id = typeof params?.id === 'string' ? params.id : '';
  const key = searchParams?.get('key') || '';

  const [report, setReport] = useState<CampaignReportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currency, setCurrency] = useState<'USD' | 'LKR'>('USD');

  useEffect(() => {
    if (!id || !key) {
      setLoading(false);
      setError('Missing signed share key. Ask your XHARE account manager for the full shareable report URL.');
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    void fetch(`${getApiBase()}/ads/report/${encodeURIComponent(id)}?key=${encodeURIComponent(key)}`, {
      cache: 'no-store',
    })
      .then(async (res) => {
        const json = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(json?.error?.message || json?.message || `Report unavailable (HTTP ${res.status})`);
        }
        return (json?.data ?? json) as CampaignReportPayload;
      })
      .then((payload) => {
        if (active) setReport(payload);
      })
      .catch((err: Error) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, key]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg px-4">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="h-9 w-9 animate-spin rounded-full border-2 border-line border-t-primary" />
          <p className="text-sm font-semibold text-muted">Verifying HMAC signature &amp; loading live campaign ledger…</p>
        </div>
      </div>
    );
  }

  if (error || !report) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg px-4">
        <div className="max-w-md rounded-3xl border border-line bg-surface-1 p-8 text-center shadow-xl">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-danger/15 text-danger">
            <Icon name="shield" size={22} />
          </div>
          <h1 className="mt-4 text-lg font-extrabold text-fg">Verified Report Link Required</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted">{error || 'This report could not be loaded.'}</p>
          <Link href="/" className="mt-6 inline-block">
            <Button variant="primary" className="rounded-full">
              Return to XHARE
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  const { campaign, summary, recall, funnel, daily, geo, districts, devices, providers, verification } = report;
  const fx = summary.usdToLkrRate || 300;
  const fmtUsdOrLkr = (usdVal: number, fine = false) => {
    if (currency === 'LKR') {
      return `LKR ${(usdVal * fx).toLocaleString('en-LK', {
        minimumFractionDigits: fine && usdVal * fx < 10 && usdVal > 0 ? 2 : 0,
        maximumFractionDigits: fine && usdVal * fx < 100 ? 2 : 0,
      })}`;
    }
    const decimals = fine && usdVal > 0 && usdVal < 1 ? 4 : 2;
    return `$${usdVal.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
  };

  const csvUrl = `${getApiBase()}/ads/report/${encodeURIComponent(id)}/csv?key=${encodeURIComponent(key)}`;

  // Recall donut calculation
  const rTotal = recall.totalResponses;
  const rRecPct = rTotal ? (recall.recalledCount / rTotal) * 100 : 0;
  const rOtherPct = rTotal ? (recall.otherCount / rTotal) * 100 : 0;
  const rUnsurePct = rTotal ? (recall.unsureCount / rTotal) * 100 : 0;

  return (
    <div className="min-h-screen bg-bg text-fg print:bg-white print:text-black">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Executive Header */}
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <Link href="/" className="text-lg font-black tracking-tight text-fg">
                XHARE<span className="text-primary">.</span>
              </Link>
              <span className="text-line">|</span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-bold text-emerald-500">
                <Icon name="verified" size={12} />
                HMAC-Signed Verified Advertiser Report
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide ring-1 ${
                  STATUS_STYLE[campaign.status] || STATUS_STYLE.PAUSED
                }`}
              >
                {campaign.status}
              </span>
            </div>
            <h1 className="text-2xl font-black tracking-tight text-fg sm:text-3xl">{campaign.name}</h1>
            <p className="text-xs text-muted sm:text-sm">
              Advertiser: <strong className="text-fg">{campaign.advertiser}</strong> ·{' '}
              {FORMAT_LABELS[campaign.format] || campaign.format} · {verification.billingRule}
            </p>
            <p className="text-[11px] text-muted">
              Markets: {campaign.targeting.countries.join(', ')}
              {campaign.targeting.districts?.length
                ? ` · ${campaign.targeting.districts.length} LK districts`
                : ' · Nationwide LK'}{' '}
              · Devices: {campaign.targeting.devices.join(', ')} · Updated{' '}
              {new Date(report.generatedAt).toLocaleString('en-LK', { timeZone: 'Asia/Colombo' })} (LK)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <div className="inline-flex rounded-full border border-line bg-surface-1 p-0.5 text-xs font-bold">
              {(['USD', 'LKR'] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCurrency(c)}
                  className={`rounded-full px-3 py-1 transition ${
                    currency === c ? 'bg-primary text-white' : 'text-muted hover:text-fg'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
            <a href={csvUrl} download>
              <Button variant="secondary" size="sm" leftIcon="download" className="rounded-full">
                Export CSV
              </Button>
            </a>
            <Button variant="primary" size="sm" leftIcon="invoice" onClick={() => window.print()} className="rounded-full">
              Print / PDF
            </Button>
          </div>
        </header>

        {/* Budget Progress Bar */}
        <section className="mt-6 rounded-2xl border border-line bg-surface-1 p-5">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-muted">Budget Pacing &amp; Hard Cap</p>
              <p className="mt-1 text-xl font-black tabular-nums text-fg">
                {fmtUsdOrLkr(summary.spentUsd, true)}{' '}
                <span className="text-sm font-semibold text-muted">
                  spent of {fmtUsdOrLkr(summary.budgetUsd)} ({summary.budgetUtilPct.toFixed(2)}%)
                </span>
              </p>
            </div>
            <p className="text-xs font-semibold tabular-nums text-emerald-500">
              Remaining: {fmtUsdOrLkr(summary.remainingUsd, true)}
            </p>
          </div>
          <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-surface-3">
            <div
              className="h-full rounded-full bg-gradient-to-r from-primary via-rose-400 to-emerald-400 transition-[width] duration-500"
              style={{ width: `${Math.max(summary.spentUsd > 0 ? 1.5 : 0, summary.budgetUtilPct)}%` }}
            />
          </div>
          <p className="mt-2 text-[11px] text-muted">
            FX reference: 1 USD = LKR {fx.toFixed(0)} · Hard server lock ensures spend can never exceed authorized budget.
          </p>
        </section>

        {/* 6 Executive KPI Cards */}
        <section className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[
            {
              label: 'Verified Impressions',
              value: summary.impressions.toLocaleString(),
              sub: `Realized eCPM: ${fmtUsdOrLkr(summary.ecpmUsd, true)}`,
              accent: 'text-primary',
              icon: 'eye' as const,
            },
            {
              label: 'Verified Clicks',
              value: summary.clicks.toLocaleString(),
              sub: `CTR: ${summary.ctrPct.toFixed(2)}% · eCPC: ${summary.clicks ? fmtUsdOrLkr(summary.effectiveCpcUsd, true) : '—'}`,
              accent: 'text-sky-400',
              icon: 'link' as const,
            },
            {
              label: 'Completed Views',
              value: summary.completions.toLocaleString(),
              sub: `VTR: ${summary.vtrPct.toFixed(1)}% · Skip: ${summary.skipRatePct.toFixed(1)}%`,
              accent: 'text-emerald-400',
              icon: 'play' as const,
            },
            {
              label: 'Avg Attention / Watch',
              value: `${summary.avgWatchTimeSec.toFixed(1)}s`,
              sub: `${summary.skips.toLocaleString()} skips recorded`,
              accent: 'text-amber-400',
              icon: 'clock' as const,
            },
            {
              label: 'Aided Brand Recall',
              value: recall.recallRatePct !== null ? `${recall.recallRatePct.toFixed(1)}%` : '—',
              sub:
                recall.totalResponses > 0
                  ? `${recall.recalledCount}/${recall.totalResponses} recalled${
                      recall.confidenceInterval95
                        ? ` · 95% CI ${recall.confidenceInterval95.lowPct}–${recall.confidenceInterval95.highPct}%`
                        : ''
                    }`
                  : recall.enabled
                    ? 'Survey active · awaiting responses'
                    : 'Disabled for this campaign',
              accent: 'text-violet-400',
              icon: 'sparkles' as const,
            },
            {
              label: 'Creator Ecosystem Share',
              value: fmtUsdOrLkr(summary.creatorUsd, true),
              sub: `${summary.creatorPercent}% creator · ${100 - summary.creatorPercent}% platform (${fmtUsdOrLkr(summary.platformUsd, true)})`,
              accent: 'text-emerald-400',
              icon: 'coins' as const,
            },
          ].map((kpi) => (
            <div key={kpi.label} className="rounded-2xl border border-line bg-surface-1 p-5">
              <div className="flex items-center justify-between text-xs text-muted">
                <span className="font-semibold">{kpi.label}</span>
                <Icon name={kpi.icon} size={15} className={kpi.accent} />
              </div>
              <p className="mt-2 text-2xl font-black tabular-nums text-fg sm:text-3xl">{kpi.value}</p>
              <p className="mt-1 text-xs text-muted">{kpi.sub}</p>
            </div>
          ))}
        </section>

        {/* Daily Trend Chart */}
        <section className="mt-6">
          <AdsDailyChart
            data={daily}
            fxRate={fx}
            currency={currency}
            title="30-Day Delivery & Spend Curve"
            subtitle="Hover any bar to inspect exact impressions, completions, clicks, and billed spend"
          />
        </section>

        {/* Funnel & Brand Recall Row */}
        <section className="mt-6 grid gap-6 lg:grid-cols-2">
          {/* Quartile Funnel */}
          <div className="rounded-2xl border border-line bg-surface-1 p-5">
            <h2 className="text-sm font-bold text-fg">Attention &amp; Video Quartile Funnel</h2>
            <p className="mt-0.5 text-xs text-muted">
              Verified drop-off milestones from initial ad render through completion and click
            </p>
            <div className="mt-4 space-y-3">
              {funnel.map((step, i) => (
                <div key={step.stage}>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="font-semibold text-fg">{step.stage}</span>
                    <span className="tabular-nums text-muted">
                      <strong className="text-fg">{step.count.toLocaleString()}</strong> ({step.pct.toFixed(1)}%)
                    </span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-surface-3">
                    <div
                      className="h-full rounded-full transition-[width] duration-500"
                      style={{
                        width: `${Math.min(100, step.pct)}%`,
                        backgroundColor:
                          i === 0 ? '#f43f5e' : i === 4 ? '#10b981' : i === 5 ? '#38bdf8' : '#fbbf24',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Blind Aided Brand Recall */}
          <div className="rounded-2xl border border-line bg-surface-1 p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-fg">Brand Recall Lift Study</h2>
                <p className="mt-0.5 text-xs text-muted">{recall.statusLabel}</p>
              </div>
              <span className="rounded-full bg-violet-500/15 px-2.5 py-1 text-[10px] font-bold text-violet-400">
                Blind 3-Option Survey
              </span>
            </div>

            {rTotal === 0 ? (
              <div className="mt-4 flex h-40 flex-col items-center justify-center rounded-xl border border-dashed border-line bg-surface-2/40 px-5 text-center text-xs text-muted">
                <Icon name="sparkles" size={20} className="mb-2 text-violet-400" />
                <p className="font-semibold text-fg">Awaiting verified post-ad responses</p>
                <p className="mt-1">
                  After a viewer completes or skips a video ad, XHARE displays a 1-tap recall check shuffling{' '}
                  <strong>{campaign.advertiser}</strong> alongside 2 neutral distractors.
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <div className="flex items-baseline gap-3">
                  <p className="text-4xl font-black tabular-nums text-violet-400">
                    {recall.recallRatePct?.toFixed(1)}%
                  </p>
                  <p className="text-xs text-muted">
                    correctly recalled <strong>{campaign.advertiser}</strong> ({recall.recalledCount} of {rTotal} verified viewers)
                  </p>
                </div>

                {/* Stacked bar */}
                <div className="flex h-4 w-full overflow-hidden rounded-full bg-surface-3">
                  <div className="bg-emerald-500" style={{ width: `${rRecPct}%` }} title={`Recalled: ${rRecPct.toFixed(1)}%`} />
                  <div className="bg-amber-400" style={{ width: `${rOtherPct}%` }} title={`Distractor: ${rOtherPct.toFixed(1)}%`} />
                  <div className="bg-zinc-500" style={{ width: `${rUnsurePct}%` }} title={`Not sure: ${rUnsurePct.toFixed(1)}%`} />
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded-xl border border-line bg-surface-2/50 p-3">
                    <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />{' '}
                    <span className="text-muted">Recalled</span>
                    <p className="mt-1 font-extrabold tabular-nums text-fg">
                      {recall.recalledCount} ({rRecPct.toFixed(1)}%)
                    </p>
                  </div>
                  <div className="rounded-xl border border-line bg-surface-2/50 p-3">
                    <span className="inline-block h-2 w-2 rounded-full bg-amber-400" />{' '}
                    <span className="text-muted">Other brand</span>
                    <p className="mt-1 font-extrabold tabular-nums text-fg">
                      {recall.otherCount} ({rOtherPct.toFixed(1)}%)
                    </p>
                  </div>
                  <div className="rounded-xl border border-line bg-surface-2/50 p-3">
                    <span className="inline-block h-2 w-2 rounded-full bg-zinc-500" />{' '}
                    <span className="text-muted">Not sure</span>
                    <p className="mt-1 font-extrabold tabular-nums text-fg">
                      {recall.unsureCount} ({rUnsurePct.toFixed(1)}%)
                    </p>
                  </div>
                </div>

                {recall.confidenceInterval95 && (
                  <p className="text-[11px] text-muted">
                    95% Wilson confidence interval:{' '}
                    <strong className="text-fg">
                      {recall.confidenceInterval95.lowPct}% – {recall.confidenceInterval95.highPct}%
                    </strong>{' '}
                    (random-guess baseline = 33.3%).
                  </p>
                )}
              </div>
            )}
            <p className="mt-4 text-[11px] leading-relaxed text-muted">{recall.methodology}</p>
          </div>
        </section>

        {/* Geo Map + Country/Device Split */}
        <section className="mt-6 grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
          <SriLankaDottedMap
            variant="traffic"
            cities={districts.map((d) => ({ name: d.district, count: d.impressions }))}
            countries={geo.map((g) => ({ name: `${g.country} (${g.code})`, count: g.impressions }))}
            title="Delivered Sri Lanka District Distribution"
            subtitle="Actual server-verified impressions resolved by edge geo & session telemetry"
            metricLabel="impressions"
          />
          <div className="space-y-4">
            <div className="rounded-2xl border border-line bg-surface-1 p-5">
              <h3 className="text-sm font-bold text-fg">Country Breakdown</h3>
              <div className="mt-3 space-y-2.5">
                {geo.length === 0 ? (
                  <p className="text-xs text-muted">No impressions delivered yet.</p>
                ) : (
                  geo.map((g) => (
                    <div key={g.code}>
                      <div className="mb-1 flex justify-between text-xs">
                        <span className="font-medium text-fg">
                          {g.country} <span className="text-muted">({g.code})</span>
                        </span>
                        <span className="tabular-nums text-muted">
                          <strong className="text-fg">{g.impressions.toLocaleString()}</strong> ({g.sharePct.toFixed(1)}%)
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-surface-3">
                        <div className="h-full rounded-full bg-primary" style={{ width: `${g.sharePct}%` }} />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-line bg-surface-1 p-5">
              <h3 className="text-sm font-bold text-fg">Device Breakdown</h3>
              <div className="mt-3 space-y-2.5">
                {devices.length === 0 ? (
                  <p className="text-xs text-muted">No impressions delivered yet.</p>
                ) : (
                  devices.map((d) => (
                    <div key={d.device}>
                      <div className="mb-1 flex justify-between text-xs">
                        <span className="font-medium text-fg">{d.device}</span>
                        <span className="tabular-nums text-muted">
                          <strong className="text-fg">{d.impressions.toLocaleString()}</strong> ({d.sharePct.toFixed(1)}%)
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-surface-3">
                        <div className="h-full rounded-full bg-sky-400" style={{ width: `${d.sharePct}%` }} />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Source Attribution Table */}
        <section className="mt-6 overflow-hidden rounded-2xl border border-line bg-surface-1">
          <div className="border-b border-line px-5 py-4">
            <h2 className="text-sm font-bold text-fg">Delivery Source Attribution</h2>
            <p className="mt-0.5 text-xs text-muted">
              Transparent split between first-party XHARE ad delivery and reconciled external ad-network reports
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-line bg-surface-2/60 text-[11px] uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-5 py-3">Source / Provider</th>
                  <th className="px-5 py-3 text-right">Impressions</th>
                  <th className="px-5 py-3 text-right">Clicks</th>
                  <th className="px-5 py-3 text-right">Billed Spend</th>
                  <th className="px-5 py-3 text-right">Creator Share</th>
                  <th className="px-5 py-3 text-right">Platform Net</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {providers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-6 text-center text-muted">
                      No delivery rows recorded for this campaign yet.
                    </td>
                  </tr>
                ) : (
                  providers.map((p) => (
                    <tr key={p.provider}>
                      <td className="px-5 py-3 font-bold text-fg">{p.label}</td>
                      <td className="px-5 py-3 text-right tabular-nums">{p.impressions.toLocaleString()}</td>
                      <td className="px-5 py-3 text-right tabular-nums">{p.clicks.toLocaleString()}</td>
                      <td className="px-5 py-3 text-right font-bold tabular-nums text-fg">
                        {fmtUsdOrLkr(p.revenueUsd, true)}
                      </td>
                      <td className="px-5 py-3 text-right tabular-nums text-emerald-500">
                        {fmtUsdOrLkr(p.creatorUsd, true)}
                      </td>
                      <td className="px-5 py-3 text-right tabular-nums text-sky-400">
                        {fmtUsdOrLkr(p.platformUsd, true)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Audit & Verification Footer */}
        <footer className="mt-6 rounded-2xl border border-line bg-surface-1 p-5 text-[11px] leading-relaxed text-muted">
          <p className="flex items-center gap-1.5 font-bold text-fg">
            <Icon name="shield" size={14} className="text-emerald-500" />
            Measurement Verification &amp; Audit Guarantee
          </p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <p>• <strong>Ledger:</strong> {verification.ledger}</p>
            <p>• <strong>Deduplication:</strong> {verification.dedup}</p>
            <p>• <strong>Caps:</strong> {verification.frequencyCapPerHour}/viewer/hr · {verification.ipCapPerHour}/network/hr</p>
            <p>• <strong>Viewability:</strong> {verification.bannerViewability}</p>
            <p>• <strong>Campaign ID:</strong> <span className="font-mono text-fg">{campaign.id}</span></p>
            <p>• <strong>Timezone:</strong> {report.timezone} (UTC+05:30)</p>
          </div>
        </footer>
      </div>
    </div>
  );
}

export default function VendorCampaignReportPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-bg">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-line border-t-primary" />
        </div>
      }
    >
      <VendorCampaignReportInner />
    </Suspense>
  );
}
