export interface PostAttachmentItem {
  id: string;
  label: string;
  url: string;
  provider: string;
  fileSize?: string;
  fileType?: string;
  downloads: number;
}

export interface XharePostItem {
  id: string;
  contentKey?: string;
  authorId: string;
  author: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl?: string;
    verified?: boolean;
  };
  communityId?: string | null;
  communityName?: string | null;
  communitySlug?: string | null;
  communityPrivacy?: string | null;
  authorCommunityRole?: string | null;
  kind: 'ARTICLE' | 'POST' | 'VIDEO_POST' | 'RESOURCE' | 'COLLAB' | string;
  title: string;
  subtitle: string;
  body: string;
  category: string;
  topicSlugs?: string[];
  language?: string;
  tags: string[];
  coverUrl?: string | null;
  videoId?: string | null;
  videoUrl?: string | null;
  videoTitle?: string | null;
  videoPosterUrl?: string | null;
  mediaPosition?: 'TOP' | 'BOTTOM' | string;
  attachments?: PostAttachmentItem[];
  requiresAuth?: boolean;
  isLongForm?: boolean;
  teaser?: string | null;
  readTimeMin: number;
  viewCount: number;
  readCount: number;
  likeCount: number;
  commentCount: number;
  shareCount: number;
  saveCount: number;
  liked?: boolean;
  saved?: boolean;
  isArchived?: boolean;
  archivedAt?: string | null;
  commentsDisabled?: boolean;
  isFollowingAuthor?: boolean;
  canManage?: boolean;
  videoAvailability?: { available: boolean; reason?: string };
  createdAt: string;
}

export interface DiscoveryTopicItem {
  id: string;
  slug: string;
  name: string;
  enName?: string;
  parentId?: string | null;
  level?: number;
  iconKey?: string;
  description?: string;
  labels?: Record<string, string>;
  contentCount?: number;
  isUserInterest?: boolean;
  children?: DiscoveryTopicItem[];
}

export interface UnifiedLiveStreamItem {
  id: string;
  userId: string;
  title: string;
  description?: string | null;
  status: 'LIVE' | 'SCHEDULED' | 'ENDED' | string;
  viewerCount: number;
  scheduledFor?: string | null;
  startedAt?: string | null;
  thumbUrl?: string | null;
  category?: { id: string; name: string; slug: string } | null;
  author: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl?: string;
    verified?: boolean;
  };
}

export interface UnifiedFeedItem {
  contentKey: string;
  itemType: 'VIDEO' | 'ARTICLE' | 'COMMUNITY_POST' | 'LIVE';
  primaryTopic?: string | null;
  topics?: string[];
  reasonText?: string;
  liked?: boolean;
  saved?: boolean;
  video?: any;
  post?: XharePostItem;
  liveStream?: UnifiedLiveStreamItem;
}

export interface PickerVideoItem {
  id: string;
  title: string;
  caption: string;
  kind: string;
  durationMs: number;
  width: number;
  height: number;
  thumbUrl?: string | null;
  videoUrl?: string | null;
  views: number;
  author: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl?: string;
    verified?: boolean;
  };
}

export function detectProviderLabel(url: string): string {
  const lower = (url || '').toLowerCase();
  if (lower.includes('drive.google.com') || lower.includes('docs.google.com')) return 'GDRIVE';
  if (lower.includes('mega.nz') || lower.includes('mega.co.nz')) return 'MEGA';
  if (lower.includes('dropbox.com')) return 'DROPBOX';
  if (lower.includes('mediafire.com')) return 'MEDIAFIRE';
  if (lower.includes('1drv.ms') || lower.includes('onedrive.live.com') || lower.includes('sharepoint.com'))
    return 'ONEDRIVE';
  if (lower.includes('github.com') || lower.includes('githubusercontent.com')) return 'GITHUB';
  if (lower.includes('t.me') || lower.includes('telegram')) return 'TELEGRAM';
  return 'DIRECT';
}
