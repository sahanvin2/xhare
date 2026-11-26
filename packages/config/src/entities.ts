/**
 * Core domain entity interfaces for Xhare.
 *
 * These are plain, transport-neutral shapes shared by the API, the Next.js
 * clients, and the NestJS backend. Identifiers are strings (cuid/uuid) and
 * timestamps are ISO-8601 UTC strings.
 */

import type {
  CopyrightClaimStatus,
  LiveStreamStatus,
  MessageType,
  NotificationType,
  PayoutStatus,
  PlaylistPrivacy,
  ReportStatus,
  ReportTargetType,
  RoleKey,
  StrikeSeverity,
  VideoKind,
  VideoStatus,
  Visibility,
  WalletEntryType,
} from "./enums";

/** Opaque identifier (cuid/uuid) shared across all aggregates. */
export type ID = string;

/** ISO-8601 UTC timestamp string. */
export type ISOString = string;

/** Common created/updated timestamps present on most persisted entities. */
export interface Timestamps {
  createdAt: ISOString;
  updatedAt: ISOString;
}

/** A registered account, independent of the public profile it owns. */
export interface User extends Timestamps {
  id: ID;
  email: string;
  username: string;
  displayName: string;
  passwordHash: string;
  /** Date of birth, used for age gating (ISO date). */
  dob: ISOString;
  role: RoleKey;
  emailVerified: boolean;
  emailVerifiedAt: ISOString | null;
  avatarUrl: string | null;
  bio: string;
  deletedAt: ISOString | null;
}

/** The public-facing profile projected from a {@link User}. */
export interface Profile {
  userId: ID;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  bannerUrl: string | null;
  bio: string;
  website: string | null;
  verified: boolean;
  isPrivate: boolean;
  followerCount: number;
  followingCount: number;
  likeCount: number;
  videoCount: number;
  createdAt: ISOString;
  updatedAt: ISOString;
}

/** A short or long video, or a live-stream replay. */
export interface Video extends Timestamps {
  id: ID;
  userId: ID;
  kind: VideoKind;
  status: VideoStatus;
  visibility: Visibility;
  caption: string;
  description: string;
  thumbnailUrl: string | null;
  hlsUrl: string | null;
  sourceUrl: string | null;
  durationMs: number;
  width: number;
  height: number;
  allowComments: boolean;
  allowDuet: boolean;
  allowStitch: boolean;
  allowDownload: boolean;
  aiGenerated: boolean;
  brandedContent: boolean;
  ageRestricted: boolean;
  scheduledAt: ISOString | null;
  publishedAt: ISOString | null;
  viewCount: number;
  likeCount: number;
  commentCount: number;
  shareCount: number;
  soundId: ID | null;
  hashtags: string[];
  mentions: string[];
}

/** A comment on a video, optionally threaded under a parent comment. */
export interface Comment extends Timestamps {
  id: ID;
  videoId: ID;
  userId: ID;
  parentId: ID | null;
  body: string;
  likeCount: number;
  replyCount: number;
  pinned: boolean;
  deletedAt: ISOString | null;
}

/** A like on a video or a comment (mutually exclusive targets). */
export interface Like {
  id: ID;
  userId: ID;
  videoId: ID | null;
  commentId: ID | null;
  createdAt: ISOString;
}

/** A bookmark of a video into a user's saved collection. */
export interface Save {
  id: ID;
  userId: ID;
  videoId: ID;
  createdAt: ISOString;
}

/** A user-curated list of videos. */
export interface Playlist extends Timestamps {
  id: ID;
  userId: ID;
  name: string;
  description: string;
  privacy: PlaylistPrivacy;
  coverUrl: string | null;
  itemCount: number;
}

/** A single entry within a {@link Playlist}, keeping videos ordered. */
export interface PlaylistItem {
  id: ID;
  playlistId: ID;
  videoId: ID;
  position: number;
  addedAt: ISOString;
}

/** An in-app notification delivered to a user. */
export interface Notification {
  id: ID;
  userId: ID;
  type: NotificationType;
  /** The user who triggered the notification, when applicable. */
  actorId: ID | null;
  targetType: ReportTargetType | null;
  targetId: ID | null;
  body: string;
  read: boolean;
  createdAt: ISOString;
}

/** A message within a {@link Conversation}. */
export interface Message {
  id: ID;
  conversationId: ID;
  senderId: ID;
  type: MessageType;
  body: string;
  mediaUrl: string | null;
  readBy: ID[];
  createdAt: ISOString;
  deletedAt: ISOString | null;
}

/** A direct-message thread between two or more participants. */
export interface Conversation extends Timestamps {
  id: ID;
  participantIds: ID[];
  lastMessageId: ID | null;
  lastMessageAt: ISOString | null;
}

/** A reusable audio track attached to videos. */
export interface Sound extends Timestamps {
  id: ID;
  title: string;
  artist: string;
  coverUrl: string | null;
  audioUrl: string;
  durationMs: number;
  userId: ID;
  original: boolean;
  useCount: number;
}

/** A hashtag topic aggregated across videos. */
export interface Hashtag {
  id: ID;
  name: string;
  videoCount: number;
  viewCount: number;
  createdAt: ISOString;
}

/** A live broadcast. */
export interface LiveStream extends Timestamps {
  id: ID;
  userId: ID;
  title: string;
  status: LiveStreamStatus;
  streamKey: string | null;
  ingestUrl: string | null;
  playbackUrl: string | null;
  scheduledAt: ISOString | null;
  startedAt: ISOString | null;
  endedAt: ISOString | null;
  peakViewerCount: number;
}

/** A user-submitted moderation report. */
export interface Report extends Timestamps {
  id: ID;
  reporterId: ID;
  targetType: ReportTargetType;
  targetId: ID;
  reasonCategory: string;
  details: string | null;
  status: ReportStatus;
  assignedTo: ID | null;
  resolvedAt: ISOString | null;
}

/** A moderation strike against a user (optionally tied to a video). */
export interface Strike {
  id: ID;
  userId: ID;
  videoId: ID | null;
  severity: StrikeSeverity;
  reason: string;
  issuedById: ID;
  createdAt: ISOString;
  expiresAt: ISOString | null;
}

/** An immutable record of a privileged, security-relevant action. */
export interface AuditLog {
  id: ID;
  actorId: ID;
  action: string;
  entityType: string;
  entityId: ID | null;
  metadata: Record<string, unknown>;
  ip: string | null;
  createdAt: ISOString;
}

/** A DMCA / copyright claim filed against a video. */
export interface CopyrightClaim extends Timestamps {
  id: ID;
  claimantId: ID;
  videoId: ID;
  workIdentification: string;
  infringingUrls: string[];
  status: CopyrightClaimStatus;
  resolvedAt: ISOString | null;
}

/** A user's coin wallet. */
export interface Wallet extends Timestamps {
  id: ID;
  userId: ID;
  balanceCoins: number;
  currency: string;
}

/** A single credit/debit entry in a user's coin ledger. */
export interface CoinLedgerEntry {
  id: ID;
  userId: ID;
  amount: number;
  type: WalletEntryType;
  reason: string;
  referenceId: ID | null;
  balanceAfter: number;
  createdAt: ISOString;
}

/** A payout of earned coins to a creator. */
export interface Payout {
  id: ID;
  userId: ID;
  amount: number;
  currency: string;
  status: PayoutStatus;
  method: string;
  createdAt: ISOString;
  paidAt: ISOString | null;
}

/** A follow relationship between two users. */
export interface Follow {
  id: ID;
  followerId: ID;
  followingId: ID;
  createdAt: ISOString;
}