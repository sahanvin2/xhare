'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';

import {
  Badge,
  Button,
  EmptyState,
  Icon,
  IconButton,
  Select,
  Skeleton,
  controlClass,
  useToast,
  type IconName,
} from '@xhare/ui';

import { EditVideoModal, type EditableVideoTarget } from '@/components/EditVideoModal';
import { InlineChart } from '@/components/InlineChart';
import { PageShell } from '@/components/PageShell';
import { SriLankaDottedMap } from '@/components/SriLankaDottedMap';
import { StudioDiscoveryPanel } from '@/components/discovery/StudioDiscoveryPanel';
import { StudioMusicAnalyticsPanel } from '@/components/StudioMusicAnalyticsPanel';
import { StatCard } from '@/components/StatCard';
import { getApiBase } from '@/lib/api-base';
import { useAuth } from '@/lib/store';
import { cn, formatCount, formatDuration } from '@/lib/utils';

type StudioSection =
  | 'dashboard'
  | 'analytics'
  | 'music'
  | 'traffic'
  | 'content'
  | 'posts'
  | 'planner'
  | 'comments'
  | 'monetization'
  | 'copyright'
  | 'settings';

const NAV_GROUPS: Array<{
  group: string;
  items: Array<{ id: StudioSection; label: string; icon: IconName }>;
}> = [
  {
    group: 'Overview',
    items: [{ id: 'dashboard', label: 'Home', icon: 'grid' }],
  },
  {
    group: 'Insights & Results',
    items: [
      { id: 'analytics', label: 'Video Results', icon: 'analytics' },
      { id: 'music', label: 'Music Analytics', icon: 'headphones' },
      { id: 'posts', label: 'Post & Article Results', icon: 'posts' },
      { id: 'traffic', label: 'Traffic Heatmap', icon: 'globe' },
    ],
  },
  {
    group: 'Content',
    items: [
      { id: 'content', label: 'Video Library', icon: 'upload' },
      { id: 'planner', label: 'Planner & Schedule', icon: 'calendar' },
    ],
  },
  {
    group: 'Engagement',
    items: [{ id: 'comments', label: 'Comments Manager', icon: 'comment' }],
  },
  {
    group: 'Monetization & Tools',
    items: [
      { id: 'monetization', label: 'Earnings', icon: 'wallet' },
      { id: 'copyright', label: 'Copyright', icon: 'shield' },
      { id: 'settings', label: 'Settings', icon: 'settings' },
    ],
  },
];

interface StudioVideoRow extends EditableVideoTarget {
  id: string;
  title: string;
  caption: string;
  hashtags: string[];
  categoryName?: string | null;
  durationMs: number;
  kind: string;
  thumbUrl?: string;
  videoUrl?: string;
  resolutions?: string[];
  encodingReady: boolean;
  views: number;
  impressions: number;
  avgWatchDurationMs: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  completionRate: number;
  status: 'PUBLISHED' | 'DRAFT' | 'SCHEDULED' | 'PROCESSING' | 'REMOVED' | string;
  visibility: string;
  pinned: boolean;
  scheduledAt: string | null;
  createdAt: string;
}

interface StudioViewEvent {
  id: string;
  videoId: string;
  videoTitle: string;
  source: string;
  deviceType: string;
  country: string;
  city: string;
  createdAt: string;
}

interface VideoTrafficSummaryRow {
  videoId: string;
  videoTitle: string;
  views: number;
  topSource: string;
  topDevice: string;
  topCity: string;
  lastActivityAt: string;
}

interface DailyPoint {
  date: string;
  label: string;
  views: number;
  watchTimeSec: number;
}

interface HourlyPoint {
  hour: number;
  label: string;
  views: number;
}

interface PlannedVideoItem {
  id: string;
  title: string;
  scheduledAt: string;
  thumbKey?: string | null;
  durationMs?: number;
  kind?: string;
  categoryName?: string | null;
  encodingReady?: boolean;
  resolutions?: string[];
}

interface ProcessingVideoItem {
  id: string;
  title: string;
  thumbKey?: string | null;
  status: string;
  durationMs?: number;
  createdAt: string;
}

interface TopVideoItem {
  id: string;
  title: string;
  thumbKey?: string | null;
  durationMs: number;
  status: string;
  views: number;
  impressions: number;
  avgWatchDurationMs: number;
  completionRate: number;
  likes: number;
  comments: number;
  shares: number;
}

interface StudioDashboardData {
  videoCount: number;
  statusCounts: {
    total: number;
    published: number;
    scheduled: number;
    processing: number;
    draft: number;
  };
  totalImpressions: number;
  uniqueViewers: number;
  totalViews: number;
  ctrPercent: number;
  totalLikes: number;
  totalComments: number;
  totalShares: number;
  totalSaves: number;
  totalWatchTimeMs: number;
  avgWatchDurationMs: number;
  avgCompletionRate: number;
  followers: number;
  coinBalance: number;
  totalEarnedCoins: number;
  creatorEarningsUsd: number;
  geoCountries: Array<{ name: string; views: number }>;
  geoCities: Array<{ name: string; views: number }>;
  devices: Array<{ name: string; views: number }>;
  trafficSources: Array<{ source: string; views: number }>;
  rangeDays: number;
  viewsGrowthPct: number;
  dailySeries: DailyPoint[];
  hourlyActivity: HourlyPoint[];
  demographics: {
    ageGroups: Array<{ label: string; count: number }>;
    genders: Array<{ label: string; count: number }>;
  };
  plannedVideos: PlannedVideoItem[];
  processingVideos: ProcessingVideoItem[];
  topVideos: TopVideoItem[];
  recentComments: StudioCommentRow[];
  recentViewEvents: StudioViewEvent[];
  sourceGeoMap?: Record<string, Array<{ name: string; views: number }>>;
  videoTrafficSummary?: VideoTrafficSummaryRow[];
  viewFormula: string;
}

interface StudioVideoAnalyticsData {
  impressions: number;
  views: number;
  uniqueViewers: number;
  ctrPercent: number;
  watchTimeMs: number;
  avgWatchDurationMs: number;
  completionRate: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  engagementRate: number;
  ratingAverage: number;
  ratingTotal: number;
  dailySeries: DailyPoint[];
  hourlyActivity: HourlyPoint[];
  retention: Array<{ bucket: string; count: number; pct: number }>;
  trafficSources: Array<{ source: string; views: number }>;
  geoCountries: Array<{ name: string; views: number }>;
  geoCities: Array<{ name: string; views: number }>;
  devices: Array<{ name: string; views: number }>;
  demographics: {
    ageGroups: Array<{ label: string; count: number }>;
    genders: Array<{ label: string; count: number }>;
  };
  recentViewEvents: StudioViewEvent[];
  viewFormula: string;
}

interface StudioCommentRow {
  id: string;
  videoId: string;
  videoTitle: string;
  body: string;
  authorUsername: string;
  authorName: string;
  createdAt: string;
}

interface StudioCopyrightData {
  claims: Array<{ id: string; status: string; claimantName: string; video?: { id: string; caption?: string } }>;
  strikes: Array<{ id: string; severity: string; reason: string; createdAt: string }>;
}

const STATUS_BADGE: Record<string, 'default' | 'live' | 'creator'> = {
  PUBLISHED: 'creator',
  DRAFT: 'default',
  SCHEDULED: 'live',
  PROCESSING: 'live',
};

function resolveMediaUrl(key?: string | null): string | undefined {
  if (!key) return undefined;
  if (key.startsWith('/') || key.startsWith('http://') || key.startsWith('https://')) return key;
  return `${getApiBase()}/media/view?key=${encodeURIComponent(key)}`;
}

function mapDbVideo(v: any): StudioVideoRow {
  const apiBase = getApiBase();
  const assets: Array<{ type: string; key: string; url: string }> = Array.isArray(v.assets) ? v.assets : [];
  const hlsAsset = assets.find((a) => a.type === 'hls');
  const rawAsset = assets.find((a) => a.type === 'raw' || a.type === 'mp4');
  const resolutions = assets
    .filter((a) => typeof a.type === 'string' && a.type.startsWith('hls_'))
    .map((a) => a.type.replace(/^hls_/, ''))
    .sort((a, b) => parseInt(b, 10) - parseInt(a, 10));
  const encodingReady = !hlsAsset || resolutions.length > 0;
  const thumbUrl = resolveMediaUrl(v.thumbKey);
  const videoUrl =
    v.hlsKey && (v.hlsKey.startsWith('http://') || v.hlsKey.startsWith('https://'))
      ? v.hlsKey
      : rawAsset?.key
        ? rawAsset.key.startsWith('/')
          ? rawAsset.key
          : `${apiBase}/media/view?key=${encodeURIComponent(rawAsset.key)}`
        : undefined;
  const tags = Array.isArray(v.hashtags)
    ? v.hashtags.map((h: any) => h?.hashtag?.name || h?.name).filter(Boolean)
    : [];

  return {
    id: v.id,
    title: v.title || v.caption?.slice(0, 60) || 'Untitled Video',
    caption: v.caption || '',
    hashtags: tags,
    categoryName: v.category?.name ?? null,
    durationMs: Number(v.durationMs ?? 0),
    kind: v.kind || 'SHORT',
    thumbUrl,
    videoUrl,
    resolutions,
    encodingReady,
    soundId: v.soundId ?? null,
    allowComments: v.allowComments ?? true,
    allowDuet: v.allowDuet ?? true,
    allowStitch: v.allowStitch ?? true,
    allowDownload: v.allowSave ?? true,
    isPinned: Boolean(v.isPinned),
    views: Number(v.stats?.viewCount ?? 0),
    impressions: Math.max(Number(v.stats?.impressionCount ?? 0), Number(v.stats?.viewCount ?? 0)),
    avgWatchDurationMs: Number(v.stats?.averageWatchDurationMs ?? 0),
    likes: Number(v.stats?.likeCount ?? 0),
    comments: Number(v.stats?.commentCount ?? 0),
    shares: Number(v.stats?.shareCount ?? 0),
    saves: Number(v.stats?.saveCount ?? 0),
    completionRate: Number(v.stats?.completionRate ?? 0),
    status: v.status || 'PUBLISHED',
    visibility: v.visibility || 'PUBLIC',
    pinned: Boolean(v.isPinned),
    scheduledAt: v.scheduledAt ?? null,
    createdAt: v.createdAt || new Date().toISOString(),
  };
}

function formatWatchMinutesSeconds(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins === 0) return `${secs}s`;
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

function toLocalDateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatTimeUntil(iso: string): string {
  const diff = new Date(iso).getTime() - Date.now();
  if (diff <= 0) return 'Launching soon';
  const days = Math.floor(diff / 86_400_000);
  const hrs = Math.floor((diff % 86_400_000) / 3_600_000);
  const mins = Math.floor((diff % 3_600_000) / 60_000);
  if (days > 0) return `In ${days}d ${hrs}h`;
  if (hrs > 0) return `In ${hrs}h ${mins}m`;
  return `In ${Math.max(1, mins)}m`;
}

function StudioInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const toast = useToast();
  const queryClient = useQueryClient();
  const me = useAuth((s) => s.me);
  const accessToken = useAuth((s) => s.accessToken);
  const ensureAccessToken = useAuth((s) => s.ensureAccessToken);
  const isLoggedIn = useAuth((s) => s.isLoggedIn);

  const [mounted, setMounted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [section, setSection] = useState<StudioSection>('dashboard');
  const [chartMetric, setChartMetric] = useState<'views' | 'watchTime'>('views');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [selectedVideoId, setSelectedVideoId] = useState<string>('all');
  const [rangeDays, setRangeDays] = useState<number>(28);
  const [videoAnalytics, setVideoAnalytics] = useState<StudioVideoAnalyticsData | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);

  // Content Library filters
  const [contentSearch, setContentSearch] = useState('');
  const [contentStatusFilter, setContentStatusFilter] = useState<string>('ALL');
  const [contentSort, setContentSort] = useState<'newest' | 'views' | 'watch'>('newest');

  // Traffic Log filters
  const [trafficSearch, setTrafficSearch] = useState('');
  const [trafficSourceFilter, setTrafficSourceFilter] = useState<string>('ALL');

  // Comments Manager filter
  const [commentVideoFilter, setCommentVideoFilter] = useState<string>('ALL');
  const [commentSearch, setCommentSearch] = useState('');

  // Live encoding progress cache for processing videos
  const [liveEncodingMap, setLiveEncodingMap] = useState<Record<string, { progress: number; isReady: boolean }>>({});

  const [dashboard, setDashboard] = useState<StudioDashboardData>({
    videoCount: 0,
    statusCounts: { total: 0, published: 0, scheduled: 0, processing: 0, draft: 0 },
    totalImpressions: 0,
    uniqueViewers: 0,
    totalViews: 0,
    ctrPercent: 0,
    totalLikes: 0,
    totalComments: 0,
    totalShares: 0,
    totalSaves: 0,
    totalWatchTimeMs: 0,
    avgWatchDurationMs: 0,
    avgCompletionRate: 0,
    followers: 0,
    coinBalance: 0,
    totalEarnedCoins: 0,
    creatorEarningsUsd: 0,
    geoCountries: [],
    geoCities: [],
    devices: [],
    trafficSources: [],
    rangeDays: 28,
    viewsGrowthPct: 0,
    dailySeries: [],
    hourlyActivity: [],
    demographics: { ageGroups: [], genders: [] },
    plannedVideos: [],
    processingVideos: [],
    topVideos: [],
    recentComments: [],
    recentViewEvents: [],
    viewFormula:
      '1 Impression = video card rendered >=50% · 1 Qualified View = continuous playback >=1.5s · Watch Time = exact sum of playback durations.',
  });
  const [rows, setRows] = useState<StudioVideoRow[]>([]);
  const [comments, setComments] = useState<StudioCommentRow[]>([]);
  const [copyright, setCopyright] = useState<StudioCopyrightData>({ claims: [], strikes: [] });
  const [postsSummary, setPostsSummary] = useState<{
    totalPosts: number;
    totalArticles: number;
    totalVideoPosts: number;
    totalViews: number;
    totalReads: number;
    avgReadDurationSec: number;
    readCompletionPct: number;
    totalLikes: number;
    totalComments: number;
    totalShares: number;
    totalSaves: number;
    categories: Array<{ name: string; count: number; views: number }>;
    items: Array<{
      id: string;
      kind: string;
      title: string;
      subtitle: string;
      category: string;
      readTimeMin: number;
      viewCount: number;
      readCount: number;
      likeCount: number;
      commentCount: number;
      shareCount: number;
      createdAt: string;
    }>;
  }>({
    totalPosts: 0,
    totalArticles: 0,
    totalVideoPosts: 0,
    totalViews: 0,
    totalReads: 0,
    avgReadDurationSec: 0,
    readCompletionPct: 0,
    totalLikes: 0,
    totalComments: 0,
    totalShares: 0,
    totalSaves: 0,
    categories: [],
    items: [],
  });

  const [linkAnalytics, setLinkAnalytics] = useState<{
    videoSummary: {
      totalVideos: number;
      totalImpressions: number;
      totalViews: number;
      totalLinkClicks: number;
      overallLinkCtrPct: number;
    };
    postSummary: {
      totalPosts: number;
      totalViews: number;
      totalReads: number;
      totalLinkClicks: number;
      overallLinkCtrPct: number;
    };
    monetizationReal: {
      earnedCoins: number;
      earnedUsd: number;
      effectiveRpmUsd: number;
    };
    videoLinks: Array<{
      targetId: string;
      targetTitle: string;
      label: string;
      url: string;
      impressions: number;
      views: number;
      clicks: number;
      ctrPct: number;
    }>;
    postLinks: Array<{
      targetId: string;
      targetTitle: string;
      label: string;
      url: string;
      provider: string;
      views: number;
      reads: number;
      clicks: number;
      ctrPct: number;
    }>;
  }>({
    videoSummary: {
      totalVideos: 0,
      totalImpressions: 0,
      totalViews: 0,
      totalLinkClicks: 0,
      overallLinkCtrPct: 0,
    },
    postSummary: {
      totalPosts: 0,
      totalViews: 0,
      totalReads: 0,
      totalLinkClicks: 0,
      overallLinkCtrPct: 0,
    },
    monetizationReal: {
      earnedCoins: 0,
      earnedUsd: 0,
      effectiveRpmUsd: 0,
    },
    videoLinks: [],
    postLinks: [],
  });

  const [editingVideo, setEditingVideo] = useState<StudioVideoRow | null>(null);
  const [replyTargetId, setReplyTargetId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');

  useEffect(() => {
    setMounted(true);
    const paramVideo = searchParams?.get('video');
    const paramTab = (searchParams?.get('tab') || searchParams?.get('section')) as StudioSection | null;
    if (paramVideo) {
      setSelectedVideoId(paramVideo);
      setSection('analytics');
    } else if (paramTab && NAV_GROUPS.some((g) => g.items.some((i) => i.id === paramTab))) {
      setSection(paramTab);
    }
  }, [searchParams]);

  const loadStudioPosts = useCallback(async () => {
    try {
      const apiBase = getApiBase();
      const uid = encodeURIComponent(me?.id ?? 'usr_sahan');
      const [res, linkRes] = await Promise.all([
        fetch(`${apiBase}/posts/studio-summary?userId=${uid}`, { credentials: 'include' }),
        fetch(`${apiBase}/studio/link-analytics?userId=${uid}`, { credentials: 'include' }),
      ]);
      if (res.ok) {
        const raw = await res.json();
        const data = raw?.data ?? raw;
        if (data && typeof data.totalPosts === 'number') {
          setPostsSummary(data);
        }
      }
      if (linkRes.ok) {
        const rawLink = await linkRes.json();
        const dataLink = rawLink?.data ?? rawLink;
        if (dataLink && dataLink.videoSummary && dataLink.postSummary) {
          setLinkAnalytics(dataLink);
        }
      }
    } catch {}
  }, [me?.id]);

  useEffect(() => {
    void loadStudioPosts();
  }, [loadStudioPosts]);

  const loadStudio = useCallback(async () => {
    const token = accessToken || (await ensureAccessToken());
    if (!token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const apiBase = getApiBase();
    const hdrs = { Authorization: `Bearer ${token}` };
    try {
      const [dashRes, contentRes, cmtRes, crRes] = await Promise.all([
        fetch(`${apiBase}/studio/dashboard?days=${rangeDays}`, { credentials: 'include', headers: hdrs }),
        fetch(`${apiBase}/studio/content?limit=80`, { credentials: 'include', headers: hdrs }),
        fetch(`${apiBase}/studio/comments?limit=80`, { credentials: 'include', headers: hdrs }),
        fetch(`${apiBase}/studio/copyright`, { credentials: 'include', headers: hdrs }),
      ]);

      if (dashRes.ok) {
        const raw = await dashRes.json();
        const d = raw.data || raw;
        setDashboard({
          videoCount: Number(d.videoCount ?? 0),
          statusCounts: d.statusCounts ?? {
            total: Number(d.videoCount ?? 0),
            published: 0,
            scheduled: 0,
            processing: 0,
            draft: 0,
          },
          totalImpressions: Number(d.totalImpressions ?? 0),
          uniqueViewers: Number(d.uniqueViewers ?? 0),
          totalViews: Number(d.totalViews ?? 0),
          ctrPercent: Number(d.ctrPercent ?? 0),
          totalLikes: Number(d.totalLikes ?? 0),
          totalComments: Number(d.totalComments ?? 0),
          totalShares: Number(d.totalShares ?? 0),
          totalSaves: Number(d.totalSaves ?? 0),
          totalWatchTimeMs: Number(d.totalWatchTimeMs ?? 0),
          avgWatchDurationMs: Number(d.avgWatchDurationMs ?? 0),
          avgCompletionRate: Number(d.avgCompletionRate ?? 0),
          followers: Number(d.followers ?? 0),
          coinBalance: Number(d.coinBalance ?? 0),
          totalEarnedCoins: Number(d.totalEarnedCoins ?? 0),
          creatorEarningsUsd: Number(d.creatorEarningsUsd ?? 0),
          geoCountries: Array.isArray(d.geoCountries) ? d.geoCountries : [],
          geoCities: Array.isArray(d.geoCities) ? d.geoCities : [],
          devices: Array.isArray(d.devices) ? d.devices : [],
          trafficSources: Array.isArray(d.trafficSources) ? d.trafficSources : [],
          rangeDays: Number(d.rangeDays ?? rangeDays),
          viewsGrowthPct: Number(d.viewsGrowthPct ?? 0),
          dailySeries: Array.isArray(d.dailySeries) ? d.dailySeries : [],
          hourlyActivity: Array.isArray(d.hourlyActivity) ? d.hourlyActivity : [],
          demographics: d.demographics ?? { ageGroups: [], genders: [] },
          plannedVideos: Array.isArray(d.plannedVideos) ? d.plannedVideos : [],
          processingVideos: Array.isArray(d.processingVideos) ? d.processingVideos : [],
          topVideos: Array.isArray(d.topVideos) ? d.topVideos : [],
          recentComments: Array.isArray(d.recentComments) ? d.recentComments : [],
          recentViewEvents: Array.isArray(d.recentViewEvents) ? d.recentViewEvents : [],
          viewFormula:
            typeof d.viewFormula === 'string' && d.viewFormula
              ? d.viewFormula
              : '1 Impression = video card rendered >=50% · 1 Qualified View = continuous playback >=1.5s · Watch Time = exact sum of playback durations.',
        });
      }

      if (contentRes.ok) {
        const raw = await contentRes.json();
        const items = raw.data?.items || raw.items || [];
        setRows(items.map(mapDbVideo));
      }

      if (cmtRes.ok) {
        const raw = await cmtRes.json();
        const items = raw.data?.items || raw.items || [];
        setComments(
          items.map((c: any) => ({
            id: c.id,
            videoId: c.videoId,
            videoTitle: c.video?.title || c.video?.caption?.slice(0, 48) || c.videoId,
            body: c.body,
            authorUsername: c.author?.username || 'user',
            authorName: c.author?.displayName || c.author?.username || 'User',
            createdAt: c.createdAt,
          })),
        );
      }

      if (crRes.ok) {
        const raw = await crRes.json();
        const data = raw.data || raw;
        setCopyright({
          claims: Array.isArray(data?.claims) ? data.claims : [],
          strikes: Array.isArray(data?.strikes) ? data.strikes : [],
        });
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken, ensureAccessToken, rangeDays]);

  useEffect(() => {
    if (mounted) void loadStudio();
  }, [mounted, loadStudio]);

  // Live poll encoding status whenever any video is processing
  useEffect(() => {
    const processingIds = rows
      .filter((r) => r.status === 'PROCESSING' || !r.encodingReady)
      .map((r) => r.id);
    if (processingIds.length === 0) return;

    let active = true;
    const poll = async () => {
      const apiBase = getApiBase();
      const updates: Record<string, { progress: number; isReady: boolean }> = {};
      let anyFinished = false;
      await Promise.allSettled(
        processingIds.map(async (vid) => {
          const res = await fetch(`${apiBase}/videos/${encodeURIComponent(vid)}/encoding-status`);
          if (res.ok) {
            const j = await res.json();
            const d = j?.data ?? j;
            updates[vid] = {
              progress: Number(d?.encodeProgress ?? 15),
              isReady: Boolean(d?.isReady),
            };
            if (d?.isReady) anyFinished = true;
          }
        }),
      );
      if (active) {
        setLiveEncodingMap((prev) => ({ ...prev, ...updates }));
        if (anyFinished) void loadStudio();
      }
    };

    void poll();
    const timer = window.setInterval(() => void poll(), 6000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [rows, loadStudio]);

  // Fetch deep per-video analytics when inspecting an individual video
  useEffect(() => {
    if (!mounted || section !== 'analytics' || selectedVideoId === 'all') {
      setVideoAnalytics(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      const token = accessToken || (await ensureAccessToken());
      if (!token || cancelled) return;
      setAnalyticsLoading(true);
      try {
        const res = await fetch(
          `${getApiBase()}/studio/analytics/${encodeURIComponent(selectedVideoId)}?days=${rangeDays}`,
          {
            credentials: 'include',
            headers: { Authorization: `Bearer ${token}` },
          },
        );
        if (res.ok && !cancelled) {
          const raw = await res.json();
          const data = raw?.data ?? raw;
          setVideoAnalytics({
            impressions: Number(data.impressions ?? 0),
            views: Number(data.views ?? 0),
            uniqueViewers: Number(data.uniqueViewers ?? 0),
            ctrPercent: Number(data.ctrPercent ?? 0),
            watchTimeMs: Number(data.watchTimeMs ?? 0),
            avgWatchDurationMs: Number(data.avgWatchDurationMs ?? 0),
            completionRate: Number(data.completionRate ?? 0),
            likes: Number(data.likes ?? 0),
            comments: Number(data.comments ?? 0),
            shares: Number(data.shares ?? 0),
            saves: Number(data.saves ?? 0),
            engagementRate: Number(data.engagementRate ?? 0),
            ratingAverage: Number(data.ratingAverage ?? 0),
            ratingTotal: Number(data.ratingTotal ?? 0),
            dailySeries: Array.isArray(data.dailySeries) ? data.dailySeries : [],
            hourlyActivity: Array.isArray(data.hourlyActivity) ? data.hourlyActivity : [],
            retention: Array.isArray(data.retention) ? data.retention : [],
            trafficSources: Array.isArray(data.trafficSources) ? data.trafficSources : [],
            geoCountries: Array.isArray(data.geoCountries) ? data.geoCountries : [],
            geoCities: Array.isArray(data.geoCities) ? data.geoCities : [],
            devices: Array.isArray(data.devices) ? data.devices : [],
            demographics: data.demographics ?? { ageGroups: [], genders: [] },
            recentViewEvents: Array.isArray(data.recentViewEvents) ? data.recentViewEvents : [],
            viewFormula: data.viewFormula || dashboard.viewFormula,
          });
        }
      } finally {
        if (!cancelled) setAnalyticsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mounted, section, selectedVideoId, rangeDays, accessToken, ensureAccessToken, dashboard.viewFormula]);

  const inspectVideo = (videoId: string) => {
    setSelectedVideoId(videoId);
    setSection('analytics');
  };

  const filteredContentRows = useMemo(() => {
    let list = [...rows];
    if (contentStatusFilter !== 'ALL') {
      if (contentStatusFilter === 'PROCESSING') {
        list = list.filter((r) => r.status === 'PROCESSING' || !r.encodingReady);
      } else {
        list = list.filter((r) => r.status === contentStatusFilter);
      }
    }
    const q = contentSearch.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (r) =>
          r.title.toLowerCase().includes(q) ||
          r.caption.toLowerCase().includes(q) ||
          (r.categoryName || '').toLowerCase().includes(q) ||
          r.hashtags.some((h) => h.toLowerCase().includes(q)),
      );
    }
    if (contentSort === 'views') list.sort((a, b) => b.views - a.views);
    else if (contentSort === 'watch') list.sort((a, b) => b.avgWatchDurationMs - a.avgWatchDurationMs);
    else list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return list;
  }, [rows, contentStatusFilter, contentSearch, contentSort]);

  const filteredTrafficEvents = useMemo(() => {
    let list = dashboard.recentViewEvents;
    if (trafficSourceFilter !== 'ALL') {
      list = list.filter((e) => e.source.toLowerCase() === trafficSourceFilter.toLowerCase());
    }
    const q = trafficSearch.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (e) =>
          e.videoTitle.toLowerCase().includes(q) ||
          e.city.toLowerCase().includes(q) ||
          e.country.toLowerCase().includes(q) ||
          e.deviceType.toLowerCase().includes(q),
      );
    }
    return list;
  }, [dashboard.recentViewEvents, trafficSourceFilter, trafficSearch]);

  const heatmapCitiesForSource = useMemo(() => {
    if (trafficSourceFilter === 'ALL' && !trafficSearch.trim()) {
      return dashboard.geoCities.map((c) => ({ name: c.name, count: c.views }));
    }
    const bucket = new Map<string, number>();
    for (const ev of filteredTrafficEvents) {
      const key = ev.city || 'Sri Lanka';
      bucket.set(key, (bucket.get(key) ?? 0) + 1);
    }
    return Array.from(bucket.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);
  }, [dashboard.geoCities, filteredTrafficEvents, trafficSourceFilter, trafficSearch]);

  const filteredVideoTrafficSummary = useMemo(() => {
    const base = dashboard.videoTrafficSummary ?? [];
    const q = trafficSearch.trim().toLowerCase();
    return base.filter((row) => {
      const sourceMatch =
        trafficSourceFilter === 'ALL' ||
        row.topSource.toLowerCase() === trafficSourceFilter.toLowerCase();
      const queryMatch =
        !q ||
        row.videoTitle.toLowerCase().includes(q) ||
        row.topCity.toLowerCase().includes(q) ||
        row.topDevice.toLowerCase().includes(q);
      return sourceMatch && queryMatch;
    });
  }, [dashboard.videoTrafficSummary, trafficSourceFilter, trafficSearch]);

  const filteredComments = useMemo(() => {
    let list = comments;
    if (commentVideoFilter !== 'ALL') {
      list = list.filter((c) => c.videoId === commentVideoFilter);
    }
    const q = commentSearch.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (c) =>
          c.body.toLowerCase().includes(q) ||
          c.authorName.toLowerCase().includes(q) ||
          c.videoTitle.toLowerCase().includes(q),
      );
    }
    return list;
  }, [comments, commentVideoFilter, commentSearch]);

  const allSelected = filteredContentRows.length > 0 && filteredContentRows.every((r) => selected.has(r.id));
  const toggleAll = () => {
    setSelected(allSelected ? new Set() : new Set(filteredContentRows.map((r) => r.id)));
  };
  const toggleRow = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const togglePin = async (row: StudioVideoRow) => {
    const nextPinned = !row.pinned;
    const token = accessToken || (await ensureAccessToken());
    if (token) {
      const res = await fetch(`${getApiBase()}/videos/${encodeURIComponent(row.id)}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ isPinned: nextPinned }),
      });
      if (!res.ok) {
        toast.error('Could not update pin state');
        return;
      }
    }
    setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, pinned: nextPinned } : r)));
    await queryClient.invalidateQueries({ queryKey: ['videos'] });
    toast.success(nextPinned ? 'Video pinned to profile top' : 'Video unpinned');
  };

  const resetTrafficStats = async (videoIdScope = 'all') => {
    const token = accessToken || (await ensureAccessToken());
    if (!token) return;
    const res = await fetch(`${getApiBase()}/studio/analytics/reset`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ videoId: videoIdScope }),
    });
    if (res.ok) {
      toast.success('Traffic & view counters reset cleanly!');
      await loadStudio();
    } else {
      toast.error('Could not reset traffic counters');
    }
  };

  const publishScheduledNow = async (videoId: string, title: string) => {
    const token = accessToken || (await ensureAccessToken());
    if (!token) return;
    const res = await fetch(`${getApiBase()}/videos/${encodeURIComponent(videoId)}/publish-now`, {
      method: 'POST',
      credentials: 'include',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      const raw = await res.json().catch(() => ({}));
      const v = raw?.data ?? raw;
      toast.success(
        v?.status === 'PROCESSING'
          ? `"${title}" moved to immediate launch — publishing as soon as HD encoding finishes!`
          : `"${title}" is now published live on Xhare!`,
      );
      await queryClient.invalidateQueries({ queryKey: ['feed'] });
      await loadStudio();
    } else {
      toast.error('Failed to publish scheduled video');
    }
  };

  const toggleVisibility = async (row: StudioVideoRow) => {
    const nextVis = row.visibility === 'PUBLIC' ? 'PRIVATE' : 'PUBLIC';
    const token = accessToken || (await ensureAccessToken());
    if (token) {
      const res = await fetch(`${getApiBase()}/videos/${encodeURIComponent(row.id)}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ visibility: nextVis }),
      });
      if (!res.ok) {
        toast.error('Could not update visibility');
        return;
      }
    }
    setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, visibility: nextVis } : r)));
    await queryClient.invalidateQueries({ queryKey: ['feed'] });
    toast.success(`Visibility updated to ${nextVis}`);
  };

  const deleteSingle = async (id: string) => {
    const token = accessToken || (await ensureAccessToken());
    if (token) {
      await fetch(`${getApiBase()}/videos/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: { Authorization: `Bearer ${token}` },
      });
    }
    setRows((prev) => prev.filter((r) => r.id !== id));
    await queryClient.invalidateQueries({ queryKey: ['feed'] });
    await queryClient.invalidateQueries({ queryKey: ['videos'] });
    toast.success('Video removed from library');
  };

  const deleteSelected = async () => {
    const ids = Array.from(selected);
    if (ids.length === 0) return;
    const token = accessToken || (await ensureAccessToken());
    if (token) {
      await fetch(`${getApiBase()}/studio/content/bulk`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: 'delete', videoIds: ids }),
      });
    }
    setRows((prev) => prev.filter((row) => !selected.has(row.id)));
    setSelected(new Set());
    await queryClient.invalidateQueries({ queryKey: ['feed'] });
    toast.success(`Deleted ${ids.length} videos`);
  };

  const exportCsv = () => {
    const header = ['Title', 'Status', 'Visibility', 'Category', 'Duration', 'Impressions', 'Views', 'Avg Watch (s)', 'Completion %', 'Likes', 'Comments', 'Shares', 'Scheduled At'];
    const lines = [
      header.join(','),
      ...rows.map((r) =>
        [
          `"${(r.title || '').replace(/"/g, '""')}"`,
          r.status,
          r.visibility,
          `"${(r.categoryName || 'General').replace(/"/g, '""')}"`,
          formatDuration(r.durationMs),
          r.impressions,
          r.views,
          Math.round(r.avgWatchDurationMs / 1000),
          `${r.completionRate}%`,
          r.likes,
          r.comments,
          r.shares,
          r.scheduledAt || '',
        ].join(','),
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `xhare-studio-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Studio analytics exported to CSV!');
  };

  const sendCommentReply = async (comment: StudioCommentRow) => {
    const body = replyDraft.trim();
    const token = accessToken || (await ensureAccessToken());
    if (!body || !token) return;
    const res = await fetch(`${getApiBase()}/comments`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ videoId: comment.videoId, parentId: comment.id, body }),
    });
    if (res.ok) {
      setReplyTargetId(null);
      setReplyDraft('');
      toast.success(`Reply posted on "${comment.videoTitle}"`);
      await loadStudio();
    } else {
      toast.error('Could not post reply');
    }
  };

  const deleteComment = async (commentId: string) => {
    const token = accessToken || (await ensureAccessToken());
    if (!token) return;
    const res = await fetch(`${getApiBase()}/comments/${encodeURIComponent(commentId)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      toast.success('Comment deleted');
    } else {
      toast.error('Could not delete comment');
    }
  };

  if (mounted && (!isLoggedIn || !me)) {
    return (
      <PageShell className="max-w-[720px]">
        <EmptyState
          icon="analytics"
          title="Sign in to Creator Studio"
          description="Track performance video-by-video, plan scheduled releases, monitor HD processing, and manage audience engagement."
          action={<Button onClick={() => router.push('/login')}>Log in to Studio</Button>}
        />
      </PageShell>
    );
  }

  const allNavFlat = NAV_GROUPS.flatMap((g) => g.items);
  const scheduledRows = rows
    .filter((r) => r.status === 'SCHEDULED')
    .sort(
      (a, b) =>
        new Date(a.scheduledAt || a.createdAt).getTime() -
        new Date(b.scheduledAt || b.createdAt).getTime(),
    );
  const processingRows = rows.filter((r) => r.status === 'PROCESSING' || !r.encodingReady);

  const activeSeries = (dashboard.dailySeries || []).slice(-7);
  const chartDataPoints =
    chartMetric === 'views'
      ? activeSeries.map((d) => d.views)
      : activeSeries.map((d) => d.watchTimeSec);
  const chartLabels = activeSeries.map((d) => d.label);

  // Analytics active dataset (channel-wide vs individual video)
  const isSingleVideo = selectedVideoId !== 'all' && Boolean(videoAnalytics);
  const activeVideoRow = rows.find((r) => r.id === selectedVideoId) ?? null;
  const activeDemographics = isSingleVideo ? videoAnalytics!.demographics : dashboard.demographics;
  const activeGeoCountries = isSingleVideo ? videoAnalytics!.geoCountries : dashboard.geoCountries;
  const activeGeoCities = isSingleVideo ? videoAnalytics!.geoCities : dashboard.geoCities;
  const activeTrafficSources = isSingleVideo ? videoAnalytics!.trafficSources : dashboard.trafficSources;
  const activeDevices = isSingleVideo ? videoAnalytics!.devices : dashboard.devices;
  const activeHourly = isSingleVideo ? videoAnalytics!.hourlyActivity : dashboard.hourlyActivity;
  const activeVideoDaily = (isSingleVideo ? videoAnalytics!.dailySeries : dashboard.dailySeries).slice(-7);

  const maxHourlyViews = Math.max(1, ...activeHourly.map((h) => h.views));

  return (
    <div className="mx-auto flex w-full max-w-[1440px] gap-6 px-4 pb-24 pt-5 md:px-6 md:pb-12 md:pt-[84px]">
      {/* Grouped Facebook Business Suite-Inspired Studio Sidebar */}
      <nav aria-label="Creator Studio Navigation" className="hidden w-[228px] shrink-0 md:block">
        <div className="sticky top-[84px] space-y-5 rounded-2xl border border-line bg-surface-1 p-3">
          <div className="flex items-center gap-2.5 border-b border-line/70 px-2 pb-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <Icon name="analytics" size="md" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-fg">{me?.displayName || 'Creator'}</p>
              <p className="truncate text-[11px] text-muted">@{me?.username} · Studio</p>
            </div>
          </div>

          <div className="space-y-4">
            {NAV_GROUPS.map((grp) => (
              <div key={grp.group}>
                <p className="mb-1.5 px-2.5 text-[10px] font-bold uppercase tracking-wider text-muted">
                  {grp.group}
                </p>
                <div className="space-y-0.5">
                  {grp.items.map((item) => {
                    const badgeCount =
                      item.id === 'planner'
                        ? scheduledRows.length
                        : item.id === 'content'
                          ? processingRows.length
                          : item.id === 'comments'
                            ? comments.length
                            : 0;
                    const active = section === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSection(item.id)}
                        className={cn(
                          'flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition-all',
                          active
                            ? 'bg-primary text-white shadow-sm'
                            : 'text-muted hover:bg-surface-2 hover:text-fg',
                        )}
                      >
                        <Icon name={item.icon} size="sm" />
                        <span className="flex-1 truncate text-left">{item.label}</span>
                        {badgeCount > 0 && (
                          <span
                            className={cn(
                              'rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums',
                              active
                                ? 'bg-white/20 text-white'
                                : item.id === 'planner' || item.id === 'content'
                                  ? 'bg-primary/15 text-primary'
                                  : 'bg-surface-2 text-muted',
                            )}
                          >
                            {badgeCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <div className="border-t border-line/70 pt-3 space-y-2">
            <Link href="/upload" className="block">
              <Button variant="primary" size="sm" leftIcon="plus" fullWidth className="rounded-xl">
                Upload / Schedule
              </Button>
            </Link>
            <Link href="/live" className="block">
              <Button variant="secondary" size="sm" leftIcon="live" fullWidth className="rounded-xl">
                Go Live
              </Button>
            </Link>
          </div>
        </div>
      </nav>

      {/* Main Studio Workspace */}
      <div className="min-w-0 flex-1 space-y-6">
        {/* Mobile Section Switcher */}
        <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar md:hidden">
          {allNavFlat.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={cn(
                'inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors',
                section === item.id
                  ? 'bg-primary text-white'
                  : 'border border-line bg-surface-1 text-muted',
              )}
            >
              <Icon name={item.icon} size={14} />
              {item.label}
            </button>
          ))}
        </div>

        {/* =================================================================
            1. STUDIO HOME (BUSINESS DASHBOARD)
            ================================================================= */}
        {section === 'dashboard' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-fg">Creator Dashboard</h1>
                <p className="text-xs text-muted">
                  Live verified channel insights for @{me?.username} · {dashboard.videoCount}{' '}
                  {dashboard.videoCount === 1 ? 'video' : 'videos'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center rounded-full border border-line bg-surface-1 p-0.5 text-xs">
                  {[7, 28, 90].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setRangeDays(d)}
                      className={cn(
                        'rounded-full px-3 py-1 font-semibold transition-colors',
                        rangeDays === d ? 'bg-primary text-white' : 'text-muted hover:text-fg',
                      )}
                    >
                      {d}d
                    </button>
                  ))}
                </div>
                <Button size="sm" variant="secondary" leftIcon="download" onClick={exportCsv}>
                  Export CSV
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  leftIcon="repost"
                  onClick={() => void resetTrafficStats('all')}
                >
                  Reset Test Traffic
                </Button>
              </div>
            </div>

            {loading ? (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-28 rounded-2xl" />
                ))}
              </div>
            ) : (
              <>
                {/* Dedicated Split Overview: Video Results vs Post & Article Results (100% Real Data) */}
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="flex flex-col justify-between rounded-2xl border border-line bg-surface-1 p-5">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-2.5 py-0.5 text-[11px] font-bold text-primary">
                          <Icon name="play" size={11} />
                          Video Results
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedVideoId('all');
                            setSection('analytics');
                          }}
                          className="text-xs font-bold text-primary hover:underline"
                        >
                          Open Video Results →
                        </button>
                      </div>
                      <div className="mt-3 grid grid-cols-4 gap-2 text-xs">
                        <div>
                          <p className="text-[10px] font-semibold uppercase text-muted">Videos</p>
                          <p className="mt-0.5 text-lg font-extrabold tabular-nums text-fg">{rows.length}</p>
                        </div>
                        <div>
                          <p className="text-[10px] font-semibold uppercase text-muted">Views</p>
                          <p className="mt-0.5 text-lg font-extrabold tabular-nums text-fg">
                            {formatCount(dashboard.totalViews)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] font-semibold uppercase text-muted">Link Clicks</p>
                          <p className="mt-0.5 text-lg font-extrabold tabular-nums text-accent">
                            {formatCount(linkAnalytics.videoSummary.totalLinkClicks)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] font-semibold uppercase text-muted">Link CTR</p>
                          <p className="mt-0.5 text-lg font-extrabold tabular-nums text-emerald-400">
                            {linkAnalytics.videoSummary.overallLinkCtrPct}%
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col justify-between rounded-2xl border border-line bg-surface-1 p-5">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-accent/15 px-2.5 py-0.5 text-[11px] font-bold text-accent">
                          <Icon name="posts" size={11} />
                          Post &amp; Article Results
                        </span>
                        <button
                          type="button"
                          onClick={() => setSection('posts')}
                          className="text-xs font-bold text-primary hover:underline"
                        >
                          Open Post Results →
                        </button>
                      </div>
                      <div className="mt-3 grid grid-cols-4 gap-2 text-xs">
                        <div>
                          <p className="text-[10px] font-semibold uppercase text-muted">Posts</p>
                          <p className="mt-0.5 text-lg font-extrabold tabular-nums text-fg">
                            {postsSummary.totalPosts}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] font-semibold uppercase text-muted">Post Views</p>
                          <p className="mt-0.5 text-lg font-extrabold tabular-nums text-fg">
                            {formatCount(postsSummary.totalViews)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] font-semibold uppercase text-muted">Link Clicks</p>
                          <p className="mt-0.5 text-lg font-extrabold tabular-nums text-accent">
                            {formatCount(linkAnalytics.postSummary.totalLinkClicks)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] font-semibold uppercase text-muted">Link CTR</p>
                          <p className="mt-0.5 text-lg font-extrabold tabular-nums text-emerald-400">
                            {linkAnalytics.postSummary.overallLinkCtrPct}%
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Main 2-Column Business Dashboard Layout (Insights Left, Channel Status & Queue Right) */}
                <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
                  {/* Left Primary Column */}
                  <div className="min-w-0 space-y-6">
                    {/* Interactive Insights Panel (Click KPI tab to switch chart!) */}
                    <section className="rounded-2xl border border-line bg-surface-1 p-5">
                      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h2 className="text-base font-bold text-fg">Channel Insights</h2>
                          <p className="text-xs text-muted">
                            Last {dashboard.rangeDays} days · Tap any metric card to inspect trend
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedVideoId('all');
                            setSection('analytics');
                          }}
                          className="text-xs font-bold text-primary hover:underline"
                        >
                          See full analytics →
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <button
                          type="button"
                          onClick={() => setChartMetric('views')}
                          className={cn(
                            'rounded-xl border p-3.5 text-left transition-all',
                            chartMetric === 'views'
                              ? 'border-primary bg-primary/10 ring-1 ring-primary/40'
                              : 'border-line bg-surface-2/50 hover:border-fg/25',
                          )}
                        >
                          <p className="text-[11px] font-semibold text-muted">Qualified Views</p>
                          <p className="mt-1 text-2xl font-bold tabular-nums text-fg">
                            {formatCount(dashboard.totalViews)}
                          </p>
                          <p
                            className={cn(
                              'mt-0.5 text-[11px] font-semibold',
                              dashboard.viewsGrowthPct >= 0 ? 'text-emerald-400' : 'text-rose-400',
                            )}
                          >
                            {dashboard.viewsGrowthPct >= 0 ? '+' : ''}
                            {dashboard.viewsGrowthPct}% vs prev {dashboard.rangeDays}d
                          </p>
                        </button>

                        <button
                          type="button"
                          onClick={() => setChartMetric('watchTime')}
                          className={cn(
                            'rounded-xl border p-3.5 text-left transition-all',
                            chartMetric === 'watchTime'
                              ? 'border-accent bg-accent/10 ring-1 ring-accent/40'
                              : 'border-line bg-surface-2/50 hover:border-fg/25',
                          )}
                        >
                          <p className="text-[11px] font-semibold text-muted">Watch Time</p>
                          <p className="mt-1 text-2xl font-bold tabular-nums text-fg">
                            {formatWatchMinutesSeconds(dashboard.totalWatchTimeMs)}
                          </p>
                          <p className="mt-0.5 text-[11px] text-muted">
                            {formatWatchMinutesSeconds(dashboard.avgWatchDurationMs)} avg/view
                          </p>
                        </button>

                        <div className="rounded-xl border border-line bg-surface-2/50 p-3.5">
                          <p className="text-[11px] font-semibold text-muted">Impressions & CTR</p>
                          <p className="mt-1 text-2xl font-bold tabular-nums text-fg">
                            {formatCount(dashboard.totalImpressions)}
                          </p>
                          <p className="mt-0.5 text-[11px] font-semibold text-accent">
                            {dashboard.ctrPercent}% click-through
                          </p>
                        </div>

                        <div className="rounded-xl border border-line bg-surface-2/50 p-3.5">
                          <p className="text-[11px] font-semibold text-muted">Engagement</p>
                          <p className="mt-1 text-2xl font-bold tabular-nums text-fg">
                            {formatCount(
                              dashboard.totalLikes +
                                dashboard.totalComments +
                                dashboard.totalShares +
                                dashboard.totalSaves,
                            )}
                          </p>
                          <p className="mt-0.5 text-[11px] text-muted">
                            {dashboard.totalLikes} likes · {dashboard.totalComments} cmts
                          </p>
                        </div>
                      </div>

                      <div className="mt-5">
                        <div className="mb-2 flex items-center justify-between text-xs">
                          <span className="font-semibold text-fg">
                            {chartMetric === 'views'
                              ? 'Daily Qualified Views (Last 7 days)'
                              : 'Daily Watch Time in Seconds (Last 7 days)'}
                          </span>
                          <span className="text-[11px] text-muted">
                            {formatCount(dashboard.uniqueViewers)} unique viewers · {dashboard.avgCompletionRate}% completion
                          </span>
                        </div>
                        <InlineChart
                          data={chartDataPoints.length > 0 ? chartDataPoints : [0, 0, 0, 0, 0, 0, 0]}
                          labels={chartLabels.length > 0 ? chartLabels : ['-', '-', '-', '-', '-', '-', '-']}
                          color={chartMetric === 'views' ? '#00f2ea' : '#ff2c55'}
                          height={210}
                        />
                      </div>
                    </section>

                    {/* Content & 7-Day Planned Schedule Strip */}
                    <section className="rounded-2xl border border-line bg-surface-1 p-5 space-y-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h2 className="text-base font-bold text-fg">Content & Schedule Planner</h2>
                          <p className="text-xs text-muted">
                            Latest video snapshot and your upcoming 7-day release calendar
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => setSection('planner')}
                            className="text-xs font-bold text-primary hover:underline"
                          >
                            Open Full Planner →
                          </button>
                        </div>
                      </div>

                      {/* Latest Video Card */}
                      {rows[0] ? (
                        <div className="flex flex-wrap items-center gap-4 rounded-xl border border-line/80 bg-surface-2/50 p-3.5">
                          <div className="relative aspect-video w-36 shrink-0 overflow-hidden rounded-lg bg-surface-2">
                            <img
                              src={rows[0].thumbUrl || '/images/og-image.jpg'}
                              alt={rows[0].title}
                              className="h-full w-full object-cover"
                            />
                            {rows[0].durationMs > 0 && (
                              <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white">
                                {formatDuration(rows[0].durationMs)}
                              </span>
                            )}
                          </div>
                          <div className="min-w-0 flex-1 space-y-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge variant={STATUS_BADGE[rows[0].status] ?? 'default'}>
                                {rows[0].status}
                              </Badge>
                              {rows[0].categoryName && (
                                <span className="rounded-full bg-surface-3 px-2 py-0.5 text-[10px] font-semibold text-muted">
                                  {rows[0].categoryName}
                                </span>
                              )}
                              <p className="truncate text-sm font-bold text-fg">{rows[0].title}</p>
                            </div>
                            <div className="grid grid-cols-3 gap-2">
                              <div className="rounded-lg bg-surface-1 px-2.5 py-1.5">
                                <p className="text-[10px] text-muted">Views</p>
                                <p className="text-sm font-bold tabular-nums text-fg">
                                  {formatCount(rows[0].views)}
                                </p>
                              </div>
                              <div className="rounded-lg bg-surface-1 px-2.5 py-1.5">
                                <p className="text-[10px] text-muted">Avg Watch</p>
                                <p className="text-sm font-bold tabular-nums text-fg">
                                  {formatWatchMinutesSeconds(rows[0].avgWatchDurationMs)}
                                </p>
                              </div>
                              <div className="rounded-lg bg-surface-1 px-2.5 py-1.5">
                                <p className="text-[10px] text-muted">Engagement</p>
                                <p className="text-sm font-bold tabular-nums text-fg">
                                  {formatCount(rows[0].likes + rows[0].comments + rows[0].shares)}
                                </p>
                              </div>
                            </div>
                          </div>
                          <div className="flex flex-col gap-1.5 shrink-0">
                            <Button
                              size="sm"
                              variant="secondary"
                              leftIcon="analytics"
                              onClick={() => inspectVideo(rows[0]!.id)}
                            >
                              Inspect Video
                            </Button>
                            <Link
                              href={rows[0].kind === 'LONG' ? `/watch/${rows[0].id}` : `/video/${rows[0].id}`}
                            >
                              <Button size="sm" variant="ghost" fullWidth>
                                Preview
                              </Button>
                            </Link>
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-xl border border-dashed border-line p-6 text-center text-xs text-muted">
                          Upload your first video to unlock live channel telemetry and scheduling.
                        </div>
                      )}

                      {/* 7-Day Planned Calendar Strip */}
                      <div>
                        <div className="mb-2.5 flex items-center justify-between">
                          <span className="text-xs font-bold text-fg">
                            Next 7 Days ({scheduledRows.length} scheduled)
                          </span>
                          <Link href="/upload" className="text-xs font-bold text-primary hover:underline">
                            + Schedule Video
                          </Link>
                        </div>
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                          {Array.from({ length: 7 }).map((_, idx) => {
                            const d = new Date(Date.now() + idx * 86_400_000);
                            const key = toLocalDateKey(d);
                            const dayPlans = scheduledRows.filter(
                              (p) => p.scheduledAt && toLocalDateKey(new Date(p.scheduledAt)) === key,
                            );
                            return (
                              <button
                                key={key}
                                type="button"
                                onClick={() => setSection('planner')}
                                className={cn(
                                  'flex flex-col rounded-xl border p-2.5 text-left transition-all hover:border-primary/50',
                                  idx === 0
                                    ? 'border-accent/50 bg-accent/5'
                                    : dayPlans.length > 0
                                      ? 'border-primary/40 bg-primary/5'
                                      : 'border-line bg-surface-2/40',
                                )}
                              >
                                <div className="flex items-center justify-between text-[11px]">
                                  <span
                                    className={cn(
                                      'flex h-5 w-5 items-center justify-center rounded-full font-bold',
                                      idx === 0 ? 'bg-accent text-black' : 'text-fg',
                                    )}
                                  >
                                    {d.getDate()}
                                  </span>
                                  <span className="text-[10px] text-muted">
                                    {d.toLocaleDateString('en-US', { weekday: 'short' })}
                                  </span>
                                </div>
                                {dayPlans.length > 0 ? (
                                  <div className="mt-2 space-y-1">
                                    {dayPlans.slice(0, 2).map((pl) => (
                                      <div
                                        key={pl.id}
                                        className="flex items-center gap-1.5 rounded-md bg-surface-1 p-1 border border-line/70"
                                      >
                                        <img
                                          src={pl.thumbUrl || '/images/og-image.jpg'}
                                          alt={pl.title}
                                          className="h-5 w-7 shrink-0 rounded object-cover"
                                        />
                                        <span className="truncate text-[10px] font-bold text-primary tabular-nums">
                                          {new Date(pl.scheduledAt!).toLocaleTimeString([], {
                                            hour: '2-digit',
                                            minute: '2-digit',
                                          })}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <p className="mt-3 text-[10px] text-muted">Open slot</p>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </section>

                    {/* Top Performing Videos — Click Any Video One-by-One */}
                    <section className="rounded-2xl border border-line bg-surface-1 p-5">
                      <div className="mb-4 flex items-center justify-between">
                        <div>
                          <h2 className="text-base font-bold text-fg">Video-by-Video Performance</h2>
                          <p className="text-xs text-muted">
                            Click any video to inspect its individual retention, traffic sources, and viewer geography
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSection('content')}
                          className="text-xs font-bold text-primary hover:underline"
                        >
                          Manage all ({rows.length}) →
                        </button>
                      </div>

                      {rows.length === 0 ? (
                        <p className="py-6 text-center text-xs text-muted">No videos uploaded yet.</p>
                      ) : (
                        <div className="divide-y divide-line/60">
                          {rows.slice(0, 6).map((v) => (
                            <div
                              key={v.id}
                              onClick={() => inspectVideo(v.id)}
                              className="group flex cursor-pointer flex-wrap items-center justify-between gap-3 py-3 transition-colors hover:bg-surface-2/40 rounded-xl px-2 -mx-2"
                            >
                              <div className="flex items-center gap-3 min-w-0 flex-1">
                                <div className="relative aspect-video w-24 shrink-0 overflow-hidden rounded-lg bg-surface-2">
                                  <img
                                    src={v.thumbUrl || '/images/og-image.jpg'}
                                    alt={v.title}
                                    className="h-full w-full object-cover"
                                  />
                                  {v.durationMs > 0 && (
                                    <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1 py-0.5 text-[9px] font-bold tabular-nums text-white">
                                      {formatDuration(v.durationMs)}
                                    </span>
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-bold text-fg group-hover:text-primary transition-colors">
                                    {v.title}
                                  </p>
                                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                                    <Badge variant={STATUS_BADGE[v.status] ?? 'default'}>{v.status}</Badge>
                                    {v.scheduledAt && v.status === 'SCHEDULED' && (
                                      <span className="text-primary font-semibold">
                                        {formatTimeUntil(v.scheduledAt)}
                                      </span>
                                    )}
                                    {v.categoryName && <span>· {v.categoryName}</span>}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-5 text-xs tabular-nums">
                                <div className="text-right">
                                  <p className="font-bold text-fg">{formatCount(v.views)}</p>
                                  <p className="text-[10px] text-muted">Views</p>
                                </div>
                                <div className="text-right hidden sm:block">
                                  <p className="font-bold text-fg">
                                    {formatWatchMinutesSeconds(v.avgWatchDurationMs)}
                                  </p>
                                  <p className="text-[10px] text-muted">Avg Watch</p>
                                </div>
                                <div className="text-right hidden sm:block">
                                  <p className="font-bold text-fg">{v.completionRate}%</p>
                                  <p className="text-[10px] text-muted">Completion</p>
                                </div>
                                <span className="rounded-lg bg-surface-2 px-2.5 py-1 text-[11px] font-bold text-primary group-hover:bg-primary group-hover:text-white transition-colors">
                                  Inspect →
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  </div>

                  {/* Right Rail: Channel Status, Live Processing Queue, Upcoming Release & Quick Actions */}
                  <aside className="space-y-4">
                    {/* Channel Health & Status */}
                    <div className="rounded-2xl border border-line bg-surface-1 p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
                          Channel Status
                        </h3>
                        <Badge variant="creator">Good Standing</Badge>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-center">
                        <div className="rounded-xl bg-surface-2/60 p-2.5">
                          <p className="text-lg font-bold tabular-nums text-fg">
                            {dashboard.statusCounts.published}
                          </p>
                          <p className="text-[10px] font-semibold text-muted">Published</p>
                        </div>
                        <div className="rounded-xl bg-surface-2/60 p-2.5">
                          <p className="text-lg font-bold tabular-nums text-primary">
                            {scheduledRows.length}
                          </p>
                          <p className="text-[10px] font-semibold text-muted">Scheduled</p>
                        </div>
                        <div className="rounded-xl bg-surface-2/60 p-2.5">
                          <p className="text-lg font-bold tabular-nums text-accent">
                            {formatCount(dashboard.followers)}
                          </p>
                          <p className="text-[10px] font-semibold text-muted">Followers</p>
                        </div>
                        <div className="rounded-xl bg-surface-2/60 p-2.5">
                          <p className="text-lg font-bold tabular-nums text-emerald-400">
                            ${dashboard.creatorEarningsUsd.toFixed(2)}
                          </p>
                          <p className="text-[10px] font-semibold text-muted">Earned (60%)</p>
                        </div>
                      </div>
                    </div>

                    {/* Live Processing Queue Monitor (Multi-Video Concurrent Encoding Tracker) */}
                    <div className="rounded-2xl border border-line bg-surface-1 p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
                          Media Processing Queue
                        </h3>
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold',
                            processingRows.length > 0
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-emerald-500/20 text-emerald-400',
                          )}
                        >
                          {processingRows.length > 0
                            ? `${processingRows.length} Active`
                            : 'All HD Ready'}
                        </span>
                      </div>
                      {processingRows.length === 0 ? (
                        <p className="text-xs text-muted">
                          Every uploaded video has finished adaptive HD processing and is ready for smooth playback.
                        </p>
                      ) : (
                        <div className="space-y-2.5">
                          {processingRows.map((p) => {
                            const prog = liveEncodingMap[p.id]?.progress ?? 15;
                            return (
                              <div
                                key={p.id}
                                className="rounded-xl border border-line bg-surface-2/60 p-2.5 space-y-1.5"
                              >
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <span className="truncate font-semibold text-fg">{p.title}</span>
                                  <span className="shrink-0 font-mono text-[11px] font-bold text-primary">
                                    {prog}%
                                  </span>
                                </div>
                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-3">
                                  <div
                                    className="h-full rounded-full bg-primary transition-all duration-500"
                                    style={{ width: `${Math.max(8, prog)}%` }}
                                  />
                                </div>
                                <p className="text-[10px] text-muted">
                                  Optimizing adaptive HD — auto-publishes at 100%
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Next Scheduled Release Card */}
                    {scheduledRows[0] && (
                      <div className="rounded-2xl border border-primary/35 bg-gradient-to-br from-primary/10 via-surface-1 to-surface-1 p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <h3 className="text-xs font-bold uppercase tracking-wider text-primary">
                            Next Scheduled Release
                          </h3>
                          {scheduledRows[0].scheduledAt && (
                            <span className="rounded-full bg-primary/20 px-2 py-0.5 text-[10px] font-bold text-primary">
                              {formatTimeUntil(scheduledRows[0].scheduledAt)}
                            </span>
                          )}
                        </div>
                        <div className="flex gap-2.5">
                          <img
                            src={scheduledRows[0].thumbUrl || '/images/og-image.jpg'}
                            alt={scheduledRows[0].title}
                            className="h-14 w-20 shrink-0 rounded-lg object-cover border border-line"
                          />
                          <div className="min-w-0">
                            <p className="line-clamp-2 text-xs font-bold text-fg">
                              {scheduledRows[0].title}
                            </p>
                            <p className="mt-1 text-[10px] text-muted">
                              {scheduledRows[0].scheduledAt
                                ? new Date(scheduledRows[0].scheduledAt).toLocaleString(undefined, {
                                    month: 'short',
                                    day: 'numeric',
                                    hour: 'numeric',
                                    minute: '2-digit',
                                  })
                                : ''}
                            </p>
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            variant="primary"
                            fullWidth
                            onClick={() =>
                              void publishScheduledNow(scheduledRows[0]!.id, scheduledRows[0]!.title)
                            }
                          >
                            Publish Now
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => setSection('planner')}
                          >
                            Planner
                          </Button>
                        </div>
                      </div>
                    )}

                    {/* Quick Next Steps Shortcuts */}
                    <div className="rounded-2xl border border-line bg-surface-1 p-4 space-y-2">
                      <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">
                        Quick Actions
                      </h3>
                      {[
                        {
                          label: 'Inspect Live Traffic Log',
                          sub: `${dashboard.recentViewEvents.length} recent viewer sessions`,
                          icon: 'explore' as IconName,
                          onClick: () => setSection('traffic'),
                        },
                        {
                          label: 'Manage Scheduled Videos',
                          sub: `${scheduledRows.length} planned releases`,
                          icon: 'calendar' as IconName,
                          onClick: () => setSection('planner'),
                        },
                        {
                          label: 'Reply to Audience Comments',
                          sub: `${comments.length} channel comments`,
                          icon: 'comment' as IconName,
                          onClick: () => setSection('comments'),
                        },
                        {
                          label: 'Go Live with Fans',
                          sub: 'Start real-time camera or screen stream',
                          icon: 'live' as IconName,
                          onClick: () => router.push('/live'),
                        },
                      ].map((act) => (
                        <button
                          key={act.label}
                          type="button"
                          onClick={act.onClick}
                          className="flex w-full items-center gap-3 rounded-xl border border-line/60 bg-surface-2/40 p-2.5 text-left transition-colors hover:border-primary/40 hover:bg-surface-2"
                        >
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-1 text-primary">
                            <Icon name={act.icon} size="sm" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-bold text-fg">{act.label}</p>
                            <p className="truncate text-[10px] text-muted">{act.sub}</p>
                          </div>
                          <Icon name="chevronRight" size={14} className="text-muted shrink-0" />
                        </button>
                      ))}
                    </div>
                  </aside>
                </div>
              </>
            )}
          </div>
        )}

        {/* =================================================================
            2. PLANNER & SCHEDULED RELEASES (DEDICATED TRACKER)
            ================================================================= */}
        {section === 'planner' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold text-fg">Planner & Schedule</h1>
                <p className="text-xs text-muted">
                  Track every scheduled release, monitor HD processing readiness, reschedule, or launch early.
                </p>
              </div>
              <Link href="/upload">
                <Button variant="primary" size="sm" leftIcon="plus">
                  Schedule New Video
                </Button>
              </Link>
            </div>

            {/* 7-Day Visual Schedule Board */}
            <section className="rounded-2xl border border-line bg-surface-1 p-5">
              <h2 className="mb-3 text-sm font-bold text-fg">7-Day Release Calendar</h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-7">
                {Array.from({ length: 7 }).map((_, idx) => {
                  const d = new Date(Date.now() + idx * 86_400_000);
                  const key = toLocalDateKey(d);
                  const dayItems = scheduledRows.filter(
                    (r) => r.scheduledAt && toLocalDateKey(new Date(r.scheduledAt)) === key,
                  );
                  return (
                    <div
                      key={key}
                      className={cn(
                        'min-h-[130px] rounded-xl border p-3 flex flex-col',
                        idx === 0
                          ? 'border-accent/50 bg-accent/5'
                          : dayItems.length > 0
                            ? 'border-primary/40 bg-primary/5'
                            : 'border-line bg-surface-2/30',
                      )}
                    >
                      <div className="flex items-center justify-between border-b border-line/50 pb-2">
                        <span className="text-xs font-bold text-fg">
                          {d.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric' })}
                        </span>
                        {idx === 0 && (
                          <span className="rounded bg-accent px-1.5 py-0.5 text-[9px] font-bold text-black">
                            TODAY
                          </span>
                        )}
                      </div>
                      <div className="mt-2 flex-1 space-y-2">
                        {dayItems.length === 0 ? (
                          <p className="text-[11px] text-muted">No scheduled drops</p>
                        ) : (
                          dayItems.map((item) => (
                            <div
                              key={item.id}
                              onClick={() => setEditingVideo(item)}
                              className="cursor-pointer rounded-lg border border-line bg-surface-1 p-1.5 hover:border-primary transition-colors"
                            >
                              <img
                                src={item.thumbUrl || '/images/og-image.jpg'}
                                alt={item.title}
                                className="aspect-video w-full rounded object-cover"
                              />
                              <p className="mt-1 line-clamp-1 text-[11px] font-bold text-fg">
                                {item.title}
                              </p>
                              <p className="text-[10px] font-semibold text-primary tabular-nums">
                                {new Date(item.scheduledAt!).toLocaleTimeString([], {
                                  hour: 'numeric',
                                  minute: '2-digit',
                                })}
                              </p>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Detailed Scheduled Videos Queue */}
            <section className="rounded-2xl border border-line bg-surface-1 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-fg">
                  Scheduled Videos Queue ({scheduledRows.length})
                </h2>
                <span className="text-xs text-muted">Auto-publishes automatically at launch time</span>
              </div>

              {scheduledRows.length === 0 ? (
                <EmptyState
                  icon="calendar"
                  title="No scheduled videos yet"
                  description="Choose 'Scheduled' visibility on the Upload page to plan upcoming launches."
                  action={
                    <Link href="/upload">
                      <Button variant="primary">Schedule a Video</Button>
                    </Link>
                  }
                />
              ) : (
                <div className="space-y-3">
                  {scheduledRows.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-surface-2/40 p-3.5"
                    >
                      <div className="flex items-center gap-3.5 min-w-0 flex-1">
                        <div className="relative aspect-video w-32 shrink-0 overflow-hidden rounded-lg bg-surface-2">
                          <img
                            src={item.thumbUrl || '/images/og-image.jpg'}
                            alt={item.title}
                            className="h-full w-full object-cover"
                          />
                          {item.durationMs > 0 && (
                            <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white">
                              {formatDuration(item.durationMs)}
                            </span>
                          )}
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate text-sm font-bold text-fg">{item.title}</p>
                            <Badge variant={item.encodingReady ? 'creator' : 'live'}>
                              {item.encodingReady
                                ? `HD Ready (${item.resolutions?.slice(0, 2).join('/') || 'Adaptive'})`
                                : `Processing ${liveEncodingMap[item.id]?.progress ?? 15}%`}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted">
                            Scheduled for{' '}
                            <span className="font-semibold text-fg">
                              {item.scheduledAt
                                ? new Date(item.scheduledAt).toLocaleString(undefined, {
                                    weekday: 'short',
                                    month: 'short',
                                    day: 'numeric',
                                    hour: 'numeric',
                                    minute: '2-digit',
                                  })
                                : 'Unset'}
                            </span>
                            {item.scheduledAt && (
                              <span className="ml-2 font-bold text-primary">
                                ({formatTimeUntil(item.scheduledAt)})
                              </span>
                            )}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <Link href={item.kind === 'LONG' ? `/watch/${item.id}` : `/video/${item.id}`}>
                          <Button size="sm" variant="secondary">
                            Preview
                          </Button>
                        </Link>
                        <Button
                          size="sm"
                          variant="secondary"
                          leftIcon="edit"
                          onClick={() => setEditingVideo(item)}
                        >
                          Reschedule
                        </Button>
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => void publishScheduledNow(item.id, item.title)}
                        >
                          Publish Now
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* =================================================================
            POST & ARTICLE RESULTS (INDEPENDENT EDITORIAL & LINK ANALYTICS)
            ================================================================= */}
        {section === 'posts' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="mb-2 inline-flex items-center rounded-full border border-line bg-surface-1 p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setSection('analytics')}
                    className="rounded-full px-3.5 py-1 font-bold text-muted hover:text-fg transition-colors"
                  >
                    Video Results
                  </button>
                  <button
                    type="button"
                    onClick={() => setSection('posts')}
                    className="rounded-full bg-primary px-3.5 py-1 font-bold text-white shadow-sm"
                  >
                    Post &amp; Article Results
                  </button>
                </div>
                <h1 className="text-2xl font-bold text-fg">Post &amp; Article Results</h1>
                <p className="text-xs text-muted">
                  100% real editorial metrics tracked independently from videos — article reads, real outbound link clicks, CTR %, and verified creator RPM.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link href="/posts?compose=1">
                  <Button size="sm" variant="primary" leftIcon="plus" className="rounded-full">
                    Write New Article / Post
                  </Button>
                </Link>
              </div>
            </div>

            {/* Post & Article Real KPI Cards (Including Real Link Clicks, CTR & Effective RPM) */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-4">
              <div className="rounded-2xl border border-line bg-surface-1 p-4">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
                  Published Posts
                </span>
                <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-fg">
                  {postsSummary.totalPosts}
                </p>
                <p className="mt-0.5 text-[11px] text-muted">
                  {postsSummary.totalArticles} articles · {postsSummary.totalVideoPosts} video posts
                </p>
              </div>

              <div className="rounded-2xl border border-line bg-surface-1 p-4">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
                  Post Views &amp; Reads
                </span>
                <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-accent">
                  {formatCount(postsSummary.totalViews)}
                </p>
                <p className="mt-0.5 text-[11px] text-muted">
                  {formatCount(postsSummary.totalReads)} full reads ({postsSummary.readCompletionPct}%)
                </p>
              </div>

              <div className="rounded-2xl border border-line bg-surface-1 p-4">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
                  Outbound Link Clicks (CTR)
                </span>
                <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-emerald-400">
                  {formatCount(linkAnalytics.postSummary.totalLinkClicks)}
                </p>
                <p className="mt-0.5 text-[11px] text-muted">
                  {linkAnalytics.postSummary.overallLinkCtrPct}% real link CTR
                </p>
              </div>

              <div className="rounded-2xl border border-line bg-surface-1 p-4">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
                  Verified Revenue / Effective RPM
                </span>
                <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-fg">
                  ${linkAnalytics.monetizationReal.earnedUsd.toFixed(2)}
                </p>
                <p className="mt-0.5 text-[11px] text-muted">
                  ${linkAnalytics.monetizationReal.effectiveRpmUsd.toFixed(2)} RPM · Real verified gifts
                </p>
              </div>
            </div>

            {/* Real Post Engagement Row */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <StatCard
                label="Avg. Read Time"
                value={`${postsSummary.avgReadDurationSec}s`}
                icon="clock"
              />
              <StatCard
                label="Post Likes"
                value={formatCount(postsSummary.totalLikes)}
                icon="heart"
              />
              <StatCard
                label="Post Comments"
                value={formatCount(postsSummary.totalComments)}
                icon="comment"
              />
              <StatCard
                label="Bookmarks & Shares"
                value={formatCount(postsSummary.totalSaves + postsSummary.totalShares)}
                icon="save"
              />
            </div>

            {/* Attached & Inline Links Performance in Posts (100% Real Database Counts) */}
            <section className="rounded-2xl border border-line bg-surface-1 p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-fg">
                    Attached Links &amp; Resource Downloads ({linkAnalytics.postLinks.length})
                  </h2>
                  <p className="text-xs text-muted">
                    Real clicks, CTR %, and verified effective RPM for every inline link or downloadable file attached to your posts. Zero simulated metrics.
                  </p>
                </div>
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold text-emerald-400">
                  100% Verified Live Events
                </span>
              </div>

              {linkAnalytics.postLinks.length === 0 ? (
                <div className="rounded-xl border border-line/60 bg-surface-2/30 py-8 text-center">
                  <p className="text-xs font-semibold text-fg">No external links or downloadable attachments in your posts yet</p>
                  <p className="mt-1 text-[11px] text-muted">
                    Insert a hyperlink or attach an outsourced resource link when creating or editing a post to track real clicks &amp; CTR here.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-line text-[11px] font-bold uppercase tracking-wider text-muted">
                        <th className="pb-3 pr-4">Link / Resource</th>
                        <th className="pb-3 px-3">Provider</th>
                        <th className="pb-3 px-3">Source Post</th>
                        <th className="pb-3 px-3 text-right">Post Views</th>
                        <th className="pb-3 px-3 text-right">Real Clicks</th>
                        <th className="pb-3 px-3 text-right">Link CTR</th>
                        <th className="pb-3 pl-3 text-right">Effective RPM</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line/60">
                      {linkAnalytics.postLinks.map((lnk, idx) => (
                        <tr key={`${lnk.targetId}_${lnk.url}_${idx}`} className="hover:bg-surface-2/40">
                          <td className="py-3 pr-4 max-w-[260px]">
                            <p className="truncate font-bold text-fg">{lnk.label}</p>
                            <a
                              href={lnk.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="block truncate text-[11px] text-primary hover:underline"
                            >
                              {lnk.url}
                            </a>
                          </td>
                          <td className="py-3 px-3">
                            <Badge>{lnk.provider}</Badge>
                          </td>
                          <td className="py-3 px-3 max-w-[220px]">
                            <Link
                              href={`/posts/${encodeURIComponent(lnk.targetId)}`}
                              className="line-clamp-1 font-semibold text-fg hover:text-primary"
                            >
                              {lnk.targetTitle}
                            </Link>
                          </td>
                          <td className="py-3 px-3 text-right tabular-nums text-fg">
                            {formatCount(lnk.views)}
                          </td>
                          <td className="py-3 px-3 text-right font-bold tabular-nums text-accent">
                            {formatCount(lnk.clicks)}
                          </td>
                          <td className="py-3 px-3 text-right font-bold tabular-nums text-emerald-400">
                            {lnk.ctrPct}%
                          </td>
                          <td className="py-3 pl-3 text-right tabular-nums text-muted">
                            ${linkAnalytics.monetizationReal.effectiveRpmUsd.toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Published Posts & Articles Table */}
            <section className="rounded-2xl border border-line bg-surface-1 p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-fg">
                    Published Articles &amp; Posts ({postsSummary.items.length})
                  </h2>
                  <p className="text-xs text-muted">
                    Individual performance breakdown for every article and post on your channel.
                  </p>
                </div>
                <Link href="/posts" className="text-xs font-semibold text-primary hover:underline">
                  Open Posts Hub →
                </Link>
              </div>

              {postsSummary.items.length === 0 ? (
                <EmptyState
                  icon="posts"
                  title="No articles or posts published yet"
                  description="Write your first article or creator update in the Posts hub."
                  action={
                    <Link href="/posts?compose=1">
                      <Button variant="primary" leftIcon="plus">
                        Write First Article
                      </Button>
                    </Link>
                  }
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-line text-[11px] font-bold uppercase tracking-wider text-muted">
                        <th className="pb-3 pr-4">Article / Post</th>
                        <th className="pb-3 px-3">Format</th>
                        <th className="pb-3 px-3">Category</th>
                        <th className="pb-3 px-3 text-right">Views</th>
                        <th className="pb-3 px-3 text-right">Full Reads</th>
                        <th className="pb-3 px-3 text-right">Likes</th>
                        <th className="pb-3 px-3 text-right">Comments</th>
                        <th className="pb-3 pl-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line/60">
                      {postsSummary.items.map((post) => (
                        <tr key={post.id} className="hover:bg-surface-2/40">
                          <td className="py-3.5 pr-4">
                            <p className="font-bold text-fg">{post.title}</p>
                            {post.subtitle && (
                              <p className="mt-0.5 line-clamp-1 text-[11px] text-muted">
                                {post.subtitle}
                              </p>
                            )}
                          </td>
                          <td className="py-3.5 px-3">
                            <Badge
                              icon={
                                post.kind === 'ARTICLE'
                                  ? 'article'
                                  : post.kind === 'VIDEO_POST'
                                    ? 'videoFile'
                                    : 'posts'
                              }
                            >
                              {post.kind === 'ARTICLE'
                                ? `${post.readTimeMin}m Article`
                                : post.kind === 'VIDEO_POST'
                                  ? 'Video Post'
                                  : 'Post'}
                            </Badge>
                          </td>
                          <td className="py-3.5 px-3 text-muted">{post.category}</td>
                          <td className="py-3.5 px-3 text-right font-bold tabular-nums text-fg">
                            {formatCount(post.viewCount)}
                          </td>
                          <td className="py-3.5 px-3 text-right font-bold tabular-nums text-emerald-400">
                            {formatCount(post.readCount)}
                          </td>
                          <td className="py-3.5 px-3 text-right tabular-nums text-primary">
                            {formatCount(post.likeCount)}
                          </td>
                          <td className="py-3.5 px-3 text-right tabular-nums text-fg">
                            {formatCount(post.commentCount)}
                          </td>
                          <td className="py-3.5 pl-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <Link href={`/posts/${encodeURIComponent(post.id)}`}>
                                <Button size="sm" variant="secondary">
                                  Open
                                </Button>
                              </Link>
                              <button
                                type="button"
                                title="Delete post"
                                onClick={async () => {
                                  await fetch(`${getApiBase()}/posts/${encodeURIComponent(post.id)}`, {
                                    method: 'DELETE',
                                  }).catch(() => {});
                                  toast.success('Post deleted');
                                  void loadStudioPosts();
                                }}
                                className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface-2 text-muted hover:text-danger"
                              >
                                <Icon name="trash" size="sm" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}

        {section === 'music' && <StudioMusicAnalyticsPanel />}

        {/* =================================================================
            3. CONTENT LIBRARY (SEARCH, STATUS FILTERS, BULK, ONE-BY-ONE)
            ================================================================= */}
        {section === 'content' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold text-fg">Content Library</h1>
                <p className="text-xs text-muted">
                  Manage every uploaded video, track HD processing, edit details, or jump into individual analytics.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {selected.size > 0 && (
                  <Button size="sm" variant="danger" leftIcon="trash" onClick={deleteSelected}>
                    Delete ({selected.size})
                  </Button>
                )}
                <Link href="/upload">
                  <Button size="sm" variant="primary" leftIcon="plus">
                    Upload Video
                  </Button>
                </Link>
              </div>
            </div>

            {/* Search, Status Pills & Sort Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface-1 p-3.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'ALL', label: `All (${rows.length})` },
                  { id: 'PUBLISHED', label: `Published (${rows.filter((r) => r.status === 'PUBLISHED').length})` },
                  { id: 'SCHEDULED', label: `Scheduled (${scheduledRows.length})` },
                  { id: 'PROCESSING', label: `Processing (${processingRows.length})` },
                  { id: 'DRAFT', label: `Drafts (${rows.filter((r) => r.status === 'DRAFT').length})` },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setContentStatusFilter(f.id)}
                    className={cn(
                      'rounded-full px-3 py-1 text-xs font-semibold transition-colors',
                      contentStatusFilter === f.id
                        ? 'bg-primary text-white'
                        : 'bg-surface-2 text-muted hover:text-fg',
                    )}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={contentSearch}
                  onChange={(e) => setContentSearch(e.target.value)}
                  placeholder="Filter videos..."
                  className={cn(controlClass, 'h-8 w-44 text-xs')}
                />
                <Select
                  value={contentSort}
                  onChange={(v) => setContentSort(v as any)}
                  options={[
                    { value: 'newest', label: 'Newest First' },
                    { value: 'views', label: 'Most Viewed' },
                    { value: 'watch', label: 'Highest Avg Watch' },
                  ]}
                  className="w-40"
                />
              </div>
            </div>

            {filteredContentRows.length === 0 ? (
              <EmptyState
                icon="upload"
                title="No matching videos"
                description="Try clearing your filter or upload a new video."
                action={
                  <Link href="/upload">
                    <Button variant="primary">Upload Video</Button>
                  </Link>
                }
              />
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-line bg-surface-1">
                <table className="w-full min-w-[820px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-line bg-surface-2/50 text-[11px] font-bold uppercase tracking-wider text-muted">
                      <th className="p-3 w-8">
                        <input
                          type="checkbox"
                          checked={allSelected}
                          onChange={toggleAll}
                          aria-label="Select all"
                        />
                      </th>
                      <th className="p-3">Video</th>
                      <th className="p-3">Status & Quality</th>
                      <th className="p-3 text-right">Views</th>
                      <th className="p-3 text-right">Avg Watch</th>
                      <th className="p-3 text-right">Engagement</th>
                      <th className="p-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/60">
                    {filteredContentRows.map((row) => {
                      const watchHref = row.kind === 'LONG' ? `/watch/${row.id}` : `/video/${row.id}`;
                      const encProg = liveEncodingMap[row.id]?.progress ?? 20;
                      return (
                        <tr key={row.id} className="transition-colors hover:bg-surface-2/40">
                          <td className="p-3">
                            <input
                              type="checkbox"
                              checked={selected.has(row.id)}
                              onChange={() => toggleRow(row.id)}
                              aria-label={`Select ${row.title}`}
                            />
                          </td>
                          <td className="p-3">
                            <div className="flex items-center gap-3">
                              <Link
                                href={watchHref}
                                className="relative aspect-video w-28 shrink-0 overflow-hidden rounded-lg bg-surface-2"
                              >
                                <img
                                  src={row.thumbUrl || '/images/og-image.jpg'}
                                  alt={row.title}
                                  className="h-full w-full object-cover"
                                />
                                {row.durationMs > 0 && (
                                  <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1 py-0.5 text-[9px] font-bold tabular-nums text-white">
                                    {formatDuration(row.durationMs)}
                                  </span>
                                )}
                              </Link>
                              <div className="min-w-0 max-w-[260px]">
                                <Link
                                  href={watchHref}
                                  className="line-clamp-1 text-sm font-bold text-fg hover:text-primary transition-colors"
                                >
                                  {row.title}
                                </Link>
                                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                                  <span>{row.categoryName || 'General'}</span>
                                  <span>·</span>
                                  <span>{new Date(row.createdAt).toLocaleDateString()}</span>
                                  {row.pinned && (
                                    <span className="rounded bg-accent/15 px-1.5 py-0.2 text-[10px] font-bold text-accent">
                                      Pinned
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="p-3 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge variant={STATUS_BADGE[row.status] ?? 'default'}>{row.status}</Badge>
                              <button
                                type="button"
                                onClick={() => void toggleVisibility(row)}
                                className="rounded bg-surface-2 px-1.5 py-0.5 text-[10px] font-semibold text-muted hover:text-fg"
                              >
                                {row.visibility}
                              </button>
                            </div>
                            {row.status === 'PROCESSING' || !row.encodingReady ? (
                              <div className="space-y-1">
                                <p className="text-[10px] font-semibold text-amber-400">
                                  Processing HD ({encProg}%)
                                </p>
                                <div className="h-1 w-24 overflow-hidden rounded-full bg-surface-3">
                                  <div
                                    className="h-full bg-amber-400 transition-all"
                                    style={{ width: `${Math.max(10, encProg)}%` }}
                                  />
                                </div>
                              </div>
                            ) : (
                              <p className="text-[10px] font-semibold text-emerald-400">
                                Adaptive HD ·{' '}
                                {row.resolutions && row.resolutions.length > 0
                                  ? row.resolutions.slice(0, 3).join('/')
                                  : 'Ready'}
                              </p>
                            )}
                            {row.status === 'SCHEDULED' && row.scheduledAt && (
                              <p className="text-[10px] text-primary font-semibold">
                                Launches {new Date(row.scheduledAt).toLocaleString(undefined, {
                                  month: 'short',
                                  day: 'numeric',
                                  hour: 'numeric',
                                  minute: '2-digit',
                                })}
                              </p>
                            )}
                          </td>
                          <td className="p-3 text-right tabular-nums">
                            <p className="text-sm font-bold text-fg">{formatCount(row.views)}</p>
                            <p className="text-[10px] text-muted">{formatCount(row.impressions)} impr</p>
                          </td>
                          <td className="p-3 text-right tabular-nums">
                            <p className="font-bold text-fg">
                              {formatWatchMinutesSeconds(row.avgWatchDurationMs)}
                            </p>
                            <p className="text-[10px] text-muted">{row.completionRate}% comp</p>
                          </td>
                          <td className="p-3 text-right tabular-nums">
                            <p className="font-bold text-fg">
                              {formatCount(row.likes + row.comments + row.shares)}
                            </p>
                            <p className="text-[10px] text-muted">
                              {row.likes}L · {row.comments}C · {row.shares}S
                            </p>
                          </td>
                          <td className="p-3 text-right">
                            <div className="inline-flex items-center justify-end gap-1">
                              {row.status === 'SCHEDULED' && (
                                <Button
                                  size="sm"
                                  variant="primary"
                                  onClick={() => void publishScheduledNow(row.id, row.title)}
                                >
                                  Go Live
                                </Button>
                              )}
                              <IconButton
                                icon="analytics"
                                label="Inspect video analytics"
                                size="sm"
                                onClick={() => inspectVideo(row.id)}
                              />
                              <IconButton
                                icon="edit"
                                label="Edit video"
                                size="sm"
                                onClick={() => setEditingVideo(row)}
                              />
                              <IconButton
                                icon="pin"
                                label={row.pinned ? 'Unpin video' : 'Pin video'}
                                size="sm"
                                onClick={() => void togglePin(row)}
                              />
                              <IconButton
                                icon="trash"
                                label="Delete video"
                                size="sm"
                                onClick={() => void deleteSingle(row.id)}
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* =================================================================
            4. VIDEO RESULTS (CHANNEL-WIDE + ONE-BY-ONE VIDEO & LINK INSPECTOR)
            ================================================================= */}
        {section === 'analytics' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="mb-2 inline-flex items-center rounded-full border border-line bg-surface-1 p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setSection('analytics')}
                    className="rounded-full bg-primary px-3.5 py-1 font-bold text-white shadow-sm"
                  >
                    Video Results
                  </button>
                  <button
                    type="button"
                    onClick={() => setSection('posts')}
                    className="rounded-full px-3.5 py-1 font-bold text-muted hover:text-fg transition-colors"
                  >
                    Post &amp; Article Results
                  </button>
                </div>
                <h1 className="text-2xl font-bold text-fg">
                  {activeVideoRow ? `Video Results — ${activeVideoRow.title}` : 'Video Results'}
                </h1>
                <p className="text-xs text-muted">
                  100% real video playback, retention, description link CTR %, and verified creator RPM — separate from post results.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center rounded-full border border-line bg-surface-1 p-0.5 text-xs">
                  {[7, 28, 90].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setRangeDays(d)}
                      className={cn(
                        'rounded-full px-3 py-1 font-semibold transition-colors',
                        rangeDays === d ? 'bg-primary text-white' : 'text-muted hover:text-fg',
                      )}
                    >
                      {d}d
                    </button>
                  ))}
                </div>
                <Select
                  value={selectedVideoId}
                  onChange={setSelectedVideoId}
                  options={[
                    { value: 'all', label: `All Channel Videos (${rows.length})` },
                    ...rows.map((r) => ({
                      value: r.id,
                      label: `${r.title} (${formatCount(r.views)} views)`,
                    })),
                  ]}
                  className="w-64"
                />
              </div>
            </div>

            {/* Selected Individual Video Banner */}
            {activeVideoRow && (
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-primary/35 bg-primary/5 p-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <img
                    src={activeVideoRow.thumbUrl || '/images/og-image.jpg'}
                    alt={activeVideoRow.title}
                    className="aspect-video w-28 shrink-0 rounded-lg object-cover border border-line"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Badge variant={STATUS_BADGE[activeVideoRow.status] ?? 'default'}>
                        {activeVideoRow.status}
                      </Badge>
                      {activeVideoRow.durationMs > 0 && (
                        <span className="text-xs text-muted tabular-nums">
                          {formatDuration(activeVideoRow.durationMs)}
                        </span>
                      )}
                      {videoAnalytics && videoAnalytics.ratingTotal > 0 && (
                        <span className="text-xs font-semibold text-amber-400">
                          ★ {videoAnalytics.ratingAverage} ({videoAnalytics.ratingTotal})
                        </span>
                      )}
                    </div>
                    <h2 className="mt-1 truncate text-base font-bold text-fg">
                      {activeVideoRow.title}
                    </h2>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="secondary" leftIcon="edit" onClick={() => setEditingVideo(activeVideoRow)}>
                    Edit
                  </Button>
                  <Link
                    href={
                      activeVideoRow.kind === 'LONG'
                        ? `/watch/${activeVideoRow.id}`
                        : `/video/${activeVideoRow.id}`
                    }
                  >
                    <Button size="sm" variant="primary">
                      Open Video
                    </Button>
                  </Link>
                </div>
              </div>
            )}

            {analyticsLoading ? (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-28 rounded-2xl" />
                ))}
              </div>
            ) : (
              <>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <StatCard
                    label="Impressions"
                    value={formatCount(isSingleVideo ? videoAnalytics!.impressions : dashboard.totalImpressions)}
                    icon="star"
                  />
                  <StatCard
                    label="Qualified Views"
                    value={formatCount(isSingleVideo ? videoAnalytics!.views : dashboard.totalViews)}
                    trend={`${isSingleVideo ? videoAnalytics!.ctrPercent : dashboard.ctrPercent}% CTR`}
                    icon="eye"
                  />
                  <StatCard
                    label="Watch Time"
                    value={formatWatchMinutesSeconds(
                      isSingleVideo ? videoAnalytics!.watchTimeMs : dashboard.totalWatchTimeMs,
                    )}
                    trend={`${formatWatchMinutesSeconds(
                      isSingleVideo ? videoAnalytics!.avgWatchDurationMs : dashboard.avgWatchDurationMs,
                    )} avg`}
                    icon="clock"
                  />
                  <StatCard
                    label="Completion Rate"
                    value={`${isSingleVideo ? videoAnalytics!.completionRate : dashboard.avgCompletionRate}%`}
                    trend={`${formatCount(isSingleVideo ? videoAnalytics!.uniqueViewers : dashboard.uniqueViewers)} unique viewers`}
                    icon="check"
                  />
                </div>

                {/* Engagement KPIs Row */}
                <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
                  <StatCard
                    label="Likes"
                    value={formatCount(isSingleVideo ? videoAnalytics!.likes : dashboard.totalLikes)}
                    icon="heart"
                  />
                  <StatCard
                    label="Comments"
                    value={formatCount(isSingleVideo ? videoAnalytics!.comments : dashboard.totalComments)}
                    icon="comment"
                  />
                  <StatCard
                    label="Shares"
                    value={formatCount(isSingleVideo ? videoAnalytics!.shares : dashboard.totalShares)}
                    icon="share"
                  />
                  <StatCard
                    label="Saves"
                    value={formatCount(isSingleVideo ? videoAnalytics!.saves : dashboard.totalSaves)}
                    icon="save"
                  />
                </div>

                {/* Per-Video Retention Curve (When inspecting individual video) */}
                {isSingleVideo && videoAnalytics!.retention.length > 0 && (
                  <section className="rounded-2xl border border-line bg-surface-1 p-5">
                    <h2 className="mb-3 text-sm font-bold text-fg">
                      Audience Retention Curve — {activeVideoRow?.title}
                    </h2>
                    <div className="grid gap-3 sm:grid-cols-4">
                      {videoAnalytics!.retention.map((b) => (
                        <div key={b.bucket} className="rounded-xl border border-line bg-surface-2/40 p-3.5">
                          <p className="text-[11px] font-semibold text-muted">{b.bucket}</p>
                          <p className="mt-1 text-xl font-bold tabular-nums text-fg">{b.pct}%</p>
                          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-3">
                            <div
                              className="h-full rounded-full bg-primary"
                              style={{ width: `${Math.min(100, b.pct)}%` }}
                            />
                          </div>
                          <p className="mt-1 text-[10px] text-muted tabular-nums">{b.count} plays</p>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* Daily Views Trend + Peak Viewing Hours (24h) */}
                <div className="grid gap-6 lg:grid-cols-2">
                  <section className="rounded-2xl border border-line bg-surface-1 p-5">
                    <h2 className="mb-1 text-sm font-bold text-fg">
                      Daily Views Trend ({activeVideoRow ? 'This Video' : 'Channel'})
                    </h2>
                    <p className="mb-3 text-[11px] text-muted">Verified playback volume over the last 7 days</p>
                    <InlineChart
                      data={activeVideoDaily.length > 0 ? activeVideoDaily.map((d) => d.views) : [0, 0, 0, 0, 0, 0, 0]}
                      labels={activeVideoDaily.length > 0 ? activeVideoDaily.map((d) => d.label) : ['-', '-', '-', '-', '-', '-', '-']}
                      color="#00f2ea"
                      height={190}
                    />
                  </section>

                  <section className="rounded-2xl border border-line bg-surface-1 p-5">
                    <h2 className="mb-1 text-sm font-bold text-fg">Peak Viewing Hours (24h)</h2>
                    <p className="mb-3 text-[11px] text-muted">
                      Best times to schedule your next video based on real viewer activity
                    </p>
                    <div className="flex h-[180px] items-end gap-1 pt-4">
                      {(activeHourly.length === 24
                        ? activeHourly
                        : Array.from({ length: 24 }, (_, h) => ({ hour: h, label: `${h}h`, views: 0 }))
                      ).map((slot) => {
                        const barPx =
                          slot.views > 0
                            ? Math.max(12, Math.round((slot.views / maxHourlyViews) * 136))
                            : 5;
                        return (
                          <div key={slot.hour} className="group flex flex-1 flex-col items-center gap-1.5 justify-end">
                            <div
                              title={`${slot.label}: ${slot.views} views`}
                              className={cn(
                                'w-full rounded-t transition-all',
                                slot.views > 0
                                  ? 'bg-gradient-to-t from-primary to-rose-400 shadow-sm'
                                  : 'bg-surface-2',
                              )}
                              style={{ height: `${barPx}px` }}
                            />
                            <span className="h-3 text-[9px] text-muted tabular-nums">
                              {slot.hour % 4 === 0 ? slot.label : ''}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                </div>

                {/* Clean Audience Demographics (Age & Gender — ZERO account redirect link) */}
                <section className="rounded-2xl border border-line bg-surface-1 p-5">
                  <div className="mb-4">
                    <h2 className="text-sm font-bold text-fg">Audience Demographics</h2>
                    <p className="text-xs text-muted">
                      Age bracket & gender distribution from viewers who choose to share profile demographics.
                    </p>
                  </div>
                  <div className="grid gap-6 md:grid-cols-2">
                    <div>
                      <p className="mb-2.5 text-[11px] font-bold uppercase tracking-wider text-muted">
                        Age Brackets
                      </p>
                      {activeDemographics.ageGroups.length === 0 ? (
                        <p className="text-xs text-muted py-3">
                          Age demographics will populate automatically as viewers watch.
                        </p>
                      ) : (
                        <div className="space-y-2.5">
                          {(() => {
                            const total = Math.max(
                              1,
                              activeDemographics.ageGroups.reduce((s, a) => s + a.count, 0),
                            );
                            return activeDemographics.ageGroups.map((grp) => {
                              const pct = Math.round((grp.count / total) * 100);
                              return (
                                <div key={grp.label} className="space-y-1">
                                  <div className="flex justify-between text-xs">
                                    <span className="font-semibold text-fg">{grp.label}</span>
                                    <span className="tabular-nums text-muted">
                                      {grp.count} ({pct}%)
                                    </span>
                                  </div>
                                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                                    <div
                                      className="h-full rounded-full bg-accent"
                                      style={{ width: `${Math.max(4, pct)}%` }}
                                    />
                                  </div>
                                </div>
                              );
                            });
                          })()}
                        </div>
                      )}
                    </div>

                    <div>
                      <p className="mb-2.5 text-[11px] font-bold uppercase tracking-wider text-muted">
                        Gender Breakdown
                      </p>
                      {activeDemographics.genders.length === 0 ? (
                        <p className="text-xs text-muted py-3">
                          Gender demographics will populate automatically as viewers watch.
                        </p>
                      ) : (
                        <div className="space-y-2.5">
                          {(() => {
                            const total = Math.max(
                              1,
                              activeDemographics.genders.reduce((s, g) => s + g.count, 0),
                            );
                            return activeDemographics.genders.map((grp) => {
                              const pct = Math.round((grp.count / total) * 100);
                              return (
                                <div key={grp.label} className="space-y-1">
                                  <div className="flex justify-between text-xs">
                                    <span className="font-semibold text-fg">{grp.label}</span>
                                    <span className="tabular-nums text-muted">
                                      {grp.count} ({pct}%)
                                    </span>
                                  </div>
                                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                                    <div
                                      className="h-full rounded-full bg-primary"
                                      style={{ width: `${Math.max(4, pct)}%` }}
                                    />
                                  </div>
                                </div>
                              );
                            });
                          })()}
                        </div>
                      )}
                    </div>
                  </div>
                </section>

                {/* Sri Lanka Dotted Traffic Map + Traffic Sources & Devices */}
                <SriLankaDottedMap
                  cities={activeGeoCities.map((c) => ({ name: c.name, count: c.views }))}
                  countries={activeGeoCountries.map((g) => ({ name: g.name, count: g.views }))}
                  title={
                    activeVideoRow
                      ? `Sri Lanka Viewer Map — ${activeVideoRow.title}`
                      : 'Sri Lanka Channel Traffic Map'
                  }
                  subtitle="Verified viewer locations plotted across Sri Lanka districts and global regions"
                  metricLabel="views"
                />

                <section className="rounded-2xl border border-line bg-surface-1 p-5 space-y-4">
                  <h2 className="text-sm font-bold text-fg">Traffic Sources &amp; Devices</h2>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <p className="mb-2 text-[11px] font-bold uppercase text-muted">Discovery Sources</p>
                      {activeTrafficSources.length === 0 ? (
                        <p className="text-xs text-muted">No traffic sources yet</p>
                      ) : (
                        <div className="space-y-2">
                          {activeTrafficSources.map((s) => (
                            <div key={s.source} className="flex justify-between text-xs">
                              <span className="font-semibold uppercase text-primary">{s.source}</span>
                              <span className="tabular-nums text-muted">{s.views} views</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    <div>
                      <p className="mb-2 text-[11px] font-bold uppercase text-muted">Devices</p>
                      {activeDevices.length === 0 ? (
                        <p className="text-xs text-muted">No device data yet</p>
                      ) : (
                        <div className="space-y-2">
                          {activeDevices.map((d) => (
                            <div key={d.name} className="flex justify-between text-xs">
                              <span className="font-semibold text-fg">{d.name}</span>
                              <span className="tabular-nums text-muted">{d.views} views</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </section>

                {/* Video Description Links — Real Outbound Clicks, CTR % & Verified Effective RPM */}
                {(() => {
                  const scopedVideoLinks =
                    selectedVideoId === 'all'
                      ? linkAnalytics.videoLinks
                      : linkAnalytics.videoLinks.filter((l) => l.targetId === selectedVideoId);
                  return (
                    <section className="rounded-2xl border border-line bg-surface-1 p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h2 className="text-sm font-bold text-fg">
                            Video Attached / Description Links ({scopedVideoLinks.length})
                          </h2>
                          <p className="text-xs text-muted">
                            100% real outbound link clicks, link CTR %, and verified effective RPM (${linkAnalytics.monetizationReal.effectiveRpmUsd.toFixed(2)} RPM · ${linkAnalytics.monetizationReal.earnedUsd.toFixed(2)} earned) across your video descriptions.
                          </p>
                        </div>
                        <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold text-emerald-400">
                          {formatCount(linkAnalytics.videoSummary.totalLinkClicks)} clicks · {linkAnalytics.videoSummary.overallLinkCtrPct}% CTR
                        </span>
                      </div>

                      {scopedVideoLinks.length === 0 ? (
                        <div className="rounded-xl border border-line/60 bg-surface-2/30 py-6 text-center">
                          <p className="text-xs font-semibold text-fg">
                            No outbound links added to {selectedVideoId === 'all' ? 'your video descriptions' : 'this video description'} yet
                          </p>
                          <p className="mt-1 text-[11px] text-muted">
                            Add any https:// URL inside a video description when uploading or editing a video to measure real clicks &amp; CTR here.
                          </p>
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead>
                              <tr className="border-b border-line text-[11px] font-bold uppercase tracking-wider text-muted">
                                <th className="pb-3 pr-4">Description Link</th>
                                <th className="pb-3 px-3">Source Video</th>
                                <th className="pb-3 px-3 text-right">Video Views</th>
                                <th className="pb-3 px-3 text-right">Real Clicks</th>
                                <th className="pb-3 px-3 text-right">Link CTR</th>
                                <th className="pb-3 pl-3 text-right">Effective RPM</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-line/60">
                              {scopedVideoLinks.map((lnk, idx) => (
                                <tr key={`${lnk.targetId}_${lnk.url}_${idx}`} className="hover:bg-surface-2/40">
                                  <td className="py-3 pr-4 max-w-[260px]">
                                    <p className="truncate font-bold text-fg">{lnk.label}</p>
                                    <a
                                      href={lnk.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="block truncate text-[11px] text-primary hover:underline"
                                    >
                                      {lnk.url}
                                    </a>
                                  </td>
                                  <td className="py-3 px-3 max-w-[240px]">
                                    <button
                                      type="button"
                                      onClick={() => setSelectedVideoId(lnk.targetId)}
                                      className="line-clamp-1 text-left font-semibold text-fg hover:text-primary"
                                    >
                                      {lnk.targetTitle}
                                    </button>
                                  </td>
                                  <td className="py-3 px-3 text-right tabular-nums text-fg">
                                    {formatCount(lnk.views)}
                                  </td>
                                  <td className="py-3 px-3 text-right font-bold tabular-nums text-accent">
                                    {formatCount(lnk.clicks)}
                                  </td>
                                  <td className="py-3 px-3 text-right font-bold tabular-nums text-emerald-400">
                                    {lnk.ctrPct}%
                                  </td>
                                  <td className="py-3 pl-3 text-right tabular-nums text-muted">
                                    ${linkAnalytics.monetizationReal.effectiveRpmUsd.toFixed(2)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </section>
                  );
                })()}
              </>
            )}
          </div>
        )}

        {/* =================================================================
            5. TRAFFIC HEATMAP & PRIVACY-SAFE REGIONAL BREAKDOWN
            ================================================================= */}
        {section === 'traffic' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold text-fg">Traffic &amp; Sri Lanka Heatmap</h1>
                <p className="text-xs text-muted">
                  Regional luminance heatmap scaling brightness by district traffic intensity, paired with aggregated source &amp; device reach.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="secondary" leftIcon="repost" onClick={() => void loadStudio()}>
                  Refresh Heatmap
                </Button>
                <Button size="sm" variant="secondary" leftIcon="download" onClick={exportCsv}>
                  Export CSV
                </Button>
              </div>
            </div>

            {/* Aggregated XHARE Discovery Surface Attribution */}
            <StudioDiscoveryPanel />

            {/* Creator Privacy Shield Notice */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-accent/30 bg-accent/5 px-4 py-3 text-xs">
              <div className="flex items-center gap-2.5 text-fg">
                <Icon name="shield" size="sm" className="shrink-0 text-accent" />
                <span>
                  <strong>Viewer Privacy Protected:</strong> Individual viewer identities, visitor trails, and IP addresses are restricted to Platform Admins &amp; Safety Officers. Creators receive aggregated regional heatmaps and discovery metrics.
                </span>
              </div>
              {(me?.role === 'ADMIN' ||
                me?.role === 'SUPER_ADMIN' ||
                me?.role === 'SENIOR_MODERATOR' ||
                me?.role === 'COMMUNITY_MODERATOR') && (
                <Link
                  href="/admin"
                  className="shrink-0 rounded-full border border-accent/40 bg-accent/15 px-3 py-1 text-[11px] font-bold text-accent hover:bg-accent/25"
                >
                  Open Officer Telemetry →
                </Link>
              )}
            </div>

            {/* Source & Region Filter Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface-1 p-3.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {['ALL', 'foryou', 'watch', 'explore', 'profile', 'search'].map((src) => (
                  <button
                    key={src}
                    type="button"
                    onClick={() => setTrafficSourceFilter(src)}
                    className={cn(
                      'rounded-full px-3 py-1 text-xs font-semibold uppercase transition-colors',
                      trafficSourceFilter === src
                        ? 'bg-primary text-white'
                        : 'bg-surface-2 text-muted hover:text-fg',
                    )}
                  >
                    {src}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={trafficSearch}
                onChange={(e) => setTrafficSearch(e.target.value)}
                placeholder="Filter by video, district, device..."
                className={cn(controlClass, 'h-8 w-56 text-xs')}
              />
            </div>

            {/* Luminous Intensity-Scaled Sri Lanka Traffic Heatmap */}
            <SriLankaDottedMap
              cities={heatmapCitiesForSource}
              countries={dashboard.geoCountries.map((g) => ({ name: g.name, count: g.views }))}
              title={
                trafficSourceFilter === 'ALL'
                  ? 'Sri Lanka Live Traffic Heatmap (All Discovery Sources)'
                  : `Sri Lanka Live Traffic Heatmap — ${trafficSourceFilter.toUpperCase()} Traffic`
              }
              subtitle="Light brightness and glow radius scale directly with verified regional traffic volume across Sri Lanka"
              metricLabel="views"
            />

            {/* 24-Hour Thermal Peak Activity Strip */}
            <section className="rounded-2xl border border-line bg-surface-1 p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-fg">24-Hour Traffic Intensity Heatmap</h2>
                  <p className="text-xs text-muted">
                    Brighter blocks indicate peak viewing hours across your channel.
                  </p>
                </div>
                <span className="text-[11px] font-semibold text-muted">
                  Local 24h Distribution
                </span>
              </div>
              {(() => {
                const hours =
                  dashboard.hourlyActivity.length === 24
                    ? dashboard.hourlyActivity
                    : Array.from({ length: 24 }, (_, h) => ({
                        hour: h,
                        label: `${h === 0 ? 12 : h > 12 ? h - 12 : h}${h < 12 ? 'a' : 'p'}`,
                        views: 0,
                      }));
                const peakHour = Math.max(1, ...hours.map((h) => h.views));
                return (
                  <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-12">
                    {hours.map((slot) => {
                      const ratio = slot.views / peakHour;
                      const bg =
                        slot.views === 0
                          ? 'rgba(255,255,255,0.04)'
                          : ratio >= 0.72
                            ? 'rgba(254,44,85,0.88)'
                            : ratio >= 0.4
                              ? 'rgba(245,158,11,0.72)'
                              : 'rgba(37,244,238,0.42)';
                      return (
                        <div
                          key={slot.hour}
                          title={`${slot.label}: ${slot.views} views`}
                          className="flex flex-col items-center justify-center rounded-xl border border-line/60 px-1.5 py-2 text-center transition-all"
                          style={{
                            backgroundColor: bg,
                            boxShadow:
                              ratio >= 0.65 && slot.views > 0
                                ? '0 0 14px rgba(254,44,85,0.45)'
                                : undefined,
                          }}
                        >
                          <span className="text-[10px] font-bold text-white/90">{slot.label}</span>
                          <span className="mt-0.5 text-[11px] font-extrabold tabular-nums text-white">
                            {slot.views}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </section>

            {/* Aggregated Privacy-Safe Video Regional Summary (No Viewer Names or IPs) */}
            <div className="overflow-x-auto rounded-2xl border border-line bg-surface-1">
              <div className="border-b border-line px-4 py-3">
                <h2 className="text-sm font-bold text-fg">Aggregated Traffic by Video</h2>
                <p className="text-[11px] text-muted">
                  Summary of total views, dominant discovery source, device mix, and hottest district per video.
                </p>
              </div>
              <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-line bg-surface-2/50 text-[11px] font-bold uppercase tracking-wider text-muted">
                    <th className="p-3">Video</th>
                    <th className="p-3 text-right">Total Views</th>
                    <th className="p-3">Top Source</th>
                    <th className="p-3">Primary Device</th>
                    <th className="p-3">Top District</th>
                    <th className="p-3 text-right">Last Activity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/60">
                  {filteredVideoTrafficSummary.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-muted">
                        No regional traffic matches this filter yet.
                      </td>
                    </tr>
                  ) : (
                    filteredVideoTrafficSummary.map((row) => (
                      <tr key={row.videoId} className="hover:bg-surface-2/40 transition-colors">
                        <td className="p-3">
                          <button
                            type="button"
                            onClick={() => inspectVideo(row.videoId)}
                            className="font-bold text-fg hover:text-primary transition-colors text-left"
                          >
                            {row.videoTitle}
                          </button>
                        </td>
                        <td className="p-3 text-right font-extrabold tabular-nums text-fg">
                          {formatCount(row.views)}
                        </td>
                        <td className="p-3">
                          <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-bold uppercase text-primary">
                            {row.topSource}
                          </span>
                        </td>
                        <td className="p-3 text-fg">{row.topDevice}</td>
                        <td className="p-3 font-semibold text-accent">{row.topCity}</td>
                        <td className="p-3 text-right tabular-nums text-muted">
                          {new Date(row.lastActivityAt).toLocaleString(undefined, {
                            month: 'short',
                            day: 'numeric',
                            hour: 'numeric',
                            minute: '2-digit',
                          })}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* =================================================================
            6. COMMENTS MANAGER
            ================================================================= */}
        {section === 'comments' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold text-fg">Comments Manager</h1>
                <p className="text-xs text-muted">
                  Read, reply directly, and moderate comments across all your videos in one place.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={commentSearch}
                  onChange={(e) => setCommentSearch(e.target.value)}
                  placeholder="Search comments..."
                  className={cn(controlClass, 'h-9 w-48 text-xs')}
                />
                <Select
                  value={commentVideoFilter}
                  onChange={setCommentVideoFilter}
                  options={[
                    { value: 'ALL', label: 'All Videos' },
                    ...rows.map((r) => ({ value: r.id, label: r.title })),
                  ]}
                  className="w-52"
                />
              </div>
            </div>

            {filteredComments.length === 0 ? (
              <EmptyState
                icon="comment"
                title="No comments yet"
                description="Audience comments on your videos will appear here for one-click replies."
              />
            ) : (
              <div className="space-y-3">
                {filteredComments.map((comment) => (
                  <div
                    key={comment.id}
                    className="rounded-2xl border border-line bg-surface-1 p-4 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-bold text-fg">{comment.authorName}</span>
                        <span className="text-muted">@{comment.authorUsername}</span>
                        <span className="text-muted">on</span>
                        <button
                          type="button"
                          onClick={() => inspectVideo(comment.videoId)}
                          className="font-semibold text-primary hover:underline"
                        >
                          {comment.videoTitle}
                        </button>
                      </div>
                      <span className="text-[11px] text-muted">
                        {new Date(comment.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-sm text-fg">{comment.body}</p>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setReplyTargetId(replyTargetId === comment.id ? null : comment.id);
                          setReplyDraft('');
                        }}
                      >
                        Reply
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void deleteComment(comment.id)}
                      >
                        Delete
                      </Button>
                    </div>

                    {replyTargetId === comment.id && (
                      <div className="mt-2 flex gap-2">
                        <input
                          type="text"
                          value={replyDraft}
                          onChange={(e) => setReplyDraft(e.target.value)}
                          placeholder={`Reply to @${comment.authorUsername}...`}
                          className={cn(controlClass, 'flex-1 text-xs')}
                        />
                        <Button size="sm" onClick={() => void sendCommentReply(comment)}>
                          Send
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* =================================================================
            7. MONETIZATION
            ================================================================= */}
        {section === 'monetization' && (
          <div className="space-y-6">
            <div>
              <h1 className="text-2xl font-bold text-fg">Creator Earnings</h1>
              <p className="text-xs text-muted">
                Track your creator coin balance and upcoming gifting &amp; payout features.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <StatCard
                label="Available Balance"
                value={`${formatCount(dashboard.coinBalance)} coins`}
                icon="wallet"
              />
              <StatCard
                label="Total Earned"
                value={`${formatCount(dashboard.totalEarnedCoins)} coins`}
                icon="gift"
              />
              <StatCard
                label="Coin Top-Ups & Gifts"
                value="Coming Soon"
                icon="clock"
              />
            </div>
            <div className="rounded-2xl border border-line bg-surface-1 p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-bold text-fg">Withdraw or Manage Coins</h2>
                <p className="text-xs text-muted">
                  Open your Xhare Wallet to view full transaction history, top up, or request payouts.
                </p>
              </div>
              <Link href="/wallet">
                <Button variant="primary" leftIcon="wallet">
                  Open Wallet
                </Button>
              </Link>
            </div>
          </div>
        )}

        {/* =================================================================
            8. COPYRIGHT & STANDING
            ================================================================= */}
        {section === 'copyright' && (
          <div className="space-y-6">
            <div>
              <h1 className="text-2xl font-bold text-fg">Copyright & Channel Standing</h1>
              <p className="text-xs text-muted">
                Monitor active claims, account strikes, and rights status.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <StatCard
                label="Active Claims"
                value={String(copyright.claims.length)}
                icon="shield"
              />
              <StatCard
                label="Active Strikes"
                value={String(copyright.strikes.length)}
                icon="flag"
              />
            </div>
            {copyright.claims.length === 0 && copyright.strikes.length === 0 ? (
              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-6 text-center">
                <Icon name="check" size="lg" className="mx-auto mb-2 text-emerald-400" />
                <p className="text-sm font-bold text-fg">Your channel has zero copyright claims or strikes</p>
                <p className="mt-1 text-xs text-muted">All creator tools, LIVE streaming, and monetization are unlocked.</p>
              </div>
            ) : (
              <div className="space-y-2">
                {copyright.claims.map((c) => (
                  <div key={c.id} className="rounded-xl border border-line bg-surface-1 p-4 text-xs">
                    <p className="font-bold text-fg">Claim by {c.claimantName} · {c.status}</p>
                    <p className="text-muted mt-0.5">{c.video?.caption || c.video?.id}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* =================================================================
            9. STUDIO SETTINGS
            ================================================================= */}
        {section === 'settings' && (
          <div className="space-y-5">
            <div>
              <h1 className="text-2xl font-bold text-fg">Channel & Studio Settings</h1>
              <p className="text-xs text-muted">
                Quickly manage your channel identity, privacy defaults, security, and notifications.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                { title: 'Account & Profile', desc: 'Username, display name, bio, and profile details', href: '/settings/account', icon: 'profile' as IconName },
                { title: 'Privacy & Permissions', desc: 'Control comments, downloads, duets, and who can reach you', href: '/settings/privacy', icon: 'lock' as IconName },
                { title: 'Security & Login', desc: 'Password, 2FA, passkeys, and active sessions', href: '/settings/security', icon: 'shield' as IconName },
                { title: 'Notifications', desc: 'Configure live alerts, comment replies, and digest preferences', href: '/settings/notifications', icon: 'inbox' as IconName },
              ].map((card) => (
                <Link
                  key={card.href}
                  href={card.href}
                  className="flex items-start gap-3 rounded-2xl border border-line bg-surface-1 p-4 transition-colors hover:border-primary/40 hover:bg-surface-2/40"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
                    <Icon name={card.icon} size="md" />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-fg">{card.title}</p>
                    <p className="mt-0.5 text-xs text-muted">{card.desc}</p>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Edit / Reschedule Video Modal */}
      {editingVideo && (
        <EditVideoModal
          open={Boolean(editingVideo)}
          onClose={() => setEditingVideo(null)}
          video={editingVideo}
          onSaved={() => {
            setEditingVideo(null);
            void loadStudio();
            void queryClient.invalidateQueries({ queryKey: ['feed'] });
          }}
        />
      )}
    </div>
  );
}

export default function StudioPage() {
  return (
    <Suspense fallback={null}>
      <StudioInner />
    </Suspense>
  );
}
