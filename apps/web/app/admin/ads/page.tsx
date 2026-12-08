'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, EmptyState, Icon, Modal, Select, useToast } from '@xhare/ui';
import { adminFetch, useAdminToken } from '@/lib/admin-api';
import { getApiBase } from '@/lib/api-base';
import { resolveAdAsset, serveAd, type AdFormat, type ServedAd } from '@/lib/ads';
import {
  ALL_SRI_LANKA_DISTRICTS,
  ALL_SRI_LANKA_TOWNS,
  SRI_LANKA_GEO,
  searchSriLankaLocations,
} from '@/lib/sri-lanka-geo';
import { useAuth } from '@/lib/store';
import { formatCount } from '@/lib/utils';
import { AdAudiencePanel } from '@/components/AdAudiencePanel';
import { AdsDailyChart, type DailyAdPoint } from '@/components/AdsDailyChart';
import { AdsMediaKitTab } from '@/components/AdsMediaKitTab';
import { ArticleSmartLinkCard } from '@/components/ArticleSmartLinkCard';
import { BrandRecallPrompt } from '@/components/BrandRecallPrompt';
import { PrerollAd } from '@/components/PrerollAd';
import { SponsoredBannerCard } from '@/components/SponsoredBannerCard';

interface AdCampaign {
  id: string;
  name: string;
  advertiser: string;
  headline?: string;
  ctaLabel?: string;
  skipAfterSec?: number;
  recallEnabled?: boolean;
  format: AdFormat;
  status: 'ACTIVE' | 'PAUSED' | 'ENDED' | 'EXHAUSTED';
  pricingModel: 'CPM' | 'CPC' | 'CPV';
  budgetUsd: number;
  spentUsd: number;
  cpmUsd: number;
  cpcUsd?: number;
  cpvUsd?: number;
  impressions: number;
  clicks: number;
  completions: number;
  skips?: number;
  q25?: number;
  q50?: number;
  q75?: number;
  vtrPct?: number;
  ecpmUsd?: number;
  ctr: number;
  avgWatchTimeSec: number | null;
  skipRatePct: number | null;
  recallResponses?: number;
  recalledCount?: number;
  recallRatePct?: number | null;
  shareKey?: string;
  sharePath?: string;
  smartlinkPath?: string;
  vastXmlPath?: string;
  adProviderFallback?: string;
  targeting: {
    countries: string[];
    districts?: string[];
    cities?: string[];
    ageMin: number;
    ageMax: number;
    gender?: 'ALL' | 'MALE' | 'FEMALE';
    interests?: string[];
    timeSpentTier?: 'ALL' | 'CASUAL' | 'REGULAR' | 'POWER';
    languages?: Array<'si' | 'ta' | 'en'>;
    devices: Array<'MOBILE' | 'DESKTOP' | 'TABLET'>;
    os: string[];
  };
  creativeUrl?: string;
  destinationUrl?: string;
  createdAt: string;
}

interface SmartLinksConfig {
  enabled: boolean;
  provider: string;
  fallbackProvider: string;
  revenueSharePercent: number;
  platformSharePercent?: number;
  antiAdblockBypass: boolean;
  minPayoutLkr?: number;
  minPayoutUsd: number | null;
  targetingGeo: string[];
  directSmartlinkUrl?: string;
  vastTagUrl?: string;
  skipAfterSec?: number;
  frequencyCapPerHour?: number;
  usdToLkrRate?: number;
}

interface AdsOverviewResponse {
  metrics: {
    totalImpressions: number;
    totalClicks: number;
    totalCompletions?: number;
    ctr: number;
    avgEcpm: number;
    totalRevenueUsd: number;
    totalCreatorUsd?: number;
    totalPlatformUsd?: number;
    avgWatchTimeSec: number;
    skipRatePct: number;
    completionRatePct: number;
    revenueChangePct: number | null;
    recallResponses?: number;
    recalledCount?: number;
    recallRatePct?: number | null;
    usdToLkrRate?: number;
    activeCampaigns?: number;
    totalBudgetUsd?: number;
    totalSpentUsd?: number;
  };
  formatBreakdown: Array<{
    formatKey?: string;
    format: string;
    impressions: number;
    clicks?: number;
    revenueUsd?: number;
    share: number;
    ecpm: number;
  }>;
  geoDistribution: Array<{
    country: string;
    code: string;
    sharePct: number;
    impressions: number;
    clicks?: number;
  }>;
  deviceBreakdown: Array<{
    device: string;
    impressions?: number;
    clicks?: number;
    sharePct: number;
  }>;
  daily?: DailyAdPoint[];
  providers?: Array<{
    provider: string;
    label: string;
    impressions: number;
    clicks: number;
    revenueUsd: number;
    creatorUsd: number;
    platformUsd: number;
  }>;
  campaigns: AdCampaign[];
  smartlinksConfig: SmartLinksConfig;
}

interface VastResolveResult {
  ok: boolean;
  version: string;
  title: string;
  duration: string;
  mediaUrl: string;
  mediaType: string;
  clickThrough: string;
  impressionTrackers: number;
  wrappersFollowed: number;
  mediaFilesCount: number;
}

const FORMAT_OPTIONS = [
  { value: 'VAST_PREROLL', label: 'VAST Video Pre-Roll (In-Stream)' },
  { value: 'VAST_MIDROLL', label: 'VAST Video Mid-Roll (Longform)' },
  { value: 'DISPLAY_BANNER', label: 'Display Banner (Home Feed & Sidebar)' },
  { value: 'SMARTLINK', label: 'Article SmartLink (Tracked Redirect)' },
];

const FORMAT_BADGE: Record<string, { label: string; icon: 'video' | 'image' | 'link'; cls: string }> = {
  VAST_PREROLL: { label: 'Pre-Roll Video', icon: 'video', cls: 'bg-rose-500/15 text-rose-400 border-rose-500/30' },
  VAST_MIDROLL: { label: 'Mid-Roll Video', icon: 'video', cls: 'bg-orange-500/15 text-orange-400 border-orange-500/30' },
  DISPLAY_BANNER: { label: 'Display Banner', icon: 'image', cls: 'bg-sky-500/15 text-sky-400 border-sky-500/30' },
  SMARTLINK: { label: 'SmartLink', icon: 'link', cls: 'bg-amber-400/15 text-amber-400 border-amber-400/30' },
};

const STATUS_BADGE: Record<string, string> = {
  ACTIVE: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
  PAUSED: 'bg-amber-400/15 text-amber-400 border-amber-400/30',
  EXHAUSTED: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
  ENDED: 'bg-zinc-500/15 text-zinc-400 border-zinc-500/30',
};

const GLOBAL_TARGET_MARKETS = [
  { code: 'LK', label: 'Sri Lanka (LK)' },
  { code: 'AE', label: 'UAE (AE)' },
  { code: 'US', label: 'United States (US)' },
  { code: 'GB', label: 'United Kingdom (GB)' },
  { code: 'AU', label: 'Australia (AU)' },
  { code: 'CA', label: 'Canada (CA)' },
  { code: 'SG', label: 'Singapore (SG)' },
  { code: 'IN', label: 'India (IN)' },
  { code: 'IT', label: 'Italy (IT)' },
  { code: 'QA', label: 'Qatar (QA)' },
];

const USER_HABITS_AND_INTERESTS = [
  'Cinema & Sinhala Dubbed Movies',
  'Tech & Smartphone Gadgets',
  'Gaming & Esports',
  'Music & Sinhala Originals',
  'News & Current Affairs',
  'Education & Tuition',
  'Cooking & Street Food',
  'Cricket, Fitness & Sports',
  'Sri Lanka Travel & Tourism',
  'Fashion & Beauty',
  'Business & Crypto',
];

const AD_PROVIDER_FALLBACKS = [
  { value: 'Monetag VAST', label: 'Monetag VAST In-Stream' },
  { value: 'Adsterra SmartLink', label: 'Adsterra SmartLinks & Banners' },
  { value: 'PropellerAds Demand', label: 'PropellerAds Direct Demand' },
  { value: 'Google Ad Manager', label: 'Google Ad Manager / AdSense' },
];

function detectPreviewKind(url: string, format: string): 'video' | 'image' | 'vast' | 'link' {
  if (format === 'SMARTLINK') return 'link';
  const clean = url.trim().split('?')[0]!.toLowerCase();
  if (!clean) return 'link';
  if (clean.endsWith('.xml') || /[?&](vast|tag)=/i.test(url)) return 'vast';
  if (/\.(mp4|webm|m4v|mov|m3u8)$/.test(clean) || (clean.includes('/media/view') && /post-videos|\.(mp4|webm|mov|m3u8)/i.test(url))) {
    return 'video';
  }
  if (/\.(png|jpe?g|webp|gif|avif|svg)$/.test(clean) || (clean.includes('/media/view') && /\.(png|jpe?g|webp|gif|avif)/i.test(url))) {
    return 'image';
  }
  return format === 'DISPLAY_BANNER' ? 'image' : 'video';
}

function getNarrowTargetingReasons(c: AdCampaign): string[] {
  const t = c.targeting;
  const reasons: string[] = [];
  if (t.ageMin > 18 || t.ageMax < 65) reasons.push(`Age ${t.ageMin}–${t.ageMax}`);
  if (t.gender && t.gender !== 'ALL') reasons.push(`Gender ${t.gender}`);
  if (t.interests && t.interests.length > 0) reasons.push(`${t.interests.length} interest filter(s)`);
  if (t.timeSpentTier && t.timeSpentTier !== 'ALL') reasons.push(`Tier ${t.timeSpentTier}`);
  if (t.cities && t.cities.length > 0) reasons.push(`${t.cities.length} exact town(s)`);
  return reasons;
}

export default function AdminAdsPage() {
  const token = useAdminToken();
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [data, setData] = useState<AdsOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'campaigns' | 'smartlinks' | 'breakdowns' | 'mediakit'>('campaigns');
  const [currency, setCurrency] = useState<'USD' | 'LKR'>('USD');

  // Campaigns filter bar
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'PAUSED' | 'EXHAUSTED' | 'ENDED'>('ALL');
  const [formatFilter, setFormatFilter] = useState<'ALL' | AdFormat>('ALL');

  // Create / Edit Campaign Modal state
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [builderStep, setBuilderStep] = useState<'geo' | 'demo' | 'interests' | 'pricing'>('geo');
  const [savingCampaign, setSavingCampaign] = useState(false);
  const [uploadingCreative, setUploadingCreative] = useState(false);
  const [resolvingVast, setResolvingVast] = useState(false);
  const [vastInfo, setVastInfo] = useState<VastResolveResult | null>(null);
  const [mediaPreviewErr, setMediaPreviewErr] = useState(false);

  const [campName, setCampName] = useState('');
  const [campAdvertiser, setCampAdvertiser] = useState('');
  const [campHeadline, setCampHeadline] = useState('');
  const [campCtaLabel, setCampCtaLabel] = useState('');
  const [campFormat, setCampFormat] = useState<string>('VAST_PREROLL');
  const [campBudget, setCampBudget] = useState('100');
  const [campCpm, setCampCpm] = useState('2.50');
  const [campCpc, setCampCpc] = useState('0.04');
  const [campCpv, setCampCpv] = useState('0.012');
  const [pricingModel, setPricingModel] = useState<'CPM' | 'CPC' | 'CPV'>('CPM');
  const [campSkipAfterSec, setCampSkipAfterSec] = useState(5);
  const [campRecallEnabled, setCampRecallEnabled] = useState(true);
  const [campFallbackProvider, setCampFallbackProvider] = useState('Monetag VAST');
  const [campCreativeUrl, setCampCreativeUrl] = useState('');
  const [campDestUrl, setCampDestUrl] = useState('https://xhare.cc');

  // Broad, high-fill defaults so every new campaign delivers immediately!
  const [selectedGeos, setSelectedGeos] = useState<string[]>(['LK']);
  const [selectedDistricts, setSelectedDistricts] = useState<string[]>([]);
  const [selectedCities, setSelectedCities] = useState<string[]>([]);
  const [townSearchQuery, setTownSearchQuery] = useState('');
  const [expandedDistrict, setExpandedDistrict] = useState<string | null>(null);
  const [selectedAgeMin, setSelectedAgeMin] = useState(18);
  const [selectedAgeMax, setSelectedAgeMax] = useState(65);
  const [selectedGender, setSelectedGender] = useState<'ALL' | 'MALE' | 'FEMALE'>('ALL');
  const [selectedDevices, setSelectedDevices] = useState<Array<'MOBILE' | 'DESKTOP' | 'TABLET'>>(['MOBILE', 'DESKTOP', 'TABLET']);
  const [selectedOs, setSelectedOs] = useState<string[]>(['All']);
  const [selectedLanguages, setSelectedLanguages] = useState<Array<'si' | 'ta' | 'en'>>(['si', 'ta', 'en']);
  const [selectedInterests, setSelectedInterests] = useState<string[]>([]);
  const [selectedTimeTier, setSelectedTimeTier] = useState<'ALL' | 'CASUAL' | 'REGULAR' | 'POWER'>('ALL');

  // SmartLinks / Global settings state
  const [slEnabled, setSlEnabled] = useState(false);
  const [slProvider, setSlProvider] = useState('Monetag Direct / XHARE Ad Engine');
  const [slFallback, setSlFallback] = useState('Adsterra SmartLink');
  const [slRevShare, setSlRevShare] = useState(60);
  const [slAntiAdblock, setSlAntiAdblock] = useState(false);
  const [slGeos, setSlGeos] = useState<string[]>(['LK']);
  const [slDirectUrl, setSlDirectUrl] = useState('');
  const [slVastUrl, setSlVastUrl] = useState('');
  const [slSkipSec, setSlSkipSec] = useState(5);
  const [slFreqCap, setSlFreqCap] = useState(3);
  const [slFxRate, setSlFxRate] = useState(300);
  const [savingSmartlinks, setSavingSmartlinks] = useState(false);
  const [testingGlobalVast, setTestingGlobalVast] = useState(false);

  // Live Preview Sandbox modal
  const [sandboxCamp, setSandboxCamp] = useState<AdCampaign | null>(null);
  const [sandboxAd, setSandboxAd] = useState<ServedAd | null>(null);
  const [sandboxLoading, setSandboxLoading] = useState(false);
  const [sandboxDoneAd, setSandboxDoneAd] = useState<ServedAd | null>(null);
  const [sampleVideoId, setSampleVideoId] = useState<string | null>(null);

  // Import Verified Provider Report modal
  const [reportCamp, setReportCamp] = useState<AdCampaign | null>(null);
  const [repProvider, setRepProvider] = useState('Monetag');
  const [repId, setRepId] = useState('');
  const [repCountry, setRepCountry] = useState('LK');
  const [repDistrict, setRepDistrict] = useState('');
  const [repDevice, setRepDevice] = useState<'MOBILE' | 'DESKTOP' | 'TABLET'>('MOBILE');
  const [repImpressions, setRepImpressions] = useState('1000');
  const [repClicks, setRepClicks] = useState('25');
  const [repCompletions, setRepCompletions] = useState('680');
  const [repSkips, setRepSkips] = useState('220');
  const [repWatchSec, setRepWatchSec] = useState('12');
  const [repRevenueUsd, setRepRevenueUsd] = useState('0');
  const [repCreatorId, setRepCreatorId] = useState('');
  const [savingReport, setSavingReport] = useState(false);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<AdCampaign | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminFetch<AdsOverviewResponse>('/admin/ads/overview', token);
      setData(res);
      const sl = res.smartlinksConfig;
      if (sl) {
        setSlEnabled(Boolean(sl.enabled));
        setSlProvider(sl.provider || 'Monetag Direct / XHARE Ad Engine');
        setSlFallback(sl.fallbackProvider ?? '');
        setSlRevShare(typeof sl.revenueSharePercent === 'number' ? sl.revenueSharePercent : 60);
        setSlAntiAdblock(Boolean(sl.antiAdblockBypass));
        setSlGeos(sl.targetingGeo?.length ? sl.targetingGeo : ['LK']);
        setSlDirectUrl(sl.directSmartlinkUrl || '');
        setSlVastUrl(sl.vastTagUrl || '');
        setSlSkipSec(sl.skipAfterSec ?? 5);
        setSlFreqCap(sl.frequencyCapPerHour ?? 3);
        setSlFxRate(sl.usdToLkrRate ?? 300);
      }
    } catch (err: any) {
      toast.error(err?.message || 'Could not load advertising dashboard.');
    } finally {
      setLoading(false);
    }
  }, [token, toast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Fetch one real published video ID once so "Live on Real Video (?adPreview=...)" jumps straight to a real watch page.
  useEffect(() => {
    void fetch(`${getApiBase()}/feed/for-you?limit=4`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        const payload = j?.data ?? j;
        const list = Array.isArray(payload?.items) ? payload.items : Array.isArray(payload) ? payload : [];
        const longVid = list.find((v: any) => v?.id && Number(v?.durationMs || 0) >= 60_000) || list.find((v: any) => v?.id);
        if (longVid?.id) setSampleVideoId(longVid.id);
      })
      .catch(() => {});
  }, []);

  const fx = data?.metrics?.usdToLkrRate || slFxRate || 300;
  const fmtMoney = (usdVal: number, fine = false) => {
    if (currency === 'LKR') {
      const lkr = usdVal * fx;
      return `LKR ${lkr.toLocaleString('en-LK', {
        minimumFractionDigits: fine && lkr > 0 && lkr < 10 ? 2 : 0,
        maximumFractionDigits: fine && lkr < 100 ? 2 : 0,
      })}`;
    }
    const dec = fine && usdVal > 0 && usdVal < 1 ? 4 : 2;
    return `$${usdVal.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec })}`;
  };

  const resetBuilderToBroadDefaults = (preset?: { format?: string; model?: 'CPM' | 'CPC' | 'CPV'; bidUsd?: number; budgetUsd?: number }) => {
    setEditingId(null);
    setBuilderStep('geo');
    setCampName('');
    setCampAdvertiser('');
    setCampHeadline('');
    setCampCtaLabel('');
    setCampFormat(preset?.format || 'VAST_PREROLL');
    setPricingModel(preset?.model || 'CPM');
    setCampBudget(String(preset?.budgetUsd ?? 100));
    setCampCpm(preset?.model === 'CPM' && preset.bidUsd ? preset.bidUsd.toFixed(2) : '2.50');
    setCampCpc(preset?.model === 'CPC' && preset.bidUsd ? preset.bidUsd.toFixed(4) : '0.04');
    setCampCpv(preset?.model === 'CPV' && preset.bidUsd ? preset.bidUsd.toFixed(4) : '0.012');
    setCampSkipAfterSec(slSkipSec || 5);
    setCampRecallEnabled(true);
    setCampFallbackProvider('Monetag VAST');
    setCampCreativeUrl(preset?.format === 'SMARTLINK' ? '' : '');
    setCampDestUrl('https://xhare.cc');
    setSelectedGeos(['LK']);
    setSelectedDistricts([]);
    setSelectedCities([]);
    setTownSearchQuery('');
    setExpandedDistrict(null);
    setSelectedAgeMin(18);
    setSelectedAgeMax(65);
    setSelectedGender('ALL');
    setSelectedDevices(['MOBILE', 'DESKTOP', 'TABLET']);
    setSelectedOs(['All']);
    setSelectedLanguages(['si', 'ta', 'en']);
    setSelectedInterests([]);
    setSelectedTimeTier('ALL');
    setVastInfo(null);
    setMediaPreviewErr(false);
    setBuilderOpen(true);
  };

  const openEditCampaign = (c: AdCampaign) => {
    setEditingId(c.id);
    setBuilderStep('geo');
    setCampName(c.name);
    setCampAdvertiser(c.advertiser);
    setCampHeadline(c.headline || '');
    setCampCtaLabel(c.ctaLabel || '');
    setCampFormat(c.format);
    setPricingModel(c.pricingModel || 'CPM');
    setCampBudget(String(c.budgetUsd));
    setCampCpm(String(c.cpmUsd));
    setCampCpc(String(c.cpcUsd ?? 0.04));
    setCampCpv(String(c.cpvUsd ?? 0.012));
    setCampSkipAfterSec(c.skipAfterSec ?? 5);
    setCampRecallEnabled(c.recallEnabled !== false);
    setCampFallbackProvider(c.adProviderFallback || 'Monetag VAST');
    setCampCreativeUrl(c.creativeUrl || '');
    setCampDestUrl(c.destinationUrl || 'https://xhare.cc');
    setSelectedGeos(c.targeting?.countries?.length ? c.targeting.countries : ['LK']);
    setSelectedDistricts(c.targeting?.districts || []);
    setSelectedCities(c.targeting?.cities || []);
    setTownSearchQuery('');
    setExpandedDistrict(null);
    setSelectedAgeMin(c.targeting?.ageMin ?? 18);
    setSelectedAgeMax(c.targeting?.ageMax ?? 65);
    setSelectedGender(c.targeting?.gender || 'ALL');
    setSelectedDevices(c.targeting?.devices?.length ? c.targeting.devices : ['MOBILE', 'DESKTOP', 'TABLET']);
    setSelectedOs(c.targeting?.os?.length ? c.targeting.os : ['All']);
    setSelectedLanguages(c.targeting?.languages?.length ? c.targeting.languages : ['si', 'ta', 'en']);
    setSelectedInterests(c.targeting?.interests || []);
    setSelectedTimeTier(c.targeting?.timeSpentTier || 'ALL');
    setVastInfo(null);
    setMediaPreviewErr(false);
    setBuilderOpen(true);
  };

  const handleUploadCreativeFile = async (file: File) => {
    if (!file) return;
    setUploadingCreative(true);
    setMediaPreviewErr(false);
    try {
      const bearer = token || (await useAuth.getState().ensureAccessToken());
      const form = new FormData();
      form.append('file', file);
      const res = await fetch(`${getApiBase()}/media/upload`, {
        method: 'POST',
        credentials: 'include',
        headers: bearer ? { Authorization: `Bearer ${bearer}` } : undefined,
        body: form,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error?.message || json?.message || `Upload failed (HTTP ${res.status})`);
      const payload = json?.data ?? json;
      let uploadedUrl: string = payload?.cdnUrl || payload?.url || '';
      if (!uploadedUrl) throw new Error('Upload succeeded but returned no URL.');
      // Keep localhost dev URLs as safe site-relative paths so HTTPS destination validator accepts them.
      if (/^http:\/\/(localhost|127\.0\.0\.1)/i.test(uploadedUrl)) {
        const parsed = new URL(uploadedUrl);
        uploadedUrl = `${parsed.pathname}${parsed.search}`;
      }
      setCampCreativeUrl(uploadedUrl);
      toast.success(`Uploaded ${file.name} (${(file.size / 1024 / 1024).toFixed(2)} MB) to XHARE CDN.`);
    } catch (err: any) {
      toast.error(err?.message || 'Creative upload failed.');
    } finally {
      setUploadingCreative(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleResolveVast = async (urlToTest: string, applyToBuilder = true) => {
    if (!urlToTest.trim()) return;
    if (applyToBuilder) setResolvingVast(true);
    else setTestingGlobalVast(true);
    try {
      const res = await adminFetch<VastResolveResult>('/admin/ads/vast/resolve', token, {
        method: 'POST',
        body: JSON.stringify({ tagUrl: urlToTest.trim() }),
      });
      if (applyToBuilder) {
        setVastInfo(res);
        if (res.ok && res.mediaUrl) {
          toast.success(`Resolved VAST ${res.version} tag (${res.mediaFilesCount} media file(s)).`);
        } else {
          toast.error('VAST XML fetched, but no playable public HTTPS <MediaFile> was found.');
        }
      } else {
        if (res.ok) toast.success(`Valid VAST ${res.version} tag · ${res.title || 'Linear Ad'} (${res.mediaType})`);
        else toast.error('VAST tag returned empty ad response.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'VAST resolution failed.');
    } finally {
      setResolvingVast(false);
      setTestingGlobalVast(false);
    }
  };

  const targetingPayload = useMemo(
    () => ({
      countries: selectedGeos,
      districts: selectedDistricts,
      cities: selectedCities,
      ageMin: selectedAgeMin,
      ageMax: selectedAgeMax,
      gender: selectedGender,
      devices: selectedDevices,
      os: selectedOs,
      languages: selectedLanguages,
      interests: selectedInterests,
      timeSpentTier: selectedTimeTier,
    }),
    [
      selectedGeos,
      selectedDistricts,
      selectedCities,
      selectedAgeMin,
      selectedAgeMax,
      selectedGender,
      selectedDevices,
      selectedOs,
      selectedLanguages,
      selectedInterests,
      selectedTimeTier,
    ],
  );

  const handleSaveCampaign = async () => {
    if (!campName.trim() || !campAdvertiser.trim()) {
      toast.error('Enter both Campaign Name and Advertiser / Brand Name.');
      return;
    }
    const budgetUsd = Number(campBudget);
    const cpmUsd = Number(campCpm);
    if (!Number.isFinite(budgetUsd) || budgetUsd <= 0) {
      toast.error('Enter a positive USD budget.');
      return;
    }
    if (!Number.isFinite(cpmUsd) || cpmUsd < 0.01) {
      toast.error('CPM must be at least $0.01.');
      return;
    }
    const body: Record<string, unknown> = {
      name: campName.trim(),
      advertiser: campAdvertiser.trim(),
      headline: campHeadline.trim(),
      ctaLabel: campCtaLabel.trim(),
      skipAfterSec: Math.max(3, Math.min(15, Number(campSkipAfterSec) || 5)),
      recallEnabled: campRecallEnabled,
      format: campFormat,
      budgetUsd: Number(budgetUsd.toFixed(2)),
      cpmUsd: Number(cpmUsd.toFixed(3)),
      pricingModel,
      creativeUrl: campCreativeUrl.trim(),
      destinationUrl: campDestUrl.trim(),
      adProviderFallback: campFallbackProvider,
      targeting: targetingPayload,
    };
    if (pricingModel === 'CPC') body.cpcUsd = Number(Number(campCpc).toFixed(6));
    if (pricingModel === 'CPV') body.cpvUsd = Number(Number(campCpv).toFixed(6));

    setSavingCampaign(true);
    try {
      if (editingId) {
        await adminFetch(`/admin/ads/campaigns/${encodeURIComponent(editingId)}`, token, {
          method: 'PATCH',
          body: JSON.stringify(body),
        });
        toast.success('Campaign updated cleanly.');
      } else {
        const created = await adminFetch<AdCampaign>('/admin/ads/campaigns', token, {
          method: 'POST',
          body: JSON.stringify(body),
        });
        toast.success(
          created.status === 'ACTIVE'
            ? 'Campaign launched & LIVE immediately!'
            : 'Campaign saved as PAUSED (add a video/image creative to activate).',
        );
      }
      setBuilderOpen(false);
      await loadData();
    } catch (err: any) {
      toast.error(err?.message || 'Could not save campaign.');
    } finally {
      setSavingCampaign(false);
    }
  };

  const handleStatusChange = async (id: string, status: 'ACTIVE' | 'PAUSED' | 'ENDED') => {
    try {
      await adminFetch(`/admin/ads/campaigns/${encodeURIComponent(id)}/status`, token, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      toast.success(`Campaign marked ${status}.`);
      await loadData();
    } catch (err: any) {
      toast.error(err?.message || 'Status update failed.');
    }
  };

  const handleDuplicate = async (id: string) => {
    try {
      await adminFetch(`/admin/ads/campaigns/${encodeURIComponent(id)}/duplicate`, token, {
        method: 'POST',
      });
      toast.success('Campaign duplicated as PAUSED.');
      await loadData();
    } catch (err: any) {
      toast.error(err?.message || 'Duplicate failed.');
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await adminFetch(`/admin/ads/campaigns/${encodeURIComponent(deleteTarget.id)}`, token, {
        method: 'DELETE',
      });
      toast.success(`Deleted "${deleteTarget.name}".`);
      setDeleteTarget(null);
      await loadData();
    } catch (err: any) {
      toast.error(err?.message || 'Delete failed.');
    } finally {
      setDeleting(false);
    }
  };

  const handleSaveSmartLinks = async () => {
    setSavingSmartlinks(true);
    try {
      await adminFetch('/admin/ads/smartlinks', token, {
        method: 'POST',
        body: JSON.stringify({
          enabled: slEnabled,
          provider: slProvider.trim() || 'Monetag Direct / XHARE Ad Engine',
          fallbackProvider: slFallback.trim(),
          revenueSharePercent: Math.max(0, Math.min(100, Math.round(slRevShare))),
          antiAdblockBypass: slAntiAdblock,
          targetingGeo: slGeos.length ? slGeos : ['LK'],
          directSmartlinkUrl: slDirectUrl.trim(),
          vastTagUrl: slVastUrl.trim(),
          skipAfterSec: Math.max(3, Math.min(15, Math.round(slSkipSec))),
          frequencyCapPerHour: Math.max(1, Math.min(20, Math.round(slFreqCap))),
          usdToLkrRate: Math.max(50, Math.min(1000, Number(slFxRate) || 300)),
        }),
      });
      toast.success('Global SmartLinks, revenue share & delivery controls saved.');
      await loadData();
    } catch (err: any) {
      toast.error(err?.message || 'Could not save SmartLinks configuration.');
    } finally {
      setSavingSmartlinks(false);
    }
  };

  const openSandbox = async (c: AdCampaign) => {
    setSandboxCamp(c);
    setSandboxAd(null);
    setSandboxDoneAd(null);
    setSandboxLoading(true);
    const served = await serveAd(c.format, { previewCampaignId: c.id });
    setSandboxAd(served);
    setSandboxLoading(false);
  };

  const openImportReport = (c: AdCampaign) => {
    setReportCamp(c);
    setRepProvider(c.adProviderFallback?.split(' ')[0] || 'Monetag');
    setRepId(`ext_${new Date().toISOString().slice(0, 10)}_${Math.random().toString(36).slice(2, 7)}`);
    setRepCountry(c.targeting?.countries?.[0] || 'LK');
    setRepDistrict(c.targeting?.districts?.[0] || '');
    setRepDevice(c.targeting?.devices?.[0] || 'MOBILE');
    setRepImpressions('1000');
    setRepClicks('25');
    setRepCompletions('650');
    setRepSkips('200');
    setRepWatchSec('11');
    setRepRevenueUsd('0');
    setRepCreatorId('');
  };

  const handleSubmitReport = async () => {
    if (!reportCamp) return;
    setSavingReport(true);
    try {
      const impressions = Math.max(0, Math.round(Number(repImpressions) || 0));
      const payload: Record<string, unknown> = {
        reportId: repId.trim(),
        provider: repProvider.trim(),
        country: repCountry.trim().toUpperCase(),
        device: repDevice,
        impressions,
        clicks: Math.max(0, Math.round(Number(repClicks) || 0)),
        completions: Math.max(0, Math.round(Number(repCompletions) || 0)),
        skips: Math.max(0, Math.round(Number(repSkips) || 0)),
        watchTimeMs: Math.round(impressions * Math.max(0, Number(repWatchSec) || 0) * 1000),
        verifiedRevenueUsd: Number((Number(repRevenueUsd) || 0).toFixed(2)),
        occurredAt: new Date().toISOString(),
      };
      if (repDistrict.trim()) payload.district = repDistrict.trim();
      if (repCreatorId.trim()) payload.creatorId = repCreatorId.trim();
      if (reportCamp.targeting.ageMin > 18 || reportCamp.targeting.ageMax < 65) {
        payload.ageMin = reportCamp.targeting.ageMin;
        payload.ageMax = reportCamp.targeting.ageMax;
      }
      if (reportCamp.targeting.gender && reportCamp.targeting.gender !== 'ALL') {
        payload.gender = reportCamp.targeting.gender;
      }
      if (reportCamp.targeting.cities?.length) {
        payload.city = reportCamp.targeting.cities[0];
      }
      await adminFetch(`/admin/ads/campaigns/${encodeURIComponent(reportCamp.id)}/reports`, token, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      toast.success('Verified external provider report reconciled into PostgreSQL ledger.');
      setReportCamp(null);
      await loadData();
    } catch (err: any) {
      toast.error(err?.message || 'Report import failed.');
    } finally {
      setSavingReport(false);
    }
  };

  const copyText = (text: string, label: string) => {
    if (typeof navigator === 'undefined') return;
    void navigator.clipboard.writeText(text).then(() => toast.success(`${label} copied to clipboard.`));
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://xhare.cc';

  const filteredCampaigns = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (data?.campaigns || []).filter((c) => {
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      if (formatFilter !== 'ALL' && c.format !== formatFilter) return false;
      if (q && !`${c.name} ${c.advertiser} ${c.id} ${c.headline || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [data?.campaigns, searchQuery, statusFilter, formatFilter]);

  const matchingLocations = useMemo(() => searchSriLankaLocations(townSearchQuery), [townSearchQuery]);

  const toggleGeo = (code: string) => {
    if (selectedGeos.includes(code)) {
      if (selectedGeos.length === 1) return;
      if (code === 'LK') {
        setSelectedDistricts([]);
        setSelectedCities([]);
      }
      setSelectedGeos(selectedGeos.filter((c) => c !== code));
    } else {
      setSelectedGeos([...selectedGeos, code]);
    }
  };

  const toggleDistrict = (district: string) => {
    if (!selectedDistricts.includes(district)) {
      if (!selectedGeos.includes('LK')) setSelectedGeos((prev) => [...prev, 'LK']);
      setSelectedDistricts((prev) => [...prev, district]);
    } else {
      setSelectedDistricts((prev) => prev.filter((d) => d !== district));
      setSelectedCities((prev) =>
        prev.filter((town) => !ALL_SRI_LANKA_TOWNS.some((t) => t.town === town && t.district === district)),
      );
    }
  };

  const toggleCity = (town: string) => {
    const match = ALL_SRI_LANKA_TOWNS.find((t) => t.town === town);
    if (!selectedCities.includes(town)) {
      if (!selectedGeos.includes('LK')) setSelectedGeos((prev) => [...prev, 'LK']);
      if (match && !selectedDistricts.includes(match.district) && selectedDistricts.length > 0) {
        setSelectedDistricts((prev) => [...prev, match.district]);
      }
      setSelectedCities((prev) => [...prev, town]);
    } else {
      setSelectedCities((prev) => prev.filter((c) => c !== town));
    }
  };

  const previewKind = detectPreviewKind(campCreativeUrl, campFormat);
  const m = data?.metrics;

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 md:p-8">
      {/* Top Executive Header */}
      <header className="flex flex-col justify-between gap-4 border-b border-line pb-6 md:flex-row md:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-black tracking-tight text-fg">
              Advertising &amp; SmartLinks Engine
            </h1>
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-bold text-emerald-400">
              <Icon name="verified" size={11} />
              LIVE FIRST-PARTY AD TECH
            </span>
          </div>
          <p className="mt-1 text-sm text-muted">
            Real-time CPM / CPC / CPV delivery, tracked SmartLinks, VAST 4.0 XML, Brand Recall lift &amp; signed investor reports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 print:hidden">
          <div className="inline-flex rounded-full border border-line bg-surface-1 p-0.5 text-xs font-bold">
            {(['USD', 'LKR'] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCurrency(c)}
                className={`rounded-full px-3 py-1 transition ${
                  currency === c ? 'bg-primary text-white shadow-sm' : 'text-muted hover:text-fg'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
          <Button variant="secondary" size="sm" onClick={() => void loadData()} disabled={loading} leftIcon="repost" className="rounded-full">
            Refresh
          </Button>
          <Button variant="primary" size="sm" onClick={() => resetBuilderToBroadDefaults()} leftIcon="plus" className="rounded-full">
            New Campaign
          </Button>
        </div>
      </header>

      {/* 8 Executive KPI Cards */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          {
            label: '30d Gross Ad Spend',
            value: fmtMoney(m?.totalRevenueUsd ?? 0, true),
            sub:
              m?.revenueChangePct == null
                ? `${currency === 'USD' ? `LKR ${((m?.totalRevenueUsd ?? 0) * fx).toLocaleString('en-LK', { maximumFractionDigits: 0 })}` : `$${(m?.totalRevenueUsd ?? 0).toFixed(2)}`} · Verified ledger`
                : `${m.revenueChangePct >= 0 ? '+' : ''}${m.revenueChangePct.toFixed(1)}% vs prev 30d`,
            icon: 'coins' as const,
            tone: 'text-emerald-400',
          },
          {
            label: 'Creator / Platform Split',
            value: fmtMoney(m?.totalCreatorUsd ?? 0, true),
            sub: `${slRevShare}% creators · Platform: ${fmtMoney(m?.totalPlatformUsd ?? 0, true)}`,
            icon: 'wallet' as const,
            tone: 'text-teal-400',
          },
          {
            label: 'Realized Avg eCPM',
            value: fmtMoney(m?.avgEcpm ?? 0, true),
            sub: `Active: ${m?.activeCampaigns ?? 0} of ${data?.campaigns?.length ?? 0} campaigns`,
            icon: 'analytics' as const,
            tone: 'text-sky-400',
          },
          {
            label: 'Verified Impressions',
            value: formatCount(m?.totalImpressions ?? 0),
            sub: `${(m?.totalImpressions ?? 0).toLocaleString()} exact · 30d window`,
            icon: 'eye' as const,
            tone: 'text-rose-400',
          },
          {
            label: 'Verified Clicks & CTR',
            value: formatCount(m?.totalClicks ?? 0),
            sub: `CTR ${(m?.ctr ?? 0).toFixed(2)}%`,
            icon: 'link' as const,
            tone: 'text-blue-400',
          },
          {
            label: 'Completion Rate (VTR)',
            value: `${(m?.completionRatePct ?? 0).toFixed(1)}%`,
            sub: `${(m?.totalCompletions ?? 0).toLocaleString()} full views · Avg ${(m?.avgWatchTimeSec ?? 0).toFixed(1)}s`,
            icon: 'play' as const,
            tone: 'text-emerald-400',
          },
          {
            label: 'Skip Rate',
            value: `${(m?.skipRatePct ?? 0).toFixed(1)}%`,
            sub: `Default skip gate: ${slSkipSec}s`,
            icon: 'clock' as const,
            tone: 'text-amber-400',
          },
          {
            label: 'Aided Brand Recall',
            value: m?.recallRatePct != null ? `${m.recallRatePct.toFixed(1)}%` : '—',
            sub:
              (m?.recallResponses ?? 0) > 0
                ? `${m?.recalledCount}/${m?.recallResponses} recalled (blind 3-opt)`
                : 'Survey live · 0 responses yet',
            icon: 'sparkles' as const,
            tone: 'text-violet-400',
          },
        ].map((card) => (
          <div key={card.label} className="rounded-2xl border border-line bg-surface-1 p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider text-muted">
              <span className="truncate">{card.label}</span>
              <Icon name={card.icon} size={15} className={`shrink-0 ${card.tone}`} />
            </div>
            <p className="mt-2 text-2xl font-black tabular-nums text-fg">{card.value}</p>
            <p className="mt-1 truncate text-[11px] text-muted">{card.sub}</p>
          </div>
        ))}
      </section>

      {/* Navigation Tabs */}
      <nav className="flex flex-wrap gap-1.5 border-b border-line pb-3 print:hidden">
        {(
          [
            { id: 'campaigns', label: `Campaigns (${data?.campaigns?.length ?? 0})`, icon: 'megaphone' as const },
            { id: 'smartlinks', label: 'SmartLinks & Engine Settings', icon: 'link' as const },
            { id: 'breakdowns', label: 'Analytics & Attribution', icon: 'chartLine' as const },
            { id: 'mediakit', label: 'Investor Media Kit & ROI', icon: 'verified' as const },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold transition ${
              activeTab === t.id
                ? 'bg-primary text-white shadow-sm'
                : 'border border-line bg-surface-1 text-muted hover:text-fg'
            }`}
          >
            <Icon name={t.icon} size={13} />
            {t.label}
          </button>
        ))}
      </nav>

      {/* TAB 1: CAMPAIGNS */}
      {activeTab === 'campaigns' && (
        <div className="space-y-4">
          {/* SmartLink global status notice */}
          {!slEnabled && (data?.campaigns || []).some((c) => c.format === 'SMARTLINK' && c.status === 'ACTIVE') && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-400">
              <div className="flex items-center gap-2">
                <Icon name="warning" size={16} />
                <span>
                  You have an active <strong>SmartLink</strong> campaign, but global Article SmartLinks delivery is currently <strong>OFF</strong>. Enable it so readers see your SmartLink cards inside articles.
                </span>
              </div>
              <Button size="sm" variant="secondary" className="rounded-full" onClick={() => setActiveTab('smartlinks')}>
                Open SmartLinks Settings
              </Button>
            </div>
          )}

          {/* Filter bar */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[220px] flex-1">
              <Icon name="search" size={14} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search campaign name, advertiser, or ID…"
                className="w-full rounded-full border border-line bg-surface-1 py-2 pl-9 pr-4 text-xs text-fg placeholder:text-muted focus:border-primary focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap gap-1">
              {(['ALL', 'ACTIVE', 'PAUSED', 'EXHAUSTED', 'ENDED'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-full px-3 py-1.5 text-[11px] font-bold transition ${
                    statusFilter === st ? 'bg-fg text-bg' : 'border border-line bg-surface-1 text-muted hover:text-fg'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
            <select
              value={formatFilter}
              onChange={(e) => setFormatFilter(e.target.value as any)}
              className="rounded-full border border-line bg-surface-1 px-3 py-1.5 text-xs font-semibold text-fg"
            >
              <option value="ALL">All Formats</option>
              {FORMAT_OPTIONS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>

          {/* Campaign Cards */}
          {loading && !data ? (
            <div className="rounded-2xl border border-line bg-surface-1 p-12 text-center text-sm text-muted">
              Loading campaigns…
            </div>
          ) : filteredCampaigns.length === 0 ? (
            <div className="rounded-2xl border border-line bg-surface-1 p-10">
              <EmptyState
                icon="megaphone"
                title="No matching ad campaigns"
                description="Create a nationwide Sri Lanka Pre-Roll Video, Display Banner, or Article SmartLink campaign with broad targeting so it serves live immediately."
                action={
                  <Button variant="primary" leftIcon="plus" className="rounded-full" onClick={() => resetBuilderToBroadDefaults()}>
                    Launch First Campaign
                  </Button>
                }
              />
            </div>
          ) : (
            <div className="space-y-3">
              {filteredCampaigns.map((c) => {
                const fmtMeta = FORMAT_BADGE[c.format] ?? FORMAT_BADGE.VAST_PREROLL!;
                const utilPct = c.budgetUsd > 0 ? Math.min(100, (c.spentUsd / c.budgetUsd) * 100) : 0;
                const narrowReasons = getNarrowTargetingReasons(c);
                const fullShareUrl = c.sharePath ? `${origin}${c.sharePath}` : '';
                const fullGoUrl = `${origin}/api/v1/ads/go/${encodeURIComponent(c.id)}`;
                const fullVastUrl = `${origin}/api/v1/ads/vast/${encodeURIComponent(c.id)}.xml`;
                const bidLabel =
                  c.pricingModel === 'CPC'
                    ? `$${Number(c.cpcUsd || 0).toFixed(3)} / click`
                    : c.pricingModel === 'CPV'
                      ? `$${Number(c.cpvUsd || 0).toFixed(3)} / view`
                      : `$${Number(c.cpmUsd || 0).toFixed(2)} CPM`;
                const liveVideoPreviewUrl = sampleVideoId
                  ? `/watch/${encodeURIComponent(sampleVideoId)}?adPreview=${encodeURIComponent(c.id)}`
                  : null;

                return (
                  <article key={c.id} className="rounded-2xl border border-line bg-surface-1 p-4 shadow-sm transition hover:border-fg/20 sm:p-5">
                    <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
                      {/* Identity & Targeting */}
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${fmtMeta.cls}`}>
                            <Icon name={fmtMeta.icon} size={10} />
                            {fmtMeta.label}
                          </span>
                          <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${STATUS_BADGE[c.status] || STATUS_BADGE.PAUSED}`}>
                            {c.status}
                          </span>
                          <span className="rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[10px] font-extrabold text-fg">
                            {c.pricingModel} · {bidLabel}
                          </span>
                          {c.recallEnabled !== false && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/15 px-2 py-0.5 text-[10px] font-bold text-violet-400">
                              <Icon name="sparkles" size={10} />
                              Recall On
                            </span>
                          )}
                        </div>

                        <div>
                          <h3 className="text-base font-extrabold text-fg">{c.name}</h3>
                          <p className="text-xs text-muted">
                            <strong className="text-fg">{c.advertiser}</strong>
                            {c.headline ? ` · "${c.headline}"` : ''} · Geo: {c.targeting?.countries?.join(', ')}
                            {c.targeting?.districts?.length
                              ? ` (${c.targeting.districts.length} district${c.targeting.districts.length > 1 ? 's' : ''}${c.targeting.cities?.length ? `, ${c.targeting.cities.length} town${c.targeting.cities.length > 1 ? 's' : ''}` : ''})`
                              : ' (Nationwide)'}{' '}
                            · {c.targeting?.devices?.join('/')}
                          </p>
                        </div>

                        {narrowReasons.length > 0 && (
                          <div className="inline-flex flex-wrap items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] text-amber-400">
                            <Icon name="info" size={12} />
                            <span>
                              Narrow targeting ({narrowReasons.join(', ')}) — click <strong>Edit</strong> to broaden for anonymous traffic fill.
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Delivery Metrics Grid */}
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 lg:w-[500px] lg:shrink-0">
                        <div className="rounded-xl bg-surface-2/60 px-3 py-2">
                          <p className="text-[10px] font-bold uppercase text-muted">Impressions</p>
                          <p className="mt-0.5 text-sm font-black tabular-nums text-fg">{c.impressions.toLocaleString()}</p>
                          <p className="text-[10px] text-muted">eCPM {fmtMoney(c.ecpmUsd ?? 0, true)}</p>
                        </div>
                        <div className="rounded-xl bg-surface-2/60 px-3 py-2">
                          <p className="text-[10px] font-bold uppercase text-muted">Clicks</p>
                          <p className="mt-0.5 text-sm font-black tabular-nums text-fg">{c.clicks.toLocaleString()}</p>
                          <p className="text-[10px] text-sky-400">CTR {c.ctr.toFixed(2)}%</p>
                        </div>
                        <div className="rounded-xl bg-surface-2/60 px-3 py-2">
                          <p className="text-[10px] font-bold uppercase text-muted">Completed</p>
                          <p className="mt-0.5 text-sm font-black tabular-nums text-fg">{(c.completions ?? 0).toLocaleString()}</p>
                          <p className="text-[10px] text-emerald-400">VTR {(c.vtrPct ?? 0).toFixed(1)}%</p>
                        </div>
                        <div className="rounded-xl bg-surface-2/60 px-3 py-2">
                          <p className="text-[10px] font-bold uppercase text-muted">Recall</p>
                          <p className="mt-0.5 text-sm font-black tabular-nums text-violet-400">
                            {c.recallRatePct != null ? `${c.recallRatePct.toFixed(1)}%` : '—'}
                          </p>
                          <p className="text-[10px] text-muted">n={c.recallResponses ?? 0}</p>
                        </div>
                        <div className="col-span-2 rounded-xl bg-surface-2/60 px-3 py-2 sm:col-span-1">
                          <p className="text-[10px] font-bold uppercase text-muted">Spend</p>
                          <p className="mt-0.5 truncate text-sm font-black tabular-nums text-fg">{fmtMoney(c.spentUsd, true)}</p>
                          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-3">
                            <div className="h-full rounded-full bg-emerald-400" style={{ width: `${utilPct}%` }} />
                          </div>
                          <p className="mt-0.5 truncate text-[10px] text-muted">of {fmtMoney(c.budgetUsd)}</p>
                        </div>
                      </div>
                    </div>

                    {/* Action Toolbar */}
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {c.status !== 'ENDED' && (
                          <button
                            type="button"
                            onClick={() => void handleStatusChange(c.id, c.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE')}
                            className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-bold transition ${
                              c.status === 'ACTIVE'
                                ? 'border border-amber-400/40 bg-amber-400/10 text-amber-400 hover:bg-amber-400/20'
                                : 'bg-emerald-500 text-white hover:bg-emerald-600'
                            }`}
                          >
                            <Icon name={c.status === 'ACTIVE' ? 'pause' : 'play'} size={11} />
                            {c.status === 'ACTIVE' ? 'Pause' : 'Activate'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void openSandbox(c)}
                          className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-3 py-1.5 text-[11px] font-bold text-fg transition hover:border-primary hover:text-primary"
                        >
                          <Icon name="eye" size={11} />
                          Preview Sandbox
                        </button>
                        {liveVideoPreviewUrl && (c.format === 'VAST_PREROLL' || c.format === 'VAST_MIDROLL') && (
                          <a
                            href={liveVideoPreviewUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-3 py-1.5 text-[11px] font-bold text-fg transition hover:border-emerald-400 hover:text-emerald-400"
                          >
                            <Icon name="play" size={11} />
                            Test on Live Video
                          </a>
                        )}
                        {fullShareUrl && (
                          <>
                            <a
                              href={c.sharePath}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/10 px-3 py-1.5 text-[11px] font-bold text-primary transition hover:bg-primary/20"
                            >
                              <Icon name="invoice" size={11} />
                              Vendor Report
                            </a>
                            <button
                              type="button"
                              onClick={() => copyText(fullShareUrl, 'Signed Vendor Report link')}
                              className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2.5 py-1.5 text-[11px] font-semibold text-muted hover:text-fg"
                              title="Copy signed vendor share URL"
                            >
                              <Icon name="shareSquare" size={11} />
                              Copy Link
                            </button>
                          </>
                        )}
                        {c.shareKey && (
                          <a
                            href={`${getApiBase()}/ads/report/${encodeURIComponent(c.id)}/csv?key=${encodeURIComponent(c.shareKey)}`}
                            download
                            className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2.5 py-1.5 text-[11px] font-semibold text-muted hover:text-fg"
                          >
                            <Icon name="download" size={11} />
                            CSV
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => copyText(fullGoUrl, 'Tracked SmartLink URL')}
                          className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2.5 py-1.5 text-[11px] font-semibold text-muted hover:text-fg"
                        >
                          <Icon name="link" size={11} />
                          SmartLink
                        </button>
                        {(c.format === 'VAST_PREROLL' || c.format === 'VAST_MIDROLL') && (
                          <button
                            type="button"
                            onClick={() => copyText(fullVastUrl, 'VAST 4.0 XML tag URL')}
                            className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2.5 py-1.5 text-[11px] font-semibold text-muted hover:text-fg"
                          >
                            <Icon name="copy" size={11} />
                            VAST XML
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openImportReport(c)}
                          className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1.5 text-[11px] font-semibold text-muted hover:text-fg"
                        >
                          <Icon name="plus" size={11} />
                          Import Report
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditCampaign(c)}
                          className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1.5 text-[11px] font-semibold text-muted hover:text-fg"
                        >
                          <Icon name="edit" size={11} />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDuplicate(c.id)}
                          className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1.5 text-[11px] font-semibold text-muted hover:text-fg"
                        >
                          <Icon name="copy" size={11} />
                          Duplicate
                        </button>
                        {c.status !== 'ENDED' && (
                          <button
                            type="button"
                            onClick={() => void handleStatusChange(c.id, 'ENDED')}
                            className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1.5 text-[11px] font-semibold text-muted hover:text-amber-400"
                          >
                            End
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(c)}
                          className="inline-flex items-center gap-1 rounded-full border border-danger/30 px-2.5 py-1.5 text-[11px] font-semibold text-danger hover:bg-danger/10"
                        >
                          <Icon name="trash" size={11} />
                          Delete
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: SMARTLINKS & ENGINE SETTINGS */}
      {activeTab === 'smartlinks' && (
        <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
          <div className="space-y-5 rounded-2xl border border-line bg-surface-1 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
              <div>
                <h2 className="text-base font-extrabold text-fg">Global SmartLinks &amp; Delivery Controls</h2>
                <p className="mt-0.5 text-xs text-muted">
                  Controls Article SmartLink serving, creator wallet rev-share, skip gates, frequency caps &amp; LKR FX rate.
                </p>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-full border border-line bg-surface-2 px-3.5 py-2 text-xs font-bold">
                <input
                  type="checkbox"
                  checked={slEnabled}
                  onChange={(e) => setSlEnabled(e.target.checked)}
                  className="h-4 w-4 accent-emerald-500"
                />
                <span className={slEnabled ? 'text-emerald-400' : 'text-muted'}>
                  {slEnabled ? 'SmartLinks LIVE' : 'SmartLinks OFF'}
                </span>
              </label>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-muted">Primary Demand Provider</label>
                <Select
                  value={slProvider}
                  onChange={setSlProvider}
                  options={[
                    { value: 'Monetag Direct / XHARE Ad Engine', label: 'Monetag Direct / XHARE Ad Engine' },
                    { value: 'Adsterra SmartLink Global', label: 'Adsterra SmartLink Global' },
                    { value: 'XHARE First-Party Only', label: 'XHARE First-Party Direct Only' },
                    { value: 'Google Ad Manager', label: 'Google Ad Manager / AdSense' },
                  ]}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-muted">Fallback Network</label>
                <Select
                  value={slFallback}
                  onChange={setSlFallback}
                  options={[
                    { value: 'Adsterra SmartLink', label: 'Adsterra SmartLink (Fallback)' },
                    { value: 'Monetag Direct', label: 'Monetag Direct (Fallback)' },
                    { value: 'PropellerAds', label: 'PropellerAds' },
                    { value: '', label: 'None (direct only)' },
                  ]}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-muted">
                Direct External SmartLink URL (optional — supports <code className="text-fg">{'{url}'}</code> template)
              </label>
              <input
                type="url"
                value={slDirectUrl}
                onChange={(e) => setSlDirectUrl(e.target.value)}
                placeholder="https://example-network.com/smartlink?target={url}"
                className="w-full rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-xs text-fg placeholder:text-muted focus:border-primary focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-muted">External Fallback VAST Tag URL (optional, HTTPS only)</label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={slVastUrl}
                  onChange={(e) => setSlVastUrl(e.target.value)}
                  placeholder="https://network.example.com/vast4.xml"
                  className="flex-1 rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-xs text-fg placeholder:text-muted focus:border-primary focus:outline-none"
                />
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!slVastUrl.trim() || testingGlobalVast}
                  loading={testingGlobalVast}
                  onClick={() => void handleResolveVast(slVastUrl, false)}
                >
                  Test VAST
                </Button>
              </div>
            </div>

            <div className="rounded-xl border border-line bg-surface-2/60 p-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-fg">Creator Revenue Share Split</span>
                <span className="font-extrabold text-emerald-400">
                  {slRevShare}% Creator / {100 - slRevShare}% Platform
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={slRevShare}
                onChange={(e) => setSlRevShare(Number(e.target.value))}
                className="mt-2.5 w-full accent-emerald-500"
              />
              <p className="mt-1 text-[11px] text-muted">
                Auto-settled atomically to the video/article author&apos;s wallet ledger (min payout LKR 3,000 ≈ ${(data?.smartlinksConfig?.minPayoutUsd ?? 10).toFixed(2)}).
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <label className="space-y-1 text-xs">
                <span className="font-bold text-muted">Default Skip Gate (sec)</span>
                <input
                  type="number"
                  min={3}
                  max={15}
                  value={slSkipSec}
                  onChange={(e) => setSlSkipSec(Number(e.target.value))}
                  className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm font-bold text-fg"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-bold text-muted">Freq Cap / Viewer / Hr</span>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={slFreqCap}
                  onChange={(e) => setSlFreqCap(Number(e.target.value))}
                  className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm font-bold text-fg"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-bold text-muted">USD → LKR Display Rate</span>
                <input
                  type="number"
                  min={50}
                  max={1000}
                  step={1}
                  value={slFxRate}
                  onChange={(e) => setSlFxRate(Number(e.target.value))}
                  className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm font-bold text-fg"
                />
              </label>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold text-muted">Primary Geo Routing Markets</p>
              <div className="flex flex-wrap gap-1.5">
                {GLOBAL_TARGET_MARKETS.map((g) => {
                  const active = slGeos.includes(g.code);
                  return (
                    <button
                      key={g.code}
                      type="button"
                      onClick={() =>
                        setSlGeos((prev) =>
                          prev.includes(g.code)
                            ? prev.length > 1
                              ? prev.filter((x) => x !== g.code)
                              : prev
                            : [...prev, g.code],
                        )
                      }
                      className={`rounded-full border px-3 py-1 text-[11px] font-bold transition ${
                        active ? 'border-primary bg-primary/15 text-primary' : 'border-line text-muted hover:text-fg'
                      }`}
                    >
                      {g.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end border-t border-line pt-4">
              <Button variant="primary" loading={savingSmartlinks} leftIcon="check" onClick={() => void handleSaveSmartLinks()} className="rounded-full px-6">
                Save Global Engine Settings
              </Button>
            </div>
          </div>

          {/* Live API Endpoint Architecture Status */}
          <aside className="space-y-4">
            <div className="rounded-2xl border border-line bg-surface-1 p-5">
              <h3 className="flex items-center gap-2 text-sm font-bold text-fg">
                <Icon name="shield" size={15} className="text-emerald-400" />
                Active Production Endpoints
              </h3>
              <ul className="mt-3 space-y-2.5 text-xs">
                {[
                  { path: 'GET /api/v1/ads/serve', desc: 'Geo + device auction returning single-use UUID token' },
                  { path: 'POST /api/v1/ads/event', desc: 'Redis NX dedup + atomic CPM/CPC/CPV + Q25/Q50/Q75' },
                  { path: 'POST /api/v1/ads/recall', desc: 'Blind 3-option aided Brand Recall micro-survey' },
                  { path: 'GET /api/v1/ads/go/:id', desc: 'SSRF-safe 302 SmartLink redirect + IP click dedup' },
                  { path: 'GET /api/v1/ads/vast/:id.xml', desc: 'Spec-compliant VAST 4.0 Linear XML tag feed' },
                  { path: 'GET /ads/report/:id?key=...', desc: 'HMAC-signed shareable vendor report + CSV + PDF' },
                ].map((ep) => (
                  <li key={ep.path} className="rounded-xl border border-line/70 bg-surface-2/40 p-2.5">
                    <p className="font-mono text-[11px] font-bold text-emerald-400">{ep.path}</p>
                    <p className="mt-0.5 text-[11px] text-muted">{ep.desc}</p>
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        </div>
      )}

      {/* TAB 3: ANALYTICS & ATTRIBUTION */}
      {activeTab === 'breakdowns' && (
        <div className="space-y-6">
          <AdsDailyChart data={data?.daily || []} fxRate={fx} currency={currency} title="14-Day Network Delivery & Spend Trend" />

          {/* Format & Provider Attribution */}
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-line bg-surface-1 p-5">
              <h3 className="text-sm font-bold text-fg">Format Performance (30d)</h3>
              <div className="mt-4 space-y-3">
                {(data?.formatBreakdown || []).length === 0 ? (
                  <p className="py-6 text-center text-xs text-muted">No verified format impressions in the last 30 days yet.</p>
                ) : (
                  data!.formatBreakdown.map((row) => (
                    <div key={row.format} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-fg">{row.format}</span>
                        <span className="tabular-nums text-muted">
                          {row.impressions.toLocaleString()} ({row.share.toFixed(1)}%) · eCPM {fmtMoney(row.ecpm, true)}
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-surface-3">
                        <div className="h-full rounded-full bg-primary" style={{ width: `${row.share}%` }} />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-line bg-surface-1 p-5">
              <h3 className="text-sm font-bold text-fg">Geo &amp; Device Distribution (30d)</h3>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div className="space-y-2.5">
                  <p className="text-[11px] font-bold uppercase text-muted">Countries</p>
                  {(data?.geoDistribution || []).length === 0 ? (
                    <p className="text-xs text-muted">No geo data yet.</p>
                  ) : (
                    data!.geoDistribution.map((g) => (
                      <div key={g.code}>
                        <div className="mb-1 flex justify-between text-xs">
                          <span className="truncate text-fg">{g.country}</span>
                          <span className="font-bold tabular-nums text-fg">{g.sharePct.toFixed(1)}%</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-surface-3">
                          <div className="h-full rounded-full bg-emerald-400" style={{ width: `${g.sharePct}%` }} />
                        </div>
                      </div>
                    ))
                  )}
                </div>
                <div className="space-y-2.5">
                  <p className="text-[11px] font-bold uppercase text-muted">Devices</p>
                  {(data?.deviceBreakdown || []).length === 0 ? (
                    <p className="text-xs text-muted">No device data yet.</p>
                  ) : (
                    data!.deviceBreakdown.map((d) => (
                      <div key={d.device}>
                        <div className="mb-1 flex justify-between text-xs">
                          <span className="text-fg">{d.device}</span>
                          <span className="font-bold tabular-nums text-fg">{d.sharePct.toFixed(1)}%</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-surface-3">
                          <div className="h-full rounded-full bg-sky-400" style={{ width: `${d.sharePct}%` }} />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Source Attribution Table */}
          <div className="overflow-hidden rounded-2xl border border-line bg-surface-1">
            <div className="border-b border-line px-5 py-4">
              <h3 className="text-sm font-bold text-fg">First-Party vs Reconciled External Provider Attribution (30d)</h3>
              <p className="mt-0.5 text-xs text-muted">
                Every dollar is audited separately between native player events (`xhare-direct`) and reconciled ad-network CSV imports.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-line bg-surface-2/60 text-[11px] uppercase text-muted">
                  <tr>
                    <th className="px-5 py-3">Provider</th>
                    <th className="px-5 py-3 text-right">Impressions</th>
                    <th className="px-5 py-3 text-right">Clicks</th>
                    <th className="px-5 py-3 text-right">Gross Revenue</th>
                    <th className="px-5 py-3 text-right">Creator Share</th>
                    <th className="px-5 py-3 text-right">Platform Net</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {(data?.providers || []).length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-6 text-center text-muted">
                        No verified revenue rows recorded yet.
                      </td>
                    </tr>
                  ) : (
                    data!.providers!.map((p) => (
                      <tr key={p.provider}>
                        <td className="px-5 py-3 font-bold text-fg">{p.label}</td>
                        <td className="px-5 py-3 text-right tabular-nums">{p.impressions.toLocaleString()}</td>
                        <td className="px-5 py-3 text-right tabular-nums">{p.clicks.toLocaleString()}</td>
                        <td className="px-5 py-3 text-right font-bold tabular-nums text-fg">{fmtMoney(p.revenueUsd, true)}</td>
                        <td className="px-5 py-3 text-right tabular-nums text-emerald-400">{fmtMoney(p.creatorUsd, true)}</td>
                        <td className="px-5 py-3 text-right tabular-nums text-sky-400">{fmtMoney(p.platformUsd, true)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: INVESTOR & VENDOR MEDIA KIT */}
      {activeTab === 'mediakit' && (
        <AdsMediaKitTab
          token={token}
          currency={currency}
          onCreateFromRateCard={(preset) => {
            resetBuilderToBroadDefaults(preset);
            setActiveTab('campaigns');
          }}
        />
      )}

      {/* CREATE / EDIT CAMPAIGN MODAL */}
      <Modal
        open={builderOpen}
        onClose={() => setBuilderOpen(false)}
        title={editingId ? 'Edit Ad Campaign & Targeting' : 'Launch New Ad Campaign & Targeting CRM'}
        size="xl"
      >
        <div className="max-h-[78vh] space-y-5 overflow-y-auto pr-1">
          {/* Row 1: Identity */}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs">
              <span className="font-bold uppercase tracking-wide text-muted">Campaign Name *</span>
              <input
                type="text"
                value={campName}
                onChange={(e) => setCampName(e.target.value)}
                placeholder="e.g. Dialog 5G Cinema Pre-Roll"
                className="w-full rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-sm text-fg focus:border-primary focus:outline-none"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-bold uppercase tracking-wide text-muted">Advertiser / Brand Name *</span>
              <input
                type="text"
                value={campAdvertiser}
                onChange={(e) => setCampAdvertiser(e.target.value)}
                placeholder="e.g. Dialog Axiata PLC"
                className="w-full rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-sm text-fg focus:border-primary focus:outline-none"
              />
            </label>
          </div>

          {/* Row 2: Format & Destination */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1 text-xs">
              <span className="font-bold uppercase tracking-wide text-muted">Ad Format</span>
              <Select
                value={campFormat}
                onChange={(val) => {
                  setCampFormat(val);
                  setMediaPreviewErr(false);
                }}
                options={FORMAT_OPTIONS}
              />
            </div>
            <label className="space-y-1 text-xs">
              <span className="font-bold uppercase tracking-wide text-muted">Destination / Click HTTPS URL *</span>
              <input
                type="url"
                value={campDestUrl}
                onChange={(e) => setCampDestUrl(e.target.value)}
                placeholder="https://advertiser.lk/offer"
                className="w-full rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-sm text-fg focus:border-primary focus:outline-none"
              />
            </label>
          </div>

          {/* Row 3: Optional Headline, CTA, Skip, Brand Recall */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="space-y-1 text-xs lg:col-span-2">
              <span className="font-bold uppercase tracking-wide text-muted">Display Headline (optional)</span>
              <input
                type="text"
                maxLength={120}
                value={campHeadline}
                onChange={(e) => setCampHeadline(e.target.value)}
                placeholder="Shown on banner / SmartLink card & video header"
                className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-fg focus:border-primary focus:outline-none"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-bold uppercase tracking-wide text-muted">CTA Button Label</span>
              <input
                type="text"
                maxLength={40}
                value={campCtaLabel}
                onChange={(e) => setCampCtaLabel(e.target.value)}
                placeholder={campFormat === 'SMARTLINK' ? 'Open resource' : 'Visit advertiser'}
                className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-fg focus:border-primary focus:outline-none"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-bold uppercase tracking-wide text-muted">Skip After (sec)</span>
              <input
                type="number"
                min={3}
                max={15}
                value={campSkipAfterSec}
                onChange={(e) => setCampSkipAfterSec(Number(e.target.value))}
                className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs font-bold text-fg"
              />
            </label>
          </div>

          {/* Creative Upload & Format-Aware Preview */}
          <div className="space-y-3 rounded-2xl border border-line bg-surface-2/40 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wide text-muted">
                {campFormat === 'SMARTLINK'
                  ? 'SmartLink Target URL (optional override — otherwise uses Destination URL)'
                  : campFormat === 'DISPLAY_BANNER'
                    ? 'Banner Image / Short Video URL or Upload'
                    : 'Video MP4 / WebM / HLS (.m3u8) / VAST XML Tag or Upload'}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {campFormat !== 'SMARTLINK' && (
                  <>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept={campFormat === 'DISPLAY_BANNER' ? 'image/*,video/mp4,video/webm' : 'video/mp4,video/webm,video/quicktime,image/*'}
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleUploadCreativeFile(f);
                      }}
                    />
                    <button
                      type="button"
                      disabled={uploadingCreative}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-[11px] font-bold text-white transition hover:opacity-90 disabled:opacity-60"
                    >
                      <Icon name="plus" size={11} />
                      {uploadingCreative ? 'Uploading to CDN…' : 'Upload File'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCampCreativeUrl('/Dark.mp4');
                        setMediaPreviewErr(false);
                      }}
                      className="rounded-full border border-line bg-surface-1 px-2.5 py-1 text-[11px] font-semibold text-fg hover:border-primary"
                    >
                      Dark.mp4 Promo
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCampCreativeUrl('/Light.mp4');
                        setMediaPreviewErr(false);
                      }}
                      className="rounded-full border border-line bg-surface-1 px-2.5 py-1 text-[11px] font-semibold text-fg hover:border-primary"
                    >
                      Light.mp4 Showcase
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={campCreativeUrl}
                onChange={(e) => {
                  setCampCreativeUrl(e.target.value);
                  setMediaPreviewErr(false);
                  setVastInfo(null);
                }}
                placeholder={
                  campFormat === 'SMARTLINK'
                    ? 'Leave empty to use Destination URL, or paste external SmartLink HTTPS URL'
                    : '/Dark.mp4 or https://... (.mp4, .webm, .m3u8, .webp, .png, .xml)'
                }
                className="flex-1 rounded-xl border border-line bg-surface-1 px-3.5 py-2.5 text-xs text-fg focus:border-primary focus:outline-none"
              />
              {previewKind === 'vast' && (
                <Button
                  size="sm"
                  variant="secondary"
                  loading={resolvingVast}
                  onClick={() => void handleResolveVast(campCreativeUrl, true)}
                >
                  Resolve VAST
                </Button>
              )}
            </div>

            {/* Format-Aware Live Preview — ZERO false <video> errors! */}
            {campFormat === 'SMARTLINK' ? (
              <div className="rounded-xl border border-line bg-surface-1 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-extrabold uppercase text-black">
                      <Icon name="link" size={10} />
                      SmartLink · Sponsored
                    </span>
                    <p className="mt-1 truncate text-sm font-bold text-fg">
                      {campHeadline || campName || 'Your Sponsored Article Link Title'}
                    </p>
                    <p className="truncate text-[11px] text-muted">
                      Redirects safely via <code className="text-emerald-400">/api/v1/ads/go/[id]</code> → {campCreativeUrl || campDestUrl}
                    </p>
                  </div>
                  <span className="rounded-full bg-primary px-3.5 py-1.5 text-xs font-bold text-white">
                    {campCtaLabel || 'Open resource'}
                  </span>
                </div>
              </div>
            ) : campCreativeUrl.trim() && previewKind === 'vast' ? (
              <div className="rounded-xl border border-line bg-surface-1 p-3.5 text-xs">
                <p className="font-bold text-fg">VAST XML Tag Detected</p>
                {vastInfo ? (
                  <div className="mt-2 space-y-1 text-muted">
                    <p>
                      Version: <strong className="text-fg">{vastInfo.version}</strong> · Wrappers followed: {vastInfo.wrappersFollowed} · Trackers: {vastInfo.impressionTrackers}
                    </p>
                    {vastInfo.mediaUrl && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <span className="truncate text-emerald-400">{vastInfo.mediaUrl}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setCampCreativeUrl(vastInfo.mediaUrl);
                            if (vastInfo.clickThrough) setCampDestUrl(vastInfo.clickThrough);
                            toast.success('Extracted direct MP4/HLS MediaFile into Creative URL.');
                          }}
                          className="rounded-full bg-emerald-500 px-2.5 py-0.5 text-[10px] font-bold text-white"
                        >
                          Use Direct MediaFile
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="mt-1 text-muted">Click <strong>Resolve VAST</strong> to validate the XML tag and extract the playable MP4/HLS stream.</p>
                )}
              </div>
            ) : campCreativeUrl.trim() && previewKind === 'image' ? (
              <div className="overflow-hidden rounded-xl border border-line bg-black">
                {mediaPreviewErr ? (
                  <p className="p-4 text-center text-xs text-amber-400">
                    Image preview blocked or unreachable (check CORS / HTTPS URL, or upload directly via <strong>Upload File</strong>).
                  </p>
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={resolveAdAsset(campCreativeUrl.trim())}
                    alt="Creative preview"
                    onError={() => setMediaPreviewErr(true)}
                    className="max-h-52 w-full object-contain"
                  />
                )}
              </div>
            ) : campCreativeUrl.trim() && previewKind === 'video' ? (
              <div className="overflow-hidden rounded-xl border border-line bg-black">
                {mediaPreviewErr ? (
                  <p className="p-4 text-center text-xs text-amber-400">
                    Video stream could not load directly in browser preview. Ensure it&apos;s a direct <code>.mp4</code>/<code>.webm</code> URL or click <strong>Upload File</strong> above.
                  </p>
                ) : (
                  <video
                    key={campCreativeUrl}
                    src={resolveAdAsset(campCreativeUrl.trim())}
                    controls
                    muted
                    playsInline
                    onError={() => setMediaPreviewErr(true)}
                    className="max-h-52 w-full object-contain"
                  />
                )}
              </div>
            ) : null}

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-fg">
              <input
                type="checkbox"
                checked={campRecallEnabled}
                onChange={(e) => setCampRecallEnabled(e.target.checked)}
                className="h-4 w-4 accent-violet-500"
              />
              <span>
                Enable <strong>Blind Aided Brand Recall Survey</strong> right after ad finishes/skips (1-tap verification)
              </span>
            </label>
          </div>

          {/* Sub-tabs for Targeting & Pricing */}
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                {
                  id: 'geo',
                  label:
                    selectedDistricts.length === 0 && selectedCities.length === 0
                      ? 'Geo (Nationwide LK)'
                      : `Geo (${selectedDistricts.length}D, ${selectedCities.length}T)`,
                  icon: 'mapPin' as const,
                },
                { id: 'demo', label: `Demographics (${selectedAgeMin}–${selectedAgeMax}, ${selectedGender})`, icon: 'profile' as const },
                { id: 'interests', label: `Interests (${selectedInterests.length})`, icon: 'sparkles' as const },
                { id: 'pricing', label: `Pricing (${pricingModel})`, icon: 'coins' as const },
              ] as const
            ).map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setBuilderStep(st.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition ${
                  builderStep === st.id ? 'bg-primary text-white' : 'border border-line bg-surface-2 text-muted hover:text-fg'
                }`}
              >
                <Icon name={st.icon} size={12} />
                {st.label}
              </button>
            ))}
          </div>

          {/* Step: Geo */}
          {builderStep === 'geo' && (
            <div className="space-y-4 rounded-2xl border border-line bg-surface-1 p-4">
              <div>
                <p className="text-xs font-bold text-fg">Target Countries</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {GLOBAL_TARGET_MARKETS.map((g) => (
                    <button
                      key={g.code}
                      type="button"
                      onClick={() => toggleGeo(g.code)}
                      className={`rounded-full border px-3 py-1 text-[11px] font-bold transition ${
                        selectedGeos.includes(g.code)
                          ? 'border-primary bg-primary/15 text-primary'
                          : 'border-line text-muted hover:text-fg'
                      }`}
                    >
                      {g.label}
                    </button>
                  ))}
                </div>
              </div>

              {selectedGeos.includes('LK') && (
                <div className="space-y-3 border-t border-line pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-fg">Sri Lanka District &amp; Town Narrowing (optional)</p>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDistricts([]);
                          setSelectedCities([]);
                        }}
                        className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[10px] font-bold text-emerald-400"
                      >
                        Nationwide LK (Best Fill)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDistricts(['Colombo', 'Gampaha', 'Kalutara']);
                          setSelectedCities([]);
                        }}
                        className="rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[10px] font-semibold text-fg"
                      >
                        Western Metro
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDistricts(['Kandy', 'Kegalle', 'Matale', 'Nuwara Eliya']);
                          setSelectedCities([]);
                        }}
                        className="rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[10px] font-semibold text-fg"
                      >
                        Central + Kegalle
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDistricts(['Galle', 'Matara', 'Hambantota']);
                          setSelectedCities([]);
                        }}
                        className="rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[10px] font-semibold text-fg"
                      >
                        Southern Coast
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDistricts([...ALL_SRI_LANKA_DISTRICTS]);
                          setSelectedCities([]);
                        }}
                        className="rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[10px] font-semibold text-fg"
                      >
                        All 25 Districts
                      </button>
                    </div>
                  </div>

                  <input
                    type="text"
                    value={townSearchQuery}
                    onChange={(e) => setTownSearchQuery(e.target.value)}
                    placeholder="Search any Sri Lankan town or district (e.g. Nugegoda, Kandy, Rambukkana)…"
                    className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-fg focus:border-primary focus:outline-none"
                  />

                  {matchingLocations.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 rounded-xl border border-line bg-surface-2/60 p-2.5">
                      {matchingLocations.map((loc) => (
                        <button
                          key={`${loc.district}-${loc.town}`}
                          type="button"
                          onClick={() => toggleCity(loc.town)}
                          className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                            selectedCities.includes(loc.town)
                              ? 'border-primary bg-primary text-white'
                              : 'border-line bg-surface-1 text-fg hover:border-primary'
                          }`}
                        >
                          {loc.town} <span className="opacity-70">({loc.district})</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {(selectedDistricts.length > 0 || selectedCities.length > 0) && (
                    <div className="flex flex-wrap gap-1.5">
                      {selectedDistricts.map((d) => (
                        <button
                          key={`d-${d}`}
                          type="button"
                          onClick={() => toggleDistrict(d)}
                          className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2.5 py-0.5 text-[11px] font-bold text-primary"
                        >
                          {d} District ×
                        </button>
                      ))}
                      {selectedCities.map((c) => (
                        <button
                          key={`c-${c}`}
                          type="button"
                          onClick={() => toggleCity(c)}
                          className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-bold text-sky-400"
                        >
                          {c} ×
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="grid max-h-48 gap-1.5 overflow-y-auto sm:grid-cols-3">
                    {SRI_LANKA_GEO.flatMap((p) => p.districts).map((d) => {
                      const active = selectedDistricts.includes(d.name);
                      const isOpen = expandedDistrict === d.name;
                      return (
                        <div key={d.name} className="rounded-xl border border-line bg-surface-2/40 p-2 text-xs">
                          <div className="flex items-center justify-between gap-1">
                            <button
                              type="button"
                              onClick={() => toggleDistrict(d.name)}
                              className={`truncate text-left font-bold ${active ? 'text-primary' : 'text-fg'}`}
                            >
                              {active ? '✓ ' : ''}
                              {d.name}
                            </button>
                            <button
                              type="button"
                              onClick={() => setExpandedDistrict(isOpen ? null : d.name)}
                              className="text-[10px] text-muted hover:text-fg"
                            >
                              {isOpen ? 'Hide' : `${d.towns.length}t`}
                            </button>
                          </div>
                          {isOpen && (
                            <div className="mt-2 flex flex-wrap gap-1 border-t border-line/60 pt-2">
                              {d.towns.map((town) => (
                                <button
                                  key={town}
                                  type="button"
                                  onClick={() => toggleCity(town)}
                                  className={`rounded-full px-2 py-0.5 text-[10px] ${
                                    selectedCities.includes(town)
                                      ? 'bg-sky-500 font-bold text-white'
                                      : 'bg-surface-1 text-muted hover:text-fg'
                                  }`}
                                >
                                  {town}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Step: Demographics & Devices */}
          {builderStep === 'demo' && (
            <div className="space-y-4 rounded-2xl border border-line bg-surface-1 p-4 text-xs">
              <div className="flex items-center justify-between">
                <p className="font-bold text-fg">Age Range (keep 18–65+ to serve anonymous visitors too)</p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedAgeMin(18);
                    setSelectedAgeMax(65);
                    setSelectedGender('ALL');
                  }}
                  className="text-[11px] font-bold text-emerald-400 hover:underline"
                >
                  Reset to All Adults
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="space-y-1">
                  <span className="text-muted">Min Age</span>
                  <input
                    type="number"
                    min={18}
                    max={100}
                    value={selectedAgeMin}
                    onChange={(e) => setSelectedAgeMin(Math.max(18, Number(e.target.value) || 18))}
                    className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 font-bold text-fg"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-muted">Max Age</span>
                  <input
                    type="number"
                    min={18}
                    max={100}
                    value={selectedAgeMax}
                    onChange={(e) => setSelectedAgeMax(Math.min(100, Number(e.target.value) || 65))}
                    className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 font-bold text-fg"
                  />
                </label>
                <div className="space-y-1">
                  <span className="text-muted">Gender</span>
                  <div className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-surface-2 p-1">
                    {(['ALL', 'MALE', 'FEMALE'] as const).map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setSelectedGender(g)}
                        className={`rounded-lg py-1.5 text-[11px] font-bold ${
                          selectedGender === g ? 'bg-primary text-white' : 'text-muted'
                        }`}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <span className="font-bold text-fg">Devices</span>
                  <div className="flex flex-wrap gap-1.5">
                    {(['MOBILE', 'DESKTOP', 'TABLET'] as const).map((dev) => {
                      const active = selectedDevices.includes(dev);
                      return (
                        <button
                          key={dev}
                          type="button"
                          onClick={() =>
                            setSelectedDevices((prev) =>
                              prev.includes(dev) ? (prev.length > 1 ? prev.filter((x) => x !== dev) : prev) : [...prev, dev],
                            )
                          }
                          className={`rounded-full border px-3 py-1 font-bold ${
                            active ? 'border-primary bg-primary/15 text-primary' : 'border-line text-muted'
                          }`}
                        >
                          {dev}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <span className="font-bold text-fg">Languages</span>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'si', label: 'Sinhala (si)' },
                        { id: 'ta', label: 'Tamil (ta)' },
                        { id: 'en', label: 'English (en)' },
                      ] as const
                    ).map((lang) => {
                      const active = selectedLanguages.includes(lang.id);
                      return (
                        <button
                          key={lang.id}
                          type="button"
                          onClick={() =>
                            setSelectedLanguages((prev) =>
                              prev.includes(lang.id)
                                ? prev.length > 1
                                  ? prev.filter((x) => x !== lang.id)
                                  : prev
                                : [...prev, lang.id],
                            )
                          }
                          className={`rounded-full border px-3 py-1 font-bold ${
                            active ? 'border-primary bg-primary/15 text-primary' : 'border-line text-muted'
                          }`}
                        >
                          {lang.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Step: Interests */}
          {builderStep === 'interests' && (
            <div className="space-y-3 rounded-2xl border border-line bg-surface-1 p-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <p className="text-muted">
                  Optional: selecting interests or engagement tiers restricts delivery strictly to <strong>signed-in personalized accounts</strong>. Leave empty for full reach.
                </p>
                {selectedInterests.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedInterests([]);
                      setSelectedTimeTier('ALL');
                    }}
                    className="shrink-0 font-bold text-emerald-400 hover:underline"
                  >
                    Clear All
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {USER_HABITS_AND_INTERESTS.map((item) => {
                  const active = selectedInterests.includes(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() =>
                        setSelectedInterests((prev) => (prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]))
                      }
                      className={`rounded-full border px-3 py-1 font-semibold ${
                        active ? 'border-primary bg-primary/15 text-primary' : 'border-line text-muted hover:text-fg'
                      }`}
                    >
                      {item}
                    </button>
                  );
                })}
              </div>
              <div className="pt-2">
                <p className="mb-1.5 font-bold text-fg">Daily Engagement Tier</p>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['ALL', 'CASUAL', 'REGULAR', 'POWER'] as const).map((tier) => (
                    <button
                      key={tier}
                      type="button"
                      onClick={() => setSelectedTimeTier(tier)}
                      className={`rounded-xl border py-2 text-[11px] font-bold ${
                        selectedTimeTier === tier ? 'border-primary bg-primary text-white' : 'border-line bg-surface-2 text-muted'
                      }`}
                    >
                      {tier}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Step: Pricing */}
          {builderStep === 'pricing' && (
            <div className="space-y-4 rounded-2xl border border-line bg-surface-1 p-4 text-xs">
              <div className="grid gap-2 sm:grid-cols-3">
                {(
                  [
                    { id: 'CPM', title: 'CPM', desc: 'Per 1,000 verified impressions' },
                    { id: 'CPC', title: 'CPC', desc: 'Per verified click (SmartLink / CTA)' },
                    { id: 'CPV', title: 'CPV', desc: 'Per 100% completed video view' },
                  ] as const
                ).map((pm) => (
                  <button
                    key={pm.id}
                    type="button"
                    onClick={() => setPricingModel(pm.id)}
                    className={`rounded-xl border p-3 text-left transition ${
                      pricingModel === pm.id ? 'border-primary bg-primary/10' : 'border-line bg-surface-2/50'
                    }`}
                  >
                    <p className="text-sm font-black text-fg">{pm.title}</p>
                    <p className="mt-0.5 text-[11px] text-muted">{pm.desc}</p>
                  </button>
                ))}
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <label className="space-y-1">
                  <span className="font-bold text-muted">Total Budget (USD) *</span>
                  <input
                    type="number"
                    min="0.01"
                    step="1"
                    value={campBudget}
                    onChange={(e) => setCampBudget(e.target.value)}
                    className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm font-bold text-fg"
                  />
                  <span className="block text-[10px] text-muted">
                    ≈ LKR {((Number(campBudget) || 0) * fx).toLocaleString('en-LK', { maximumFractionDigits: 0 })}
                  </span>
                </label>

                <label className="space-y-1">
                  <span className="font-bold text-muted">CPM Weight / Bid (USD) *</span>
                  <input
                    type="number"
                    min="0.01"
                    step="0.10"
                    value={campCpm}
                    onChange={(e) => setCampCpm(e.target.value)}
                    className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm font-bold text-fg"
                  />
                </label>

                {pricingModel === 'CPC' ? (
                  <label className="space-y-1">
                    <span className="font-bold text-muted">CPC Bid (USD / click) *</span>
                    <input
                      type="number"
                      min="0.001"
                      step="0.005"
                      value={campCpc}
                      onChange={(e) => setCampCpc(e.target.value)}
                      className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm font-bold text-fg"
                    />
                  </label>
                ) : pricingModel === 'CPV' ? (
                  <label className="space-y-1">
                    <span className="font-bold text-muted">CPV Bid (USD / complete) *</span>
                    <input
                      type="number"
                      min="0.001"
                      step="0.002"
                      value={campCpv}
                      onChange={(e) => setCampCpv(e.target.value)}
                      className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm font-bold text-fg"
                    />
                  </label>
                ) : (
                  <div className="space-y-1">
                    <span className="font-bold text-muted">Fallback Provider</span>
                    <Select value={campFallbackProvider} onChange={setCampFallbackProvider} options={AD_PROVIDER_FALLBACKS} />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Live PostgreSQL Audience & Session Evidence Panel */}
          <AdAudiencePanel targeting={targetingPayload} token={token} pricingModel={pricingModel} />

          {/* Modal Footer */}
          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <Button variant="secondary" onClick={() => setBuilderOpen(false)} className="rounded-full">
              Cancel
            </Button>
            <Button variant="primary" loading={savingCampaign} leftIcon="check" onClick={() => void handleSaveCampaign()} className="rounded-full px-6">
              {editingId ? 'Save Campaign Changes' : 'Launch Campaign'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* LIVE INTERACTIVE PREVIEW SANDBOX MODAL */}
      <Modal
        open={Boolean(sandboxCamp)}
        onClose={() => {
          setSandboxCamp(null);
          setSandboxAd(null);
          setSandboxDoneAd(null);
        }}
        title={sandboxCamp ? `Live Investor Preview · ${sandboxCamp.name}` : 'Preview Sandbox'}
        size="xl"
      >
        {sandboxCamp && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-400">
              <span>
                <strong>Zero-Spend Preview Token:</strong> Impressions, clicks, quartiles &amp; Brand Recall survey run live through the real player components without debiting budget.
              </span>
              {sampleVideoId && (sandboxCamp.format === 'VAST_PREROLL' || sandboxCamp.format === 'VAST_MIDROLL') && (
                <a
                  href={`/watch/${encodeURIComponent(sampleVideoId)}?adPreview=${encodeURIComponent(sandboxCamp.id)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shrink-0 rounded-full bg-emerald-500 px-3 py-1 font-bold text-white"
                >
                  Open on Real Video ↗
                </a>
              )}
            </div>

            {sandboxLoading ? (
              <div className="flex h-64 items-center justify-center rounded-2xl bg-surface-2 text-xs text-muted">
                Issuing zero-spend preview token…
              </div>
            ) : !sandboxAd ? (
              <div className="rounded-2xl border border-danger/30 bg-danger/10 p-6 text-center text-xs text-danger">
                Could not initialize preview session for this campaign.
              </div>
            ) : sandboxCamp.format === 'SMARTLINK' ? (
              <ArticleSmartLinkCard postId="preview" initialAd={sandboxAd} />
            ) : sandboxCamp.format === 'DISPLAY_BANNER' ? (
              <div className="mx-auto max-w-xl">
                <SponsoredBannerCard slot={0} initialAd={sandboxAd} />
              </div>
            ) : (
              <div>
                {sandboxDoneAd ? (
                  <div className="space-y-3">
                    <div className="flex h-52 flex-col items-center justify-center rounded-2xl border border-line bg-surface-2/60 text-center">
                      <Icon name="check" size={28} className="text-emerald-400" />
                      <p className="mt-2 text-sm font-bold text-fg">Ad finished — main XHARE HD video starts immediately!</p>
                      <Button
                        size="sm"
                        variant="secondary"
                        className="mt-3 rounded-full"
                        onClick={() => void openSandbox(sandboxCamp)}
                      >
                        Replay Ad
                      </Button>
                    </div>
                    <BrandRecallPrompt ad={sandboxDoneAd} onDismiss={() => setSandboxDoneAd(null)} />
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-2xl border border-line">
                    <PrerollAd
                      initialAd={sandboxAd}
                      onDone={(served) => {
                        setSandboxDoneAd(served || sandboxAd);
                      }}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* IMPORT VERIFIED PROVIDER REPORT MODAL */}
      <Modal
        open={Boolean(reportCamp)}
        onClose={() => setReportCamp(null)}
        title={reportCamp ? `Reconcile Verified Provider Report · ${reportCamp.name}` : 'Import Report'}
        size="lg"
      >
        {reportCamp && (
          <div className="space-y-4 text-xs">
            <p className="text-muted">
              Import an audited report from Monetag, Adsterra, Google Ad Manager, or direct invoice settlement. Deduplicated idempotently by <code>(provider, reportId)</code>. Requires SUPER_ADMIN permission.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="font-bold text-muted">Provider Name *</span>
                <input value={repProvider} onChange={(e) => setRepProvider(e.target.value)} className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-fg" />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-muted">Unique Report / Invoice ID *</span>
                <input value={repId} onChange={(e) => setRepId(e.target.value)} className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 font-mono text-fg" />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-muted">Country (2-letter ISO) *</span>
                <input value={repCountry} maxLength={2} onChange={(e) => setRepCountry(e.target.value.toUpperCase())} className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-fg" />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-muted">Sri Lanka District (optional)</span>
                <input value={repDistrict} onChange={(e) => setRepDistrict(e.target.value)} placeholder="e.g. Colombo" className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-fg" />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-muted">Device</span>
                <select value={repDevice} onChange={(e) => setRepDevice(e.target.value as any)} className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-fg">
                  <option value="MOBILE">MOBILE</option>
                  <option value="DESKTOP">DESKTOP</option>
                  <option value="TABLET">TABLET</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-bold text-muted">Impressions *</span>
                <input type="number" min={0} value={repImpressions} onChange={(e) => setRepImpressions(e.target.value)} className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 font-bold text-fg" />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-muted">Clicks</span>
                <input type="number" min={0} value={repClicks} onChange={(e) => setRepClicks(e.target.value)} className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-fg" />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-muted">Completions</span>
                <input type="number" min={0} value={repCompletions} onChange={(e) => setRepCompletions(e.target.value)} className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-fg" />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-muted">Skips</span>
                <input type="number" min={0} value={repSkips} onChange={(e) => setRepSkips(e.target.value)} className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-fg" />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-muted">Avg Watch Time (sec)</span>
                <input type="number" min={0} value={repWatchSec} onChange={(e) => setRepWatchSec(e.target.value)} className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-fg" />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-muted">Verified Payout Revenue (USD)</span>
                <input type="number" min={0} step="0.01" value={repRevenueUsd} onChange={(e) => setRepRevenueUsd(e.target.value)} className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 font-bold text-fg" />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-muted">Receiving Creator User ID (required if revenue &gt; 0)</span>
                <input value={repCreatorId} onChange={(e) => setRepCreatorId(e.target.value)} placeholder="usr_..." className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 font-mono text-fg" />
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-line pt-4">
              <Button variant="secondary" onClick={() => setReportCamp(null)} className="rounded-full">
                Cancel
              </Button>
              <Button variant="primary" loading={savingReport} leftIcon="check" onClick={() => void handleSubmitReport()} className="rounded-full">
                Reconcile Report
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* DELETE CONFIRMATION MODAL */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Campaign Permanently?"
        size="sm"
      >
        {deleteTarget && (
          <div className="space-y-4 text-xs">
            <p className="leading-relaxed text-muted">
              This will permanently remove <strong className="text-fg">{deleteTarget.name}</strong> along with its associated delivery reports and brand recall responses. Already-settled creator wallet coins remain untouched.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setDeleteTarget(null)} className="rounded-full">
                Cancel
              </Button>
              <Button variant="danger" loading={deleting} leftIcon="trash" onClick={() => void handleDeleteConfirm()} className="rounded-full">
                Delete Permanently
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
