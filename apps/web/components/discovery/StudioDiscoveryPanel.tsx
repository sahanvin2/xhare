'use client';

import { useEffect, useState } from 'react';
import { Icon, Skeleton } from '@xhare/ui';
import { getApiBase } from '@/lib/api-base';
import { useAuth } from '@/lib/store';
import { formatCount } from '@/lib/utils';

/**
 * Creator Studio Discovery Attribution Panel (aggregated, privacy-safe).
 * Distinguishes impressions from meaningful video views & article reads across every XHARE surface.
 */
export function StudioDiscoveryPanel() {
  const accessToken = useAuth((s) => s.accessToken);
  const ensureAccessToken = useAuth((s) => s.ensureAccessToken);
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const token = accessToken || (await ensureAccessToken());
        if (!token) return;
        const res = await fetch(`${getApiBase()}/studio/discovery-analytics`, {
          credentials: 'include',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok && alive) {
          const raw = await res.json();
          setData(raw?.data ?? raw);
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [accessToken, ensureAccessToken]);

  if (loading) {
    return <Skeleton className="h-56 w-full rounded-3xl" />;
  }
  if (!data) return null;

  return (
    <section className="rounded-3xl border border-line bg-surface-1 p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-extrabold text-fg flex items-center gap-2">
            <Icon name="sparkles" size="sm" className="text-accent" />
            XHARE Discovery Attribution (30 Days)
          </h3>
          <p className="text-xs text-muted">
            Aggregated impressions vs. meaningful video views, article reads, and save rate across XHARE surfaces. No private viewer histories are exposed.
          </p>
        </div>
        <span className="rounded-full border border-accent/30 bg-accent/10 px-3 py-1 text-xs font-bold text-accent">
          Save Rate: {data.summary?.saveRatePct ?? 0}%
        </span>
      </div>

      {/* Surface Attribution Grid */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {(data.surfaces || []).map((s: any) => (
          <div key={s.key} className="rounded-2xl border border-line bg-surface-2/40 p-3.5">
            <p className="text-xs font-bold text-fg">{s.label}</p>
            <div className="mt-2 flex items-baseline justify-between text-xs">
              <span className="text-muted">Impressions</span>
              <span className="font-extrabold tabular-nums text-fg">{formatCount(s.impressions)}</span>
            </div>
            <div className="mt-1 flex items-baseline justify-between text-xs">
              <span className="text-muted">Meaningful</span>
              <span className="font-extrabold tabular-nums text-accent">{formatCount(s.meaningfulViews)}</span>
            </div>
            <div className="mt-1 flex items-baseline justify-between text-xs">
              <span className="text-muted">Saves</span>
              <span className="font-bold tabular-nums text-primary">{formatCount(s.saves)}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Topic Performance */}
      {Array.isArray(data.topicPerformance) && data.topicPerformance.length > 0 && (
        <div className="border-t border-line pt-4">
          <p className="mb-2.5 text-xs font-bold uppercase tracking-wider text-muted">
            Topic Performance (Aggregated)
          </p>
          <div className="flex flex-wrap gap-2">
            {data.topicPerformance.map((tp: any) => (
              <div
                key={tp.topic}
                className="rounded-xl border border-line bg-surface-2/50 px-3 py-2 text-xs"
              >
                <span className="font-bold text-fg">{tp.topic}</span>
                <span className="ml-2 text-muted">
                  {tp.items} items · {formatCount(tp.views)} views · {formatCount(tp.saves)} saves
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
