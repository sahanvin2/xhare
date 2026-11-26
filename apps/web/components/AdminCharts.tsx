'use client';

import { useState } from 'react';
import { cn } from '@/lib/utils';

export interface DailyPoint {
  date: string;
  views: number;
  uploads: number;
  signups: number;
  reports: number;
  revenueCoins: number;
}

export function AreaTrendChart({
  data,
  dataKey,
  label,
  color = '#fe2c55',
}: {
  data: DailyPoint[];
  dataKey: keyof Pick<DailyPoint, 'views' | 'uploads' | 'signups' | 'reports' | 'revenueCoins'>;
  label: string;
  color?: string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const w = 560;
  const h = 180;
  const padX = 20;
  const padY = 20;
  const values = data.map((d) => Number(d[dataKey]) || 0);
  const maxVal = Math.max(1, ...values);

  const coords = values.map((v, i) => {
    const x = padX + (i / Math.max(1, values.length - 1)) * (w - padX * 2);
    const y = h - padY - (v / maxVal) * (h - padY * 2);
    return { x, y, v, date: data[i]?.date ?? '' };
  });

  const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x} ${c.y}`).join(' ');
  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1]!.x} ${h - padY} L ${coords[0]!.x} ${h - padY} Z`
      : '';

  const hovered = hoverIdx !== null ? coords[hoverIdx] : null;
  const gradId = `grad-${dataKey}-${color.replace('#', '')}`;

  return (
    <div className="rounded-xl border border-line bg-surface-1 p-4">
      <div className="mb-2 flex items-center justify-between">
        <div>
          <p className="text-sm font-semibold text-fg">{label}</p>
          <p className="text-xs text-muted">14-day live database window</p>
        </div>
        {hovered ? (
          <div className="rounded-lg border border-line bg-surface-2 px-2.5 py-1 text-right">
            <p className="text-[11px] text-muted">{hovered.date}</p>
            <p className="text-sm font-bold text-fg">{hovered.v.toLocaleString()}</p>
          </div>
        ) : (
          <div className="text-right">
            <p className="text-[11px] text-muted">14d Total</p>
            <p className="text-sm font-bold text-fg">
              {values.reduce((a, b) => a + b, 0).toLocaleString()}
            </p>
          </div>
        )}
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-44 w-full overflow-visible">
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.35" />
            <stop offset="100%" stopColor={color} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const y = h - padY - t * (h - padY * 2);
          return <line key={t} x1={padX} y1={y} x2={w - padX} y2={y} stroke="currentColor" strokeOpacity="0.08" />;
        })}
        {areaPath && <path d={areaPath} fill={`url(#${gradId})`} />}
        {linePath && <path d={linePath} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" />}
        {coords.map((c, idx) => (
          <g key={c.date}>
            <circle
              cx={c.x}
              cy={c.y}
              r={hoverIdx === idx ? 5 : 2.8}
              fill={color}
              className="transition-all"
            />
            <rect
              x={c.x - 14}
              y={0}
              width={28}
              height={h}
              fill="transparent"
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
            />
          </g>
        ))}
      </svg>
      <div className="mt-1 flex justify-between text-[10px] text-muted">
        <span>{data[0]?.date.slice(5)}</span>
        <span>{data[Math.floor(data.length / 2)]?.date.slice(5)}</span>
        <span>{data[data.length - 1]?.date.slice(5)}</span>
      </div>
    </div>
  );
}

export function DualBarChart({ data }: { data: DailyPoint[] }) {
  const maxVal = Math.max(1, ...data.map((d) => Math.max(d.uploads, d.signups, d.reports)));

  return (
    <div className="rounded-xl border border-line bg-surface-1 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-fg">Uploads, Signups &amp; Safety Reports</p>
          <p className="text-xs text-muted">Daily activity over the last 14 days</p>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-muted">
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#25f4ee]" /> Uploads
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#fe2c55]" /> Signups
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-amber-400" /> Reports
          </span>
        </div>
      </div>
      <div className="flex h-40 items-end gap-1.5 pt-4">
        {data.map((d) => (
          <div key={d.date} className="group flex flex-1 flex-col items-center gap-1">
            <div className="flex h-32 w-full items-end justify-center gap-0.5">
              <div
                title={`${d.date}: ${d.uploads} uploads`}
                className="w-2 rounded-t bg-[#25f4ee] transition-all group-hover:brightness-110"
                style={{ height: `${Math.max(4, (d.uploads / maxVal) * 100)}%` }}
              />
              <div
                title={`${d.date}: ${d.signups} signups`}
                className="w-2 rounded-t bg-[#fe2c55] transition-all group-hover:brightness-110"
                style={{ height: `${Math.max(4, (d.signups / maxVal) * 100)}%` }}
              />
              <div
                title={`${d.date}: ${d.reports} reports`}
                className="w-2 rounded-t bg-amber-400 transition-all group-hover:brightness-110"
                style={{ height: `${Math.max(4, (d.reports / maxVal) * 100)}%` }}
              />
            </div>
            <span className="text-[9px] text-muted">{d.date.slice(8)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DonutSplitChart({
  title,
  segments,
}: {
  title: string;
  segments: { label: string; value: number; color: string }[];
}) {
  const total = segments.reduce((acc, s) => acc + s.value, 0);
  const safeTotal = total > 0 ? total : 1;
  let offset = 0;
  const r = 42;
  const circ = 2 * Math.PI * r;

  return (
    <div className="rounded-xl border border-line bg-surface-1 p-4">
      <p className="text-sm font-semibold text-fg">{title}</p>
      <div className="mt-4 flex items-center gap-5">
        <div className="relative h-28 w-28 shrink-0">
          <svg viewBox="0 0 110 110" className="h-full w-full -rotate-90">
            <circle cx="55" cy="55" r={r} fill="none" stroke="currentColor" strokeOpacity="0.1" strokeWidth="14" />
            {segments.map((seg) => {
              const frac = total > 0 ? seg.value / safeTotal : 1 / segments.length;
              const len = frac * circ;
              const dashOffset = -offset * circ;
              offset += frac;
              return (
                <circle
                  key={seg.label}
                  cx="55"
                  cy="55"
                  r={r}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="14"
                  strokeDasharray={`${len} ${circ}`}
                  strokeDashoffset={dashOffset}
                />
              );
            })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-base font-bold text-fg">{total.toLocaleString()}</span>
            <span className="text-[10px] text-muted">Total</span>
          </div>
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          {segments.map((seg) => {
            const pct = total > 0 ? Math.round((seg.value / total) * 100) : 0;
            return (
              <div key={seg.label} className="flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-2 truncate text-muted">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: seg.color }} />
                  <span className="truncate text-fg">{seg.label}</span>
                </span>
                <span className="shrink-0 font-semibold text-fg">
                  {seg.value.toLocaleString()} ({pct}%)
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function HorizontalDistributionBars({
  title,
  items,
  barClass = 'bg-accent',
}: {
  title: string;
  items: { label: string; value: number; subtitle?: string }[];
  barClass?: string;
}) {
  const maxVal = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="rounded-xl border border-line bg-surface-1 p-4">
      <p className="mb-3 text-sm font-semibold text-fg">{title}</p>
      {items.length === 0 ? (
        <p className="text-xs text-muted">No recorded telemetry yet.</p>
      ) : (
        <div className="space-y-2.5">
          {items.map((item) => (
            <div key={item.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="truncate font-medium text-fg">{item.label}</span>
                <span className="ml-2 shrink-0 font-semibold text-fg">
                  {item.value.toLocaleString()}
                  {item.subtitle ? <span className="ml-1 font-normal text-muted">{item.subtitle}</span> : null}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-surface-2">
                <div
                  className={cn('h-full rounded-full transition-all', barClass)}
                  style={{ width: `${Math.max(4, (item.value / maxVal) * 100)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
