'use client';

import { useEffect, useState } from 'react';
import { Button, Icon } from '@xhare/ui';
import { adminFetch } from '@/lib/admin-api';
import { SriLankaDottedMap } from '@/components/SriLankaDottedMap';

interface MediaKitResponse {
  generatedAt: string;
  source: string;
  timezone: string;
  usdToLkrRate: number;
  revenueSharePercent: number;
  inventory: {
    publishedVideos: number;
    longFormVideos: number;
    shortFormVideos: number;
    sinhalaDubbedOrSubtitledVideos: number;
    totalVideoViews: number;
    totalVideoPlays: number;
    totalVideoLikes: number;
    activeArticles: number;
    registeredUsers: number;
    sessions30d: number;
    uniqueNetworks30d: number;
    signedInActive30d: number;
    avgSessionDurationSec: number;
    sriLankaSessions30d: number;
    sriLankaSharePct: number;
  };
  topCountries: Array<{ country: string; sessions: number; sharePct: number }>;
  topDistricts: Array<{ district: string; sessions: number; sharePct: number }>;
  deviceSplit: Array<{ device: string; sessions: number; sharePct: number }>;
  rateCard: Array<{
    format: string;
    label: string;
    placement: string;
    suggestedModel: 'CPM' | 'CPC' | 'CPV';
    benchmarkUsd: number;
    benchmarkLkr: number;
    unit: string;
  }>;
  safeguards: string[];
}

export function AdsMediaKitTab({
  token,
  currency,
  onCreateFromRateCard,
}: {
  token: string | null;
  currency: 'USD' | 'LKR';
  onCreateFromRateCard?: (preset: { format: string; model: 'CPM' | 'CPC' | 'CPV'; bidUsd: number; budgetUsd: number }) => void;
}) {
  const [kit, setKit] = useState<MediaKitResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Interactive Vendor ROI / Budget Planning Calculator
  const [calcBudgetUsd, setCalcBudgetUsd] = useState(250);
  const [calcModel, setCalcModel] = useState<'CPM' | 'CPC' | 'CPV'>('CPM');
  const [calcBidUsd, setCalcBidUsd] = useState(2.5);
  const [calcFormat, setCalcFormat] = useState('VAST_PREROLL');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    void adminFetch<MediaKitResponse>('/admin/ads/media-kit', token)
      .then((res) => {
        if (active) setKit(res);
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
  }, [token]);

  if (loading) {
    return (
      <div className="rounded-2xl border border-line bg-surface-1 p-10 text-center text-sm text-muted">
        Loading live PostgreSQL inventory &amp; investor media kit…
      </div>
    );
  }
  if (error || !kit) {
    return (
      <div className="rounded-2xl border border-danger/40 bg-danger/10 p-6 text-sm text-danger">
        Could not load Media Kit: {error || 'Unknown error'}
      </div>
    );
  }

  const fx = kit.usdToLkrRate || 300;
  const inv = kit.inventory;
  const maxUnits =
    calcBidUsd > 0
      ? calcModel === 'CPM'
        ? Math.floor((calcBudgetUsd / calcBidUsd) * 1000)
        : Math.floor(calcBudgetUsd / calcBidUsd)
      : 0;
  const creatorShareUsd = (calcBudgetUsd * kit.revenueSharePercent) / 100;
  const platformShareUsd = calcBudgetUsd - creatorShareUsd;
  const fmtMoney = (usdVal: number, decimals = 2) =>
    currency === 'LKR'
      ? `LKR ${(usdVal * fx).toLocaleString('en-LK', { maximumFractionDigits: decimals === 2 ? 0 : 2 })}`
      : `$${usdVal.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <div className="relative overflow-hidden rounded-3xl border border-line bg-gradient-to-br from-surface-1 via-surface-1 to-primary/10 p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-bold text-emerald-500">
              <Icon name="verified" size={12} />
              Live Verified Platform Inventory · Zero Fabricated Estimates
            </div>
            <h2 className="text-2xl font-black tracking-tight text-fg sm:text-3xl">
              XHARE Advertiser &amp; Investor Media Kit
            </h2>
            <p className="text-sm leading-relaxed text-muted">
              Sri Lanka&apos;s creator-first HD video, Sinhala AI-dubbed cinema, and editorial discovery platform.
              Every inventory count below is queried live from PostgreSQL with real-time first-party attribution and atomic microdollar billing.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <Button
              variant="secondary"
              size="sm"
              leftIcon="download"
              onClick={() => window.print()}
              className="rounded-full"
            >
              Print / Save PDF
            </Button>
          </div>
        </div>

        {/* Live Inventory Grid */}
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              label: 'Published HD Videos',
              value: inv.publishedVideos.toLocaleString(),
              sub: `${inv.longFormVideos.toLocaleString()} long-form (60s+) · ${inv.shortFormVideos.toLocaleString()} shorts`,
              icon: 'video' as const,
            },
            {
              label: 'Sinhala AI Dubbed / Subtitled',
              value: inv.sinhalaDubbedOrSubtitledVideos.toLocaleString(),
              sub: 'High-retention localized cinema & docs',
              icon: 'sparkles' as const,
            },
            {
              label: '30-Day Observed Sessions',
              value: inv.sessions30d.toLocaleString(),
              sub: `${inv.uniqueNetworks30d.toLocaleString()} unique networks · ${inv.sriLankaSharePct.toFixed(1)}% LK`,
              icon: 'analytics' as const,
            },
            {
              label: 'Articles & Active Community',
              value: inv.activeArticles.toLocaleString(),
              sub: `${inv.registeredUsers.toLocaleString()} verified accounts · ${inv.avgSessionDurationSec}s avg stay`,
              icon: 'profile' as const,
            },
          ].map((stat) => (
            <div key={stat.label} className="rounded-2xl border border-line/80 bg-surface-1/90 p-4 backdrop-blur-sm">
              <div className="flex items-center justify-between text-xs text-muted">
                <span className="font-semibold">{stat.label}</span>
                <Icon name={stat.icon} size={14} className="text-primary" />
              </div>
              <p className="mt-2 text-2xl font-black tabular-nums text-fg">{stat.value}</p>
              <p className="mt-1 text-[11px] text-muted">{stat.sub}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Interactive Budget & Reach Planning Calculator + Sri Lanka Map */}
      <div className="grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
        <div className="rounded-2xl border border-line bg-surface-1 p-5 sm:p-6">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-extrabold text-fg">Interactive Campaign Cost Calculator</h3>
              <p className="mt-0.5 text-xs text-muted">
                Exact mathematical ceiling enforced by XHARE&apos;s PostgreSQL microdollar ledger (1 USD = LKR {fx.toFixed(0)}).
              </p>
            </div>
            <span className="rounded-full bg-primary/10 px-2.5 py-1 text-[10px] font-bold text-primary">
              Hard Budget Cap
            </span>
          </div>

          <div className="mt-5 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1 text-xs">
                <span className="font-bold text-muted">Ad Format</span>
                <select
                  value={calcFormat}
                  onChange={(e) => {
                    const fmt = e.target.value;
                    setCalcFormat(fmt);
                    const rc = kit.rateCard.find((r) => r.format === fmt);
                    if (rc) {
                      setCalcModel(rc.suggestedModel);
                      setCalcBidUsd(rc.benchmarkUsd);
                    }
                  }}
                  className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm font-semibold text-fg"
                >
                  {kit.rateCard.map((r) => (
                    <option key={r.format} value={r.format}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-bold text-muted">Billing Model</span>
                <div className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-surface-2 p-1">
                  {(['CPM', 'CPC', 'CPV'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        setCalcModel(m);
                        setCalcBidUsd(m === 'CPM' ? 2.5 : m === 'CPC' ? 0.04 : 0.012);
                      }}
                      className={`rounded-lg py-1.5 text-xs font-bold transition ${
                        calcModel === m ? 'bg-primary text-white shadow-sm' : 'text-muted hover:text-fg'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </label>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-muted">Sponsor Budget (USD)</span>
                <span className="font-extrabold tabular-nums text-fg">
                  ${calcBudgetUsd.toLocaleString()} · LKR {(calcBudgetUsd * fx).toLocaleString('en-LK', { maximumFractionDigits: 0 })}
                </span>
              </div>
              <input
                type="range"
                min={10}
                max={5000}
                step={10}
                value={calcBudgetUsd}
                onChange={(e) => setCalcBudgetUsd(Number(e.target.value))}
                className="w-full accent-primary"
              />
              <div className="flex flex-wrap gap-1.5">
                {[25, 100, 250, 500, 1000, 2500].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setCalcBudgetUsd(amt)}
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition ${
                      calcBudgetUsd === amt ? 'border-primary bg-primary/15 text-primary' : 'border-line text-muted hover:text-fg'
                    }`}
                  >
                    ${amt}
                  </button>
                ))}
              </div>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="font-bold text-muted">
                Unit Bid ({calcModel === 'CPM' ? 'USD per 1,000 impressions' : calcModel === 'CPC' ? 'USD per verified click' : 'USD per completed view'})
              </span>
              <input
                type="number"
                step={calcModel === 'CPM' ? '0.10' : '0.002'}
                min={calcModel === 'CPM' ? '0.05' : '0.001'}
                max={100}
                value={calcBidUsd}
                onChange={(e) => setCalcBidUsd(Math.max(0.001, Number(e.target.value) || 0.001))}
                className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm font-bold tabular-nums text-fg"
              />
            </label>

            {/* Exact Calculator Outputs */}
            <div className="grid gap-3 rounded-2xl border border-line bg-surface-2/70 p-4 sm:grid-cols-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wide text-muted">
                  Exact Billed {calcModel === 'CPM' ? 'Impressions' : calcModel === 'CPC' ? 'Clicks' : 'Completed Views'}
                </p>
                <p className="mt-1 text-xl font-black tabular-nums text-fg">{maxUnits.toLocaleString()}</p>
                <p className="text-[10px] text-muted">at 100% budget delivery</p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wide text-muted">
                  Creator Payout ({kit.revenueSharePercent}%)
                </p>
                <p className="mt-1 text-xl font-black tabular-nums text-emerald-500">{fmtMoney(creatorShareUsd)}</p>
                <p className="text-[10px] text-muted">Auto-settled to wallets</p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wide text-muted">
                  Platform Net ({100 - kit.revenueSharePercent}%)
                </p>
                <p className="mt-1 text-xl font-black tabular-nums text-sky-400">{fmtMoney(platformShareUsd)}</p>
                <p className="text-[10px] text-muted">XHARE revenue share</p>
              </div>
            </div>

            {onCreateFromRateCard && (
              <Button
                variant="primary"
                className="w-full rounded-full"
                leftIcon="plus"
                onClick={() =>
                  onCreateFromRateCard({
                    format: calcFormat,
                    model: calcModel,
                    bidUsd: calcBidUsd,
                    budgetUsd: calcBudgetUsd,
                  })
                }
              >
                Create Campaign With These Numbers (${calcBudgetUsd} · {calcModel})
              </Button>
            )}
            <p className="text-[11px] leading-relaxed text-muted">
              Note: Planning calculator shows the exact unit count purchasable by this budget (`budget ÷ bid`). Actual delivery pace depends on live viewer traffic, targeting breadth, and frequency caps.
            </p>
          </div>
        </div>

        {/* Live Sri Lanka Audience Map */}
        <div className="space-y-4">
          <SriLankaDottedMap
            variant="traffic"
            cities={kit.topDistricts.map((d) => ({ name: d.district, count: d.sessions }))}
            countries={kit.topCountries.map((c) => ({ name: c.country, count: c.sessions }))}
            title="Live 30-Day Sri Lanka Traffic Footprint"
            subtitle="Observed visitor sessions mapped across all 25 Sri Lankan districts"
            metricLabel="sessions"
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-line bg-surface-1 p-4">
              <h4 className="text-xs font-bold text-fg">Device Split (30d)</h4>
              <div className="mt-3 space-y-2">
                {kit.deviceSplit.map((d) => (
                  <div key={d.device}>
                    <div className="mb-1 flex justify-between text-[11px]">
                      <span className="font-medium text-muted">{d.device}</span>
                      <span className="font-bold tabular-nums text-fg">{d.sharePct.toFixed(1)}%</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-surface-3">
                      <div className="h-full rounded-full bg-primary" style={{ width: `${d.sharePct}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="rounded-2xl border border-line bg-surface-1 p-4">
              <h4 className="text-xs font-bold text-fg">Top Markets (30d)</h4>
              <div className="mt-3 space-y-2">
                {kit.topCountries.slice(0, 5).map((c) => (
                  <div key={c.country}>
                    <div className="mb-1 flex justify-between gap-2 text-[11px]">
                      <span className="truncate font-medium text-muted">{c.country}</span>
                      <span className="shrink-0 font-bold tabular-nums text-fg">{c.sharePct.toFixed(1)}%</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-surface-3">
                      <div className="h-full rounded-full bg-sky-400" style={{ width: `${c.sharePct}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Reference Rate Card */}
      <div className="overflow-hidden rounded-2xl border border-line bg-surface-1">
        <div className="border-b border-line px-5 py-4">
          <h3 className="text-sm font-bold text-fg">Ad Format &amp; Reference Rate Card</h3>
          <p className="mt-0.5 text-xs text-muted">
            Suggested starting benchmarks — every advertiser campaign can customize exact CPM, CPC, or CPV bids.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-line bg-surface-2/60 text-[11px] uppercase tracking-wide text-muted">
              <tr>
                <th className="px-5 py-3">Format</th>
                <th className="px-5 py-3">Placement &amp; Measurement</th>
                <th className="px-5 py-3">Model</th>
                <th className="px-5 py-3 text-right">Reference Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {kit.rateCard.map((row) => (
                <tr key={row.format} className="hover:bg-surface-2/40">
                  <td className="px-5 py-3.5 font-bold text-fg">{row.label}</td>
                  <td className="px-5 py-3.5 text-muted">{row.placement}</td>
                  <td className="px-5 py-3.5">
                    <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-[10px] font-extrabold text-fg ring-1 ring-line">
                      {row.suggestedModel}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-right tabular-nums">
                    <span className="font-extrabold text-fg">
                      ${row.benchmarkUsd.toFixed(row.suggestedModel === 'CPM' ? 2 : 3)}
                    </span>
                    <span className="ml-1.5 text-muted">
                      (LKR {row.benchmarkLkr.toLocaleString()}) {row.unit}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Enterprise Safeguards */}
      <div className="rounded-2xl border border-line bg-surface-1 p-5">
        <h3 className="flex items-center gap-2 text-sm font-bold text-fg">
          <Icon name="shield" size={16} className="text-emerald-500" />
          Advertiser Trust, Brand Safety &amp; Anti-Fraud Architecture
        </h3>
        <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {kit.safeguards.map((item) => (
            <div key={item} className="flex items-start gap-2 rounded-xl border border-line/70 bg-surface-2/40 p-3 text-xs text-fg">
              <Icon name="check" size={13} className="mt-0.5 shrink-0 text-emerald-500" />
              <span className="leading-relaxed">{item}</span>
            </div>
          ))}
        </div>
        <p className="mt-3 text-[11px] text-muted">
          Snapshot generated {new Date(kit.generatedAt).toLocaleString('en-LK', { timeZone: 'Asia/Colombo' })} (Asia/Colombo) · Source: {kit.source}
        </p>
      </div>
    </div>
  );
}
