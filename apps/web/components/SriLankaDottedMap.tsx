'use client';

import { useMemo, useState } from 'react';
import { Badge, Icon } from '@xhare/ui';
import { cn, formatCount } from '@/lib/utils';

export interface GeoCityPoint {
  name: string;
  count: number;
}

export interface GeoCountryPoint {
  name: string;
  count: number;
}

interface SriLankaDottedMapProps {
  variant?: 'traffic' | 'selection';
  cities: GeoCityPoint[];
  countries?: GeoCountryPoint[];
  title?: string;
  subtitle?: string;
  metricLabel?: string;
  className?: string;
}

/**
 * Geographically accurate Sri Lanka coastline polygon in [lng, lat] degrees
 * (Jaffna Peninsula -> Trincomalee -> Batticaloa -> Hambantota -> Galle -> Colombo -> Puttalam -> Mannar).
 */
const SL_POLYGON: ReadonlyArray<[number, number]> = [
  [80.02, 9.83],
  [80.24, 9.81],
  [80.28, 9.65],
  [80.42, 9.48],
  [80.66, 9.28],
  [80.84, 9.05],
  [81.10, 8.85],
  [81.24, 8.58],
  [81.42, 8.30],
  [81.57, 7.95],
  [81.74, 7.72],
  [81.86, 7.42],
  [81.88, 7.12],
  [81.83, 6.84],
  [81.68, 6.55],
  [81.46, 6.26],
  [81.14, 6.10],
  [80.78, 5.98],
  [80.52, 5.93],
  [80.22, 6.02],
  [80.02, 6.20],
  [79.96, 6.54],
  [79.88, 6.84],
  [79.84, 7.12],
  [79.82, 7.45],
  [79.79, 7.80],
  [79.74, 8.18],
  [79.83, 8.46],
  [79.90, 8.74],
  [79.89, 8.98],
  [79.96, 9.22],
  [80.04, 9.45],
  [79.92, 9.66],
];

const SL_BOUNDS = {
  minLng: 79.52,
  maxLng: 82.05,
  minLat: 5.82,
  maxLat: 9.95,
};

interface KnownSlCity {
  key: string;
  label: string;
  province: string;
  lat: number;
  lng: number;
  aliases: string[];
}

const KNOWN_SL_CITIES: ReadonlyArray<KnownSlCity> = [
  { key: 'kegalle', label: 'Kegalle', province: 'Sabaragamuwa', lat: 7.2523, lng: 80.3436, aliases: ['kegalle', 'mawanella', 'warakapola', 'rambukkana', 'ruwanwella', 'deraniyagala'] },
  { key: 'ratnapura', label: 'Ratnapura', province: 'Sabaragamuwa', lat: 6.7056, lng: 80.3847, aliases: ['ratnapura', 'embilipitiya', 'balangoda', 'pelmadulla', 'ehaliyagoda'] },
  { key: 'colombo', label: 'Colombo', province: 'Western', lat: 6.9271, lng: 79.8612, aliases: ['colombo', 'dehiwala', 'maharagama', 'kotte', 'moratuwa', 'nugegoda', 'homagama', 'local'] },
  { key: 'gampaha', label: 'Gampaha', province: 'Western', lat: 7.0873, lng: 80.0144, aliases: ['gampaha', 'kelaniya', 'kadawatha', 'ja-ela', 'wattala', 'minuwangoda', 'veyangoda'] },
  { key: 'negombo', label: 'Negombo', province: 'Western', lat: 7.2083, lng: 79.8358, aliases: ['negombo', 'katunayake', 'seeduwa'] },
  { key: 'kalutara', label: 'Kalutara', province: 'Western', lat: 6.5854, lng: 79.9607, aliases: ['kalutara', 'panadura', 'beruwala', 'horana', 'aluthgama'] },
  { key: 'kandy', label: 'Kandy', province: 'Central', lat: 7.2906, lng: 80.6337, aliases: ['kandy', 'peradeniya', 'katugastota', 'gampola', 'nawalapitiya'] },
  { key: 'matale', label: 'Matale', province: 'Central', lat: 7.4675, lng: 80.6234, aliases: ['matale', 'dambulla', 'sigiriya'] },
  { key: 'nuwara-eliya', label: 'Nuwara Eliya', province: 'Central', lat: 6.9497, lng: 80.7891, aliases: ['nuwara eliya', 'hatton', 'talawakele'] },
  { key: 'kurunegala', label: 'Kurunegala', province: 'North Western', lat: 7.4863, lng: 80.3647, aliases: ['kurunegala', 'kuliyapitiya', 'narammala', 'pannala'] },
  { key: 'puttalam', label: 'Puttalam', province: 'North Western', lat: 8.0362, lng: 79.8283, aliases: ['puttalam', 'chilaw', 'wennappuwa', 'marawila'] },
  { key: 'galle', label: 'Galle', province: 'Southern', lat: 6.0535, lng: 80.221, aliases: ['galle', 'hikkaduwa', 'ambalangoda', 'elpitiya', 'karapitiya'] },
  { key: 'matara', label: 'Matara', province: 'Southern', lat: 5.9549, lng: 80.555, aliases: ['matara', 'weligama', 'dikwella', 'akuressa'] },
  { key: 'hambantota', label: 'Hambantota', province: 'Southern', lat: 6.1429, lng: 81.1212, aliases: ['hambantota', 'tangalle', 'tissamaharama', 'ambalantota'] },
  { key: 'jaffna', label: 'Jaffna', province: 'Northern', lat: 9.6615, lng: 80.0255, aliases: ['jaffna', 'point pedro', 'chavakachcheri'] },
  { key: 'kilinochchi', label: 'Kilinochchi', province: 'Northern', lat: 9.3803, lng: 80.377, aliases: ['kilinochchi'] },
  { key: 'mannar', label: 'Mannar', province: 'Northern', lat: 8.981, lng: 79.9044, aliases: ['mannar'] },
  { key: 'vavuniya', label: 'Vavuniya', province: 'Northern', lat: 8.7542, lng: 80.4982, aliases: ['vavuniya'] },
  { key: 'mullaitivu', label: 'Mullaitivu', province: 'Northern', lat: 9.2671, lng: 80.8142, aliases: ['mullaitivu'] },
  { key: 'trincomalee', label: 'Trincomalee', province: 'Eastern', lat: 8.5874, lng: 81.2152, aliases: ['trincomalee', 'trinco', 'kinniya'] },
  { key: 'batticaloa', label: 'Batticaloa', province: 'Eastern', lat: 7.731, lng: 81.6747, aliases: ['batticaloa'] },
  { key: 'ampara', label: 'Ampara', province: 'Eastern', lat: 7.2975, lng: 81.682, aliases: ['ampara', 'kalmunai', 'akkaraipattu'] },
  { key: 'anuradhapura', label: 'Anuradhapura', province: 'North Central', lat: 8.3114, lng: 80.4037, aliases: ['anuradhapura', 'kekirawa', 'tambuttegama'] },
  { key: 'polonnaruwa', label: 'Polonnaruwa', province: 'North Central', lat: 7.9403, lng: 81.0188, aliases: ['polonnaruwa', 'hingurakgoda', 'medirigiriya'] },
  { key: 'badulla', label: 'Badulla', province: 'Uva', lat: 6.9934, lng: 81.055, aliases: ['badulla', 'bandarawela', 'ella', 'haputale', 'mahiyanganaya'] },
  { key: 'monaragala', label: 'Monaragala', province: 'Uva', lat: 6.8728, lng: 81.3507, aliases: ['monaragala', 'wellawaya', 'bibile', 'kataragama'] },
];

const SVG_W = 280;
const SVG_H = 380;

function project(lng: number, lat: number): { x: number; y: number } {
  const padX = 24;
  const padY = 18;
  const x =
    padX +
    ((lng - SL_BOUNDS.minLng) / (SL_BOUNDS.maxLng - SL_BOUNDS.minLng)) * (SVG_W - padX * 2);
  const y =
    padY +
    ((SL_BOUNDS.maxLat - lat) / (SL_BOUNDS.maxLat - SL_BOUNDS.minLat)) * (SVG_H - padY * 2);
  return { x, y };
}

function pointInPolygon(x: number, y: number, poly: ReadonlyArray<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i]![0];
    const yi = poly[i]![1];
    const xj = poly[j]![0];
    const yj = poly[j]![1];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function generateSlMatrixDots(): Array<{ x: number; y: number; lng: number; lat: number }> {
  const dots: Array<{ x: number; y: number; lng: number; lat: number }> = [];
  const stepLng = 0.115;
  const stepLat = 0.115;
  for (let lat = SL_BOUNDS.minLat; lat <= SL_BOUNDS.maxLat; lat += stepLat) {
    for (let lng = SL_BOUNDS.minLng; lng <= SL_BOUNDS.maxLng; lng += stepLng) {
      if (pointInPolygon(lng, lat, SL_POLYGON)) {
        const pt = project(lng, lat);
        dots.push({ x: pt.x, y: pt.y, lng, lat });
      }
    }
  }
  return dots;
}

const SL_DOTS = generateSlMatrixDots();

function matchSlCity(rawName: string): KnownSlCity | null {
  const lower = rawName.toLowerCase();
  for (const city of KNOWN_SL_CITIES) {
    if (city.aliases.some((a) => lower.includes(a))) {
      return city;
    }
  }
  return null;
}

/**
 * Interactive Dotted Matrix Map of Sri Lanka plotting live viewer/visitor city
 * hotspots with glowing radar halos, hover tooltips, and country breakdown.
 */
export function SriLankaDottedMap({
  variant = 'traffic',
  cities,
  countries = [],
  title = 'Sri Lanka Live Traffic Map',
  subtitle = 'Real-time regional traffic distribution plotted by district',
  metricLabel = 'views',
  className,
}: SriLankaDottedMapProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const { hotspots, totalCount, maxCityCount, dotHeats } = useMemo(() => {
    const bucket = new Map<string, { city: KnownSlCity; count: number }>();
    let total = 0;

    for (const row of cities) {
      const c = Math.max(0, Number(row.count) || 0);
      total += c;
      const matched = matchSlCity(row.name || '');
      if (matched) {
        const cur = bucket.get(matched.key);
        bucket.set(matched.key, {
          city: matched,
          count: (cur?.count ?? 0) + c,
        });
      }
    }

    const list = Array.from(bucket.values()).sort((a, b) => b.count - a.count);
    const maxC = Math.max(1, ...list.map((h) => h.count));

    // Precompute continuous Gaussian luminance heat [0..1] for every matrix dot
    const projectedHotspots = list.map((h) => ({
      pt: project(h.city.lng, h.city.lat),
      weight: Math.max(0.22, h.count / maxC),
    }));

    const heats = SL_DOTS.map((d) => {
      if (projectedHotspots.length === 0) return 0;
      let acc = 0;
      for (const ph of projectedHotspots) {
        const dist = Math.hypot(ph.pt.x - d.x, ph.pt.y - d.y);
        const sigma = 13 + ph.weight * 19; // High-traffic districts radiate brighter & wider
        acc += ph.weight * Math.exp(-(dist * dist) / (2 * sigma * sigma));
      }
      return Math.min(1, acc);
    });

    return { hotspots: list, totalCount: total, maxCityCount: maxC, dotHeats: heats };
  }, [cities]);

  const activeHotspot =
    hotspots.find((h) => h.city.key === hoveredKey) || hotspots[0] || null;

  const getHeatTone = (ratio: number) => {
    if (ratio >= 0.72) {
      return {
        label: 'Peak Glow',
        color: '#fe2c55',
        core: '#fff1f2',
        badgeClass: 'bg-[#fe2c55]/20 text-[#ff6482] border-[#fe2c55]/40',
      };
    }
    if (ratio >= 0.42) {
      return {
        label: 'High Heat',
        color: '#f97316',
        core: '#ffedd5',
        badgeClass: 'bg-orange-500/20 text-orange-300 border-orange-500/35',
      };
    }
    if (ratio >= 0.18) {
      return {
        label: 'Warm',
        color: '#f59e0b',
        core: '#fef3c7',
        badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/35',
      };
    }
    return {
      label: 'Light',
      color: '#25f4ee',
      core: '#cffafe',
      badgeClass: 'bg-[#25f4ee]/15 text-[#25f4ee] border-[#25f4ee]/35',
    };
  };

  const getDotVisual = (heat: number) => {
    if (heat < 0.06) {
      return { fill: 'rgba(148, 163, 184, 0.22)', opacity: 1, r: 2.0 };
    }
    if (heat < 0.28) {
      return {
        fill: '#25f4ee',
        opacity: 0.28 + heat * 1.45,
        r: 2.25 + heat * 1.1,
      };
    }
    if (heat < 0.62) {
      return {
        fill: '#f59e0b',
        opacity: 0.62 + (heat - 0.28) * 0.9,
        r: 2.6 + (heat - 0.28) * 1.3,
      };
    }
    if (heat < 0.88) {
      return {
        fill: '#fe2c55',
        opacity: 0.88 + (heat - 0.62) * 0.45,
        r: 3.05 + (heat - 0.62) * 1.4,
      };
    }
    return {
      fill: '#fff1f2',
      opacity: 1,
      r: 3.55,
    };
  };

  return (
    <section
      className={cn(
        'rounded-2xl border border-line bg-gradient-to-br from-surface-1 via-surface-1 to-surface-2/40 p-5',
        className,
      )}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/15 text-primary">
              <Icon name="globe" size="sm" />
            </span>
            <h2 className="text-sm font-bold text-fg">{title}</h2>
          </div>
          <p className="mt-0.5 text-xs text-muted">{subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="creator">{variant === 'selection' ? 'Targeting geography · LK' : 'Sri Lanka Heatmap · LK'}</Badge>
          <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-bold tabular-nums text-fg">
            {formatCount(totalCount)} {metricLabel}
          </span>
        </div>
      </div>

      <div className="grid gap-5 md:grid-cols-[276px_minmax(0,1fr)] items-center">
        {/* Luminous Thermal Matrix Sri Lanka SVG */}
        <div className="relative mx-auto flex w-full max-w-[276px] flex-col items-center justify-center rounded-2xl border border-line/70 bg-[#05060a] p-3 shadow-inner">
          <svg
            viewBox={`0 0 ${SVG_W} ${SVG_H}`}
            className="h-[296px] w-full select-none"
            role="img"
            aria-label={variant === 'selection' ? 'Selected Sri Lankan districts' : 'Sri Lanka thermal traffic heatmap'}
          >
            <defs>
              <filter id="slHeatBloom" x="-60%" y="-60%" width="220%" height="220%">
                <feGaussianBlur stdDeviation="7.5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
              <radialGradient id="slHeatPeak" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#fff1f2" stopOpacity="0.95" />
                <stop offset="28%" stopColor="#fe2c55" stopOpacity="0.72" />
                <stop offset="62%" stopColor="#f97316" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#fe2c55" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="slHeatWarm" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#fef3c7" stopOpacity="0.85" />
                <stop offset="38%" stopColor="#f59e0b" stopOpacity="0.52" />
                <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="slHeatCool" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#cffafe" stopOpacity="0.75" />
                <stop offset="40%" stopColor="#25f4ee" stopOpacity="0.42" />
                <stop offset="100%" stopColor="#25f4ee" stopOpacity="0" />
              </radialGradient>
            </defs>

            {/* Ambient Thermal Bloom Under-Layer (Brightness Scales With Regional Traffic) */}
            {hotspots.map((h) => {
              const pt = project(h.city.lng, h.city.lat);
              const ratio = h.count / maxCityCount;
              const bloomR = 18 + ratio * 34;
              const bloomOpacity = 0.25 + ratio * 0.75;
              const gradId =
                ratio >= 0.65 ? 'url(#slHeatPeak)' : ratio >= 0.28 ? 'url(#slHeatWarm)' : 'url(#slHeatCool)';
              return (
                <circle
                  key={`bloom-${h.city.key}`}
                  cx={pt.x}
                  cy={pt.y}
                  r={bloomR}
                  fill={gradId}
                  opacity={bloomOpacity}
                  style={{ transition: 'all 400ms ease' }}
                />
              );
            })}

            {/* Thermal Intensity Matrix Dots Forming Sri Lanka */}
            {SL_DOTS.map((d, idx) => {
              const heat = dotHeats[idx] ?? 0;
              const vis = getDotVisual(heat);
              return (
                <circle
                  key={idx}
                  cx={d.x}
                  cy={d.y}
                  r={vis.r}
                  fill={vis.fill}
                  fillOpacity={vis.opacity}
                  style={{ transition: 'all 350ms ease' }}
                />
              );
            })}

            {/* Subtle Reference Pins for Major Cities */}
            {KNOWN_SL_CITIES.filter((c) => ['jaffna', 'kandy', 'colombo', 'galle', 'trincomalee'].includes(c.key)).map(
              (city) => {
                const pt = project(city.lng, city.lat);
                const hasTraffic = hotspots.some((h) => h.city.key === city.key);
                if (hasTraffic) return null;
                return (
                  <g key={city.key} className="opacity-45">
                    <circle cx={pt.x} cy={pt.y} r={2.2} className="fill-muted" />
                    <text
                      x={pt.x + 6}
                      y={pt.y + 3}
                      className="fill-muted text-[8px] font-medium"
                    >
                      {city.label}
                    </text>
                  </g>
                );
              },
            )}

            {/* Live Luminous Active City Hotspots */}
            {hotspots.map((h) => {
              const pt = project(h.city.lng, h.city.lat);
              const ratio = h.count / maxCityCount;
              const tone = getHeatTone(ratio);
              const coreR = 3.4 + ratio * 4.4;
              const ringR = coreR + 3.5 + ratio * 4;
              const isSelected = activeHotspot?.city.key === h.city.key;
              return (
                <g
                  key={h.city.key}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredKey(h.city.key)}
                  onClick={() => setHoveredKey(h.city.key)}
                >
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={ringR}
                    fill="none"
                    stroke={tone.color}
                    strokeOpacity={0.35 + ratio * 0.55}
                    strokeWidth={isSelected ? 1.8 : 1.1}
                  />
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={coreR}
                    fill={tone.color}
                    filter="url(#slHeatBloom)"
                    stroke={tone.core}
                    strokeWidth={1.3}
                  />
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={Math.max(1.5, coreR * 0.42)}
                    fill={tone.core}
                    fillOpacity={0.6 + ratio * 0.4}
                  />
                  <text
                    x={pt.x + coreR + 6}
                    y={pt.y + 3}
                    className="fill-white text-[10px] font-bold drop-shadow"
                  >
                    {h.city.label}
                  </text>
                </g>
              );
            })}
          </svg>

          {/* Thermal Luminance Brightness Scale Legend */}
          <div className="mt-1.5 flex w-full items-center justify-between gap-2 px-1 text-[10px] text-muted">
            <span>Low</span>
            <div className="h-1.5 flex-1 rounded-full bg-gradient-to-r from-[#1e293b] via-[#25f4ee] via-50% via-[#f59e0b] to-[#fe2c55] shadow-[0_0_10px_rgba(254,44,85,0.45)]" />
            <span className="font-semibold text-[#ff6482]">Peak Light</span>
          </div>

          {activeHotspot ? (
            <div className="mt-2 flex w-full items-center justify-between rounded-xl border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs">
              <div>
                <span className="font-bold text-fg">{activeHotspot.city.label}</span>
                <span className="ml-1.5 text-[10px] text-muted">
                  {activeHotspot.city.province} Province
                </span>
              </div>
              <span className="font-bold tabular-nums text-primary">
                {formatCount(activeHotspot.count)} {metricLabel}
              </span>
            </div>
          ) : (
            <p className="mt-2 text-[11px] text-muted">
              {variant === 'selection' ? 'Select districts to highlight their locations.' : 'Waiting for regional traffic heat...'}
            </p>
          )}
        </div>

        {/* Right Side: District / City Heat Ranking + Countries */}
        <div className="space-y-4 min-w-0">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted">
                {variant === 'selection' ? 'Selected districts' : 'Sri Lanka Regional Heat Intensity'}
              </p>
              <span className="text-[11px] text-muted">
                {hotspots.length} {hotspots.length === 1 ? 'district' : 'districts'} {variant === 'selection' ? 'selected' : 'glowing'}
              </span>
            </div>

            {hotspots.length === 0 ? (
              <p className="rounded-xl border border-line/60 bg-surface-2/40 px-3.5 py-4 text-xs text-muted">
                {variant === 'selection' ? 'No Sri Lankan districts selected. Overseas targeting uses your selected countries.' : 'No district traffic logged yet. Regions light up automatically on the Sri Lanka heatmap as viewers watch.'}
              </p>
            ) : (
              <div className="space-y-2.5">
                {hotspots.slice(0, 7).map((h) => {
                  const pct = totalCount > 0 ? Math.round((h.count / totalCount) * 100) : 0;
                  const ratio = h.count / maxCityCount;
                  const tone = getHeatTone(ratio);
                  const isActive = activeHotspot?.city.key === h.city.key;
                  return (
                    <button
                      key={h.city.key}
                      type="button"
                      onMouseEnter={() => setHoveredKey(h.city.key)}
                      onClick={() => setHoveredKey(h.city.key)}
                      className={cn(
                        'block w-full rounded-xl border px-3 py-2 text-left transition-all',
                        isActive
                          ? 'border-primary/45 bg-primary/10'
                          : 'border-line/60 bg-surface-2/40 hover:border-fg/25',
                      )}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{
                              backgroundColor: tone.color,
                              boxShadow: `0 0 ${Math.round(6 + ratio * 10)}px ${tone.color}`,
                            }}
                          />
                          <span className="truncate font-bold text-fg">
                            {h.city.label}{' '}
                            <span className="font-normal text-muted">· {h.city.province}</span>
                          </span>
                          <span
                            className={cn(
                              'hidden sm:inline-flex rounded-full border px-1.5 py-0.2 text-[9px] font-bold uppercase',
                              tone.badgeClass,
                            )}
                          >
                            {variant === 'selection' ? 'Selected' : tone.label}
                          </span>
                        </div>
                        <span className="shrink-0 font-bold tabular-nums text-fg">
                          {variant === 'selection' ? 'Included' : <>{formatCount(h.count)}{' '}<span className="text-[11px] font-medium text-muted">({pct}%)</span></>}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-3">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{
                            width: `${variant === 'selection' ? 100 : Math.max(5, pct)}%`,
                            background: `linear-gradient(90deg, #25f4ee 0%, ${tone.color} 100%)`,
                            boxShadow: `0 0 8px ${tone.color}`,
                          }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {countries.length > 0 && (
            <div className="border-t border-line/60 pt-3">
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted">
                Global Countries Breakdown
              </p>
              <div className="flex flex-wrap gap-2">
                {countries.slice(0, 8).map((c) => (
                  <div
                    key={c.name}
                    className="inline-flex items-center gap-2 rounded-full border border-line bg-surface-2/60 px-3 py-1 text-xs"
                  >
                    <span className="font-semibold text-fg">{c.name}</span>
                    <span className="font-bold tabular-nums text-accent">
                      {formatCount(c.count)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
