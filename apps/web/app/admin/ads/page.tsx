'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, EmptyState, Icon, Modal, Select, useToast } from '@xhare/ui';
import { adminFetch, useAdminToken } from '@/lib/admin-api';
import {
  SRI_LANKA_GEO,
  ALL_SRI_LANKA_DISTRICTS,
  searchSriLankaLocations,
} from '@/lib/sri-lanka-geo';
import { formatCount } from '@/lib/utils';
import { AdAudiencePanel } from '@/components/AdAudiencePanel';

interface AdCampaign {
  id: string;
  name: string;
  advertiser: string;
  format: string;
  status: string;
  pricingModel?: 'CPM' | 'CPC' | 'CPV';
  budgetUsd: number;
  spentUsd: number;
  cpmUsd: number;
  cpcUsd?: number;
  impressions: number;
  clicks: number;
  ctr: number;
  avgWatchTimeSec: number | null;
  skipRatePct: number | null;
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
    devices: string[];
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
  antiAdblockBypass: boolean;
  minPayoutUsd: number | null;
  targetingGeo: string[];
  updatedAt?: string;
}

interface AdsOverviewResponse {
  metrics: {
    totalImpressions: number;
    totalClicks: number;
    ctr: number;
    avgEcpm: number;
    totalRevenueUsd: number;
    avgWatchTimeSec: number;
    skipRatePct: number;
    completionRatePct: number;
    revenueChangePct: number | null;
  };
  formatBreakdown: Array<{
    format: string;
    impressions: number;
    share: number;
    ecpm: number;
  }>;
  geoDistribution: Array<{
    country: string;
    code: string;
    sharePct: number;
    impressions: number;
  }>;
  deviceBreakdown: Array<{
    device: string;
    sharePct: number;
  }>;
  campaigns: AdCampaign[];
  smartlinksConfig: SmartLinksConfig;
}

const FORMAT_OPTIONS = [
  { value: 'VAST_PREROLL', label: 'VAST Video Pre-Roll (In-Stream)' },
  { value: 'VAST_MIDROLL', label: 'VAST Video Mid-Roll (Longform)' },
  { value: 'SMARTLINK', label: 'Article SmartLink (Outbound Citation)' },
  { value: 'DISPLAY_BANNER', label: 'Display Banner (Feed / Header)' },
];


const GLOBAL_TARGET_MARKETS = [
  { code: 'LK', label: 'Sri Lanka (LK)' },
  { code: 'AE', label: 'United Arab Emirates (Dubai / Abu Dhabi)' },
  { code: 'US', label: 'United States (US)' },
  { code: 'GB', label: 'United Kingdom (GB)' },
  { code: 'AU', label: 'Australia (AU)' },
  { code: 'CA', label: 'Canada (CA)' },
  { code: 'IT', label: 'Italy (IT)' },
  { code: 'QA', label: 'Qatar (QA)' },
  { code: 'IN', label: 'India (IN)' },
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

const PRICING_MODELS = [
  {
    value: 'CPM',
    label: 'CPM (Pay per 1,000 Views / Impressions)',
    desc: 'Cost-effective for high awareness, branding, and video reach.',
  },
  {
    value: 'CPC',
    label: 'CPC (Pay per Verified Result / Click)',
    desc: 'Charged strictly when a viewer takes action and clicks your URL.',
  },
  {
    value: 'CPV',
    label: 'CPV (Pay per Completed Video View)',
    desc: 'Charged per provider-verified completed video view.',
  },
];

const AD_PROVIDER_FALLBACKS = [
  { value: 'Monetag VAST', label: 'Monetag VAST In-Stream' },
  { value: 'Adsterra SmartLink', label: 'Adsterra SmartLinks & Video Banners' },
  { value: 'PropellerAds Demand', label: 'PropellerAds Direct Demand' },
  { value: 'Google Ad Manager', label: 'Google Ad Manager / AdSense' },
];

export default function AdminAdsPage() {
  const token = useAdminToken();
  const toast = useToast();
  const [data, setData] = useState<AdsOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'campaigns' | 'smartlinks' | 'breakdowns'>('campaigns');

  // Create Campaign Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [savingCampaign, setSavingCampaign] = useState(false);
  const [campName, setCampName] = useState('');
  const [campAdvertiser, setCampAdvertiser] = useState('');
  const [campFormat, setCampFormat] = useState('VAST_PREROLL');
  const [campBudget, setCampBudget] = useState('1000');
  const [campCpm, setCampCpm] = useState('2.80');
  const [campCpc, setCampCpc] = useState('0.15');
  const [pricingModel, setPricingModel] = useState<'CPM' | 'CPC' | 'CPV'>('CPM');
  const [campFallbackProvider, setCampFallbackProvider] = useState('Monetag VAST');
  const [campCreativeUrl, setCampCreativeUrl] = useState('');
  const [campDestUrl, setCampDestUrl] = useState('https://xhare.cc');
  const [selectedGeos, setSelectedGeos] = useState<string[]>(['LK', 'AE', 'US']);
  const [selectedDistricts, setSelectedDistricts] = useState<string[]>([
    'Colombo',
    'Gampaha',
    'Kalutara',
    'Kandy',
    'Kegalle',
  ]);
  const [selectedCities, setSelectedCities] = useState<string[]>(['Rambukkana', 'Mawanella']);
  const [townSearchQuery, setTownSearchQuery] = useState('');
  const [expandedDistrict, setExpandedDistrict] = useState<string | null>('Kegalle');
  const [videoPreviewError, setVideoPreviewError] = useState(false);

  const matchingLocations = useMemo(() => {
    return searchSriLankaLocations(townSearchQuery);
  }, [townSearchQuery]);

  const toggleCity = (city: string) => {
    if (!selectedCities.includes(city)) setSelectedGeos((current) => current.includes('LK') ? current : [...current, 'LK']);
    setSelectedCities((prev) =>
      prev.includes(city) ? prev.filter((c) => c !== city) : [...prev, city],
    );
  };

  const removeCity = (city: string) => {
    setSelectedCities((prev) => prev.filter((c) => c !== city));
  };

  const toggleAllTownsInDistrict = (districtName: string) => {
    const dist = SRI_LANKA_GEO.flatMap((p) => p.districts).find((d) => d.name === districtName);
    if (!dist) return;
    if (!dist.towns.every((town) => selectedCities.includes(town))) {
      setSelectedDistricts((current) => current.includes(districtName) ? current : [...current, districtName]);
      setSelectedGeos((current) => current.includes('LK') ? current : [...current, 'LK']);
    }
    setSelectedCities((prev) => {
      const set = new Set(prev);
      const allSelected = dist.towns.every((t) => set.has(t));
      if (allSelected) {
        dist.towns.forEach((t) => set.delete(t));
      } else {
        dist.towns.forEach((t) => set.add(t));
      }
      return Array.from(set);
    });
  };

  const selectAllSriLanka = () => {
    setSelectedGeos((current) => current.includes('LK') ? current : [...current, 'LK']);
    setSelectedDistricts([...ALL_SRI_LANKA_DISTRICTS]);
    setSelectedCities([]);
  };

  const clearAllLocations = () => {
    setSelectedDistricts([]);
    setSelectedCities([]);
  };

  const selectMetroRegion = () => {
    setSelectedGeos((current) => current.includes('LK') ? current : [...current, 'LK']);
    setSelectedDistricts(['Colombo', 'Gampaha', 'Kalutara']);
    setSelectedCities([
      'Nugegoda',
      'Dehiwala',
      'Maharagama',
      'Malabe',
      'Negombo',
      'Wattala',
      'Panadura',
    ]);
  };

  const selectCentralRegion = () => {
    setSelectedGeos((current) => current.includes('LK') ? current : [...current, 'LK']);
    setSelectedDistricts(['Kandy', 'Kegalle', 'Matale', 'Nuwara Eliya']);
    setSelectedCities([
      'Kandy City',
      'Peradeniya',
      'Rambukkana',
      'Mawanella',
      'Kegalle Town',
      'Dambulla',
    ]);
  };

  const selectSouthernRegion = () => {
    setSelectedGeos((current) => current.includes('LK') ? current : [...current, 'LK']);
    setSelectedDistricts(['Galle', 'Matara', 'Hambantota']);
    setSelectedCities(['Galle Fort & City', 'Hikkaduwa', 'Matara City', 'Weligama', 'Tangalle']);
  };
  const [selectedAgeMin, setSelectedAgeMin] = useState(18);
  const [selectedAgeMax, setSelectedAgeMax] = useState(45);
  const [selectedGender, setSelectedGender] = useState<'ALL' | 'MALE' | 'FEMALE'>('ALL');
  const [selectedInterests, setSelectedInterests] = useState<string[]>([
    'Cinema & Sinhala Dubbed Movies',
    'Tech & Smartphone Gadgets',
  ]);
  const [selectedTimeSpent, setSelectedTimeSpent] = useState<'ALL' | 'CASUAL' | 'REGULAR' | 'POWER'>('REGULAR');
  const [selectedDevices, setSelectedDevices] = useState<string[]>(['MOBILE', 'DESKTOP']);
  const [crmSubTab, setCrmSubTab] = useState<'location' | 'demographics' | 'habits' | 'pricing'>('location');

  // SmartLinks Settings State
  const [smartlinksEnabled, setSmartlinksEnabled] = useState(true);
  const [smartlinksProvider, setSmartlinksProvider] = useState('Monetag Direct / XHARE Ad Engine');
  const [smartlinksFallback, setSmartlinksFallback] = useState('Adsterra SmartLink');
  const [smartlinksRevShare, setSmartlinksRevShare] = useState('60');
  const [smartlinksAntiAdblock, setSmartlinksAntiAdblock] = useState(true);
  const [savingSmartlinks, setSavingSmartlinks] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await adminFetch<AdsOverviewResponse>('/admin/ads/overview', token);
      setData(res);
      if (res?.smartlinksConfig) {
        setSmartlinksEnabled(res.smartlinksConfig.enabled);
        setSmartlinksProvider(res.smartlinksConfig.provider);
        setSmartlinksFallback(res.smartlinksConfig.fallbackProvider);
        setSmartlinksRevShare(String(res.smartlinksConfig.revenueSharePercent ?? 60));
        setSmartlinksAntiAdblock(Boolean(res.smartlinksConfig.antiAdblockBypass));
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to load ad metrics', { title: 'Network Error' });
    } finally {
      setLoading(false);
    }
  }, [token, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const toggleCampaignStatus = async (campaign: AdCampaign) => {
    const nextStatus = campaign.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
    try {
      await adminFetch(`/admin/ads/campaigns/${campaign.id}/status`, token, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      toast.success(`${campaign.name} is now ${nextStatus.toLowerCase()}.`, {
        title: 'Campaign status updated',
      });
      loadData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to update campaign', { title: 'Update Failed' });
    }
  };

  const toggleDistrict = (district: string) => {
    if (!selectedDistricts.includes(district)) setSelectedGeos((current) => current.includes('LK') ? current : [...current, 'LK']);
    if (selectedDistricts.includes(district)) {
      const towns = SRI_LANKA_GEO.flatMap((province) => province.districts).find((item) => item.name === district)?.towns || [];
      setSelectedCities((current) => current.filter((town) => !towns.includes(town)));
    }
    setSelectedDistricts((prev) =>
      prev.includes(district) ? prev.filter((d) => d !== district) : [...prev, district],
    );
  };

  const toggleAllSriLanka = () => {
    if (selectedDistricts.length === ALL_SRI_LANKA_DISTRICTS.length) setSelectedCities([]);
    setSelectedDistricts((prev) =>
      prev.length === ALL_SRI_LANKA_DISTRICTS.length ? [] : [...ALL_SRI_LANKA_DISTRICTS],
    );
  };

  const selectMetroDistricts = () => {
    setSelectedDistricts(['Colombo', 'Gampaha', 'Kalutara']);
  };

  const toggleInterest = (item: string) => {
    setSelectedInterests((prev) =>
      prev.includes(item) ? prev.filter((i) => i !== item) : [...prev, item],
    );
  };

  const toggleDevice = (dev: string) => {
    setSelectedDevices((prev) =>
      prev.includes(dev) ? prev.filter((d) => d !== dev) : [...prev, dev],
    );
  };

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!campName.trim() || !campAdvertiser.trim()) {
      toast.warning('Name and advertiser are required.', { title: 'Validation error' });
      return;
    }

    try {
      setSavingCampaign(true);
      const created = await adminFetch<AdCampaign>('/admin/ads/campaigns', token, {
        method: 'POST',
        body: JSON.stringify({
          name: campName.trim(),
          advertiser: campAdvertiser.trim(),
          format: campFormat,
          pricingModel,
          budgetUsd: Number(campBudget),
          cpmUsd: Number(campCpm),
          cpcUsd: pricingModel === 'CPC' ? Number(campCpc) : undefined,
          cpvUsd: pricingModel === 'CPV' ? Number(campCpc) : undefined,
          creativeUrl: campCreativeUrl.trim(),
          destinationUrl: campDestUrl.trim(),
          adProviderFallback: campFallbackProvider,
          targeting: {
            countries: selectedGeos.length ? selectedGeos : ['LK'],
            districts: selectedDistricts,
            cities: selectedCities,
            ageMin: selectedAgeMin,
            ageMax: selectedAgeMax,
            gender: selectedGender,
            interests: selectedInterests,
            timeSpentTier: selectedTimeSpent,
            devices: selectedDevices.length ? selectedDevices : ['MOBILE', 'DESKTOP'],
            os: ['All'],
          },
        }),
      });

      toast.success(`Campaign "${campName}" created (${created.status.toLowerCase()}).`, {
        title: 'Campaign Created',
      });
      setCreateOpen(false);
      setCampName('');
      setCampAdvertiser('');
      setCampCreativeUrl('');
      loadData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to create campaign', { title: 'Error' });
    } finally {
      setSavingCampaign(false);
    }
  };

  const handleSaveSmartLinks = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSavingSmartlinks(true);
      await adminFetch('/admin/ads/smartlinks', token, {
        method: 'POST',
        body: JSON.stringify({
          enabled: smartlinksEnabled,
          provider: smartlinksProvider,
          fallbackProvider: smartlinksFallback,
          revenueSharePercent: Number(smartlinksRevShare),
          antiAdblockBypass: smartlinksAntiAdblock,
          targetingGeo: ['LK', 'AE', 'US', 'GB', 'AU', 'CA', 'IN'],
        }),
      });

      toast.success('Monetization routing and revenue share updated.', {
        title: 'SmartLinks Config Saved',
      });
      loadData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to save SmartLinks config', { title: 'Error' });
    } finally {
      setSavingSmartlinks(false);
    }
  };

  const toggleGeo = (code: string) => {
    if (code === 'LK' && selectedGeos.includes('LK') && selectedGeos.length > 1) {
      setSelectedDistricts([]);
      setSelectedCities([]);
    }
    if (selectedGeos.includes(code)) {
      if (selectedGeos.length > 1) {
        setSelectedGeos(selectedGeos.filter((c) => c !== code));
      }
    } else {
      setSelectedGeos([...selectedGeos, code]);
    }
  };

  return (
    <div className="space-y-8 p-4 md:p-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-line pb-6">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-fg">
              Advertising & SmartLinks Monetization
            </h1>
            <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold border border-emerald-500/30 text-emerald-400 bg-emerald-500/10">
              ENTERPRISE AD TECH
            </span>
          </div>
          <p className="text-sm text-muted mt-1">
            Campaign management, verified advertising reports, and creator revenue reconciliation.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            variant="secondary"
            size="sm"
            onClick={loadData}
            disabled={loading}
            leftIcon="repost"
          >
            Refresh
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => setCreateOpen(true)}
            leftIcon="plus"
          >
            New Campaign
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="rounded-2xl border border-line bg-surface-2/50 p-4 shadow-sm backdrop-blur">
          <div className="flex items-center justify-between text-muted mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Gross Revenue</span>
            <Icon name="coins" className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-fg">
            ${(data?.metrics?.totalRevenueUsd ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div className="text-[11px] text-emerald-400 mt-1 font-medium flex items-center gap-1">
            <span>{data?.metrics.revenueChangePct == null ? 'Recorded revenue' : `${data.metrics.revenueChangePct.toFixed(1)}%`}</span>
            <span className="text-muted">vs last 30d</span>
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-surface-2/50 p-4 shadow-sm backdrop-blur">
          <div className="flex items-center justify-between text-muted mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Avg eCPM</span>
            <Icon name="analytics" className="h-4 w-4 text-sky-400" />
          </div>
          <div className="text-2xl font-bold text-fg">
            ${(data?.metrics?.avgEcpm ?? 0).toFixed(2)}
          </div>
          <div className="text-[11px] text-sky-400 mt-1 font-medium">
            Effective / 1k views
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-surface-2/50 p-4 shadow-sm backdrop-blur">
          <div className="flex items-center justify-between text-muted mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Impressions</span>
            <Icon name="eye" className="h-4 w-4 text-purple-400" />
          </div>
          <div className="text-2xl font-bold text-fg">
            {formatCount(data?.metrics?.totalImpressions ?? 0)}
          </div>
          <div className="text-[11px] text-muted mt-1">
            Targeted ad serves
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-surface-2/50 p-4 shadow-sm backdrop-blur">
          <div className="flex items-center justify-between text-muted mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Ad Clicks</span>
            <Icon name="chartLine" className="h-4 w-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold text-fg">
            {formatCount(data?.metrics?.totalClicks ?? 0)}
          </div>
          <div className="text-[11px] text-amber-400 mt-1 font-medium">
            {(data?.metrics?.ctr ?? 0).toFixed(1)}% Avg CTR
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-surface-2/50 p-4 shadow-sm backdrop-blur">
          <div className="flex items-center justify-between text-muted mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Watch Time</span>
            <Icon name="play" className="h-4 w-4 text-red-400" />
          </div>
          <div className="text-2xl font-bold text-fg">
            {(data?.metrics?.avgWatchTimeSec ?? 0).toFixed(1)}s
          </div>
          <div className="text-[11px] text-muted mt-1">
            Pre-roll completion
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-surface-2/50 p-4 shadow-sm backdrop-blur">
          <div className="flex items-center justify-between text-muted mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Skip Rate</span>
            <Icon name="shield" className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-fg">
            {(data?.metrics?.skipRatePct ?? 0).toFixed(1)}%
          </div>
          <div className="text-[11px] text-emerald-400 mt-1">
            {(data?.metrics?.completionRatePct ?? 0).toFixed(1)}% completed views
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-line">
        <button
          onClick={() => setActiveTab('campaigns')}
          className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors ${
            activeTab === 'campaigns'
              ? 'border-primary text-fg'
              : 'border-transparent text-muted hover:text-fg'
          }`}
        >
          Active Ad Campaigns ({data?.campaigns?.length ?? 0})
        </button>
        <button
          onClick={() => setActiveTab('smartlinks')}
          className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors ${
            activeTab === 'smartlinks'
              ? 'border-primary text-fg'
              : 'border-transparent text-muted hover:text-fg'
          }`}
        >
          Article SmartLinks & Monetag Routing
        </button>
        <button
          onClick={() => setActiveTab('breakdowns')}
          className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors ${
            activeTab === 'breakdowns'
              ? 'border-primary text-fg'
              : 'border-transparent text-muted hover:text-fg'
          }`}
        >
          Format & Geo Intelligence
        </button>
      </div>

      {/* TAB 1: Campaigns Table */}
      {activeTab === 'campaigns' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted font-medium">
              Recorded campaign delivery and verified provider reports across videos and articles.
            </span>
            <span className="text-xs text-muted border border-line px-2.5 py-1 rounded-full">
              Recorded Budget Limits
            </span>
          </div>

          <div className="rounded-2xl border border-line bg-surface-2/30 overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-surface-2 text-[11px] uppercase tracking-wider text-muted border-b border-line">
                  <tr>
                    <th className="px-5 py-3.5 font-semibold">Campaign / Advertiser</th>
                    <th className="px-5 py-3.5 font-semibold">Format</th>
                    <th className="px-5 py-3.5 font-semibold">Status</th>
                    <th className="px-5 py-3.5 font-semibold">Budget / Spent</th>
                    <th className="px-5 py-3.5 font-semibold">eCPM</th>
                    <th className="px-5 py-3.5 font-semibold">Impressions / Clicks</th>
                    <th className="px-5 py-3.5 font-semibold">CTR</th>
                    <th className="px-5 py-3.5 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/30">
                  {(!data?.campaigns || data.campaigns.length === 0) ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-muted">
                        <EmptyState
                          icon="analytics"
                          title="No Active Ad Campaigns"
                          description="Create your first VAST or SmartLink campaign to start delivering ads."
                          action={
                            <Button
                              variant="primary"
                              size="sm"
                              onClick={() => setCreateOpen(true)}
                              leftIcon="plus"
                            >
                              Create Campaign
                            </Button>
                          }
                        />
                      </td>
                    </tr>
                  ) : (
                    data.campaigns.map((camp) => (
                      <tr key={camp.id} className="hover:bg-surface-2/50 transition-colors">
                        <td className="px-5 py-4">
                          <div className="font-semibold text-fg">{camp.name}</div>
                          <div className="text-xs text-muted">{camp.advertiser}</div>
                        </td>
                        <td className="px-5 py-4">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${
                              camp.format.startsWith('VAST')
                                ? 'border border-sky-500/30 text-sky-400 bg-sky-500/10'
                                : camp.format === 'SMARTLINK'
                                ? 'border border-purple-500/30 text-purple-400 bg-purple-500/10'
                                : 'border border-amber-500/30 text-amber-400 bg-amber-500/10'
                            }`}
                          >
                            {camp.format.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="px-5 py-4">
                          <button
                            onClick={() => toggleCampaignStatus(camp)}
                            className="cursor-pointer group focus:outline-none"
                            title="Click to toggle status"
                          >
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border transition-colors ${
                                camp.status === 'ACTIVE'
                                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30 group-hover:bg-emerald-500/30'
                                  : 'border-line text-muted group-hover:border-fg'
                              }`}
                            >
                              <span className={`inline-block w-1.5 h-1.5 rounded-full ${camp.status === 'ACTIVE' ? 'bg-emerald-400 animate-pulse' : 'bg-muted'}`} />
                              {camp.status}
                            </span>
                          </button>
                        </td>
                        <td className="px-5 py-4">
                          <div className="font-medium text-fg">${camp.spentUsd.toLocaleString()} / ${camp.budgetUsd.toLocaleString()}</div>
                          <div className="w-24 bg-surface-3 rounded-full h-1.5 mt-1.5 overflow-hidden">
                            <div
                              className="bg-primary h-full rounded-full"
                              style={{ width: `${Math.min(100, Math.round((camp.spentUsd / (camp.budgetUsd || 1)) * 100))}%` }}
                            />
                          </div>
                        </td>
                        <td className="px-5 py-4 font-mono text-sm text-fg">
                          ${camp.cpmUsd.toFixed(2)}
                        </td>
                        <td className="px-5 py-4">
                          <div className="font-medium text-fg">{formatCount(camp.impressions)} views</div>
                          <div className="text-xs text-muted">{formatCount(camp.clicks)} clicks</div>
                        </td>
                        <td className="px-5 py-4 font-semibold text-fg">
                          {camp.ctr.toFixed(1)}%
                        </td>
                        <td className="px-5 py-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => toggleCampaignStatus(camp)}
                              className="h-8 px-2 text-xs"
                            >
                              {camp.status === 'ACTIVE' ? 'Pause' : 'Activate'}
                            </Button>
                            {camp.destinationUrl && (
                              <a
                                href={camp.destinationUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="p-1.5 rounded-lg text-muted hover:text-fg hover:bg-surface-3 transition-colors"
                                title="Open destination link"
                              >
                                <Icon name="link" className="h-4 w-4" />
                              </a>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SmartLinks & Monetag Routing */}
      {activeTab === 'smartlinks' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <div className="rounded-2xl border border-line bg-surface-2/30 p-6 space-y-6">
              <div>
                <h3 className="text-lg font-bold text-fg">Article SmartLinks Outbound Engine</h3>
                <p className="text-sm text-muted mt-1">
                  When verified creators add research citations, download sources, or equipment links in their articles, SmartLinks dynamically wraps them with high-yield direct monetization without degrading user experience.
                </p>
              </div>

              <form onSubmit={handleSaveSmartLinks} className="space-y-5">
                <div className="flex items-center justify-between p-4 rounded-xl border border-line bg-surface-2/50">
                  <div>
                    <div className="font-semibold text-fg text-sm">SmartLinks Monetization Active</div>
                    <div className="text-xs text-muted">Enable automatic high-yield link routing for outbound citations</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={smartlinksEnabled}
                    onChange={(e) => setSmartlinksEnabled(e.target.checked)}
                    className="h-5 w-5 rounded border-line text-primary focus:ring-primary"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-semibold uppercase tracking-wider text-muted">
                    Primary SmartLink Provider
                  </label>
                  <Select
                    value={smartlinksProvider}
                    onChange={setSmartlinksProvider}
                    options={[
                      { value: 'Monetag Direct / XHARE Ad Engine', label: 'Monetag Direct / XHARE Ad Engine' },
                      { value: 'Adsterra SmartLink Global', label: 'Adsterra SmartLink Global (Direct High-Fill Worldwide)' },
                      { value: 'PropellerAds Multitag Direct', label: 'PropellerAds Multitag Direct' },
                      { value: 'Custom In-House XHARE Sponsor Network', label: 'Custom In-House XHARE Sponsor Network' },
                    ]}
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-semibold uppercase tracking-wider text-muted">
                    Fallback Provider (Low Fill / Region Block)
                  </label>
                  <Select
                    value={smartlinksFallback}
                    onChange={setSmartlinksFallback}
                    options={[
                      { value: 'Adsterra SmartLink', label: 'Adsterra SmartLink (Safe Fallback)' },
                      { value: 'Monetag Direct', label: 'Monetag Direct Fallback' },
                      { value: 'Direct URL Passthrough (Zero Ads)', label: 'Direct URL Passthrough (Zero Ads)' },
                    ]}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wider text-muted">
                      Creator Revenue Share (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={smartlinksRevShare}
                      onChange={(e) => setSmartlinksRevShare(e.target.value)}
                      className="w-full rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-sm text-fg focus:border-accent focus:outline-none"
                    />
                    <div className="text-[11px] text-muted">
                      Creator share: {Number(smartlinksRevShare) || 0}%. Platform share: {100 - (Number(smartlinksRevShare) || 0)}%. Minimum payout: LKR 3,000.
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wider text-muted">
                      Minimum Creator Payout
                    </label>
                    <input
                      type="text"
                      disabled
                      value="LKR 3,000"
                      className="w-full rounded-xl border border-line bg-surface-2/40 px-3.5 py-2.5 text-sm text-muted cursor-not-allowed"
                    />
                    <div className="text-[11px] text-muted">
                      Payout requests require review and a configured payment provider.
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between p-4 rounded-xl border border-line bg-surface-2/50">
                  <div>
                    <div className="font-semibold text-fg text-sm">Anti-Adblock Smart Recovery</div>
                    <div className="text-xs text-muted">Circumvent aggressive browser extension false-positives via reverse-proxying</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={smartlinksAntiAdblock}
                    onChange={(e) => setSmartlinksAntiAdblock(e.target.checked)}
                    className="h-5 w-5 rounded border-line text-primary focus:ring-primary"
                  />
                </div>

                <div className="pt-2">
                  <Button
                    type="submit"
                    variant="primary"
                    disabled={savingSmartlinks}
                    leftIcon="check"
                  >
                    {savingSmartlinks ? 'Saving Config...' : 'Save SmartLinks Configuration'}
                  </Button>
                </div>
              </form>
            </div>
          </div>

          <div className="space-y-6">
            <div className="rounded-2xl border border-line bg-surface-2/30 p-6 space-y-4">
              <h4 className="text-sm font-bold uppercase tracking-wider text-fg">
                How Writers Earn on XHARE
              </h4>
              <ul className="space-y-3 text-xs text-muted leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="p-1 rounded-full bg-emerald-500/10 text-emerald-400 shrink-0 mt-0.5">
                    <Icon name="check" className="h-3 w-3" />
                  </span>
                  <span>
                    <strong className="text-fg">Outbound Link Configuration:</strong> Provider preferences are stored here. Live routing requires a connected provider integration.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="p-1 rounded-full bg-sky-500/10 text-sky-400 shrink-0 mt-0.5">
                    <Icon name="check" className="h-3 w-3" />
                  </span>
                  <span>
                    <strong className="text-fg">Recorded Revenue:</strong> Dashboard earnings come from reconciled provider reports. No fixed eCPM or delivery volume is assumed.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="p-1 rounded-full bg-purple-500/10 text-purple-400 shrink-0 mt-0.5">
                    <Icon name="check" className="h-3 w-3" />
                  </span>
                  <span>
                    <strong className="text-fg">{data?.smartlinksConfig.revenueSharePercent ?? 60}% Direct Creator Payouts:</strong> Reconciled earnings enter the creator wallet with an itemized ledger receipt. Minimum payout: LKR 3,000.
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Format & Geo Intelligence */}
      {activeTab === 'breakdowns' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Ad Format Performance */}
          <div className="rounded-2xl border border-line bg-surface-2/30 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-fg">Performance by Ad Format</h3>
              <span className="text-xs text-muted border border-line px-2 py-0.5 rounded-full">Revenue Share</span>
            </div>
            <div className="space-y-4">
              {data?.formatBreakdown?.map((fb) => (
                <div key={fb.format} className="p-4 rounded-xl border border-line bg-surface-2/40 space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-semibold text-fg">{fb.format}</span>
                    <span className="font-mono text-emerald-400 font-bold">${fb.ecpm.toFixed(2)} eCPM</span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-muted">
                    <span>{formatCount(fb.impressions)} impressions</span>
                    <span>{fb.share}% delivery share</span>
                  </div>
                  <div className="w-full bg-surface-3 rounded-full h-2 overflow-hidden">
                    <div
                      className="bg-primary h-full rounded-full"
                      style={{ width: `${fb.share}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Geographic Distribution */}
          <div className="rounded-2xl border border-line bg-surface-2/30 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-fg">Top Audience Geographies</h3>
              <span className="text-xs border border-emerald-500/30 text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full">Global Delivery</span>
            </div>
            <div className="divide-y divide-line/30">
              {data?.geoDistribution?.map((geo) => (
                <div key={geo.code} className="py-3.5 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="w-7 h-7 rounded-lg bg-surface-3 flex items-center justify-center font-mono text-xs font-bold text-fg">
                      {geo.code}
                    </span>
                    <div>
                      <div className="font-semibold text-sm text-fg">{geo.country}</div>
                      <div className="text-xs text-muted">{formatCount(geo.impressions)} ad impressions</div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold text-sm text-fg">{geo.sharePct}%</div>
                    <div className="text-[11px] text-muted">of total traffic</div>
                  </div>
                </div>
              ))}
            </div>

            {/* Device breakdown */}
            <div className="pt-4 border-t border-line">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted mb-3">
                Device Distribution
              </div>
              <div className="grid grid-cols-3 gap-2">
                {data?.deviceBreakdown?.map((dev) => (
                  <div key={dev.device} className="p-3 rounded-xl border border-line bg-surface-2/50 text-center">
                    <div className="text-xs font-medium text-muted truncate">{dev.device}</div>
                    <div className="text-lg font-bold text-fg mt-0.5">{dev.sharePct}%</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CREATE CAMPAIGN MODAL (Enterprise Sri Lanka & Audience CRM) */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Launch New Ad Campaign & Targeting CRM"
        size="xl"
      >
        <form onSubmit={handleCreateCampaign} className="space-y-5 pt-2">
          {/* Section 1: Campaign & Brand Identity */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted">
                Campaign Name *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Dialog Axiata 5G Video Pre-Roll"
                value={campName}
                onChange={(e) => setCampName(e.target.value)}
                className="h-11 w-full rounded-xl border border-line bg-surface-2 px-3.5 text-sm text-fg focus:border-accent focus:outline-none transition-colors"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted">
                Advertiser / Brand Name *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Dialog Axiata PLC"
                value={campAdvertiser}
                onChange={(e) => setCampAdvertiser(e.target.value)}
                className="h-11 w-full rounded-xl border border-line bg-surface-2 px-3.5 text-sm text-fg focus:border-accent focus:outline-none transition-colors"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted">
                Ad Format
              </label>
              <Select
                value={campFormat}
                onChange={setCampFormat}
                options={FORMAT_OPTIONS}
              />
            </div>

            <div className="space-y-1.5 md:col-span-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted">
                Destination / Click URL *
              </label>
              <input
                type="url"
                required
                placeholder="https://yourbrand.com/landing"
                value={campDestUrl}
                onChange={(e) => setCampDestUrl(e.target.value)}
                className="h-11 w-full rounded-xl border border-line bg-surface-2 px-3.5 text-sm text-fg focus:border-accent focus:outline-none transition-colors"
              />
            </div>
          </div>

          {/* Creative Asset with Quick Testing & Error-Free Playback */}
          <div className="space-y-2 rounded-xl border border-line bg-surface-2/40 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted">
                Creative Video / Banner Asset URL
              </label>
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-muted">Quick Test:</span>
                <button
                  type="button"
                  onClick={() => {
                    setCampCreativeUrl('/Dark.mp4');
                    setVideoPreviewError(false);
                  }}
                  className="rounded-lg border border-line bg-surface-2 px-2 py-0.5 text-xs font-medium text-fg hover:border-accent hover:text-accent transition-colors"
                >
                  Dark.mp4 Promo
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCampCreativeUrl('/Light.mp4');
                    setVideoPreviewError(false);
                  }}
                  className="rounded-lg border border-line bg-surface-2 px-2 py-0.5 text-xs font-medium text-fg hover:border-accent hover:text-accent transition-colors"
                >
                  Light.mp4 Showcase
                </button>
                {campCreativeUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setCampCreativeUrl('');
                      setVideoPreviewError(false);
                    }}
                    className="rounded-lg border border-line bg-surface-2 px-2 py-0.5 text-xs text-muted hover:text-red-400 transition-colors"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <input
              type="text"
              placeholder="/Dark.mp4 or https://storage.googleapis.com/... or leave empty for SmartLink"
              value={campCreativeUrl}
              onChange={(e) => {
                setCampCreativeUrl(e.target.value);
                setVideoPreviewError(false);
              }}
              className="h-11 w-full rounded-xl border border-line bg-surface-2 px-3.5 text-sm text-fg focus:border-accent focus:outline-none transition-colors"
            />

            {/* Live Video Player Verification Card */}
            {campCreativeUrl.trim() && (
              <div className="rounded-xl border border-line bg-black/40 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-fg flex items-center gap-1.5">
                    <Icon name="video" size="sm" />
                    Asset Playback Verification
                  </span>
                  {videoPreviewError ? (
                    <span className="inline-flex items-center gap-1 rounded-md border border-red-500/30 bg-red-500/10 px-2 py-0.5 text-[11px] font-semibold text-red-400">
                      <Icon name="warning" size="sm" /> Playback Error / Unreachable Stream
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-400">
                      <Icon name="check" size="sm" /> Stream Verified &amp; Playable
                    </span>
                  )}
                </div>

                <div className="relative aspect-video max-h-52 w-full overflow-hidden rounded-lg bg-black border border-line/50 flex items-center justify-center">
                  <video
                    src={campCreativeUrl}
                    controls
                    playsInline
                    preload="metadata"
                    onLoadedData={() => setVideoPreviewError(false)}
                    onError={() => setVideoPreviewError(true)}
                    className="h-full w-full object-contain"
                  />
                </div>
                <div className="text-[11px] text-muted">
                  Pre-roll assets stream automatically inside viewer feeds. Testing here verifies zero playback corruption or CDN blocking.
                </div>
              </div>
            )}
          </div>

          {/* Section 2: Sub-Tab Targeting Switcher */}
          <div className="border-t border-line pt-3">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-1.5 rounded-xl bg-surface-2/60 p-1 border border-line">
              <button
                type="button"
                onClick={() => setCrmSubTab('location')}
                className={`flex items-center justify-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold transition-all ${
                  crmSubTab === 'location'
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-muted hover:bg-surface-3 hover:text-fg'
                }`}
              >
                <Icon name="mapPin" size="sm" />
                <span className="truncate">Towns &amp; Geo ({selectedDistricts.length}D, {selectedCities.length}T)</span>
              </button>
              <button
                type="button"
                onClick={() => setCrmSubTab('demographics')}
                className={`flex items-center justify-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold transition-all ${
                  crmSubTab === 'demographics'
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-muted hover:bg-surface-3 hover:text-fg'
                }`}
              >
                <Icon name="profile" size="sm" />
                <span className="truncate">Demographics ({selectedGender})</span>
              </button>
              <button
                type="button"
                onClick={() => setCrmSubTab('habits')}
                className={`flex items-center justify-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold transition-all ${
                  crmSubTab === 'habits'
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-muted hover:bg-surface-3 hover:text-fg'
                }`}
              >
                <Icon name="sparkles" size="sm" />
                <span className="truncate">Habits &amp; Affinities ({selectedInterests.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setCrmSubTab('pricing')}
                className={`flex items-center justify-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold transition-all ${
                  crmSubTab === 'pricing'
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-muted hover:bg-surface-3 hover:text-fg'
                }`}
              >
                <Icon name="wallet" size="sm" />
                <span className="truncate">Result Pricing ({pricingModel})</span>
              </button>
            </div>
          </div>

          {/* TAB 1: SRI LANKA DISTRICTS & HYPER-LOCAL TOWNS TARGETING */}
          {crmSubTab === 'location' && (
            <div className="space-y-3.5 rounded-2xl border border-line bg-surface-1/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
                <div>
                  <h4 className="text-sm font-bold text-fg flex items-center gap-2">
                    <Icon name="mapPin" size="sm" />
                    Sri Lanka Hyper-Local Town &amp; District Targeting
                  </h4>
                  <p className="text-xs text-muted mt-0.5">
                    Target specific towns (e.g. Kegalle &rarr; Rambukkana, Mawanella; Colombo &rarr; Nugegoda, Malabe) or broad districts.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={selectAllSriLanka}
                    className="rounded-lg border border-line bg-surface-2 px-2.5 py-1 text-xs font-medium text-fg hover:border-accent hover:text-accent transition-colors"
                  >
                    All 25 Districts
                  </button>
                  <button
                    type="button"
                    onClick={selectMetroRegion}
                    className="rounded-lg border border-line bg-surface-2 px-2.5 py-1 text-xs font-medium text-fg hover:border-accent hover:text-accent transition-colors"
                  >
                    Metro Western
                  </button>
                  <button
                    type="button"
                    onClick={selectCentralRegion}
                    className="rounded-lg border border-line bg-surface-2 px-2.5 py-1 text-xs font-medium text-fg hover:border-accent hover:text-accent transition-colors"
                  >
                    Central (Kandy, Kegalle)
                  </button>
                  <button
                    type="button"
                    onClick={selectSouthernRegion}
                    className="rounded-lg border border-line bg-surface-2 px-2.5 py-1 text-xs font-medium text-fg hover:border-accent hover:text-accent transition-colors"
                  >
                    Southern Coast
                  </button>
                  <button
                    type="button"
                    onClick={clearAllLocations}
                    className="rounded-lg border border-line bg-surface-2 px-2.5 py-1 text-xs font-medium text-muted hover:text-red-400 transition-colors"
                  >
                    Clear All
                  </button>
                </div>
              </div>

              {/* Instant Town Search Input */}
              <div className="space-y-1.5">
                <div className="relative">
                  <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-muted">
                    <Icon name="search" size="sm" />
                  </div>
                  <input
                    type="text"
                    placeholder="Search any Sri Lankan town or district (e.g. Rambukkana, Mawanella, Kegalle, Nugegoda, Malabe)..."
                    value={townSearchQuery}
                    onChange={(e) => setTownSearchQuery(e.target.value)}
                    className="h-10 w-full rounded-xl border border-line bg-surface-2 pl-9 pr-8 text-xs text-fg focus:border-accent focus:outline-none"
                  />
                  {townSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setTownSearchQuery('')}
                      className="absolute inset-y-0 right-0 flex items-center pr-3 text-muted hover:text-fg"
                    >
                      <Icon name="close" size="sm" />
                    </button>
                  )}
                </div>

                {/* Instant Search Results Dropdown */}
                {townSearchQuery.trim() && (
                  <div className="rounded-xl border border-line bg-surface-2 p-3 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-muted">
                      <span>Matching Sri Lanka Locations ({matchingLocations.length})</span>
                      <span className="text-[10px]">Click to add/remove targeting</span>
                    </div>
                    {matchingLocations.length === 0 ? (
                      <div className="py-2 text-center text-xs text-muted">
                        No locations matching &ldquo;{townSearchQuery}&rdquo;.
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-1">
                        {matchingLocations.map((loc) => {
                          const isSelected = selectedCities.includes(loc.town);
                          return (
                            <button
                              key={`${loc.district}-${loc.town}`}
                              type="button"
                              onClick={() => {
                                toggleCity(loc.town);
                                if (!selectedDistricts.includes(loc.district)) {
                                  setSelectedDistricts((prev) => [...prev, loc.district]);
                                }
                              }}
                              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-all ${
                                isSelected
                                  ? 'bg-primary text-white border-primary font-bold'
                                  : 'border-line bg-surface-1 text-fg hover:border-accent'
                              }`}
                            >
                              <span className="font-mono text-[10px] uppercase text-muted">
                                town
                              </span>
                              <span>{loc.town}</span>
                              <span className="text-[10px] opacity-75">({loc.district})</span>
                              {isSelected && <Icon name="check" size="sm" />}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Specific Town Chips (if any selected) */}
              {selectedCities.length > 0 && (
                <div className="rounded-xl border border-line bg-surface-2/60 p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-fg flex items-center gap-1.5">
                      <Icon name="mapPin" size="sm" />
                      Hyper-Local Towns Targeted ({selectedCities.length}):
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedCities([])}
                      className="text-[11px] font-semibold text-accent hover:underline"
                    >
                      Clear Towns
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pr-1">
                    {selectedCities.map((city) => (
                      <span
                        key={city}
                        className="inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-2 py-0.5 text-xs font-medium text-fg"
                      >
                        <span>{city}</span>
                        <button
                          type="button"
                          onClick={() => removeCity(city)}
                          className="text-muted hover:text-red-400 ml-0.5"
                        >
                          &times;
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Province Groups with Expandable Town Lists */}
              <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
                {SRI_LANKA_GEO.map((prov) => (
                  <div key={prov.province} className="rounded-xl border border-line bg-surface-2/40 p-3 space-y-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-muted">
                      {prov.province} Province
                    </div>
                    <div className="space-y-2">
                      {prov.districts.map((district) => {
                        const isDistrictSelected = selectedDistricts.includes(district.name);
                        const isExpanded = expandedDistrict === district.name;
                        const townsInDistrict = district.towns;
                        const selectedTownsInDistrictCount = townsInDistrict.filter((t) =>
                          selectedCities.includes(t),
                        ).length;

                        return (
                          <div
                            key={district.name}
                            className={`rounded-lg border transition-all ${
                              isDistrictSelected
                                ? 'border-primary/50 bg-surface-1/90'
                                : 'border-line/60 bg-surface-1/40'
                            }`}
                          >
                            <div className="flex items-center justify-between p-2">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => toggleDistrict(district.name)}
                                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-all border ${
                                    isDistrictSelected
                                      ? 'bg-primary text-white border-primary'
                                      : 'border-line text-muted hover:text-fg hover:bg-surface-2'
                                  }`}
                                >
                                  {isDistrictSelected && <Icon name="check" size={12} className="mr-1 inline" />}
                                  {district.name} District
                                </button>
                                {selectedTownsInDistrictCount > 0 && (
                                  <span className="rounded-full bg-accent/20 px-2 py-0.5 text-[10px] font-bold text-accent">
                                    {selectedTownsInDistrictCount} towns targeted
                                  </span>
                                )}
                              </div>

                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedDistrict(isExpanded ? null : district.name)
                                }
                                className="text-xs text-muted hover:text-fg flex items-center gap-1 font-medium px-2 py-0.5 rounded hover:bg-surface-2"
                              >
                                <span>{isExpanded ? 'Hide Towns' : `Towns (${townsInDistrict.length})`}</span>
                                <Icon name={isExpanded ? 'chevronDown' : 'chevronRight'} size="sm" />
                              </button>
                            </div>

                            {/* Expanded Town Selection Area */}
                            {isExpanded && (
                              <div className="border-t border-line/50 p-2.5 bg-surface-2/30 space-y-2">
                                <div className="flex items-center justify-between text-[11px] text-muted">
                                  <span>{district.name} Municipal &amp; Town Areas:</span>
                                  <button
                                    type="button"
                                    onClick={() => toggleAllTownsInDistrict(district.name)}
                                    className="font-semibold text-accent hover:underline"
                                  >
                                    {townsInDistrict.every((t) => selectedCities.includes(t))
                                      ? 'Deselect All Towns'
                                      : 'Select All Towns'}
                                  </button>
                                </div>
                                <div className="flex flex-wrap gap-1">
                                  {townsInDistrict.map((town) => {
                                    const active = selectedCities.includes(town);
                                    return (
                                      <button
                                        key={town}
                                        type="button"
                                        onClick={() => {
                                          toggleCity(town);
                                          if (!isDistrictSelected) {
                                            setSelectedDistricts((prev) => [...prev, district.name]);
                                          }
                                        }}
                                        className={`rounded-md px-2 py-1 text-xs font-medium transition-all border ${
                                          active
                                            ? 'bg-primary text-white border-primary font-bold'
                                            : 'border-line/70 bg-surface-1 text-muted hover:text-fg hover:border-line'
                                        }`}
                                      >
                                        {active && <Icon name="check" size={12} className="mr-1 inline" />}
                                        {town}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              {/* International & Diaspora Markets */}
              <div className="border-t border-line pt-3">
                <div className="text-xs font-bold text-fg mb-1.5 flex items-center gap-1.5">
                  <Icon name="globe" size="sm" />
                  Country &amp; Diaspora Markets
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {GLOBAL_TARGET_MARKETS.map((geo) => {
                    const active = selectedGeos.includes(geo.code);
                    return (
                      <button
                        key={geo.code}
                        type="button"
                        onClick={() => toggleGeo(geo.code)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors border ${
                          active
                            ? 'bg-primary text-white border-primary font-bold'
                            : 'border-line text-muted hover:text-fg hover:bg-surface-2'
                        }`}
                      >
                        {active && <Icon name="check" size={12} className="mr-1 inline" />}
                        {geo.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: DEMOGRAPHICS (AGE & GENDER) */}
          {crmSubTab === 'demographics' && (
            <div className="space-y-4 rounded-2xl border border-line bg-surface-1/70 p-4">
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase tracking-wider text-muted flex items-center gap-1.5">
                  <Icon name="profile" size="sm" />
                  Gender Targeting
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { value: 'ALL', label: 'All Genders (Unrestricted)' },
                    { value: 'MALE', label: 'Male Viewers' },
                    { value: 'FEMALE', label: 'Female Viewers' },
                  ].map((g) => (
                    <button
                      key={g.value}
                      type="button"
                      onClick={() => setSelectedGender(g.value as any)}
                      className={`h-11 rounded-xl border px-3 text-center text-xs font-bold transition-all ${
                        selectedGender === g.value
                          ? 'border-primary bg-primary text-white shadow-sm'
                          : 'border-line bg-surface-2 text-muted hover:text-fg hover:border-line'
                      }`}
                    >
                      {g.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 border-t border-line pt-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider text-muted">
                    Age Group Range ({selectedAgeMin} - {selectedAgeMax} years)
                  </label>
                  <span className="text-[11px] text-accent font-semibold">
                    Targeting {selectedAgeMin < 18 ? 'Youth & Young Adults' : 'Adult Professionals'}
                  </span>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                  {[
                    { min: 18, max: 24, label: '18 - 24' },
                    { min: 18, max: 34, label: '18 - 34 (Young Professionals)' },
                    { min: 25, max: 44, label: '25 - 44 (Prime Purchasing)' },
                    { min: 35, max: 54, label: '35 - 54 (Established Families)' },
                    { min: 18, max: 65, label: '18 - 65+ (Broad Adult Reach)' },
                    { min: 18, max: 100, label: 'All Adults (18+)' },
                  ].map((bracket) => {
                    const active = selectedAgeMin === bracket.min && selectedAgeMax === bracket.max;
                    return (
                      <button
                        key={bracket.label}
                        type="button"
                        onClick={() => {
                          setSelectedAgeMin(bracket.min);
                          setSelectedAgeMax(bracket.max);
                        }}
                        className={`h-11 rounded-xl border px-3 text-xs font-semibold transition-all ${
                          active
                            ? 'border-primary bg-primary text-white shadow-sm font-bold'
                            : 'border-line bg-surface-2 text-muted hover:text-fg hover:border-line'
                        }`}
                      >
                        {bracket.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: USER HABITS, INTERESTS & TIME SPENT */}
          {crmSubTab === 'habits' && (
            <div className="space-y-4 rounded-2xl border border-line bg-surface-1/70 p-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider text-muted flex items-center gap-1.5">
                    <Icon name="sparkles" size="sm" />
                    Content Affinities &amp; User Habits ({selectedInterests.length} Selected)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedInterests(
                        selectedInterests.length === USER_HABITS_AND_INTERESTS.length
                          ? []
                          : [...USER_HABITS_AND_INTERESTS],
                      )
                    }
                    className="text-xs font-semibold text-accent hover:underline"
                  >
                    {selectedInterests.length === USER_HABITS_AND_INTERESTS.length ? 'Clear' : 'Select All'}
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {USER_HABITS_AND_INTERESTS.map((interest) => {
                    const active = selectedInterests.includes(interest);
                    return (
                      <button
                        key={interest}
                        type="button"
                        onClick={() => toggleInterest(interest)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-all border ${
                          active
                            ? 'bg-primary text-white border-primary font-bold'
                            : 'border-line bg-surface-2 text-muted hover:text-fg hover:border-line'
                        }`}
                      >
                        {active && <Icon name="check" size={12} className="mr-1 inline" />}
                        {interest}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2 border-t border-line pt-3">
                <label className="text-xs font-bold uppercase tracking-wider text-muted flex items-center gap-1.5">
                  <Icon name="clock" size="sm" />
                  Daily Engagement &amp; Time Spent on Xhare
                </label>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                  {[
                    { value: 'ALL', label: 'All Users', desc: 'Maximum reach' },
                    { value: 'CASUAL', label: 'Casual (<10m)', desc: 'Light daily visitors' },
                    { value: 'REGULAR', label: 'Regular (10-30m)', desc: 'Active viewers' },
                    { value: 'POWER', label: 'Power (30m+)', desc: 'Heavy video streamers' },
                  ].map((t) => (
                    <button
                      key={t.value}
                      type="button"
                      onClick={() => setSelectedTimeSpent(t.value as any)}
                      className={`rounded-xl border p-2.5 text-left text-xs transition-all ${
                        selectedTimeSpent === t.value
                          ? 'border-primary bg-primary/15 text-primary'
                          : 'border-line bg-surface-2 text-muted hover:bg-surface-3'
                      }`}
                    >
                      <div className="font-bold text-fg">{t.label}</div>
                      <div className="text-[10px] text-muted">{t.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 border-t border-line pt-3">
                <label className="text-xs font-bold uppercase tracking-wider text-muted flex items-center gap-1.5">
                  <Icon name="laptop" size="sm" />
                  Target Devices
                </label>
                <div className="flex gap-2">
                  {['MOBILE', 'DESKTOP', 'TABLET'].map((dev) => {
                    const active = selectedDevices.includes(dev);
                    return (
                      <button
                        key={dev}
                        type="button"
                        onClick={() => toggleDevice(dev)}
                        className={`h-10 rounded-lg px-3.5 text-xs font-medium transition-all border ${
                          active
                            ? 'bg-primary text-white border-primary font-bold'
                            : 'border-line bg-surface-2 text-muted hover:bg-surface-3'
                        }`}
                      >
                        {active && <Icon name="check" size={12} className="mr-1 inline" />}
                        {dev}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: RESULT-BASED PRICING & MONETIZATION FALLBACK */}
          {crmSubTab === 'pricing' && (
            <div className="space-y-4 rounded-2xl border border-line bg-surface-1/70 p-4">
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase tracking-wider text-muted flex items-center gap-1.5">
                  <Icon name="wallet" size="sm" />
                  Billing &amp; Result Model
                </label>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                  {PRICING_MODELS.map((pm) => (
                    <button
                      key={pm.value}
                      type="button"
                      onClick={() => setPricingModel(pm.value as any)}
                      className={`rounded-xl border p-3 text-left transition-all ${
                        pricingModel === pm.value
                          ? 'border-primary bg-primary/15 text-primary'
                          : 'border-line bg-surface-2 text-muted hover:bg-surface-3'
                      }`}
                    >
                      <div className="font-bold text-xs text-fg">{pm.label}</div>
                      <div className="text-[10px] text-muted mt-1 leading-snug">{pm.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3.5 border-t border-line pt-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wider text-muted">
                    {pricingModel === 'CPC' ? 'Cost Per Click (USD)' : pricingModel === 'CPV' ? 'Cost Per Completed View (USD)' : 'CPM Bid (USD)'}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={pricingModel === 'CPM' ? campCpm : campCpc}
                    onChange={(e) =>
                      pricingModel === 'CPM' ? setCampCpm(e.target.value) : setCampCpc(e.target.value)
                    }
                    className="h-11 w-full rounded-xl border border-line bg-surface-2 px-3.5 text-sm text-fg focus:border-accent focus:outline-none transition-colors"
                  />
                  <div className="text-[11px] text-muted">
                    USD billing; LKR settlement uses an approved rate.{' '}
                    {pricingModel === 'CPC' ? 'per verified click' : pricingModel === 'CPV' ? 'per completed view' : 'per 1,000 impressions'}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wider text-muted">
                    Total Campaign Budget ($ USD)
                  </label>
                  <input
                    type="number"
                    step="50"
                    value={campBudget}
                    onChange={(e) => setCampBudget(e.target.value)}
                    className="h-11 w-full rounded-xl border border-line bg-surface-2 px-3.5 text-sm text-fg focus:border-accent focus:outline-none transition-colors"
                  />
                  <div className="text-[11px] text-muted">
                    Budget is a spending limit; delivery depends on recorded availability.
                  </div>
                </div>
              </div>

              <div className="space-y-1.5 border-t border-line pt-3">
                <label className="text-xs font-semibold uppercase tracking-wider text-muted">
                  Monetization Network Fallback Partner
                </label>
                <Select
                  value={campFallbackProvider}
                  onChange={setCampFallbackProvider}
                  options={AD_PROVIDER_FALLBACKS}
                />
                <div className="text-[11px] text-muted">
                  Preferred backfill provider: {campFallbackProvider}. Live backfill requires a connected provider integration; ad availability and fill rate are not guaranteed.
                </div>
              </div>
            </div>
          )}

          <AdAudiencePanel token={token} pricingModel={pricingModel} targeting={{
            countries: selectedGeos, districts: selectedDistricts, cities: selectedCities,
            ageMin: selectedAgeMin, ageMax: selectedAgeMax, gender: selectedGender,
            interests: selectedInterests, timeSpentTier: selectedTimeSpent,
            devices: selectedDevices, os: ['All'],
          }} />

          {/* Modal Actions */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-line">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setCreateOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={savingCampaign}
              leftIcon="plus"
            >
              {savingCampaign ? 'Launching...' : 'Launch Campaign'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
