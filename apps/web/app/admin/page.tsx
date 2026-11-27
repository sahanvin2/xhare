'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Badge, Button } from '@xhare/ui';
import { StatCard } from '@/components/StatCard';
import {
  AreaTrendChart,
  DonutSplitChart,
  DualBarChart,
  HorizontalDistributionBars,
  type DailyPoint,
} from '@/components/AdminCharts';
import { adminFetch, useAdminToken } from '@/lib/admin-api';

interface OverviewResponse {
  kpis: {
    totalUsers: number;
    newUsers7d: number;
    staffOfficersCount: number;
    totalVideos: number;
    publishedVideos: number;
    totalViews: number;
    totalWatchHours: number;
    avgCompletionRate: number;
    avgRating: number;
    totalRatings: number;
    totalCoinsCirculating: number;
    paidOrdersCount: number;
    grossUsd: number;
    grossLkr: number;
    creatorShareCoins: number;
    platformShareCoins: number;
    openReports: number;
    openAppeals: number;
    openDmca: number;
    onlineVisitors: number;
    totalArticleDownloads?: number;
    totalVideoDownloads?: number;
  };
  recentDownloads?: Array<{
    id: string;
    type: string;
    targetId: string;
    title: string;
    label: string;
    provider: string;
    username: string;
    displayName: string;
    deviceType: string;
    createdAt: string;
  }>;
  recentSignups?: Array<{
    id: string;
    username: string;
    displayName: string;
    email: string;
    location: string;
    createdAt: string;
    lastLoginAt: string | null;
  }>;
  dailySeries: DailyPoint[];
  ratingHistogram: Record<number, number>;
  mostWatchedVideos: Array<{
    id: string;
    title: string;
    viewCount: number;
    likeCount: number;
    averageRating: number;
    completionRate: number;
    author: { username: string; displayName: string };
  }>;
  uploaders: Array<{
    id: string;
    username: string;
    displayName: string;
    role: string;
    videoCount: number;
    totalViews: number;
    earnedCoins70: number;
  }>;
  officers: Array<{
    id: string;
    username: string;
    displayName: string;
    roles: string[];
    reportsHandled: number;
    moderationActions: number;
  }>;
  recentAudit: Array<{
    id: string;
    actor: string;
    action: string;
    entityType: string;
    createdAt: string;
  }>;
  visitorTelemetry?: {
    mobileAppCount: number;
    mobileWebCount: number;
    desktopCount: number;
    platforms: Array<{ name: string; count: number }>;
    topCities: Array<{ name: string; count: number }>;
    topCountries: Array<{ name: string; count: number }>;
    recentVisitors: Array<{
      sessionId: string;
      userDisplayName: string;
      city: string;
      country: string;
      deviceModel: string;
      osName: string;
      browserName: string;
      clientPlatform: string;
      activePage: string;
      online: boolean;
      lastSeenAt: string;
    }>;
  } | null;
}

export default function AdminDashboardPage() {
  const token = useAdminToken();
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      setError(null);
      const res = await adminFetch<OverviewResponse>('/admin/analytics/comprehensive', token);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in with an Admin or Officer API token.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const k = data?.kpis;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-fg">Platform Overview &amp; Command Center</h1>
          <p className="text-sm text-muted">
            Real-time Xhare database analytics, live visitors, abuse officers, video ratings, and 60/40 monetization.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/admin/visitors">
            <Button size="sm" variant="secondary" leftIcon="radar">
              Live Visitors ({k?.onlineVisitors ?? 0})
            </Button>
          </Link>
          <Button size="sm" onClick={load} loading={loading}>
            Refresh
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-fg">
          {error} — Make sure you signed in via <Link href="/login" className="underline">/login</Link> (`@sahan` / Google Super Admin).
        </div>
      )}

      {/* Top KPI Grid */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Online Visitors" value={k?.onlineVisitors ?? 0} icon="radar" trend="Live 120s window" />
        <StatCard
          label="Total Views"
          value={(k?.totalViews ?? 0).toLocaleString()}
          icon="eye"
          trend={`${k?.totalWatchHours ?? 0} watch hrs`}
        />
        <StatCard
          label="Avg Video Rating"
          value={k?.avgRating ? `${k.avgRating} ★` : '—'}
          icon="star"
          trend={`${k?.totalRatings ?? 0} total ratings`}
        />
        <StatCard
          label="Open Abuse Reports"
          value={k?.openReports ?? 0}
          icon="flag"
          trend={`${k?.openAppeals ?? 0} appeals · ${k?.openDmca ?? 0} DMCA`}
        />
        <StatCard
          label="Registered Users"
          value={k?.totalUsers ?? 0}
          icon="following"
          trend={`+${k?.newUsers7d ?? 0} in 7 days`}
        />
        <StatCard
          label="Videos Uploaded"
          value={k?.totalVideos ?? 0}
          icon="videoFile"
          trend={`${k?.publishedVideos ?? 0} published`}
        />
        <StatCard
          label="Paid PayHere Orders"
          value={k?.paidOrdersCount ?? 0}
          icon="invoice"
          trend={`$${k?.grossUsd ?? 0} USD · LKR ${k?.grossLkr ?? 0}`}
        />
        <StatCard
          label="Staff & Officers"
          value={k?.staffOfficersCount ?? 0}
          icon="shield"
          trend="Moderation & Admin team"
        />
      </div>

      {/* Download & Signup Tracking Row */}
      {data && (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="rounded-xl border border-line bg-surface-1 p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-fg">
                Article File &amp; Video Downloads ({(k?.totalArticleDownloads ?? 0) + (k?.totalVideoDownloads ?? 0)} tracked)
              </h2>
              <span className="text-xs text-muted">
                {k?.totalArticleDownloads ?? 0} article files · {k?.totalVideoDownloads ?? 0} videos
              </span>
            </div>
            <div className="space-y-2">
              {!data.recentDownloads || data.recentDownloads.length === 0 ? (
                <p className="text-xs text-muted">Download events from articles and videos appear here in real time.</p>
              ) : (
                data.recentDownloads.slice(0, 6).map((d) => (
                  <div key={d.id} className="flex items-center justify-between gap-2 rounded-lg bg-surface-2 px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-fg">{d.title}</p>
                      <p className="truncate text-xs text-muted">
                        @{d.username} · {d.label} ({d.provider}) · {d.deviceType}
                      </p>
                    </div>
                    <Badge variant={d.type === 'VIDEO' ? 'creator' : 'default'}>
                      {d.type === 'VIDEO' ? 'VIDEO' : 'ARTICLE'}
                    </Badge>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="rounded-xl border border-line bg-surface-1 p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-fg">Recent Signups &amp; Logins ({k?.totalUsers ?? 0} total)</h2>
              <Link href="/admin/users" className="text-xs font-semibold text-accent hover:underline">
                All users
              </Link>
            </div>
            <div className="space-y-2">
              {(data.recentSignups ?? []).slice(0, 6).map((u) => (
                <div key={u.id} className="flex items-center justify-between gap-2 rounded-lg bg-surface-2 px-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-fg">
                      {u.displayName} <span className="text-xs font-normal text-muted">@{u.username}</span>
                    </p>
                    <p className="truncate text-xs text-muted">
                      {u.email} · {u.location} · Joined {new Date(u.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <span className="shrink-0 text-[11px] font-semibold text-accent">
                    {u.lastLoginAt ? `Active ${new Date(u.lastLoginAt).toLocaleDateString()}` : 'Signed up'}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Charts Row */}
      {data && (
        <div className="grid gap-4 lg:grid-cols-2">
          <AreaTrendChart data={data.dailySeries} dataKey="views" label="Video Views Trajectory" color="#fe2c55" />
          <AreaTrendChart
            data={data.dailySeries}
            dataKey="revenueCoins"
            label="Coin & Gift Volume Trajectory"
            color="#25f4ee"
          />
          <DualBarChart data={data.dailySeries} />
          <DonutSplitChart
            title="Gift Economics Split (60% Creator / 40% Platform)"
            segments={[
              { label: 'Creator Payouts (60%)', value: k?.creatorShareCoins ?? 0, color: '#34d399' },
              { label: 'Platform Revenue (40%)', value: k?.platformShareCoins ?? 0, color: '#fe2c55' },
            ]}
          />
        </div>
      )}

      {/* Live Visitor Locations & Device Platforms (Web + Android Mobile App) */}
      {data?.visitorTelemetry && (
        <div className="grid gap-4 lg:grid-cols-2">
          <HorizontalDistributionBars
            title="Active Platforms & Top Locations (Web + Mobile App)"
            barClass="bg-accent"
            items={[
              ...(data.visitorTelemetry.platforms ?? []).map((p) => ({
                label: `Device: ${p.name}`,
                value: p.count,
                subtitle: 'sessions',
              })),
              ...(data.visitorTelemetry.topCities ?? []).slice(0, 4).map((c) => ({
                label: `City: ${c.name}`,
                value: c.count,
                subtitle: 'sessions',
              })),
            ]}
          />

          <section className="rounded-xl border border-line bg-surface-1 p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-fg">
                Live Users by Location &amp; Device ({data.visitorTelemetry.mobileAppCount} App ·{' '}
                {data.visitorTelemetry.mobileWebCount} Mobile Web · {data.visitorTelemetry.desktopCount} Desktop)
              </h2>
              <Link href="/admin/visitors" className="text-xs font-semibold text-accent hover:underline">
                Full live map
              </Link>
            </div>
            <div className="space-y-2">
              {data.visitorTelemetry.recentVisitors.length === 0 ? (
                <p className="text-xs text-muted">Waiting for live sessions from Web or Android App...</p>
              ) : (
                data.visitorTelemetry.recentVisitors.slice(0, 5).map((v) => (
                  <div key={v.sessionId} className="flex items-center justify-between gap-2 rounded-lg bg-surface-2 px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-fg">
                        {v.online ? '🟢 ' : '⚪ '}
                        {v.userDisplayName}
                      </p>
                      <p className="truncate text-xs text-muted">
                        {v.city}, {v.country} · {v.deviceModel} · {v.osName}
                      </p>
                    </div>
                    <Badge variant={v.clientPlatform === 'Android App' ? 'creator' : 'default'}>
                      {v.clientPlatform}
                    </Badge>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {/* Most Watched, Top Uploaders, Rating Breakdown & Officers */}
      {data && (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="rounded-xl border border-line bg-surface-1 p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-fg">Most Watched Videos</h2>
              <Link href="/admin/analytics" className="text-xs font-semibold text-accent hover:underline">
                Full analytics
              </Link>
            </div>
            <div className="space-y-2">
              {data.mostWatchedVideos.slice(0, 5).map((v, idx) => (
                <div key={v.id} className="flex items-center justify-between gap-3 rounded-lg bg-surface-2 px-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-fg">
                      {idx + 1}. {v.title}
                    </p>
                    <p className="text-xs text-muted">
                      @{v.author.username} · {v.completionRate}% avg completion
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-bold text-fg">{v.viewCount.toLocaleString()} views</p>
                    <p className="text-[11px] text-amber-400">
                      {v.averageRating > 0 ? `${v.averageRating} ★` : 'No rating'}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <HorizontalDistributionBars
            title="Star Ratings Breakdown (1★ – 5★)"
            barClass="bg-amber-400"
            items={[5, 4, 3, 2, 1].map((star) => ({
              label: `${star} Star${star > 1 ? 's' : ''}`,
              value: data.ratingHistogram[star] ?? 0,
            }))}
          />

          <section className="rounded-xl border border-line bg-surface-1 p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-fg">Creators &amp; Video Uploaders</h2>
              <Link href="/admin/videos" className="text-xs font-semibold text-accent hover:underline">
                Manage videos
              </Link>
            </div>
            <div className="space-y-2">
              {data.uploaders.slice(0, 5).map((u) => (
                <div key={u.id} className="flex items-center justify-between rounded-lg bg-surface-2 px-3 py-2 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-fg">
                      {u.displayName} <span className="text-xs font-normal text-muted">@{u.username}</span>
                    </p>
                    <p className="text-xs text-muted">
                      {u.videoCount} videos · {u.totalViews.toLocaleString()} views · {u.earnedCoins70} earned coins
                    </p>
                  </div>
                  <Badge variant={u.role === 'SUPER_ADMIN' ? 'creator' : 'default'}>{u.role}</Badge>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-line bg-surface-1 p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-fg">Trust, Safety &amp; Admin Officers</h2>
              <Link href="/admin/users" className="text-xs font-semibold text-accent hover:underline">
                Assign officers
              </Link>
            </div>
            <div className="space-y-2">
              {data.officers.map((off) => (
                <div key={off.id} className="flex items-center justify-between rounded-lg bg-surface-2 px-3 py-2 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-fg">
                      {off.displayName} <span className="text-xs font-normal text-muted">@{off.username}</span>
                    </p>
                    <p className="text-xs text-muted">
                      {off.reportsHandled} reports resolved · {off.moderationActions} mod actions
                    </p>
                  </div>
                  <Badge variant="creator">{off.roles[0] ?? 'STAFF'}</Badge>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
