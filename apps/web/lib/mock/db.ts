import type { CursorPage } from '@xhare/config';
import { relativeTime } from '@xhare/config';
import type { CommentData } from '@xhare/ui';

import {
  DEFAULT_ACCOUNTS,
  categories,
  comments,
  conversations,
  hashtags,
  liveStreams,
  messages,
  notifications,
  playlists,
  sounds,
  stories,
  suggestedAccounts,
  users,
  videos,
} from './data';

import type {
  CategoryView,
  ConversationView,
  ExploreData,
  FeedKind,
  HashtagView,
  LiveStreamView,
  MessageView,
  NotificationView,
  PlaylistView,
  SearchResults,
  SoundView,
  StoryView,
  UserView,
  VideoView,
} from './types';

export const DATA_LAYER: 'mock' | 'api' =
  process.env.NEXT_PUBLIC_DATA_LAYER === 'api' ? 'api' : 'mock';

const PAGE_SIZE = 6;

function paginate<T>(all: readonly T[], cursor?: string | null): CursorPage<T> {
  const start = cursor ? Number.parseInt(cursor, 10) : 0;
  if (!Number.isFinite(start) || start < 0) {
    return { items: [], nextCursor: null, hasMore: false };
  }
  const items = all.slice(start, start + PAGE_SIZE);
  const next = start + items.length;
  return {
    items,
    nextCursor: next < all.length ? String(next) : null,
    hasMore: next < all.length,
  };
}

const userById = new Map<string, UserView>();
for (const user of users) {
  userById.set(user.id, user);
  userById.set(user.username.toLowerCase(), user);
  if (user.id.startsWith('usr_')) {
    userById.set(user.id.substring(4), user);
  }
}
const videoById = new Map(videos.map((video) => [video.id, video]));
const soundById = new Map(sounds.map((sound) => [sound.id, sound]));

const followingIds = new Set(users.filter((u) => u.id !== 'usr_sahan').map((u) => u.id));
const friendIds = new Set(users.filter((u) => u.id !== 'usr_sahan').map((u) => u.id));

/* ---------------------------------------------------------------------------
 * Feeds
 * ------------------------------------------------------------------------- */

export function getForYouFeed(cursor?: string | null): CursorPage<VideoView> {
  return paginate(videos, cursor);
}

export function addUploadedVideo(video: VideoView): void {
  videoById.set(video.id, video);
  videos.unshift(video);
}

export function getFollowingFeed(cursor?: string | null): CursorPage<VideoView> {
  return paginate(
    videos.filter((video) => followingIds.has(video.authorId)),
    cursor,
  );
}

export function getFriendsFeed(cursor?: string | null): CursorPage<VideoView> {
  return paginate(
    videos.filter((video) => friendIds.has(video.authorId)),
    cursor,
  );
}

export function getFeed(kind: FeedKind, cursor?: string | null): CursorPage<VideoView> {
  if (kind === 'following') return getFollowingFeed(cursor);
  if (kind === 'friends') return getFriendsFeed(cursor);
  return getForYouFeed(cursor);
}

/* ---------------------------------------------------------------------------
 * Single-entity lookups
 * ------------------------------------------------------------------------- */

export function getVideo(id: string): VideoView | null {
  return videoById.get(id) ?? null;
}

export function getUser(username: string): UserView | null {
  const normalized = username.toLowerCase().replace(/^@/, '').trim();
  if (!normalized) return null;

  const defaultFound = DEFAULT_ACCOUNTS.find(
    (user) => user.username.toLowerCase() === normalized || user.id.toLowerCase() === normalized,
  );
  if (defaultFound) return defaultFound;

  if (typeof window !== 'undefined') {
    try {
      const activeRaw = localStorage.getItem('xhare-user');
      if (activeRaw) {
        const active: UserView = JSON.parse(activeRaw);
        if (active.username.toLowerCase() === normalized || active.id.toLowerCase() === normalized) {
          return active;
        }
      }
      const accountsRaw = localStorage.getItem('xhare-accounts');
      if (accountsRaw) {
        const accounts: UserView[] = JSON.parse(accountsRaw);
        const match = accounts.find(
          (u) => u.username.toLowerCase() === normalized || u.id.toLowerCase() === normalized,
        );
        if (match) return match;
      }
    } catch {}
  }

  const found = users.find(
    (user) =>
      user.username.toLowerCase() === normalized ||
      user.id.toLowerCase() === normalized ||
      user.id.toLowerCase() === `usr_${normalized}`,
  );
  if (found) return found;

  return {
    id: `usr_${normalized}`,
    username: normalized,
    displayName: normalized.replace(/[._]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
    bio: 'Creator on Xhare',
    avatarUrl: '',
    bannerUrl: '/images/og-image.jpg',
    verified: false,
    followerCount: 0,
    followingCount: 0,
    likeCount: 0,
    videoCount: 0,
    role: 'USER' as UserView['role'],
  };
}

export function getUserById(id: string): UserView | null {
  if (!id) return null;
  const normalized = id.toLowerCase().replace(/^@/, '').trim();

  const defaultFound = DEFAULT_ACCOUNTS.find(
    (user) => user.id.toLowerCase() === normalized || user.username.toLowerCase() === normalized,
  );
  if (defaultFound) return defaultFound;

  if (typeof window !== 'undefined') {
    try {
      const activeRaw = localStorage.getItem('xhare-user');
      if (activeRaw) {
        const active: UserView = JSON.parse(activeRaw);
        if (active.id.toLowerCase() === normalized || active.username.toLowerCase() === normalized) {
          return active;
        }
      }
      const accountsRaw = localStorage.getItem('xhare-accounts');
      if (accountsRaw) {
        const accounts: UserView[] = JSON.parse(accountsRaw);
        const match = accounts.find(
          (u) => u.id.toLowerCase() === normalized || u.username.toLowerCase() === normalized,
        );
        if (match) return match;
      }
    } catch {}
  }

  const found = users.find(
    (user) =>
      user.id.toLowerCase() === normalized ||
      user.id.toLowerCase() === `usr_${normalized}` ||
      user.username.toLowerCase() === normalized,
  );
  if (found) return found;

  return userById.get(id) ?? getUser(id);
}

export function getSound(id: string): SoundView | null {
  return soundById.get(id) ?? null;
}

export function getHashtag(slug: string): HashtagView | null {
  const normalized = slug.toLowerCase().replace(/^#/, '');
  return hashtags.find((tag) => tag.slug === normalized) ?? null;
}

export function getFollowing(): UserView[] {
  return users.filter((user) => followingIds.has(user.id));
}

export function getSuggestedAccounts(): UserView[] {
  return suggestedAccounts;
}

export function getStories(): StoryView[] {
  return stories;
}

/* ---------------------------------------------------------------------------
 * Video collections
 * ------------------------------------------------------------------------- */

export function getVideosByUser(userId: string, cursor?: string | null): CursorPage<VideoView> {
  return paginate(listVideosByUser(userId), cursor);
}

export function getVideosByTag(slug: string, cursor?: string | null): CursorPage<VideoView> {
  const normalized = slug.toLowerCase().replace(/^#/, '');
  return paginate(
    videos.filter((video) => video.hashtags.some((tag) => tag.toLowerCase() === normalized)),
    cursor,
  );
}

export function getVideosBySound(id: string, cursor?: string | null): CursorPage<VideoView> {
  return paginate(videos.filter((video) => video.soundId === id), cursor);
}

export function relatedVideos(video: VideoView): VideoView[] {
  const seen = new Set<string>([video.id]);
  const related: VideoView[] = [];
  for (const candidate of videos) {
    if (seen.has(candidate.id)) continue;
    const sharesSound = video.soundId && candidate.soundId === video.soundId;
    const sharesHashtag = candidate.hashtags.some((tag) => video.hashtags.includes(tag));
    if (sharesSound || sharesHashtag) {
      related.push(candidate);
      seen.add(candidate.id);
    }
    if (related.length >= 8) break;
  }
  return related;
}

/* ---------------------------------------------------------------------------
 * Search + explore
 * ------------------------------------------------------------------------- */

export function search(q: string): SearchResults {
  const query = q.trim().toLowerCase();
  if (!query) {
    return { videos: [], users: [], sounds: [], hashtags: [] };
  }

  const matches = (text: string): boolean => text.toLowerCase().includes(query);

  return {
    videos: videos
      .filter(
        (video) =>
          matches(video.title) ||
          matches(video.caption) ||
          matches(video.description) ||
          video.hashtags.some(matches) ||
          matches(userById.get(video.authorId)?.displayName ?? ''),
      )
      .slice(0, 24),
    users: users.filter((user) => matches(user.username) || matches(user.displayName)).slice(0, 20),
    sounds: sounds.filter((sound) => matches(sound.title) || matches(sound.artist)).slice(0, 16),
    hashtags: hashtags.filter((tag) => matches(tag.name)).slice(0, 16),
  };
}

export function getExploreData(): ExploreData {
  return {
    categories,
    trendingHashtags: hashtags.filter((tag) => tag.isTrending),
    trendingSounds: sounds.slice(0, 6),
  };
}

export function getLiveStreams(): LiveStreamView[] {
  return liveStreams;
}

/* ---------------------------------------------------------------------------
 * Comments
 * ------------------------------------------------------------------------- */

export function getComments(videoId: string): CommentData[] {
  const all = comments.filter((comment) => comment.videoId === videoId);
  const replies = all.filter((comment) => comment.parentId !== null);

  const mapComment = (comment: (typeof all)[number]): CommentData => {
    const author = userById.get(comment.authorId);
    const children = replies
      .filter((reply) => reply.parentId === comment.id)
      .map(mapComment);
    return {
      id: comment.id,
      author: {
        name: author?.displayName ?? 'Unknown',
        avatar: author?.avatarUrl,
        verified: author?.verified,
      },
      text: comment.body,
      timeAgo: relativeTime(comment.createdAt),
      likeCount: comment.likeCount,
      liked: false,
      pinned: comment.isPinned,
      creatorLiked: comment.isCreatorLiked,
      replyCount: comment.replyCount,
      replies: children.length > 0 ? children : undefined,
    };
  };

  return all.filter((comment) => comment.parentId === null).map(mapComment);
}

/* ---------------------------------------------------------------------------
 * Notifications, messages, playlists
 * ------------------------------------------------------------------------- */

export function getNotifications(): NotificationView[] {
  return notifications;
}

export function getConversations(): ConversationView[] {
  return conversations;
}

export function getMessages(conversationId: string): MessageView[] {
  return messages.filter((message) => message.conversationId === conversationId);
}

export function getPlaylists(userId = 'me'): PlaylistView[] {
  const custom = loadCustomPlaylists();
  const merged = [...custom];
  for (const pl of playlists) {
    if (!merged.some((item) => item.id === pl.id)) merged.push(pl);
  }
  const clean = userId.toLowerCase().replace(/^@/, '');
  const withPrefix = clean.startsWith('usr_') ? clean : `usr_${clean}`;
  return merged.filter(
    (playlist) =>
      playlist.userId.toLowerCase() === clean ||
      playlist.userId.toLowerCase() === withPrefix ||
      (userId === 'me' && playlist.userId === 'usr_sahan'),
  );
}

function loadCustomPlaylists(): PlaylistView[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem('xhare-playlists');
    if (raw) return JSON.parse(raw) as PlaylistView[];
  } catch {}
  return [];
}

function saveCustomPlaylists(list: PlaylistView[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem('xhare-playlists', JSON.stringify(list));
  } catch {}
}

export function getPlaylistById(id: string): PlaylistView | null {
  const custom = loadCustomPlaylists().find((p) => p.id === id);
  if (custom) return custom;
  return playlists.find((p) => p.id === id) ?? null;
}

export function addPlaylistCatalogEntry(pl: PlaylistView): void {
  const current = loadCustomPlaylists().filter((item) => item.id !== pl.id);
  current.unshift(pl);
  saveCustomPlaylists(current);
  const idx = playlists.findIndex((p) => p.id === pl.id);
  if (idx >= 0) playlists[idx] = pl;
  else playlists.unshift(pl);
}

export function addVideoToPlaylistLocal(playlistId: string, videoId: string, op: 'add' | 'remove'): void {
  const base = getPlaylistById(playlistId);
  if (!base) return;
  const set = new Set(base.videoIds);
  if (op === 'add') set.add(videoId);
  else set.delete(videoId);
  const nextIds = Array.from(set);
  const updated: PlaylistView = {
    ...base,
    videoIds: nextIds,
    itemCount: nextIds.length,
  };
  addPlaylistCatalogEntry(updated);
}

export function updatePlaylistLocal(playlistId: string, patch: Partial<PlaylistView>): void {
  const base = getPlaylistById(playlistId);
  if (!base) return;
  const updated: PlaylistView = {
    ...base,
    ...patch,
    itemCount: patch.videoIds ? patch.videoIds.length : base.itemCount,
  };
  addPlaylistCatalogEntry(updated);
}

export function removePlaylistLocal(playlistId: string): void {
  const next = loadCustomPlaylists().filter((p) => p.id !== playlistId);
  saveCustomPlaylists(next);
  const idx = playlists.findIndex((p) => p.id === playlistId);
  if (idx >= 0) playlists.splice(idx, 1);
}

export function getCategories(): CategoryView[] {
  return categories;
}

export function listVideosByUser(userId: string): VideoView[] {
  if (!userId) return [];
  const clean = userId.toLowerCase().replace(/^@/, '');
  const idWithPrefix = clean.startsWith('usr_') ? clean : `usr_${clean}`;
  return videos.filter(
    (video) =>
      video.authorId.toLowerCase() === clean ||
      video.authorId.toLowerCase() === idWithPrefix,
  );
}

export function listVideosByTag(slug: string): VideoView[] {
  const normalized = slug.toLowerCase().replace(/^#/, '');
  return videos.filter((video) => video.hashtags.some((tag) => tag.toLowerCase() === normalized));
}

export function listVideosBySound(id: string): VideoView[] {
  return videos.filter((video) => video.soundId === id);
}

export function getPinnedVideos(userId: string): VideoView[] {
  return listVideosByUser(userId).filter((video) => video.isPinned);
}

export function getUserVideoStats(userId: string): { videos: number; likes: number } {
  const owned = listVideosByUser(userId);
  return {
    videos: owned.length,
    likes: owned.reduce((sum, video) => sum + video.likeCount, 0),
  };
}
