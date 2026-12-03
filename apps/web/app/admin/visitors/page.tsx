'use client';

import { useEffect, useState } from 'react';
import { Avatar, Badge, Button, Icon, Modal } from '@xhare/ui';
import { HorizontalDistributionBars } from '@/components/AdminCharts';
import { SriLankaDottedMap } from '@/components/SriLankaDottedMap';
import { StatCard } from '@/components/StatCard';
import { adminFetch, useAdminToken } from '@/lib/admin-api';
import { cn, timeAgo } from '@/lib/utils';

interface VisitorStep {
  order: number;
  path: string;
  enteredAt: string;
}

interface VisitorRow {
  id: string;
  sessionId: string;
  userId: string | null;
  userAvatarKey?: string | null;
  userEmail: string | null;
  userDisplayName: string | null;
  userRole: string | null;
  ipAddress: string;
  ipv6Address: string | null;
  stackMode: string;
  carrierIsp: string | null;
  asnRouting: string | null;
  linkSpeedRtt: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  timezone: string | null;
  deviceModel: string | null;
  deviceCategory: string;
  osName: string | null;
  browserName: string | null;
  cpuCores: number | null;
  ramGb: number | null;
  webglGpu: string | null;
  displayInfo: string | null;
  batteryLevel: number | null;
  batteryCharging: boolean | null;
  referrerSource: string;
  searchQuery: string | null;
  landingPage: string;
  activePage: string;
  pagesVisited: VisitorStep[];
  durationSec: number;
  online: boolean;
  clientPlatform?: string;
  lastSeenAt: string;
}

interface VisitorsResponse {
  summary: {
    onlineNow: number;
    totalSessions24h: number;
    signedInAccounts: number;
    mobileAppCount?: number;
    mobileWebCount?: number;
    mobileCount: number;
    desktopCount: number;
    dualStackCount: number;
    topCarriers: { name: string; count: number }[];
    topCountries: { name: string; count: number }[];
    topCities?: { name: string; count: number }[];
    platforms?: { name: string; count: number }[];
    browsers: { name: string; count: number }[];
  };
  items: VisitorRow[];
}

function formatDuration(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export default function LiveVisitorsPage() {
  const token = useAdminToken();
  const [data, setData] = useState<VisitorsResponse | null>(null);
  const [selected, setSelected] = useState<VisitorRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [onlyOnline, setOnlyOnline] = useState(false);

  const load = async () => {
    try {
      const res = await adminFetch<VisitorsResponse>('/admin/telemetry/visitors', token);
      setData(res);
    } catch {}
    setLoading(false);
  };

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => {
      void load();
    }, 5000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const s = data?.summary;
  const rows = (data?.items ?? []).filter((r) => (!onlyOnline ? true : r.online));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-fg">Live Visitor Tracking</h1>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-bold text-emerald-400">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
              LIVE · 5s auto-sync
            </span>
          </div>
          <p className="text-sm text-muted">
            Real-time dual-stack IPv4/IPv6 network, ISP/ASN routing, geolocation, WebGL GPU/hardware telemetry, and navigation trails.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant={onlyOnline ? 'primary' : 'secondary'}
            onClick={() => setOnlyOnline((v) => !v)}
          >
            {onlyOnline ? 'Showing Online Only' : 'All 24h Sessions'}
          </Button>
          <Button size="sm" onClick={load} loading={loading}>
            Refresh
          </Button>
        </div>
      </div>

      {/* Telemetry Summary Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Active Visitors Now"
          value={s?.onlineNow ?? 0}
          icon="radar"
          trend={`/ ${s?.totalSessions24h ?? 0} total 24h sessions`}
        />
        <StatCard
          label="Signed-in Accounts"
          value={s?.signedInAccounts ?? 0}
          icon="profile"
          trend="Authenticated users tracked"
        />
        <StatCard
          label="Device & Platform Split"
          value={`${s?.mobileAppCount ?? 0} App · ${s?.mobileWebCount ?? s?.mobileCount ?? 0} Mob · ${s?.desktopCount ?? 0} Desk`}
          icon="laptop"
          trend="Android APK, Mobile Web & Desktop"
        />
        <StatCard
          label="Dual-Stack IPv4 / IPv6"
          value={`${s?.dualStackCount ?? 0} / ${s?.totalSessions24h ?? 0}`}
          icon="globe"
          trend="Simultaneous IP stack sessions"
        />
      </div>

      {s && (
        <>
          <SriLankaDottedMap
            cities={Object.entries(
              rows.reduce<Record<string, number>>((acc, r) => {
                const c = (r.city || 'Colombo').replace(/\s*\(Localhost Dev\)/i, ' (Local)');
                acc[c] = (acc[c] ?? 0) + 1;
                return acc;
              }, {}),
            ).map(([name, count]) => ({ name, count }))}
            countries={s.topCountries.map((c) => ({ name: c.name, count: c.count }))}
            title="Live Sri Lanka Visitor Map"
            subtitle="Real-time active & 24-hour visitor sessions plotted across Sri Lanka"
            metricLabel="sessions"
          />

          <div className="grid gap-4 lg:grid-cols-2">
            <HorizontalDistributionBars
              title="Carriers & Autonomous Networks (ISPs)"
              barClass="bg-primary"
              items={s.topCarriers.map((c) => ({ label: c.name, value: c.count, subtitle: 'sessions' }))}
            />
            <HorizontalDistributionBars
              title="Visitor Platforms, Countries & Browsers"
              barClass="bg-accent"
              items={[
                ...(s.platforms ?? []).map((p) => ({ label: `Platform: ${p.name}`, value: p.count })),
                ...s.topCountries.slice(0, 3).map((c) => ({ label: `Geo: ${c.name}`, value: c.count })),
                ...s.browsers.slice(0, 3).map((b) => ({ label: `Client: ${b.name}`, value: b.count })),
              ]}
            />
          </div>
        </>
      )}

      {/* Live Sessions Table */}
      <section className="overflow-hidden rounded-xl border border-line bg-surface-1">
        <div className="border-b border-line px-4 py-3">
          <h2 className="text-sm font-semibold text-fg">
            Visitor Sessions ({rows.length}) — click any row for full Hardware, Network &amp; Navigation Trail inspection
          </h2>
        </div>
        {rows.length === 0 ? (
          <p className="p-6 text-sm text-muted">
            No visitor sessions recorded yet. Browse around the site in another tab and watch telemetry appear live.
          </p>
        ) : (
          <div className="divide-y divide-line">
            {rows.map((row) => (
              <button
                key={row.sessionId}
                type="button"
                onClick={() => setSelected(row)}
                className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-2"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold',
                        row.online ? 'bg-emerald-500/15 text-emerald-400' : 'bg-surface-3 text-muted',
                      )}
                    >
                      <span className={cn('h-1.5 w-1.5 rounded-full', row.online ? 'bg-emerald-400' : 'bg-muted')} />
                      {row.online ? 'Online' : 'Idle'}
                    </span>
                    <Avatar src={row.userAvatarKey ?? undefined} name={row.userDisplayName || 'Guest Visitor'} size="xs" />
                    <span className="font-semibold text-fg">
                      {row.userDisplayName || 'Guest Visitor'}
                    </span>
                    <Badge variant={row.userRole === 'SUPER_ADMIN' ? 'creator' : 'default'}>
                      {row.userRole || 'GUEST'}
                    </Badge>
                    <span
                      className={cn(
                        'inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold',
                        row.clientPlatform === 'Android App'
                          ? 'bg-accent/15 text-accent'
                          : row.clientPlatform === 'Mobile Web'
                            ? 'bg-primary/15 text-primary'
                            : 'bg-surface-3 text-muted',
                      )}
                    >
                      {row.clientPlatform || row.deviceCategory}
                    </span>
                    <span className="font-mono text-xs text-muted">{row.ipAddress}</span>
                    {row.ipv6Address && (
                      <span className="font-mono text-[11px] text-accent max-w-[160px] truncate" title={row.ipv6Address}>+{row.ipv6Address.slice(0, 20)}…</span>
                    )}
                  </div>
                  <p className="truncate text-xs text-muted">
                    {(row.city || row.country || 'Unknown').replace(/\s*\(Localhost Dev\)/i, ' (Local)')} · {row.carrierIsp || 'Direct Network'} ·{' '}
                    {row.osName || 'OS'} / {row.browserName || 'Browser'}
                    {row.cpuCores ? ` · ${row.cpuCores} Cores` : ''}
                    {row.ramGb ? ` · ${row.ramGb} GB RAM` : ''}
                  </p>
                </div>

                <div className="min-w-0 max-w-full shrink-0 text-right sm:max-w-[260px]">
                  <p
                    className="truncate font-mono text-xs font-semibold text-accent"
                    title={row.activePage}
                  >
                    {row.activePage.split('?')[0] || row.activePage}
                  </p>
                  <p className="text-[11px] text-muted">
                    {formatDuration(row.durationSec)} ({Array.isArray(row.pagesVisited) ? row.pagesVisited.length : 1}{' '}
                    pages) · {timeAgo(row.lastSeenAt)}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Deep Telemetry Inspector Modal matching Image 2 */}
      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        size="full"
        className="max-w-3xl border border-line bg-bg"
        title={
          selected ? (
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold',
                  selected.online ? 'bg-emerald-500/15 text-emerald-400' : 'bg-surface-2 text-muted',
                )}
              >
                <span className={cn('h-2 w-2 rounded-full', selected.online ? 'bg-emerald-400' : 'bg-muted')} />
                {selected.online ? 'Online' : 'Offline'}
              </span>
              <span className="font-mono text-xs font-normal text-muted">{selected.sessionId}</span>
            </div>
          ) : (
            'Visitor Inspector'
          )
        }
      >
        {selected && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 rounded-xl border border-line bg-surface-2 p-3">
              <Avatar src={selected.userAvatarKey ?? undefined} name={selected.userDisplayName || 'Guest Visitor'} size="md" />
              <div className="min-w-0 flex-1">
                <p className="text-base font-bold text-fg">
                  {selected.userDisplayName || 'Guest Visitor'}
                </p>
                <p className="text-xs text-muted">
                  {selected.userEmail || 'Anonymous session'} · Role:{' '}
                  <span className="font-bold text-primary">{selected.userRole || 'GUEST'}</span>
                </p>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <TelemetryCard title="Network & Dual-Stack IPv4 / IPv6" icon="globe">
                <TelemetryRow label="IPv4 Address" value={selected.ipAddress} mono />
                <TelemetryRow label="IPv6 Address" value={selected.ipv6Address || 'Not detected'} mono />
                <TelemetryRow label="Stack Mode" value={selected.stackMode} highlight="emerald" />
                <TelemetryRow label="Carrier / ISP" value={selected.carrierIsp || 'Unknown'} />
                <TelemetryRow label="ASN Routing" value={selected.asnRouting || '—'} />
                <TelemetryRow label="Link Speed / RTT" value={selected.linkSpeedRtt || '—'} />
              </TelemetryCard>

              <TelemetryCard title="Geolocation & Precision Coordinates" icon="discover">
                <TelemetryRow label="Country" value={selected.country || 'Unknown'} />
                <TelemetryRow label="Region / State" value={selected.region || 'Unknown'} />
                <TelemetryRow label="City" value={selected.city || 'Unknown'} />
                <TelemetryRow
                  label="Coordinates"
                  value={
                    selected.latitude !== null && selected.longitude !== null
                      ? `${selected.latitude.toFixed(4)}, ${selected.longitude.toFixed(4)}`
                      : '—'
                  }
                  mono
                />
                <TelemetryRow label="Timezone" value={selected.timezone || 'UTC'} />
              </TelemetryCard>

              <TelemetryCard title="Hardware, CPU, RAM & WebGL GPU" icon="cpu">
                <TelemetryRow label="Device Model" value={selected.deviceModel || selected.deviceCategory} />
                <TelemetryRow label="Operating System" value={selected.osName || 'Unknown'} />
                <TelemetryRow label="Browser" value={selected.browserName || 'Unknown'} />
                <TelemetryRow
                  label="CPU & Memory"
                  value={`${selected.cpuCores ?? '?'} Logical Cores · ${selected.ramGb ?? '?'} GB RAM`}
                />
                <TelemetryRow label="WebGL GPU" value={selected.webglGpu || 'Software Renderer'} />
                <TelemetryRow label="Display & Input" value={selected.displayInfo || '—'} />
                <TelemetryRow
                  label="Battery Telemetry"
                  value={
                    selected.batteryLevel !== null
                      ? `${selected.batteryLevel}% (${selected.batteryCharging ? 'Charging' : 'On Battery'})`
                      : 'N/A (Desktop/AC)'
                  }
                />
              </TelemetryCard>

              <TelemetryCard title="Search Intent & Navigation Trail" icon="explore">
                <TelemetryRow label="Referrer Source" value={selected.referrerSource || 'Direct'} />
                <TelemetryRow label="Search Query" value={selected.searchQuery || 'Direct / Organic'} highlight="primary" />
                <TelemetryRow label="Landing Page" value={selected.landingPage} mono />
                <TelemetryRow label="Active Page" value={selected.activePage} mono highlight="emerald" />
                <TelemetryRow
                  label="Session Duration"
                  value={`${formatDuration(selected.durationSec)} (${
                    Array.isArray(selected.pagesVisited) ? selected.pagesVisited.length : 1
                  } pages)`}
                />

                <div className="mt-3 border-t border-line pt-2.5">
                  <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-muted">
                    Pages Visited in Session
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {(Array.isArray(selected.pagesVisited) ? selected.pagesVisited : []).map((step) => (
                      <span
                        key={`${step.order}-${step.path}`}
                        className="rounded-md border border-line bg-surface-1 px-2 py-0.5 font-mono text-[11px] text-fg"
                      >
                        {step.order}. {step.path}
                      </span>
                    ))}
                  </div>
                </div>
              </TelemetryCard>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function TelemetryCard({
  title,
  icon,
  children,
}: {
  title: string;
  icon: Parameters<typeof Icon>[0]['name'];
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-line bg-surface-2 p-3.5">
      <div className="mb-2.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-primary">
        <Icon name={icon} size="sm" />
        <span>{title}</span>
      </div>
      <dl className="space-y-1.5 text-xs">{children}</dl>
    </div>
  );
}

function TelemetryRow({
  label,
  value,
  mono,
  highlight,
}: {
  label: string;
  value: string;
  mono?: boolean;
  highlight?: 'emerald' | 'primary';
}) {
  return (
    <div className="flex flex-col gap-0.5 py-0.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
      <dt className="shrink-0 text-muted">{label}:</dt>
      <dd
        className={cn(
          'min-w-0 font-semibold break-words sm:text-right',
          mono && 'font-mono text-[11px]',
          highlight === 'emerald' ? 'text-emerald-400' : highlight === 'primary' ? 'text-primary' : 'text-fg',
        )}
      >
        {value}
      </dd>
    </div>
  );
}
