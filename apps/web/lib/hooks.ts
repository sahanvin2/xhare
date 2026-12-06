'use client';

import { useCallback } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useToast } from '@xhare/ui';
import { relativeTime } from '@xhare/config';
import type { CommentData } from '@xhare/ui';

import {
  getComments,
  getExploreData,
  getFeed,
  getLiveStreams,
  getPlaylistById,
  getPlaylists,
  getUser,
  getVideo,
  listVideosByUser,
  relatedVideos,
  search,
} from './mock/db';
import type {
  ExploreData,
  FeedKind,
  HashtagView,
  LiveStreamView,
  PlaylistView,
  SearchResults,
  UserView,
  VideoView,
} from './mock/types';
import { getApiBase } from './api-base';
import { useAuth, useEngagement } from './store';

const API_BASE = getApiBase();

const BUNNY_CDN_HOST = process.env.NEXT_PUBLIC_BUNNY_CDN_HOSTNAME || 'vz-06af7a96-1ff.b-cdn.net';

function resolveMediaHref(keyOrUrl: string | null | undefined, apiBase: string, fallback = ''): string {
  if (!keyOrUrl) return fallback;
  if (keyOrUrl.startsWith('http://') || keyOrUrl.startsWith('https://') || keyOrUrl.startsWith('/')) {
    return keyOrUrl;
  }
  return `${apiBase}/media/view?key=${encodeURIComponent(keyOrUrl)}`;
}

export function mapApiVideo(v: any): VideoView {
  const apiBase = getApiBase();
  const assets: Array<{ type: string; key: string; url: string }> = Array.isArray(v.assets) ? v.assets : [];
  const hlsAsset = assets.find((a) => a.type === 'hls');
  const previewAsset = assets.find((a) => a.type === 'preview');
  const rawAsset = assets.find((a) => a.type === 'raw' || a.type === 'mp4');
  const variantAssets = assets
    .filter((a) => typeof a.type === 'string' && a.type.startsWith('hls_'))
    .map((a) => ({
      label: a.type.replace(/^hls_/, ''),
      src: a.url || `https://${BUNNY_CDN_HOST}/${a.key}`,
    }))
    .sort((a, b) => parseInt(b.label, 10) - parseInt(a.label, 10));

  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const bunnyGuid =
    (hlsAsset?.key && uuidRe.test(hlsAsset.key) ? hlsAsset.key : null) ||
    v.hlsKey?.match(/\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\//i)?.[1] ||
    null;

  const hlsMasterUrl =
    (v.hlsKey && (v.hlsKey.startsWith('http://') || v.hlsKey.startsWith('https://')) ? v.hlsKey : null) ||
    hlsAsset?.url ||
    (bunnyGuid ? `https://${BUNNY_CDN_HOST}/${bunnyGuid}/playlist.m3u8` :
      v.hlsKey ? resolveMediaHref(v.hlsKey, apiBase, '') : null);

  const encodingObj = v.encoding
    ? {
        status: Number(v.encoding.status ?? 4),
        encodeProgress: Number(v.encoding.encodeProgress ?? 100),
        isReady: Boolean(v.encoding.isReady),
        isFailed: Boolean(v.encoding.isFailed),
        availableResolutions: Array.isArray(v.encoding.availableResolutions)
          ? v.encoding.availableResolutions
          : variantAssets.map((va) => va.label),
      }
    : {
        status: variantAssets.length > 0 || !hlsAsset ? 4 : 2,
        encodeProgress: variantAssets.length > 0 || !hlsAsset ? 100 : 15,
        isReady: variantAssets.length > 0 || !hlsAsset,
        isFailed: false,
        availableResolutions: variantAssets.map((va) => va.label),
      };

  const resolvedVideoUrl =
    v.id === 'xhare_welcome_dark'
      ? '/Dark.mp4'
      : v.id === 'xhare_studio_light'
        ? '/Light.mp4'
        : hlsMasterUrl
          ? hlsMasterUrl
          : rawAsset?.key
            ? resolveMediaHref(rawAsset.key, apiBase, '')
            : rawAsset?.url || '';

  const resolvedThumbUrl = v.thumbKey
    ? resolveMediaHref(v.thumbKey, apiBase, '/images/og-image.jpg')
    : bunnyGuid
      ? `https://${BUNNY_CDN_HOST}/${bunnyGuid}/thumbnail.jpg`
      : '/images/og-image.jpg';

  const resolvedPreviewUrl =
    previewAsset?.url ||
    (bunnyGuid ? `https://${BUNNY_CDN_HOST}/${bunnyGuid}/preview.webp` : null);

  const qualities: Array<{ label: string; src: string }> = [];
  if (hlsMasterUrl && encodingObj.isReady) {
    qualities.push({ label: 'Auto', src: hlsMasterUrl });
    if (variantAssets.length > 0) {
      qualities.push(...variantAssets);
    }
  }

  const availableResolutions =
    variantAssets.length > 0
      ? variantAssets.map((va) => va.label)
      : encodingObj.availableResolutions;

  const hashtagNames = Array.isArray(v.hashtags)
    ? v.hashtags
        .map((h: any) => h?.hashtag?.name || h?.name)
        .filter((x: unknown): x is string => typeof x === 'string' && x.length > 0)
    : [];

  const soundObj = v.sound
    ? {
        id: v.sound.id,
        title: v.sound.title,
        artist: v.sound.artist ?? null,
        isOriginal: Boolean(v.sound.isOriginal),
        audioUrl: v.sound.audioKey ? resolveMediaHref(v.sound.audioKey, apiBase) : null,
      }
    : null;

  const seoKeywords = Array.isArray(v.seoKeywords)
    ? v.seoKeywords.filter((x: unknown): x is string => typeof x === 'string' && x.length > 0)
    : hashtagNames;

  const authorObj = v.author
    ? {
        id: v.author.id || v.authorId || 'usr_sahan',
        username: v.author.username || 'creator',
        displayName: v.author.displayName || v.author.username || 'Xhare Creator',
        avatarUrl: v.author.avatarKey ? resolveMediaHref(v.author.avatarKey, apiBase) : '',
        verified: Boolean(v.author.isVerified),
        followerCount: Number(v.author._count?.followers ?? v.author.followerCount ?? 0),
      }
    : undefined;

  return {
    id: v.id,
    authorId: v.authorId || v.author?.id || 'usr_sahan',
    author: authorObj,
    kind: v.kind || 'SHORT',
    title: v.seoTitle || v.title || v.caption?.slice(0, 60) || 'Xhare Video',
    caption: v.caption || '',
    description: v.seoDescription || v.caption || '',
    durationMs: Number(v.durationMs) > 0 ? Number(v.durationMs) : 0,
    width: Number(v.width) > 0 ? Number(v.width) : v.kind === 'LONG' ? 1280 : 1080,
    height: Number(v.height) > 0 ? Number(v.height) : v.kind === 'LONG' ? 720 : 1920,
    thumbUrl: resolvedThumbUrl,
    videoUrl: resolvedVideoUrl,
    bunnyGuid,
    previewUrl: resolvedPreviewUrl,
    qualities: qualities.length > 0 ? qualities : undefined,
    availableResolutions,
    status: v.status || 'PUBLISHED',
    visibility: v.visibility || 'PUBLIC',
    scheduledAt: v.scheduledAt ?? null,
    playable: typeof v.playable === 'boolean' ? v.playable : encodingObj.isReady && (v.status ?? 'PUBLISHED') === 'PUBLISHED',
    isOwner: Boolean(v.isOwner),
    category: v.category
      ? { id: v.category.id, name: v.category.name, slug: v.category.slug }
      : v.resolvedCategoryName
        ? { id: v.resolvedCategorySlug || 'general', name: v.resolvedCategoryName, slug: v.resolvedCategorySlug || 'general' }
        : null,
    encoding: encodingObj,
    viewCount: Number(v.stats?.viewCount ?? 0),
    likeCount: Number(v.stats?.likeCount ?? 0),
    commentCount: Number(v.stats?.commentCount ?? 0),
    shareCount: Number(v.stats?.shareCount ?? 0),
    saveCount: Number(v.stats?.saveCount ?? 0),
    hashtags: hashtagNames,
    allowDownload: v.allowSave !== false,
    seoTitle: v.seoTitle ?? null,
    seoDescription: v.seoDescription ?? null,
    seoKeywords,
    soundId: v.soundId ?? soundObj?.id ?? null,
    sound: soundObj,
    publishedAt: v.publishedAt || v.createdAt || new Date().toISOString(),
    isPinned: Boolean(v.isPinned),
  };
}

function mapApiPlaylist(pl: any): PlaylistView {
  const apiBase = getApiBase();
  const videoIds = Array.isArray(pl.items)
    ? pl.items.map((it: any) => it.videoId || it.video?.id).filter(Boolean)
    : [];
  return {
    id: pl.id,
    userId: pl.ownerId || pl.userId || 'usr_sahan',
    name: pl.name,
    description: pl.description || '',
    coverUrl: pl.coverKey ? `${apiBase}/media/view?key=${encodeURIComponent(pl.coverKey)}` : '/images/og-image.jpg',
    itemCount: typeof pl.videoCount === 'number' ? pl.videoCount : videoIds.length,
    videoIds,
  };
}

/* ---------------------------------------------------------------------------
 * Live API + Seed Fallback Query Hooks
 * ------------------------------------------------------------------------- */

type FeedPageParam = { cursor: string; requestId?: string | null } | null;

export function useFeed(kind: FeedKind) {
  const accessToken = useAuth((s) => s.accessToken);
  const isLoggedIn = useAuth((s) => s.isLoggedIn);

  return useInfiniteQuery({
    queryKey: ['feed', kind, isLoggedIn, Boolean(accessToken)],
    queryFn: async ({ pageParam }) => {
      const param = pageParam as FeedPageParam;
      if ((kind === 'following' || kind === 'friends') && !isLoggedIn && !accessToken) {
        return { items: [], nextCursor: null as string | null, requestId: null as string | null, hasMore: false };
      }
      try {
        const token = accessToken ?? (isLoggedIn ? await useAuth.getState().ensureAccessToken() : null);
        if ((kind === 'following' || kind === 'friends') && !token) {
          return { items: [], nextCursor: null as string | null, requestId: null as string | null, hasMore: false };
        }

        const headers = token ? { Authorization: `Bearer ${token}` } : undefined;
        const cursorQs = param?.cursor ? `&cursor=${encodeURIComponent(param.cursor)}` : '';
        const reqQs = param?.requestId ? `&requestId=${encodeURIComponent(param.requestId)}` : '';

        if (kind === 'for-you') {
          const unifiedRes = await fetch(`${API_BASE}/feed/for-you?format=video&limit=24${cursorQs}${reqQs}`, {
            credentials: 'include',
            cache: 'no-store',
            headers,
          });
          if (unifiedRes.ok) {
            const raw = await unifiedRes.json();
            const payload = raw.data || raw;
            if (Array.isArray(payload?.items)) {
              const apiItems = payload.items
                .map((it: any) => (it?.video ? mapApiVideo(it.video) : it?.id && it?.hlsKey ? mapApiVideo(it) : null))
                .filter((v: VideoView | null): v is VideoView => Boolean(v && v.videoUrl));
              if (apiItems.length > 0 || param?.cursor) {
                return {
                  items: apiItems,
                  nextCursor: typeof payload.nextCursor === 'string' ? payload.nextCursor : null,
                  requestId: typeof payload.requestId === 'string' ? payload.requestId : (param?.requestId ?? null),
                  hasMore: Boolean(payload.hasMore && payload.nextCursor),
                };
              }
            }
          }
        }

        const endpoint = kind === 'following' ? 'following' : kind === 'friends' ? 'friends' : 'foryou';
        const res = await fetch(`${API_BASE}/feed/${endpoint}?limit=24${cursorQs}`, {
          credentials: 'include',
          headers,
        });
        if (res.ok) {
          const raw = await res.json();
          const payload = raw.data || raw;
          if (Array.isArray(payload?.items)) {
            const apiItems = payload.items.map(mapApiVideo);
            if (kind === 'following' || kind === 'friends' || apiItems.length > 0) {
              return {
                items: apiItems,
                nextCursor: typeof payload.nextCursor === 'string' ? payload.nextCursor : null,
                requestId: null as string | null,
                hasMore: Boolean(payload.hasMore && payload.nextCursor),
              };
            }
          }
        }
      } catch {}

      if (kind === 'following' || kind === 'friends') {
        return { items: [], nextCursor: null as string | null, requestId: null as string | null, hasMore: false };
      }
      const fallback = await getFeed(kind, param?.cursor ?? null);
      return { ...fallback, requestId: null as string | null };
    },
    initialPageParam: null as FeedPageParam,
    getNextPageParam: (lastPage): FeedPageParam | undefined =>
      lastPage.nextCursor ? { cursor: lastPage.nextCursor, requestId: lastPage.requestId } : undefined,
  });
}

export function useVideo(id: string) {
  const accessToken = useAuth((s) => s.accessToken);
  return useQuery({
    queryKey: ['video', id, Boolean(accessToken)],
    queryFn: async (): Promise<VideoView | null> => {
      try {
        const res = await fetch(`${API_BASE}/videos/${encodeURIComponent(id)}`, {
          credentials: 'include',
          headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
        });
        if (res.ok) {
          const raw = await res.json();
          const data = raw.data || raw;
          if (data?.id) return mapApiVideo(data);
        }
      } catch {}
      return getVideo(id);
    },
    refetchInterval: (query) => {
      const v = query.state.data;
      if (v && (v.status === 'PROCESSING' || (v.encoding && !v.encoding.isReady))) {
        return 5000;
      }
      return false;
    },
    enabled: Boolean(id),
  });
}

function mapApiCommentNode(c: any): CommentData {
  return {
    id: c.id,
    author: {
      name: c.author?.displayName || c.author?.username || 'User',
      username: c.author?.username || undefined,
      avatar: c.author?.avatarKey || undefined,
      verified: Boolean(c.author?.isVerified),
    },
    text: c.body,
    timeAgo: relativeTime(c.createdAt || new Date().toISOString()),
    likeCount: Number(c.likeCount ?? 0),
    liked: Boolean(c.liked),
    pinned: Boolean(c.isPinned),
    creatorLiked: Boolean(c.isCreatorLiked),
    mentionTo: c.mentionTo || undefined,
    replyCount: Number(c._count?.replies ?? c.replyCount ?? (Array.isArray(c.replies) ? c.replies.length : 0)),
    replies: Array.isArray(c.replies) ? c.replies.map(mapApiCommentNode) : [],
  };
}

export function useComments(videoId: string | null) {
  return useQuery({
    queryKey: ['comments', videoId],
    queryFn: async (): Promise<CommentData[]> => {
      if (!videoId) return [];
      try {
        const res = await fetch(`${API_BASE}/comments?videoId=${encodeURIComponent(videoId)}`, {
          credentials: 'include',
        });
        if (res.ok) {
          const raw = await res.json();
          const items = (raw.data?.items || raw.items || []) as any[];
          if (Array.isArray(items) && items.length > 0) {
            return items.map(mapApiCommentNode);
          }
        }
      } catch {}
      return getComments(videoId);
    },
    enabled: Boolean(videoId),
  });
}

export interface SearchCommunityItem {
  id: string;
  slug: string;
  name: string;
  tagline?: string;
  category?: string;
  avatarUrl?: string;
  memberCount: number;
}

export interface SearchPostItem {
  id: string;
  title: string;
  subtitle?: string;
  category?: string;
  kind?: string;
  coverUrl?: string | null;
  authorUsername: string;
  authorName: string;
  authorAvatar?: string;
}

export interface FullSearchResults extends SearchResults {
  communities: SearchCommunityItem[];
  posts: SearchPostItem[];
}

export function useSearch(q: string) {
  return useQuery({
    queryKey: ['search', q],
    queryFn: async (): Promise<FullSearchResults> => {
      const local = search(q);
      try {
        const res = await fetch(`${API_BASE}/search?q=${encodeURIComponent(q)}`, {
          credentials: 'include',
        });
        if (res.ok) {
          const raw = await res.json();
          const data = raw.data || raw;
          const apiUsers: UserView[] = Array.isArray(data?.users)
            ? data.users.map((u: any) => ({
                id: u.id,
                username: u.username,
                displayName: u.displayName || u.username,
                bio: '',
                avatarUrl: u.avatarUrl || u.avatarKey || '',
                bannerUrl: '/images/og-image.jpg',
                verified: Boolean(u.verified ?? u.isVerified),
                followerCount: 0,
                followingCount: 0,
                likeCount: 0,
                videoCount: 0,
              }))
            : [];
          const apiVideos = Array.isArray(data?.videos) ? data.videos.map(mapApiVideo) : [];
          const apiHashtags: HashtagView[] = Array.isArray(data?.hashtags)
            ? data.hashtags.map((h: any) => ({
                id: h.id,
                name: h.name,
                slug: h.slug,
                videoCount: Number(h.postCount ?? h.viewCount ?? 0),
                viewCount: Number(h.viewCount ?? 0),
                isTrending: true,
              }))
            : [];
          const seenVideos = new Set(apiVideos.map((v: VideoView) => v.id));
          const seenUsers = new Set(apiUsers.map((u) => u.username.toLowerCase()));
          const useMockFallback = process.env.NEXT_PUBLIC_DATA_LAYER !== 'api';
          return {
            users: useMockFallback
              ? [...apiUsers, ...local.users.filter((u) => !seenUsers.has(u.username.toLowerCase()))]
              : apiUsers,
            videos: useMockFallback
              ? [...apiVideos, ...local.videos.filter((v) => !seenVideos.has(v.id))]
              : apiVideos,
            hashtags: useMockFallback && apiHashtags.length === 0 ? local.hashtags : apiHashtags,
            sounds: Array.isArray(data?.sounds) && data.sounds.length > 0 ? data.sounds : (useMockFallback ? local.sounds : []),
            communities: Array.isArray(data?.communities) ? data.communities : [],
            posts: Array.isArray(data?.posts) ? data.posts : [],
          };
        }
      } catch {}
      return { ...local, communities: [], posts: [] };
    },
    enabled: q.trim().length > 0,
  });
}

export function isLandscapeOrLongVideo(v: VideoView | null | undefined): boolean {
  if (!v) return false;
  if (v.kind === 'LONG') return true;
  if (typeof v.width === 'number' && typeof v.height === 'number' && v.width > v.height) return true;
  if ((v.durationMs || 0) >= 60_000) return true;
  return false;
}

export function useUser(username: string) {
  const accessToken = useAuth((s) => s.accessToken);
  return useQuery({
    queryKey: ['user', username, Boolean(accessToken)],
    queryFn: async (): Promise<UserView | null> => {
      const clean = username.toLowerCase().replace(/^@/, '').trim();
      try {
        const res = await fetch(`${API_BASE}/users/${encodeURIComponent(clean)}`, {
          credentials: 'include',
          headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
        });
        if (res.ok) {
          const raw = await res.json();
          const u = raw.data || raw;
          if (u?.id) {
            const localFallback = getUser(u.username);
            return {
              id: u.id,
              username: u.username,
              displayName: u.displayName || localFallback?.displayName || u.username,
              bio: u.bio ?? localFallback?.bio ?? 'Creator on Xhare',
              avatarUrl: u.avatarKey || localFallback?.avatarUrl || '',
              bannerUrl: u.bannerKey || localFallback?.bannerUrl || '/images/og-image.jpg',
              verified: Boolean(u.isVerified),
              followerCount: Number(u.followerCount ?? 0),
              followingCount: Number(u.followingCount ?? 0),
              likeCount: Number(u.likeCount ?? 0),
              videoCount: Number(u.videoCount ?? 0),
              role: u.role || localFallback?.role || (u.isVerified ? 'VERIFIED_CREATOR' : 'USER'),
              createdAt: u.createdAt || undefined,
              location: u.location || 'Sri Lanka',
              websiteUrl: u.websiteUrl || null,
              occupation: u.occupation || null,
            };
          }
        }
      } catch {}
      return getUser(username);
    },
    enabled: Boolean(username),
  });
}

export function useExplore() {
  return useQuery({
    queryKey: ['explore'],
    queryFn: (): ExploreData => getExploreData(),
  });
}

export function useLiveStreams() {
  return useQuery({
    queryKey: ['live'],
    queryFn: (): LiveStreamView[] => getLiveStreams(),
  });
}

export function useUserVideos(userId: string) {
  const accessToken = useAuth((s) => s.accessToken);
  return useQuery({
    queryKey: ['videos', 'user', userId, Boolean(accessToken)],
    queryFn: async (): Promise<VideoView[]> => {
      const localList = listVideosByUser(userId);
      try {
        const res = await fetch(`${API_BASE}/videos/user/${encodeURIComponent(userId)}?limit=100`, {
          credentials: 'include',
          headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
        });
        if (res.ok) {
          const raw = await res.json();
          const items = raw.data?.items || raw.items || [];
          if (Array.isArray(items) && items.length > 0) {
            const mapped = items.map(mapApiVideo);
            const seen = new Set(mapped.map((i: VideoView) => i.id));
            return [...mapped, ...localList.filter((v) => !seen.has(v.id))];
          }
        }
      } catch {}
      return localList;
    },
    enabled: Boolean(userId),
  });
}

export function useInfiniteUserVideos(userId: string, opts?: { kind?: 'LONG' | 'SHORT'; pageSize?: number; enabled?: boolean }) {
  const accessToken = useAuth((s) => s.accessToken);
  const kind = opts?.kind;
  const pageSize = opts?.pageSize ?? 40;
  return useInfiniteQuery({
    queryKey: ['videos', 'user', 'infinite', userId, kind ?? 'ALL', Boolean(accessToken)],
    queryFn: async ({ pageParam }) => {
      const qs = new URLSearchParams({ limit: String(pageSize) });
      if (kind) qs.set('kind', kind);
      if (pageParam) qs.set('cursor', pageParam);
      try {
        const res = await fetch(`${API_BASE}/videos/user/${encodeURIComponent(userId)}?${qs.toString()}`, {
          credentials: 'include',
          cache: 'no-store',
          headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
        });
        if (res.ok) {
          const raw = await res.json();
          const payload = raw.data || raw;
          const items = Array.isArray(payload?.items) ? payload.items.map(mapApiVideo) : [];
          return {
            items: items as VideoView[],
            nextCursor: typeof payload?.nextCursor === 'string' ? payload.nextCursor : null,
            hasMore: Boolean(payload?.hasMore && payload?.nextCursor),
            total: typeof payload?.total === 'number' ? payload.total : undefined,
            longCount: typeof payload?.longCount === 'number' ? payload.longCount : undefined,
          };
        }
      } catch {}
      if (!pageParam && !kind) {
        const local = listVideosByUser(userId);
        return { items: local, nextCursor: null, hasMore: false, total: local.length, longCount: undefined };
      }
      return { items: [] as VideoView[], nextCursor: null, hasMore: false, total: undefined, longCount: undefined };
    },
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: Boolean(userId) && (opts?.enabled ?? true),
  });
}

export function useUserPlaylists(userId: string) {
  const accessToken = useAuth((s) => s.accessToken);
  return useQuery({
    queryKey: ['playlists', 'user', userId, Boolean(accessToken)],
    queryFn: async (): Promise<PlaylistView[]> => {
      const local = getPlaylists(userId);
      try {
        const res = await fetch(`${API_BASE}/playlists/user/${encodeURIComponent(userId)}`, {
          credentials: 'include',
          headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
        });
        if (res.ok) {
          const raw = await res.json();
          const items = raw.data || raw;
          if (Array.isArray(items) && items.length > 0) {
            const mapped = items.map(mapApiPlaylist);
            const seen = new Set(mapped.map((p) => p.id));
            return [...mapped, ...local.filter((p) => !seen.has(p.id))];
          }
        }
      } catch {}
      return local;
    },
    enabled: Boolean(userId),
  });
}

export function usePlaylist(id: string) {
  const accessToken = useAuth((s) => s.accessToken);
  return useQuery({
    queryKey: ['playlist', id, Boolean(accessToken)],
    queryFn: async (): Promise<{ playlist: PlaylistView; videos: VideoView[] } | null> => {
      try {
        const res = await fetch(`${API_BASE}/playlists/${encodeURIComponent(id)}`, {
          credentials: 'include',
          headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
        });
        if (res.ok) {
          const raw = await res.json();
          const pl = raw.data || raw;
          if (pl?.id) {
            const videos = Array.isArray(pl.items)
              ? pl.items.map((it: any) => (it.video ? mapApiVideo(it.video) : null)).filter(Boolean) as VideoView[]
              : [];
            return { playlist: mapApiPlaylist(pl), videos };
          }
        }
      } catch {}
      const local = getPlaylistById(id);
      if (!local) return null;
      const localVideos = local.videoIds.map((vid) => getVideo(vid)).filter((v): v is VideoView => v !== null);
      return { playlist: local, videos: localVideos };
    },
    enabled: Boolean(id),
  });
}

export function useRelated(video: VideoView | null) {
  return useQuery({
    queryKey: ['related', video?.id],
    queryFn: async (): Promise<VideoView[]> => {
      try {
        const res = await fetch(`${API_BASE}/feed/foryou?limit=20`, { credentials: 'include' });
        if (res.ok) {
          const raw = await res.json();
          const items = (raw.data?.items || raw.items || []) as any[];
          if (Array.isArray(items) && items.length > 0) {
            return items
              .map(mapApiVideo)
              .filter((v) => v.id !== video?.id && v.playable !== false);
          }
        }
      } catch {}
      return relatedVideos(video as VideoView);
    },
    enabled: Boolean(video),
  });
}

/* ---------------------------------------------------------------------------
 * Optimistic engagement hooks
 * ------------------------------------------------------------------------- */

export function useLike(video: VideoView | null) {
  const liked = useEngagement((state) => (video ? state.likedVideos[video.id] ?? false : false));
  const toggleLike = useEngagement((state) => state.toggleLike);
  const accessToken = useAuth((s) => s.accessToken);

  const toggle = useCallback(() => {
    if (!video) return;
    toggleLike(video.id);
    if (accessToken) {
      fetch(`${API_BASE}/videos/${encodeURIComponent(video.id)}/like`, {
        method: 'POST',
        credentials: 'include',
        headers: { Authorization: `Bearer ${accessToken}` },
      }).catch(() => {});
    }
  }, [video, toggleLike, accessToken]);

  return { liked, toggle };
}

export function useSave(video: VideoView | null) {
  const saved = useEngagement((state) => (video ? state.savedVideos[video.id] ?? false : false));
  const toggleSave = useEngagement((state) => state.toggleSave);
  const accessToken = useAuth((s) => s.accessToken);

  const toggle = useCallback(() => {
    if (!video) return;
    toggleSave(video.id);
    if (accessToken) {
      fetch(`${API_BASE}/videos/${encodeURIComponent(video.id)}/save`, {
        method: 'POST',
        credentials: 'include',
        headers: { Authorization: `Bearer ${accessToken}` },
      }).catch(() => {});
    }
  }, [video, toggleSave, accessToken]);

  return { saved, toggle };
}

export function useFollow(userId: string | null) {
  const following = useEngagement((state) => (userId ? state.following[userId] ?? false : false));
  const toggleFollow = useEngagement((state) => state.toggleFollow);
  const accessToken = useAuth((s) => s.accessToken);
  const isLoggedIn = useAuth((s) => s.isLoggedIn);
  const toast = useToast();

  const toggle = useCallback(async () => {
    if (!userId) return;
    if (process.env.NEXT_PUBLIC_DATA_LAYER === 'api' && !isLoggedIn) {
      toast.info('Please log in to follow creators.');
      return;
    }
    const next = !following;
    toggleFollow(userId);
    const token = accessToken ?? (isLoggedIn ? await useAuth.getState().ensureAccessToken() : null);
    if (token) {
      try {
        const res = await fetch(`${API_BASE}/follows/${encodeURIComponent(userId)}`, {
          method: next ? 'POST' : 'DELETE',
          credentials: 'include',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) {
          throw new Error('Follow request failed');
        }
        toast.success(next ? 'Following' : 'Unfollowed');
        return;
      } catch {
        toggleFollow(userId);
        toast.error('Could not update follow status.');
        return;
      }
    }
    if (process.env.NEXT_PUBLIC_DATA_LAYER === 'api') {
      toggleFollow(userId);
      toast.info('Please log in to follow creators.');
      return;
    }
    toast.success(next ? 'Following' : 'Unfollowed');
  }, [userId, following, toggleFollow, accessToken, isLoggedIn, toast]);

  return { following, toggle };
}

export interface SharedSubtitleItem {
  id: string;
  videoId: string;
  lang: string;
  label: string;
  uploaderName: string;
  originalFilename: string;
  url: string;
  createdAt: string;
}

/**
 * Loads community-shared subtitles stored on Xhare for any video and provides
 * an upload helper that persists new .srt / .vtt tracks for all viewers.
 */
export function useSharedSubtitles(videoId: string | null | undefined) {
  const accessToken = useAuth((s) => s.accessToken);
  const toast = useToast();

  const query = useQuery({
    queryKey: ['subtitles', videoId],
    queryFn: async (): Promise<SharedSubtitleItem[]> => {
      if (!videoId) return [];
      try {
        const res = await fetch(`${API_BASE}/videos/${encodeURIComponent(videoId)}/subtitles`, {
          credentials: 'include',
        });
        if (res.ok) {
          const raw = await res.json();
          const list = (raw?.data ?? raw) as SharedSubtitleItem[];
          if (Array.isArray(list)) {
            return list.map((item) => ({
              ...item,
              url: item.url.startsWith('http')
                ? item.url
                : `${API_BASE.replace(/\/api\/v1$/, '')}${item.url}`,
            }));
          }
        }
      } catch {}
      return [];
    },
    enabled: Boolean(videoId),
  });

  const uploadSubtitle = useCallback(
    async (payload: { lang: string; label: string; filename: string; content: string }) => {
      if (!videoId) return null;
      try {
        const res = await fetch(`${API_BASE}/videos/${encodeURIComponent(videoId)}/subtitles`, {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
          },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          toast.error('Could not save subtitle right now.');
          return null;
        }
        const raw = await res.json();
        const saved = (raw?.data ?? raw) as SharedSubtitleItem;
        const normalized: SharedSubtitleItem = {
          ...saved,
          url: saved.url.startsWith('http')
            ? saved.url
            : `${API_BASE.replace(/\/api\/v1$/, '')}${saved.url}`,
        };
        toast.success(`${payload.label} subtitle saved & shared with all viewers!`);
        void query.refetch();
        return normalized;
      } catch {
        toast.error('Network error saving subtitle.');
        return null;
      }
    },
    [videoId, accessToken, toast, query],
  );

  return {
    subtitles: query.data ?? [],
    uploadSubtitle,
  };
}
