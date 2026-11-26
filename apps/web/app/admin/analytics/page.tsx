'use client';

import { useEffect, useState } from 'react';
import { Badge, Button, Icon } from '@xhare/ui';
import { AreaTrendChart, HorizontalDistributionBars, type DailyPoint } from '@/components/AdminCharts';
import { SriLankaDottedMap } from '@/components/SriLankaDottedMap';
import { adminFetch, useAdminToken } from '@/lib/admin-api';

interface ComprehensiveData {
  kpis: {
    totalViews: number;
    totalWatchHours: number;
    avgCompletionRate: number;
    avgRating: number;
    totalRatings: number;
  };
  countryTraffic?: Array<{ name: string; views: number }>;
  cityTraffic?: Array<{ name: string; views: number }>;
  dailySeries: DailyPoint[];
  ratingHistogram: Record<number, number>;
  mostWatchedVideos: Array<{
    id: string;
    title: string;
    category: string;
    viewCount: number;
    likeCount: number;
    commentCount: number;
    shareCount: number;
    completionRate: number;
    totalWatchTimeMs: number;
    averageRating: number;
    ratingCount: number;
    author: { username: string; displayName: string };
  }>;
  topRatedVideos: Array<{
    id: string;
    title: string;
    averageRating: number;
    ratingCount: number;
    viewCount: number;
    author: { username: string; displayName: string };
  }>;
  uploaders: Array<{
    id: string;
    username: string;
    displayName: string;
    role: string;
    videoCount: number;
    followerCount: number;
    totalViews: number;
    totalLikes: number;
    earnedCoins70: number;
  }>;
  recentSearches: Array<{ id: string; query: string; resultCount: number; createdAt: string }>;
}

export default function AdminAnalyticsPage() {
  const token = useAdminToken();
  const [data, setData] = useState<ComprehensiveData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await adminFetch<ComprehensiveData>('/admin/analytics/comprehensive', token);
      setData(res);
    } catch {}
    setLoading(false);
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-fg">Traffic, Most Watched &amp; Video Ratings</h1>
          <p className="text-sm text-muted">
            Detailed view trends, watch completion rates, 1–5 star viewer ratings, search queries, and creator upload performance.
          </p>
        </div>
        <Button size="sm" onClick={load} loading={loading}>
          Refresh
        </Button>
      </div>

      {data && (
        <>
          <SriLankaDottedMap
            cities={(data.cityTraffic ?? []).map((c) => ({ name: c.name, count: c.views }))}
            countries={(data.countryTraffic ?? []).map((c) => ({ name: c.name, count: c.views }))}
            title="Platform Traffic Map — Sri Lanka"
            subtitle="Verified platform-wide video views mapped by Sri Lanka district"
            metricLabel="views"
          />

          <div className="grid gap-4 lg:grid-cols-2">
            <AreaTrendChart data={data.dailySeries} dataKey="views" label="Daily Watch Views" color="#fe2c55" />
            <AreaTrendChart data={data.dailySeries} dataKey="uploads" label="Daily Video Uploads" color="#25f4ee" />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <HorizontalDistributionBars
              title="Most Watched Videos (Views)"
              barClass="bg-primary"
              items={data.mostWatchedVideos.map((v) => ({
                label: `${v.title} (@${v.author.username})`,
                value: v.viewCount,
                subtitle: `· ${v.completionRate}% avg watch`,
              }))}
            />
            <HorizontalDistributionBars
              title="Star Rating Distribution (All Videos)"
              barClass="bg-amber-400"
              items={[5, 4, 3, 2, 1].map((s) => ({
                label: `${s} ★ Stars`,
                value: data.ratingHistogram[s] ?? 0,
              }))}
            />
          </div>

          <section className="overflow-x-auto rounded-xl border border-line bg-surface-1 p-4">
            <h2 className="mb-3 text-sm font-semibold text-fg">Top Rated &amp; Highest Engagement Videos</h2>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-line text-muted">
                  <th className="py-2 pr-3">Video</th>
                  <th className="py-2 pr-3">Uploader</th>
                  <th className="py-2 pr-3">Views</th>
                  <th className="py-2 pr-3">Completion</th>
                  <th className="py-2 pr-3">Avg Rating</th>
                  <th className="py-2">Ratings Count</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.topRatedVideos.map((v) => (
                  <tr key={v.id}>
                    <td className="py-2.5 pr-3 font-semibold text-fg">{v.title}</td>
                    <td className="py-2.5 pr-3 text-muted">@{v.author.username}</td>
                    <td className="py-2.5 pr-3 tabular-nums text-fg">{v.viewCount.toLocaleString()}</td>
                    <td className="py-2.5 pr-3 text-fg">
                      {data.mostWatchedVideos.find((m) => m.id === v.id)?.completionRate ?? 0}%
                    </td>
                    <td className="py-2.5 pr-3 font-bold text-amber-400">
                      <span className="inline-flex items-center gap-1">
                        <Icon name="star" solid size="sm" />
                        {v.averageRating || '—'}
                      </span>
                    </td>
                    <td className="py-2.5 text-muted">{v.ratingCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="overflow-x-auto rounded-xl border border-line bg-surface-1 p-4">
            <h2 className="mb-3 text-sm font-semibold text-fg">Creator &amp; Uploader Leaderboard</h2>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-line text-muted">
                  <th className="py-2 pr-3">Creator / Uploader</th>
                  <th className="py-2 pr-3">Role</th>
                  <th className="py-2 pr-3">Videos Uploaded</th>
                  <th className="py-2 pr-3">Total Views</th>
                  <th className="py-2 pr-3">Likes</th>
                  <th className="py-2">Earned Coins (60%)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.uploaders.map((u) => (
                  <tr key={u.id}>
                    <td className="py-2.5 pr-3 font-semibold text-fg">
                      {u.displayName} <span className="text-muted">@{u.username}</span>
                    </td>
                    <td className="py-2.5 pr-3">
                      <Badge variant="default">{u.role}</Badge>
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums text-fg">{u.videoCount}</td>
                    <td className="py-2.5 pr-3 tabular-nums text-fg">{u.totalViews.toLocaleString()}</td>
                    <td className="py-2.5 pr-3 tabular-nums text-fg">{u.totalLikes.toLocaleString()}</td>
                    <td className="py-2.5 font-bold text-emerald-400">{u.earnedCoins70.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}
