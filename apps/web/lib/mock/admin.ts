import {
  CopyrightClaimStatus,
  LiveStreamStatus,
  PayoutStatus,
  ReportStatus,
  ReportTargetType,
  StrikeSeverity,
  WalletEntryType,
} from '@xhare/config';

import type { RoleKey } from '@xhare/config';
import type { IconName } from '@xhare/ui';

export type ReportPriority = 'high' | 'medium' | 'low';

export interface ModerationReport {
  id: string;
  targetType: ReportTargetType;
  targetId: string;
  targetLabel: string;
  reasonCategory: string;
  details: string;
  status: ReportStatus;
  priority: ReportPriority;
  reporterLabel: string;
  createdAt: string;
  assignedTo: string | null;
}

export const moderationReports: ModerationReport[] = [];

export interface AppealItem {
  id: string;
  reportId: string;
  userId: string;
  username: string;
  actionTaken: string;
  submittedAt: string;
  status: ReportStatus;
  statement: string;
}

export const appeals: AppealItem[] = [];

export interface DmcaClaim {
  id: string;
  videoId: string;
  claimant: string;
  work: string;
  status: CopyrightClaimStatus;
  filedAt: string;
  resolvedAt: string | null;
}

export const dmcaClaims: DmcaClaim[] = [];

export interface CoinLedgerEntryView {
  id: string;
  amount: number;
  type: WalletEntryType | 'PURCHASE' | 'PLATFORM_FEE' | 'PAYOUT' | 'AD_REVENUE' | 'PAYOUT_REFUND';
  reason: string;
  balanceAfter: number;
  createdAt: string;
}

export const coinLedger: CoinLedgerEntryView[] = [];

export interface GiftItem {
  id: string;
  name: string;
  icon: IconName;
  color: string;
  coins: number;
}

export const gifts: GiftItem[] = [
  { id: 'gift_rose', name: 'Rose', icon: 'giftRose', color: 'text-rose-400', coins: 1 },
  { id: 'gift_coffee', name: 'Coffee', icon: 'giftCoffee', color: 'text-amber-400', coins: 5 },
  { id: 'gift_cupcake', name: 'Cupcake', icon: 'giftCupcake', color: 'text-pink-400', coins: 10 },
  { id: 'gift_star', name: 'Star', icon: 'giftStar', color: 'text-yellow-400', coins: 50 },
  { id: 'gift_rocket', name: 'Rocket', icon: 'giftRocket', color: 'text-sky-400', coins: 100 },
  { id: 'gift_crown', name: 'Crown', icon: 'giftCrown', color: 'text-amber-300', coins: 500 },
  { id: 'gift_diamond', name: 'Diamond', icon: 'giftDiamond', color: 'text-cyan-400', coins: 1000 },
  { id: 'gift_planet', name: 'Galaxy', icon: 'giftPlanet', color: 'text-purple-400', coins: 5000 },
];

export interface CoinPack {
  id: string;
  coins: number;
  priceUsd: string;
  bonus: number;
}

export const coinPacks: CoinPack[] = [
  { id: 'p1', coins: 100, priceUsd: '0.99', bonus: 0 },
  { id: 'p2', coins: 500, priceUsd: '4.99', bonus: 20 },
  { id: 'p3', coins: 1000, priceUsd: '9.99', bonus: 100 },
  { id: 'p4', coins: 2000, priceUsd: '19.99', bonus: 400 },
  { id: 'p5', coins: 5000, priceUsd: '49.99', bonus: 1500 },
  { id: 'p6', coins: 10000, priceUsd: '99.99', bonus: 4500 },
];

export interface PayoutView {
  id: string;
  amount: number;
  currency: string;
  status: PayoutStatus;
  method: string;
  createdAt: string;
  paidAt: string | null;
}

export const payouts: PayoutView[] = [];

export interface ActiveSession {
  id: string;
  device: string;
  location: string;
  ip: string;
  current: boolean;
  lastActive: string;
}

export const activeSessions: ActiveSession[] = [
  {
    id: 's1',
    device: 'Web Browser — Administrator',
    location: 'Xhare Primary Session',
    ip: '127.0.0.1',
    current: true,
    lastActive: new Date().toISOString(),
  },
];

export interface StrikeRecord {
  id: string;
  userId: string;
  username: string;
  severity: StrikeSeverity;
  reason: string;
  issuedBy: string;
  createdAt: string;
  expiresAt: string | null;
}

export const strikeRecords: StrikeRecord[] = [];

export interface AuditRecord {
  id: string;
  actor: string;
  action: string;
  entityType: string;
  entityId: string | null;
  createdAt: string;
  ip: string | null;
}

export const auditTrail: AuditRecord[] = [
  {
    id: 'au1',
    actor: 'sahan',
    action: 'PLATFORM_RESET_CLEAN',
    entityType: 'system',
    entityId: 'xhare_v1',
    createdAt: new Date().toISOString(),
    ip: '127.0.0.1',
  },
];

export interface FeatureFlag {
  id: string;
  key: string;
  description: string;
  enabled: boolean;
  rolloutPercent: number;
}

export const featureFlags: FeatureFlag[] = [
  { id: 'f1', key: 'live_gifting', description: 'Enable coin gifts in live rooms', enabled: true, rolloutPercent: 100 },
  { id: 'f2', key: 'duet_stitch', description: 'Enable Duet and Stitch creation', enabled: true, rolloutPercent: 100 },
  { id: 'f3', key: 'monetization_p2', description: 'Creator payout dashboard', enabled: true, rolloutPercent: 100 },
  { id: 'f4', key: 'google_oauth', description: 'Google Sign-In authentication', enabled: true, rolloutPercent: 100 },
  { id: 'f5', key: 'web_push_notifications', description: 'Browser & Zoho Mail notifications', enabled: true, rolloutPercent: 100 },
];

export interface HealthMetric {
  id: string;
  name: string;
  status: 'operational' | 'degraded' | 'down';
  latencyMs: number;
  uptimePct: number;
}

export const healthMetrics: HealthMetric[] = [
  {
    id: 'h1',
    name: 'Bunny Stream CDN (Library: 817612 · vz-06af7a96-1ff.b-cdn.net)',
    status: 'operational',
    latencyMs: 9,
    uptimePct: 100,
  },
  {
    id: 'h2',
    name: 'Xhare API Gateway (NestJS Port 3001)',
    status: 'operational',
    latencyMs: 12,
    uptimePct: 100,
  },
  {
    id: 'h3',
    name: 'Xhare Web Client (Next.js Port 3000)',
    status: 'operational',
    latencyMs: 10,
    uptimePct: 100,
  },
  {
    id: 'h4',
    name: 'PostgreSQL Database (Database: xhare)',
    status: 'operational',
    latencyMs: 6,
    uptimePct: 100,
  },
  {
    id: 'h5',
    name: 'Redis Queue & Notifications Worker',
    status: 'operational',
    latencyMs: 3,
    uptimePct: 100,
  },
];

export interface Announcement {
  id: string;
  title: string;
  body: string;
  audience: string;
  status: 'draft' | 'scheduled' | 'live';
  createdAt: string;
}

export const announcements: Announcement[] = [
  {
    id: 'an1',
    title: 'Welcome to Xhare',
    body: 'Xhare (xhare.cc) is active with creator soundtracks, playlists, LIVE streaming, and instant global delivery.',
    audience: 'All users',
    status: 'live',
    createdAt: new Date().toISOString(),
  },
];

export interface GeoRegion {
  id: string;
  region: string;
  availability: 'full' | 'restricted' | 'blocked';
  notes: string;
}

export const geoRegions: GeoRegion[] = [
  { id: 'geo1', region: 'Global', availability: 'full', notes: 'Full availability across xhare.cc' },
  { id: 'geo2', region: 'Asia-Pacific', availability: 'full', notes: 'Low-latency regional edge delivery' },
  { id: 'geo3', region: 'Europe', availability: 'full', notes: 'GDPR compliant region' },
  { id: 'geo4', region: 'North America', availability: 'full', notes: 'US-East Backblaze B2 primary origin' },
];

export interface LiveMonitor {
  id: string;
  userId: string;
  username: string;
  title: string;
  status: LiveStreamStatus;
  viewerCount: number;
  flaggedMessages: number;
}

export const liveMonitor: LiveMonitor[] = [];

export interface AdminUserRow {
  id: string;
  username: string;
  displayName: string;
  email: string;
  phone: string;
  role: RoleKey;
  verified: boolean;
  strikes: number;
  videoCount: number;
  createdAt: string;
}

export const ALL_ROLES: RoleKey[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'COMMUNITY_MODERATOR',
  'SENIOR_MODERATOR',
  'COPYRIGHT_AGENT',
  'SUPPORT_AGENT',
  'LIVE_MODERATOR',
  'VERIFIED_CREATOR',
  'CREATOR',
  'BUSINESS',
  'TEEN',
  'USER',
];

export const adminUsers: AdminUserRow[] = [
  {
    id: 'usr_sahan',
    username: 'sahan',
    displayName: 'Sahan Nawarathne',
    email: 'snawarathne60@gmail.com',
    phone: '-',
    role: 'SUPER_ADMIN',
    verified: true,
    strikes: 0,
    videoCount: 1,
    createdAt: '2026-11-21T00:00:00Z',
  },
  {
    id: 'usr_vindula',
    username: 'vindula',
    displayName: 'Vindula',
    email: 'vindula@xhare.cc',
    phone: '-',
    role: 'VERIFIED_CREATOR',
    verified: true,
    strikes: 0,
    videoCount: 1,
    createdAt: '2026-11-21T00:00:00Z',
  },
  {
    id: 'usr_vinura',
    username: 'vinura',
    displayName: 'Vinura',
    email: 'vinura@xhare.cc',
    phone: '-',
    role: 'CREATOR',
    verified: true,
    strikes: 0,
    videoCount: 0,
    createdAt: '2026-11-21T00:00:00Z',
  },
  {
    id: 'usr_janith',
    username: 'janith',
    displayName: 'Janith',
    email: 'janith@xhare.cc',
    phone: '-',
    role: 'CREATOR',
    verified: false,
    strikes: 0,
    videoCount: 0,
    createdAt: '2026-11-21T00:00:00Z',
  },
  {
    id: 'usr_kasun',
    username: 'kasun',
    displayName: 'Kasun',
    email: 'kasun@xhare.cc',
    phone: '-',
    role: 'USER',
    verified: false,
    strikes: 0,
    videoCount: 0,
    createdAt: '2026-11-21T00:00:00Z',
  },
];
