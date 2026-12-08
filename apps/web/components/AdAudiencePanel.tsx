'use client';

import { useEffect, useMemo, useState } from 'react';
import { ALL_SRI_LANKA_TOWNS } from '@xhare/config';
import { SriLankaDottedMap } from './SriLankaDottedMap';
import { adminFetch } from '@/lib/admin-api';

interface Breakdown { name: string; count: number }
interface AudiencePreview {
  sampledAccounts: number;
  matchedAccounts: number;
  sampledSessions30d?: number;
  matchedSessions30d?: number;
  totalRegisteredUsers?: number;
  totalPublishedVideos?: number;
  windowDays: number;
  sampleLimit: number;
  capped: boolean;
  generatedAt: string;
  unknownAge: number;
  unknownLocation: number;
  optedOut: number;
  ageGroups: Breakdown[];
  genders: Breakdown[];
  devices: Breakdown[];
  locations: Breakdown[];
  notes: string[];
}

function EvidenceBars({ title, data }: { title: string; data: Breakdown[] }) {
  const total = data.reduce((sum, item) => sum + item.count, 0);
  return (
    <div className="rounded-xl border border-line bg-surface-1 p-4">
      <h4 className="text-xs font-semibold text-fg">{title}</h4>
      <div className="mt-3 space-y-2.5" role="img" aria-label={`${title}: ${total} observed matches`}>
        {data.length ? (
          data.map((item) => (
            <div key={item.name}>
              <div className="mb-1 flex justify-between gap-2 text-[11px]">
                <span className="truncate text-muted">{item.name}</span>
                <span className="font-semibold tabular-nums text-fg">
                  {item.count.toLocaleString()}
                  {total > 0 ? ` (${((item.count / total) * 100).toFixed(1)}%)` : ''}
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-surface-3">
                <div
                  className="h-full rounded-full bg-accent transition-[width] duration-300"
                  style={{ width: `${total ? (item.count / total) * 100 : 0}%` }}
                />
              </div>
            </div>
          ))
        ) : (
          <p className="text-xs text-muted">No matching observations in this window.</p>
        )}
      </div>
    </div>
  );
}

export function AdAudiencePanel({
  targeting,
  token,
  pricingModel,
}: {
  targeting: { countries: string[]; districts: string[]; cities: string[]; [key: string]: unknown };
  token: string | null;
  pricingModel: string;
}) {
  const key = JSON.stringify(targeting);
  const [audience, setAudience] = useState<AudiencePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    setLoading(true);
    const timer = setTimeout(() => {
      void adminFetch<AudiencePreview>('/admin/ads/audience-preview', token, {
        method: 'POST',
        body: key,
        signal: controller.signal,
      })
        .then((result) => {
          if (!controller.signal.aborted) setAudience(result);
        })
        .catch((cause: Error) => {
          if (!controller.signal.aborted) setError(cause.message);
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, token]);

  const selectedDistricts = useMemo(
    () =>
      [
        ...new Set([
          ...targeting.districts,
          ...targeting.cities.flatMap((town) =>
            ALL_SRI_LANKA_TOWNS.filter((item) => item.town === town).map((item) => item.district),
          ),
        ]),
      ].map((name) => ({ name, count: 1 })),
    [key, targeting.cities, targeting.districts],
  );

  const sessionShare =
    audience?.sampledSessions30d && audience.sampledSessions30d > 0
      ? ((audience.matchedSessions30d ?? 0) / audience.sampledSessions30d) * 100
      : 0;

  return (
    <section className="space-y-4 rounded-2xl border border-line bg-surface-2/60 p-4" aria-label="Targeting evidence">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-fg">Live Audience &amp; Geo Reach Evidence</h3>
          <p className="mt-0.5 text-xs text-muted">
            {targeting.districts.length === 0 && targeting.cities.length === 0
              ? 'All Sri Lanka (Nationwide)'
              : `${targeting.districts.length} districts · ${targeting.cities.length} towns`}{' '}
            · {pricingModel} billing · Countries: {targeting.countries.join(', ')}
          </p>
        </div>
        <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[10px] font-bold text-emerald-500">
          Real 30d PostgreSQL Telemetry
        </span>
      </div>

      <SriLankaDottedMap
        variant="selection"
        cities={selectedDistricts}
        title={selectedDistricts.length ? 'Selected Sri Lankan districts' : 'Nationwide Sri Lanka coverage (all 25 districts)'}
        subtitle="Leave districts & towns empty for maximum nationwide fill rate, or select specific districts/towns for hyper-local campaigns."
        metricLabel="selected district"
      />

      {loading && <p role="status" className="text-xs text-muted">Checking recorded audience signals for this selection…</p>}
      {error && <p role="alert" className="rounded-xl border border-danger/30 bg-danger/10 p-3 text-xs text-danger">{error}</p>}

      {audience && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-line bg-surface-1 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                Eligible 30d Sessions (Geo + Device)
              </p>
              <div className="mt-1 flex items-baseline gap-2">
                <p className="text-2xl font-extrabold tabular-nums text-fg">
                  {(audience.matchedSessions30d ?? 0).toLocaleString()}
                </p>
                <span className="text-xs font-semibold text-muted">
                  / {(audience.sampledSessions30d ?? 0).toLocaleString()} ({sessionShare.toFixed(1)}%)
                </span>
              </div>
              <p className="mt-1 text-[11px] text-muted">
                Includes anonymous + signed-in visits matching your geo, device &amp; OS rules.
              </p>
            </div>
            <div className="rounded-xl border border-line bg-surface-1 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                Profile-Verified Accounts (30d)
              </p>
              <div className="mt-1 flex items-baseline gap-2">
                <p className="text-2xl font-extrabold tabular-nums text-fg">
                  {audience.matchedAccounts.toLocaleString()}
                </p>
                <span className="text-xs font-semibold text-muted">
                  / {audience.sampledAccounts.toLocaleString()} active ({(audience.totalRegisteredUsers ?? 0).toLocaleString()} total)
                </span>
              </div>
              <p className="mt-1 text-[11px] text-muted">
                Required when filtering by restricted age, gender, interests, or engagement tier.
              </p>
            </div>
          </div>

          {(audience.matchedSessions30d ?? 0) === 0 && audience.matchedAccounts === 0 && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-500">
              <strong>Narrow filter alert:</strong> 0 observed 30d sessions match this exact combination. For reliable live delivery, keep Age at <strong>18–65+</strong>, Gender <strong>ALL</strong>, Interests empty, and Engagement <strong>ALL</strong>.
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <EvidenceBars title="Locations" data={audience.locations} />
            <EvidenceBars title="Devices" data={audience.devices} />
            <EvidenceBars title="Age distribution (signed-in)" data={audience.ageGroups} />
            <EvidenceBars title="Gender distribution (signed-in)" data={audience.genders} />
          </div>

          <div className="rounded-xl border border-line bg-surface-1 p-3.5 text-[11px] leading-relaxed text-muted">
            <p className="font-semibold text-fg">Transparency &amp; Methodology</p>
            <p className="mt-1">
              Missing age: {audience.unknownAge} · Incomplete location: {audience.unknownLocation} · Non-personalized: {audience.optedOut}
              {audience.totalPublishedVideos ? ` · Active catalog: ${audience.totalPublishedVideos.toLocaleString()} HD videos` : ''}
            </p>
            <ul className="mt-1.5 list-disc space-y-0.5 pl-4">
              {audience.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </div>
        </>
      )}
    </section>
  );
}
