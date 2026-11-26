import type {
  LiveStreamStatus,
  MessageType,
  NotificationType,
  ReportTargetType,
  RoleKey,
  VideoKind,
} from '@xhare/config';
import type { IconName } from '@xhare/ui';

/**
 * Transport-neutral view models used by the mock data layer. These mirror the
 * shapes the UI actually renders (a projection of the richer domain entities in
 * `@xhare/config`), so the frontend can render standalone without the API.
 */
export interface UserView {
  id: string;
  username: string;
  displayName: string;
  email?: string;
  bio: string;
  avatarUrl: string;
  bannerUrl: string;
  verified: boolean;
  followerCount: number;
  followingCount: number;
  likeCount: number;
  videoCount: number;
  role: RoleKey;
  createdAt?: string;
  location?: string | null;
  websiteUrl?: string | null;
  occupation?: string | null;
  birthday?: string | null;
  gender?: string | null;
  pronoun?: string | null;
}

export interface VideoView {
  id: string;
  authorId: string;
  kind: VideoKind;
  title: string;
  caption: string;
  description: string;
  durationMs: number;
  width?: number;
  height?: number;
  thumbUrl: string;
  videoUrl: string;
  viewCount: number;
  likeCount: number;
  commentCount: number;
  shareCount: number;
  saveCount: number;
  hashtags: string[];
  soundId: string | null;
  allowDownload?: boolean;
  seoTitle?: string | null;
  seoDescription?: string | null;
  seoKeywords?: string[];
  sound?: {
    id: string;
    title: string;
    artist?: string | null;
    audioUrl?: string | null;
    isOriginal?: boolean;
  } | null;
  bunnyGuid?: string | null;
  previewUrl?: string | null;
  qualities?: Array<{ label: string; src: string; height?: number }>;
  availableResolutions?: string[];
  status?: 'DRAFT' | 'PROCESSING' | 'SCHEDULED' | 'PUBLISHED' | 'REMOVED' | string;
  visibility?: string;
  scheduledAt?: string | null;
  playable?: boolean;
  isOwner?: boolean;
  category?: { id: string; name: string; slug: string } | null;
  encoding?: {
    status: number;
    encodeProgress: number;
    isReady: boolean;
    isFailed?: boolean;
    availableResolutions: string[];
  };
  author?: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl?: string;
    verified?: boolean;
    followerCount?: number;
  };
  publishedAt: string;
  isPinned: boolean;
}

export interface SoundView {
  id: string;
  title: string;
  artist: string;
  coverUrl: string;
  audioUrl: string;
  durationMs: number;
  original: boolean;
  useCount: number;
}

export interface HashtagView {
  id: string;
  name: string;
  slug: string;
  videoCount: number;
  viewCount: number;
  isTrending: boolean;
}

export interface CommentView {
  id: string;
  videoId: string;
  authorId: string;
  body: string;
  likeCount: number;
  replyCount: number;
  createdAt: string;
  parentId: string | null;
  isPinned: boolean;
  isCreatorLiked: boolean;
}

export interface NotificationView {
  id: string;
  type: NotificationType;
  actorId: string | null;
  body: string;
  read: boolean;
  createdAt: string;
  title?: string;
  videoUrl?: string;
  isVideoMessage?: boolean;
  actionUrl?: string;
}

export interface ConversationView {
  id: string;
  participantIds: string[];
  lastMessageAt: string;
  unreadCount: number;
}

export interface MessageView {
  id: string;
  conversationId: string;
  senderId: string;
  type: MessageType;
  body: string;
  createdAt: string;
}

export interface PlaylistView {
  id: string;
  userId: string;
  name: string;
  description: string;
  coverUrl: string;
  itemCount: number;
  videoIds: string[];
}

export interface CategoryView {
  id: string;
  name: string;
  icon: IconName;
  videoCount: number;
  thumbnailUrl: string;
}

export interface LiveStreamView {
  id: string;
  userId: string;
  title: string;
  status: LiveStreamStatus;
  scheduledAt: string;
  viewerCount: number;
}

export interface StoryView {
  id: string;
  userId: string;
  imageUrl: string;
  seen: boolean;
}

export type FeedKind = 'for-you' | 'following' | 'friends';

export interface SearchResults {
  videos: VideoView[];
  users: UserView[];
  sounds: SoundView[];
  hashtags: HashtagView[];
}

export interface ExploreData {
  categories: CategoryView[];
  trendingHashtags: HashtagView[];
  trendingSounds: SoundView[];
}

export interface ReportTarget {
  type: ReportTargetType;
  id: string;
  label: string;
}