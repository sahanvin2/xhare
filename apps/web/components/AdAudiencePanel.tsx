'use client';

import { useEffect, useMemo, useState } from 'react';
import { ALL_SRI_LANKA_TOWNS } from '@xhare/config';
import { SriLankaDottedMap } from './SriLankaDottedMap';
import { adminFetch } from '@/lib/admin-api';

interface Breakdown { name: string; count: number }
interface AudiencePreview {
  sampledAccounts: number; matchedAccounts: number; windowDays: number; sampleLimit: number; capped: boolean;
  generatedAt: string; unknownAge: number; unknownLocation: number; optedOut: number;
  ageGroups: Breakdown[]; genders: Breakdown[]; devices: Breakdown[]; locations: Breakdown[]; notes: string[];
}

function EvidenceBars({ title, data }: { title: string; data: Breakdown[] }) {
  const total = data.reduce((sum, item) => sum + item.count, 0);
  return <div className="rounded-xl border border-line bg-surface-1 p-4">
    <h4 className="text-xs font-semibold text-fg">{title}</h4>
    <div className="mt-3 space-y-3" role="img" aria-label={`${title}: ${total} observed matching accounts`}>
      {data.length ? data.map((item) => <div key={item.name}>
        <div className="mb-1 flex justify-between gap-2 text-[11px]"><span className="text-muted">{item.name}</span><span className="font-semibold tabular-nums text-fg">{item.count.toLocaleString()}</span></div>
        <div className="h-1.5 overflow-hidden rounded-full bg-surface-3"><div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${total ? item.count / total * 100 : 0}%` }} /></div>
      </div>) : <p className="text-xs text-muted">No matching observations in this window.</p>}
    </div>
  </div>;
}

export function AdAudiencePanel({ targeting, token, pricingModel }: {
  targeting: { countries: string[]; districts: string[]; cities: string[]; [key: string]: unknown };
  token: string | null; pricingModel: string;
}) {
  const key = JSON.stringify(targeting);
  const [audience, setAudience] = useState<AudiencePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setAudience(null); setError(null); setLoading(true);
    const timer = setTimeout(() => {
      void adminFetch<AudiencePreview>('/admin/ads/audience-preview', token, {
        method: 'POST', body: key, signal: controller.signal,
      }).then((result) => { if (!controller.signal.aborted) setAudience(result); })
        .catch((cause: Error) => { if (!controller.signal.aborted) setError(cause.message); })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 350);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [key, token]);
  const selectedDistricts = useMemo(() => [...new Set([
    ...targeting.districts, ...targeting.cities.flatMap((town) => ALL_SRI_LANKA_TOWNS.filter((item) => item.town === town).map((item) => item.district)),
  ])].map((name) => ({ name, count: 1 })), [key]);

  return <section className="space-y-4 rounded-2xl border border-line bg-surface-2/60 p-4" aria-label="Targeting evidence">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div><h3 className="text-sm font-semibold text-fg">Targeting &amp; audience evidence</h3><p className="mt-1 text-xs text-muted">{targeting.districts.length} districts · {targeting.cities.length} towns · {pricingModel} billing</p><p className="mt-1 text-xs text-muted">Countries: {targeting.countries.join(', ')}</p></div>
      <span className="rounded-full border border-line px-2.5 py-1 text-[10px] font-semibold text-accent">First-party observations</span>
    </div>
    <SriLankaDottedMap variant="selection" cities={selectedDistricts} title="Selected Sri Lankan districts"
      subtitle="District dots show your geographic selection. Town filters use exact recorded town names; map pins show district-level locations."
      metricLabel="selected district" />
    {loading && <p role="status" className="text-xs text-muted">Checking recorded audience signals for this selection…</p>}
    {error && <p role="alert" className="rounded-xl border border-line p-3 text-xs text-danger">{error}</p>}
    {audience && <>
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-line bg-surface-1 p-4">
        <div><p className="text-xs text-muted">Matching observed accounts</p><p className="mt-1 text-2xl font-bold tabular-nums text-fg">{audience.matchedAccounts.toLocaleString()}</p></div>
        <p className="max-w-sm text-xs leading-relaxed text-muted">From {audience.sampledAccounts.toLocaleString()} signed-in accounts with recorded activity in the last {audience.windowDays} days. {audience.capped ? `Sample capped at ${audience.sampleLimit.toLocaleString()} accounts.` : 'Accounts are counted once.'}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2"><EvidenceBars title="Age distribution" data={audience.ageGroups} /><EvidenceBars title="Gender distribution" data={audience.genders} /><EvidenceBars title="Locations" data={audience.locations} /><EvidenceBars title="Devices" data={audience.devices} /></div>
      <div className="rounded-xl border border-line bg-surface-1 p-4 text-xs leading-relaxed text-muted">
        <p className="font-semibold text-fg">Data coverage &amp; limitations</p>
        <p className="mt-2">Missing age: {audience.unknownAge} · Incomplete location: {audience.unknownLocation} · Personalization unavailable or disabled: {audience.optedOut}</p>
        <ul className="mt-2 list-disc space-y-1 pl-4">{audience.notes.map((note) => <li key={note}>{note}</li>)}</ul>
        <p className="mt-2">Updated {new Date(audience.generatedAt).toLocaleString('en-LK', { timeZone: 'Asia/Colombo' })} · Sri Lanka time</p>
      </div>
    </>}
  </section>;
}
