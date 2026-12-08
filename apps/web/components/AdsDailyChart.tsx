'use client';

import { useState } from 'react';

export interface DailyAdPoint {
  day: string;
  impressions: number;
  clicks: number;
  completions: number;
  skips?: number;
  revenueUsd: number;
}

interface AdsDailyChartProps {
  data: DailyAdPoint[];
  fxRate?: number;
  currency?: 'USD' | 'LKR';
  title?: string;
  subtitle?: string;
}

export function AdsDailyChart({
  data,
  fxRate = 300,
  currency = 'USD',
  title = 'Daily Delivery & Spend Trend',
  subtitle = 'Sri Lanka time (Asia/Colombo) · Verified first-party & reconciled reports',
}: AdsDailyChartProps) {
  const [metric, setMetric] = useState<'impressions' | 'clicks' | 'revenue'>('impressions');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const valueOf = (d: DailyAdPoint) =>
    metric === 'impressions'
      ? d.impressions
      : metric === 'clicks'
        ? d.clicks
        : currency === 'LKR'
          ? d.revenueUsd * fxRate
          : d.revenueUsd;

  const formatVal = (v: number) => {
    if (metric === 'revenue') {
      return currency === 'LKR'
        ? `LKR ${v.toLocaleString('en-LK', { maximumFractionDigits: 0 })}`
        : `$${v.toFixed(v < 1 && v > 0 ? 4 : 2)}`;
    }
    return Math.round(v).toLocaleString();
  };

  const max = Math.max(...data.map(valueOf), 1);
  const barColor =
    metric === 'impressions' ? '#f43f5e' : metric === 'clicks' ? '#38bdf8' : '#10b981';

  const activePoint = hoverIdx !== null ? data[hoverIdx] : data[data.length - 1];

  return (
    <div className="rounded-2xl border border-line bg-surface-1 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-fg">{title}</h3>
          <p className="mt-0.5 text-xs text-muted">{subtitle}</p>
        </div>
        <div className="inline-flex rounded-full border border-line bg-surface-2 p-0.5 text-[11px] font-semibold">
          {(
            [
              { id: 'impressions', label: 'Impressions' },
              { id: 'clicks', label: 'Clicks' },
              { id: 'revenue', label: `Spend (${currency})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMetric(tab.id)}
              className={`rounded-full px-3 py-1 transition ${
                metric === tab.id ? 'bg-fg text-bg shadow-sm' : 'text-muted hover:text-fg'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {data.length === 0 ? (
        <div className="mt-5 flex h-44 items-center justify-center rounded-xl border border-dashed border-line bg-surface-2/40 px-4 text-center text-xs text-muted">
          No recorded delivery days yet. Launch an ACTIVE campaign or import a verified provider report to populate this live chart.
        </div>
      ) : (
        <div className="mt-4">
          {activePoint && (
            <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl bg-surface-2/70 px-3 py-2 text-xs">
              <span className="font-bold text-fg">{activePoint.day}</span>
              <span className="text-muted">
                Imp: <strong className="tabular-nums text-fg">{activePoint.impressions.toLocaleString()}</strong>
              </span>
              <span className="text-muted">
                Clicks: <strong className="tabular-nums text-fg">{activePoint.clicks.toLocaleString()}</strong>
              </span>
              <span className="text-muted">
                Complete: <strong className="tabular-nums text-fg">{activePoint.completions.toLocaleString()}</strong>
              </span>
              <span className="text-muted">
                Spend:{' '}
                <strong className="tabular-nums text-emerald-500">
                  {currency === 'LKR'
                    ? `LKR ${(activePoint.revenueUsd * fxRate).toLocaleString('en-LK', { maximumFractionDigits: 2 })}`
                    : `$${activePoint.revenueUsd.toFixed(activePoint.revenueUsd < 1 && activePoint.revenueUsd > 0 ? 4 : 2)}`}
                </strong>
              </span>
            </div>
          )}

          <div className="w-full overflow-x-auto">
            <svg
              viewBox="0 0 640 190"
              className="h-48 w-full min-w-[360px]"
              role="img"
              aria-label={`${title} (${metric})`}
            >
              {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                const y = 160 - t * 138;
                return (
                  <g key={t}>
                    <line x1="48" x2="628" y1={y} y2={y} stroke="currentColor" strokeOpacity="0.08" strokeWidth="1" />
                    {(t === 0 || t === 0.5 || t === 1) && (
                      <text x="42" y={y + 3} textAnchor="end" fontSize="9" fill="currentColor" opacity="0.5">
                        {formatVal(max * t)}
                      </text>
                    )}
                  </g>
                );
              })}

              {data.map((d, idx) => {
                const slotW = (628 - 54) / Math.max(data.length, 1);
                const barW = Math.max(6, Math.min(34, slotW * 0.66));
                const x = 54 + idx * slotW + (slotW - barW) / 2;
                const val = valueOf(d);
                const barH = val > 0 ? Math.max(3, (val / max) * 138) : 0;
                const y = 160 - barH;
                const isHover = hoverIdx === idx;
                const showLabel = data.length <= 10 || idx === 0 || idx === data.length - 1 || idx % Math.ceil(data.length / 7) === 0;
                return (
                  <g
                    key={d.day}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoverIdx(idx)}
                    onMouseLeave={() => setHoverIdx(null)}
                  >
                    <rect x={54 + idx * slotW} y="16" width={slotW} height="150" fill="transparent" />
                    <rect
                      x={x}
                      y={y}
                      width={barW}
                      height={barH}
                      rx={Math.min(4, barW / 2)}
                      fill={barColor}
                      opacity={hoverIdx === null || isHover ? 0.95 : 0.42}
                    />
                    {showLabel && (
                      <text
                        x={x + barW / 2}
                        y="176"
                        textAnchor="middle"
                        fontSize="9"
                        fill="currentColor"
                        opacity="0.6"
                      >
                        {d.day.slice(5)}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      )}
    </div>
  );
}
