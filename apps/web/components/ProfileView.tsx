'use client';

import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { Avatar, BottomSheet, Button, FollowButton, FormField, Icon, Modal, Tabs, controlClass, useToast } from '@xhare/ui';
import { RoleKey } from '@xhare/config';

import { PageShell } from '@/components/PageShell';
import { EditVideoModal } from '@/components/EditVideoModal';
import { AddToPlaylistModal, CreatePlaylistModal } from '@/components/PlaylistModal';
import { PostCommentsDrawer } from '@/components/discovery/PostCommentsDrawer';
import { stripFormattingForExcerpt } from '@/components/discovery/RichArticleContent';
import { VideoGridCard } from '@/components/VideoGridCard';
import { getApiBase } from '@/lib/api-base';
import { useFollow, useInfiniteUserVideos, useUser, useUserPlaylists } from '@/lib/hooks';
import { removePlaylistLocal } from '@/lib/mock/db';
import type { VideoView } from '@/lib/mock/types';
import type { XharePostItem } from '@/lib/post-types';
import { useAuth, useEngagement, useTheme, useUI } from '@/lib/store';
import { cn, formatCount, timeAgo } from '@/lib/utils';

function VideoGrid({
  videos,
  authorName,
  isSelf,
  pinnedMap,
  onTogglePin,
  onAddToPlaylist,
  onEditVideo,
  emptyTitle = 'No videos published yet',
  emptyDescription,
}: {
  videos: VideoView[];
  authorName: string;
  isSelf?: boolean;
  pinnedMap?: Record<string, boolean>;
  onTogglePin?: (videoId: string, currentPinned: boolean) => void;
  onAddToPlaylist?: (video: VideoView) => void;
  onEditVideo?: (video: VideoView) => void;
  emptyTitle?: string;
  emptyDescription?: string;
}) {
  if (videos.length === 0) {
    return (
      <div className="py-16 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-surface-2 text-muted mb-3">
          <Icon name="upload" size="md" />
        </div>
        <p className="font-semibold text-fg text-base">{emptyTitle}</p>
        <p className="mt-1 text-sm text-muted">
          {emptyDescription ?? `Videos posted by @${authorName} will show up here.`}
        </p>
      </div>
    );
  }
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      {videos.map((video) => {
        const isPinned = pinnedMap?.[video.id] ?? video.isPinned;
        return (
          <div key={video.id} className="group relative">
            <VideoGridCard video={video} authorName={authorName} />
            {isPinned && (
              <span className="pointer-events-none absolute left-2 top-2 z-10 inline-flex items-center gap-1 rounded-full bg-primary/90 px-2 py-0.5 text-[10px] font-bold text-white shadow">
                <Icon name="pin" size={11} />
                Pinned
              </span>
            )}
            {isSelf && (
              <>
                {onEditVideo && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onEditVideo(video);
                    }}
                    title="Edit video details, tags, thumbnail or delete"
                    className={cn_badge_edit()}
                  >
                    <Icon name="edit" size={11} />
                    Edit
                  </button>
                )}
                <div className="pointer-events-auto absolute left-2 top-10 z-10 flex flex-wrap items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                  {onTogglePin && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onTogglePin(video.id, isPinned);
                      }}
                      title={isPinned ? 'Unpin video' : 'Pin video to Pinned tab'}
                      className="inline-flex items-center gap-1 rounded-full bg-black/80 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-primary"
                    >
                      <Icon name="pin" size={12} />
                      {isPinned ? 'Unpin' : 'Pin'}
                    </button>
                  )}
                  {onAddToPlaylist && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onAddToPlaylist(video);
                      }}
                      title="Add video to playlist"
                      className="inline-flex items-center gap-1 rounded-full bg-black/80 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-primary"
                    >
                      <Icon name="plus" size={12} />
                      Playlist
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

function cn_badge_edit() {
  return 'absolute left-2 top-2 z-10 inline-flex items-center gap-1 rounded-full border border-white/20 bg-black/75 px-2.5 py-1 text-[11px] font-bold text-white shadow backdrop-blur-sm transition-colors hover:bg-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent';
}

interface ProfileViewProps {
  username: string;
}

const PRESET_AVATARS = [
  '/icon.png',
  '/images/logo-dark.png',
  '/images/logo.png',
];

const PRESET_BANNERS = [
  { label: 'Xhare Brand', url: '/images/og-image.jpg' },
  {
    label: 'Crimson Pulse',
    url: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="%23111116"/><stop offset="55%" stop-color="%23fe2c55"/><stop offset="100%" stop-color="%2325f4ee"/></linearGradient></defs><rect width="1200" height="400" fill="url(%23g)"/></svg>',
  },
  {
    label: 'Midnight Slate',
    url: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="400"><defs><linearGradient id="g2" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="%2309090b"/><stop offset="50%" stop-color="%231e1b4b"/><stop offset="100%" stop-color="%230f172a"/></linearGradient></defs><rect width="1200" height="400" fill="url(%23g2)"/></svg>',
  },
];

/**
 * High-performance profile page with rich banner, stats, tabs, and direct
 * interactive Edit Profile modal with instant live updates.
 */
export function ProfileView({ username }: ProfileViewProps) {
  const router = useRouter();
  const toast = useToast();
  const me = useAuth((state) => state.me);
  const accessToken = useAuth((state) => state.accessToken);
  const ensureAccessToken = useAuth((state) => state.ensureAccessToken);
  const updateProfile = useAuth((state) => state.updateProfile);
  const rawPinnedMap = useEngagement((state) => state.pinnedVideos);
  const togglePin = useEngagement((state) => state.togglePin);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bannerInputRef = useRef<HTMLInputElement>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const { data: user } = useUser(username);
  const isMe =
    mounted &&
    Boolean(me) &&
    (me?.id === user?.id || me?.username.toLowerCase() === username.toLowerCase().replace(/^@/, ''));
  const activeUser = isMe && me ? me : user;
  const pinnedMap = mounted ? rawPinnedMap : undefined;

  const [tab, setTab] = useState('videos');
  const {
    data: videosPages,
    hasNextPage: hasMoreVideos,
    isFetchingNextPage: fetchingMoreVideos,
    fetchNextPage: fetchMoreVideos,
  } = useInfiniteUserVideos(activeUser?.id ?? '', { pageSize: 40 });
  const {
    data: longVideosPages,
    hasNextPage: hasMoreLongVideos,
    isFetchingNextPage: fetchingMoreLongVideos,
    fetchNextPage: fetchMoreLongVideos,
  } = useInfiniteUserVideos(activeUser?.id ?? '', {
    kind: 'LONG',
    pageSize: 40,
    enabled: Boolean(activeUser?.id) && tab === 'long',
  });
  const videosLoadMoreRef = useRef<HTMLDivElement>(null);
  const longLoadMoreRef = useRef<HTMLDivElement>(null);
  const { data: playlists = [], refetch: refetchPlaylists } = useUserPlaylists(activeUser?.id ?? '');
  const { following, toggle: toggleFollow } = useFollow(activeUser?.id ?? null);
  const openShareSheet = useUI((s) => s.openShareSheet);
  const hasUnreadNotifications = useUI((s) => s.hasUnreadNotifications);
  const [userPosts, setUserPosts] = useState<XharePostItem[]>([]);
  const [readingPostId, setReadingPostId] = useState<string | null>(null);
  const [readerCommentsInitial, setReaderCommentsInitial] = useState(false);

  // Playlist & Video Edit modals
  const [createPlOpen, setCreatePlOpen] = useState(false);
  const [playlistTargetVideo, setPlaylistTargetVideo] = useState<VideoView | null>(null);
  const [editingVideo, setEditingVideo] = useState<VideoView | null>(null);

  // Edit Profile Modal states
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editAvatar, setEditAvatar] = useState('');
  const [editBanner, setEditBanner] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const logout = useAuth((state) => state.logout);
  const theme = useTheme((state) => state.theme);
  const toggleTheme = useTheme((state) => state.toggle);

  const STAFF_ROLES = new Set<string>([
    RoleKey.SUPER_ADMIN,
    RoleKey.ADMIN,
    RoleKey.COMMUNITY_MODERATOR,
    RoleKey.SENIOR_MODERATOR,
    RoleKey.COPYRIGHT_AGENT,
    RoleKey.SUPPORT_AGENT,
    RoleKey.LIVE_MODERATOR,
  ]);
  const isAdmin = Boolean(me?.role && STAFF_ROLES.has(me.role)) || me?.username === 'sahan';

  useEffect(() => {
    if (activeUser) {
      setEditName(activeUser.displayName || '');
      setEditBio(activeUser.bio || '');
      setEditAvatar(activeUser.avatarUrl || '');
      setEditBanner(activeUser.bannerUrl || '/images/og-image.jpg');
    }
  }, [activeUser]);

  useEffect(() => {
    if (!activeUser?.username) return;
    const qs = new URLSearchParams({ authorId: activeUser.username });
    if (me?.id) qs.set('userId', me.id);
    fetch(`${getApiBase()}/posts?${qs.toString()}`, { credentials: 'include', cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((raw) => {
        const list = raw?.data?.items || raw?.items || [];
        if (Array.isArray(list)) setUserPosts(list as XharePostItem[]);
      })
      .catch(() => {});
  }, [activeUser?.username, me?.id]);

  const activeReadingPost = userPosts.find((p) => p.id === readingPostId) || null;

  const handleOpenProfilePost = async (post: XharePostItem, openComments = false) => {
    if (openComments) {
      setReaderCommentsInitial(true);
      setReadingPostId(post.id);
      return;
    }
    router.push(`/posts/${encodeURIComponent(post.id)}?from=profile`);
  };

  const handleLikeProfilePost = async (post: XharePostItem) => {
    const nextLiked = !post.liked;
    setUserPosts((prev) =>
      prev.map((p) =>
        p.id === post.id
          ? { ...p, liked: nextLiked, likeCount: Math.max(0, p.likeCount + (nextLiked ? 1 : -1)) }
          : p,
      ),
    );
    await fetch(`${getApiBase()}/posts/${encodeURIComponent(post.id)}/like`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: me?.id ?? 'usr_sahan' }),
    }).catch(() => {});
  };

  const handleSaveProfilePost = async (post: XharePostItem) => {
    const nextSaved = !post.saved;
    setUserPosts((prev) =>
      prev.map((p) =>
        p.id === post.id
          ? { ...p, saved: nextSaved, saveCount: Math.max(0, p.saveCount + (nextSaved ? 1 : -1)) }
          : p,
      ),
    );
    toast.success(nextSaved ? 'Saved post' : 'Removed from saved');
    await fetch(`${getApiBase()}/posts/${encodeURIComponent(post.id)}/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: me?.id ?? 'usr_sahan' }),
    }).catch(() => {});
  };

  const handleShareProfilePost = (post: XharePostItem) => {
    const url =
      typeof window !== 'undefined'
        ? `${window.location.origin}/posts?post=${encodeURIComponent(post.id)}`
        : `/posts?post=${encodeURIComponent(post.id)}`;
    openShareSheet({
      kind: 'post',
      id: post.id,
      url,
      title: `${post.title} — by @${post.author.username} on Xhare`,
    });
    setUserPosts((prev) =>
      prev.map((p) => (p.id === post.id ? { ...p, shareCount: p.shareCount + 1 } : p)),
    );
    void fetch(`${getApiBase()}/posts/${encodeURIComponent(post.id)}/share`, {
      method: 'POST',
    }).catch(() => {});
  };

  useEffect(() => {
    if (tab !== 'videos') return;
    const el = videosLoadMoreRef.current;
    if (!el || !hasMoreVideos || fetchingMoreVideos) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasMoreVideos && !fetchingMoreVideos) {
          void fetchMoreVideos();
        }
      },
      { rootMargin: '420px' },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [tab, hasMoreVideos, fetchingMoreVideos, fetchMoreVideos]);

  useEffect(() => {
    if (tab !== 'long') return;
    const el = longLoadMoreRef.current;
    if (!el || !hasMoreLongVideos || fetchingMoreLongVideos) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasMoreLongVideos && !fetchingMoreLongVideos) {
          void fetchMoreLongVideos();
        }
      },
      { rootMargin: '420px' },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [tab, hasMoreLongVideos, fetchingMoreLongVideos, fetchMoreLongVideos]);

  if (!activeUser) return null;

  const allUserVideos: VideoView[] = (() => {
    const seen = new Set<string>();
    const out: VideoView[] = [];
    for (const pg of videosPages?.pages ?? []) {
      for (const v of pg.items) {
        if (seen.has(v.id)) continue;
        seen.add(v.id);
        out.push(v);
      }
    }
    return out;
  })();
  const totalUserVideosCount = Math.max(
    videosPages?.pages?.[0]?.total ?? 0,
    Number(activeUser.videoCount) || 0,
    allUserVideos.length,
  );
  const fetchedLongVideos: VideoView[] = (() => {
    const seen = new Set<string>();
    const out: VideoView[] = [];
    for (const pg of longVideosPages?.pages ?? []) {
      for (const v of pg.items) {
        if (seen.has(v.id)) continue;
        seen.add(v.id);
        out.push(v);
      }
    }
    return out;
  })();
  const totalChannelViews = allUserVideos.reduce((sum, v) => sum + (Number(v.viewCount) || 0), 0);
  const totalVideoLikes = Math.max(
    Number(activeUser.likeCount) || 0,
    allUserVideos.reduce((sum, v) => sum + (Number(v.likeCount) || 0), 0),
  );
  const totalVideoComments = allUserVideos.reduce((sum, v) => sum + (Number(v.commentCount) || 0), 0);
  const totalVideoSharesSaves = allUserVideos.reduce(
    (sum, v) => sum + (Number(v.shareCount) || 0) + (Number(v.saveCount) || 0),
    0,
  );
  const totalRuntimeMs = allUserVideos.reduce((sum, v) => sum + (Number(v.durationMs) || 0), 0);
  const longVideos =
    fetchedLongVideos.length > 0 || (longVideosPages?.pages?.length ?? 0) > 0
      ? fetchedLongVideos
      : allUserVideos.filter((video) => video.kind === 'LONG' || (video.durationMs || 0) >= 60_000);
  const totalLongVideosCount = Math.max(
    videosPages?.pages?.[0]?.longCount ?? 0,
    longVideos.length,
  );
  const shortVideos = allUserVideos.filter((video) => !longVideos.some((lv) => lv.id === video.id));
  const pinned = allUserVideos.filter((video) => pinnedMap?.[video.id] ?? video.isPinned);

  const channelHashtags = Array.from(
    new Set(allUserVideos.flatMap((v) => v.hashtags || []).filter(Boolean)),
  ).slice(0, 12);

  const channelCategories = Array.from(
    new Set(
      [
        ...allUserVideos.map((v) => v.category?.name).filter(Boolean),
        ...userPosts.map((p) => p.category).filter(Boolean),
      ] as string[],
    ),
  );

  const rawJoinDate =
    user?.createdAt ||
    activeUser.createdAt ||
    allUserVideos[allUserVideos.length - 1]?.publishedAt ||
    '2026-11-21T00:00:00.000Z';
  const formattedJoinDate = (() => {
    const d = new Date(rawJoinDate);
    if (Number.isNaN(d.getTime())) return 'November 2026';
    return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  })();

  const formattedTier = (() => {
    const r = String(user?.role || activeUser.role || 'CREATOR').toUpperCase();
    if (r === 'SUPER_ADMIN') return 'Founder & Super Admin';
    if (r === 'ADMIN') return 'Platform Administrator';
    if (r === 'VERIFIED_CREATOR' || activeUser.verified) return 'Verified Creator';
    return 'Xhare Creator';
  })();

  const formattedTotalRuntime = (() => {
    const totalSec = Math.floor(totalRuntimeMs / 1000);
    if (totalSec <= 0) return '0m';
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    if (h > 0) return `${h}h ${m}m`;
    if (m > 0) return `${m}m ${s}s`;
    return `${s}s`;
  })();

  const handleTogglePin = (videoId: string, currentPinned: boolean) => {
    togglePin(videoId, currentPinned);
    toast.success(currentPinned ? 'Video unpinned' : 'Video pinned to Pinned tab');
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!editName.trim()) {
      toast.error('Display name cannot be empty');
      return;
    }
    const finalAvatar = editAvatar || activeUser.avatarUrl;
    const finalBanner = editBanner || activeUser.bannerUrl;
    // Persist to real /users/me endpoint first so errors never show false-positive success
    try {
      const token = accessToken || (await ensureAccessToken());
      if (!token) {
        toast.error('Please sign in again to save profile changes.');
        return;
      }
      const res = await fetch(`${getApiBase()}/users/me`, {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          displayName: editName.trim(),
          bio: editBio.trim(),
          avatarKey: finalAvatar,
          bannerKey: finalBanner,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err?.error?.detail || err?.message || 'Could not update profile');
        return;
      }
      updateProfile({
        displayName: editName.trim(),
        bio: editBio.trim(),
        avatarUrl: finalAvatar,
        bannerUrl: finalBanner,
      });
      setEditOpen(false);
      toast.success('Profile updated successfully!');
    } catch {
      toast.error('Network error while saving profile changes');
    }
  };

  const handleAvatarFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Avatar file must be 5 MB or smaller');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setEditAvatar(reader.result as string);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleBannerFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      toast.error('Banner file must be 8 MB or smaller');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setEditBanner(reader.result as string);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <PageShell className="pb-16 md:!pt-[84px]">
      {/* Unified Creative Hero Card — Banner cleanly frames the top, Avatar bridges into solid Surface-1 */}
      <div className="relative mb-6 overflow-hidden rounded-3xl border border-line bg-surface-1 shadow-xl">
        {/* Background Atmospheric Banner Artwork Layer */}
        <div className="relative h-28 w-full overflow-hidden sm:h-52">
          <img
            src={activeUser.bannerUrl || '/images/og-image.jpg'}
            alt="Profile banner"
            className="h-full w-full object-cover object-center transition-transform duration-500"
          />
          {/* Subtle accent glow & smooth bottom melt into --surface-1 with zero cutoff seam */}
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(37,244,238,0.16),transparent_48%),radial-gradient(circle_at_bottom_left,rgba(254,44,85,0.18),transparent_52%)]" />
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 h-16 sm:h-24"
            style={{ background: 'linear-gradient(to bottom, transparent 0%, var(--surface-1) 100%)' }}
          />
          {isMe && (
            <>
              <button
                type="button"
                onClick={() => setEditOpen(true)}
                aria-label="Change profile banner"
                title="Change profile banner"
                className="absolute left-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/65 px-3 py-1 text-xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-primary"
              >
                <Icon name="camera" size="sm" />
                <span className="hidden sm:inline">Change banner</span>
              </button>

              {/* Instagram-style top-right profile utilities on Mobile ONLY (Desktop already has TopBar floating pill) */}
              <div className="absolute right-3 top-3 z-10 flex items-center gap-2 sm:hidden">
                <button
                  type="button"
                  onClick={() => router.push('/inbox')}
                  className="relative flex h-8 w-8 items-center justify-center rounded-full border border-white/25 bg-black/65 text-white backdrop-blur-md transition-transform hover:scale-105 active:scale-95 shadow-lg sm:h-9 sm:w-9"
                  title="Notifications & Mails"
                  aria-label="Notifications"
                >
                  <Icon name="inbox" size="sm" />
                  {mounted && hasUnreadNotifications && (
                    <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-primary ring-2 ring-black" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(true)}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-white/25 bg-black/65 text-white backdrop-blur-md transition-transform hover:scale-105 active:scale-95 shadow-lg sm:h-9 sm:w-9"
                  title="Profile Menu & Account Tools"
                  aria-label="Profile Menu"
                >
                  <Icon name="settings" size="sm" />
                </button>
              </div>
            </>
          )}
        </div>

        {/* Creator Identity Bar anchored cleanly below banner melt on solid surface-1 */}
        <div className="relative z-10 bg-surface-1 px-4 pb-5 pt-2 sm:px-7 sm:pb-6 sm:pt-3">
          <div className="flex flex-col gap-3.5 sm:flex-row sm:items-end sm:justify-between sm:gap-6">
            <div className="flex min-w-0 items-center gap-3.5 sm:items-end sm:gap-5">
              <div className="relative -mt-8 shrink-0 rounded-full bg-gradient-to-tr from-primary via-purple-500 to-accent p-1 shadow-2xl sm:-mt-20">
                <div className="rounded-full bg-surface-1 p-0.5">
                  <Avatar
                    src={activeUser.avatarUrl}
                    name={activeUser.displayName}
                    verified={activeUser.verified}
                    size="xl"
                    className="h-16 w-16 sm:h-28 sm:w-28"
                  />
                </div>
              </div>

              <div className="min-w-0 flex-1 sm:hidden">
                <div className="flex items-center gap-1.5">
                  <p className="truncate text-lg font-extrabold tracking-tight text-fg">
                    {activeUser.displayName}
                  </p>
                  {activeUser.verified && (
                    <span
                      className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-primary text-white shadow"
                      title="Verified Creator"
                    >
                      <Icon name="check" size={10} />
                    </span>
                  )}
                </div>
                <span className="truncate text-xs font-semibold text-accent">
                  @{activeUser.username}
                </span>
              </div>

              <div className="hidden min-w-0 flex-1 pb-1 sm:block">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-extrabold tracking-tight text-fg sm:text-3xl">
                    {activeUser.displayName}
                  </h1>
                  {activeUser.verified && (
                    <span
                      className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-white shadow"
                      title="Verified Creator"
                    >
                      <Icon name="check" size="sm" />
                    </span>
                  )}
                  <span className="rounded-full border border-line bg-surface-2/80 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-accent">
                    @{activeUser.username}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap gap-2 sm:pb-1">
              {isMe ? (
                <>
                  <Button
                    variant="primary"
                    leftIcon="edit"
                    className="rounded-full shadow-lg shadow-primary/20"
                    onClick={() => setEditOpen(true)}
                  >
                    Edit profile
                  </Button>
                  <Button
                    variant="secondary"
                    leftIcon="share"
                    className="rounded-full"
                    onClick={() =>
                      useUI.getState().openShareSheet({
                        kind: 'profile',
                        id: activeUser.id,
                        url:
                          typeof window !== 'undefined'
                            ? `${window.location.origin}/@${activeUser.username}`
                            : `/@${activeUser.username}`,
                        title: `${activeUser.displayName} (@${activeUser.username}) on Xhare`,
                      })
                    }
                    title="Share Profile"
                  />
                </>
              ) : (
                <>
                  <FollowButton following={following} onToggle={toggleFollow} />
                  <Button
                    variant="secondary"
                    leftIcon="messages"
                    className="rounded-full"
                    onClick={() => router.push('/messages')}
                  >
                    Message
                  </Button>
                  <Button
                    variant="secondary"
                    leftIcon="share"
                    className="rounded-full"
                    onClick={() =>
                      useUI.getState().openShareSheet({
                        kind: 'profile',
                        id: activeUser.id,
                        url:
                          typeof window !== 'undefined'
                            ? `${window.location.origin}/@${activeUser.username}`
                            : `/@${activeUser.username}`,
                        title: `${activeUser.displayName} (@${activeUser.username}) on Xhare`,
                      })
                    }
                    title="Share Profile"
                  />
                </>
              )}
            </div>
          </div>

          <div className="mt-3.5 space-y-2.5 text-left">
            {activeUser.bio && (
              <p className="max-w-2xl text-xs leading-relaxed text-fg/90 sm:text-sm">{activeUser.bio}</p>
            )}

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="flex items-center gap-1.5 rounded-full border border-line bg-surface-2/80 px-3 py-1">
                <strong className="font-bold text-fg">{formatCount(activeUser.followerCount)}</strong>
                <span className="text-muted">Followers</span>
              </div>
              <div className="flex items-center gap-1.5 rounded-full border border-line bg-surface-2/80 px-3 py-1">
                <strong className="font-bold text-fg">{formatCount(activeUser.followingCount)}</strong>
                <span className="text-muted">Following</span>
              </div>
              <div className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2/80 px-3 py-1">
                <strong className="font-bold text-fg">{formatCount(totalChannelViews)}</strong>
                <span className="text-muted">Views</span>
              </div>
              <div className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2/80 px-3 py-1">
                <strong className="font-bold text-fg">{formatCount(activeUser.likeCount)}</strong>
                <span className="text-muted">Likes</span>
              </div>
              <div className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2/80 px-3 py-1">
                <strong className="font-bold text-fg">{totalUserVideosCount.toLocaleString()}</strong>
                <span className="text-muted">Videos</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Profile Navigation Tabs */}
      <div className="mt-8 border-b border-line/60">
        <Tabs
          tabs={[
            { id: 'videos', label: `Videos (${totalUserVideosCount.toLocaleString()})` },
            { id: 'long', label: `Long videos (${totalLongVideosCount.toLocaleString()})` },
            { id: 'posts', label: `Posts (${userPosts.length})` },
            { id: 'pinned', label: `Pinned (${pinned.length})` },
            { id: 'playlists', label: `Playlists (${playlists.length})` },
            { id: 'about', label: 'About' },
          ]}
          activeId={tab}
          onChange={setTab}
        />
      </div>

      {/* Tab Panels inside cohesive subtle gradient card */}
      <div className="mt-6 rounded-2xl border border-line bg-gradient-to-br from-surface-1 via-surface-1 to-primary/[0.04] p-4 sm:p-5">
        {tab === 'videos' && (
          <>
            <VideoGrid
              videos={allUserVideos}
              authorName={activeUser.username}
              isSelf={isMe}
              pinnedMap={pinnedMap}
              onTogglePin={handleTogglePin}
              onAddToPlaylist={(v) => setPlaylistTargetVideo(v)}
              onEditVideo={(v) => setEditingVideo(v)}
            />
            {hasMoreVideos && (
              <div ref={videosLoadMoreRef} className="mt-6 flex flex-col items-center gap-2">
                <Button
                  variant="secondary"
                  loading={fetchingMoreVideos}
                  onClick={() => void fetchMoreVideos()}
                  className="rounded-full px-6"
                >
                  {fetchingMoreVideos
                    ? 'Loading more videos...'
                    : `Load more videos (${allUserVideos.length.toLocaleString()} / ${totalUserVideosCount.toLocaleString()})`}
                </Button>
              </div>
            )}
          </>
        )}
        {tab === 'long' && (
          <>
            <VideoGrid
              videos={longVideos}
              authorName={activeUser.username}
              isSelf={isMe}
              pinnedMap={pinnedMap}
              onTogglePin={handleTogglePin}
              onAddToPlaylist={(v) => setPlaylistTargetVideo(v)}
              onEditVideo={(v) => setEditingVideo(v)}
            />
            {hasMoreLongVideos && (
              <div ref={longLoadMoreRef} className="mt-6 flex flex-col items-center gap-2">
                <Button
                  variant="secondary"
                  loading={fetchingMoreLongVideos}
                  onClick={() => void fetchMoreLongVideos()}
                  className="rounded-full px-6"
                >
                  {fetchingMoreLongVideos
                    ? 'Loading more videos...'
                    : `Load more (${longVideos.length.toLocaleString()} / ${totalLongVideosCount.toLocaleString()})`}
                </Button>
              </div>
            )}
          </>
        )}
        {tab === 'pinned' && (
          <VideoGrid
            videos={pinned}
            authorName={activeUser.username}
            isSelf={isMe}
            pinnedMap={pinnedMap}
            onTogglePin={handleTogglePin}
            onAddToPlaylist={(v) => setPlaylistTargetVideo(v)}
            onEditVideo={(v) => setEditingVideo(v)}
            emptyTitle="No pinned videos"
            emptyDescription={
              isMe
                ? 'Hover any of your videos in the Videos tab and click Pin to feature it here.'
                : `@${activeUser.username} hasn't pinned any videos yet.`
            }
          />
        )}

        {tab === 'playlists' && (
          <div className="space-y-4">
            {isMe && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-muted">
                  Group your videos into playlists or add any clip from your Videos tab.
                </p>
                <Button size="sm" leftIcon="plus" className="rounded-full" onClick={() => setCreatePlOpen(true)}>
                  Create playlist
                </Button>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {playlists.length > 0 ? (
                playlists.map((playlist) => (
                  <div
                    key={playlist.id}
                    className="group relative flex flex-col justify-between rounded-2xl border border-line bg-surface-1 p-5 shadow-sm transition-all hover:border-primary/60"
                  >
                    <Link href={`/playlists/${playlist.id}`} className="block">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                            <Icon name="play" size="sm" />
                          </span>
                          <p className="truncate text-base font-bold text-fg group-hover:text-primary transition-colors">
                            {playlist.name}
                          </p>
                        </div>
                        <span className="shrink-0 text-xs font-semibold text-primary">Open →</span>
                      </div>
                      {playlist.description && (
                        <p className="line-clamp-2 text-xs text-muted mb-2">{playlist.description}</p>
                      )}
                      <p className="text-xs font-semibold text-fg/80">
                        {playlist.itemCount} {playlist.itemCount === 1 ? 'video' : 'videos'} in playlist
                      </p>
                    </Link>

                    {isMe && (
                      <div className="mt-3 flex items-center justify-between border-t border-line pt-2.5 text-xs">
                        <Link
                          href={`/playlists/${playlist.id}`}
                          className="font-semibold text-accent hover:underline"
                        >
                          Manage & add videos
                        </Link>
                        <button
                          type="button"
                          onClick={async () => {
                            const token = useAuth.getState().accessToken;
                            if (token) {
                              const rawApi = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001').replace(/\/+$/, '');
                              const apiBase = rawApi.endsWith('/api/v1') ? rawApi : `${rawApi}/api/v1`;
                              await fetch(`${apiBase}/playlists/${encodeURIComponent(playlist.id)}`, {
                                method: 'DELETE',
                                credentials: 'include',
                                headers: { Authorization: `Bearer ${token}` },
                              }).catch(() => {});
                            }
                            removePlaylistLocal(playlist.id);
                            void refetchPlaylists();
                            toast.success(`Deleted playlist "${playlist.name}"`);
                          }}
                          className="font-semibold text-muted hover:text-danger"
                        >
                          Delete
                        </button>
                      </div>
                    )}
                  </div>
                ))
              ) : (
                <div className="col-span-full py-12 text-center">
                  <p className="text-sm text-muted">No playlists created yet.</p>
                  {isMe && (
                    <Button size="sm" leftIcon="plus" className="mt-3 rounded-full" onClick={() => setCreatePlOpen(true)}>
                      Create your first playlist
                    </Button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'posts' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-muted">
                Articles, video stories, and downloadable resources published by @{activeUser.username}.
              </p>
              <Link href={isMe ? '/posts?compose=1' : '/posts'}>
                <Button size="sm" variant="primary" leftIcon="posts" className="rounded-full">
                  {isMe ? 'Write New Post / Article' : 'Open Posts Hub'}
                </Button>
              </Link>
            </div>
            {userPosts.length === 0 ? (
              <div className="rounded-2xl border border-line bg-surface-1 py-14 text-center">
                <Icon name="posts" size="lg" className="mx-auto mb-2 text-muted/60" />
                <p className="text-sm font-semibold text-fg">No articles or posts published yet</p>
                <p className="mt-1 text-xs text-muted">
                  Published articles, video stories, and external resource posts appear here with rich media previews.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {userPosts.map((post) => {
                  const hasVideo = Boolean(post.videoId || post.videoUrl);
                  const firstAtt = post.attachments?.[0];
                  const excerpt = stripFormattingForExcerpt(post.subtitle || post.body, 140);

                  return (
                    <article
                      key={post.id}
                      className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-line bg-surface-1 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-xl"
                    >
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => void handleOpenProfilePost(post, false)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            void handleOpenProfilePost(post, false);
                          }
                        }}
                        className="cursor-pointer focus:outline-none"
                      >
                        {/* Rich 16:10 Cover Image / Video Poster Preview */}
                        <div className="relative aspect-[16/10] w-full overflow-hidden bg-black">
                          <img
                            src={post.coverUrl || post.videoPosterUrl || '/images/og-image.jpg'}
                            alt={post.title}
                            onError={(e) => {
                              if (!e.currentTarget.src.endsWith('/images/og-image.jpg')) {
                                e.currentTarget.src = '/images/og-image.jpg';
                              }
                            }}
                            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-black/10" />

                          <div className="absolute left-3 top-3 flex items-center gap-1.5">
                            {firstAtt?.fileSize ? (
                              <span className="rounded-lg bg-black/80 px-2 py-0.5 text-[10px] font-extrabold text-white backdrop-blur-md">
                                {firstAtt.fileSize}
                              </span>
                            ) : (
                              <span
                                className={cn(
                                  'inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-bold backdrop-blur-md',
                                  hasVideo
                                    ? 'bg-[#25f4ee] text-black'
                                    : post.kind === 'ARTICLE'
                                      ? 'bg-[#fe2c55] text-white'
                                      : 'bg-black/80 text-white border border-white/15',
                                )}
                              >
                                <Icon name={hasVideo ? 'play' : 'article'} size={10} />
                                {hasVideo ? 'Video Post' : post.kind === 'ARTICLE' ? 'Article' : 'Post'}
                              </span>
                            )}
                          </div>

                          <div className="absolute right-3 top-3">
                            {firstAtt ? (
                              <span className="rounded-lg border border-emerald-400/35 bg-black/80 px-2 py-0.5 text-[10px] font-extrabold uppercase text-emerald-300 backdrop-blur-md">
                                {firstAtt.provider}
                              </span>
                            ) : (
                              <span className="rounded-lg bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-white/90 backdrop-blur-md">
                                {post.readTimeMin} min read
                              </span>
                            )}
                          </div>

                          {hasVideo && (
                            <span className="absolute bottom-3 right-3 flex h-9 w-9 items-center justify-center rounded-full bg-[#fe2c55] text-white shadow-lg transition-transform group-hover:scale-110">
                              <Icon name="play" size={13} />
                            </span>
                          )}

                          <span className="absolute bottom-3 left-3 rounded-md bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-white/90 backdrop-blur-md">
                            {post.category}
                          </span>
                        </div>

                        <div className="p-4 pb-3">
                          <h3 className="line-clamp-2 text-base font-extrabold leading-snug text-fg transition-colors group-hover:text-primary">
                            {post.title}
                          </h3>
                          <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted">
                            {excerpt}
                          </p>
                          <div className="mt-2.5 flex items-center justify-between text-[11px]">
                            <span className="font-bold text-primary group-hover:underline">
                              Read more →
                            </span>
                            <span className="tabular-nums text-muted">
                              {formatCount(post.viewCount)} views · {timeAgo(post.createdAt)}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="mt-auto flex items-center justify-between border-t border-line/60 px-4 py-2.5">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleLikeProfilePost(post)}
                            className={cn(
                              'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold transition-colors',
                              post.liked
                                ? 'bg-primary/15 text-primary'
                                : 'text-muted hover:bg-surface-2 hover:text-fg',
                            )}
                          >
                            <Icon name={post.liked ? 'liked' : 'like'} size={12} />
                            <span className="tabular-nums">{formatCount(post.likeCount)}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleOpenProfilePost(post, true)}
                            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold text-muted transition-colors hover:bg-surface-2 hover:text-fg"
                          >
                            <Icon name="comment" size={12} />
                            <span className="tabular-nums">{formatCount(post.commentCount)}</span>
                          </button>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleSaveProfilePost(post)}
                            aria-label="Save post"
                            className={cn(
                              'inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-bold transition-colors',
                              post.saved
                                ? 'bg-amber-500/15 text-amber-300'
                                : 'text-muted hover:bg-surface-2 hover:text-fg',
                            )}
                          >
                            <Icon name={post.saved ? 'saved' : 'save'} size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleShareProfilePost(post)}
                            aria-label="Share post"
                            className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-bold text-muted transition-colors hover:bg-surface-2 hover:text-fg"
                          >
                            <Icon name="share" size={12} />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            <PostCommentsDrawer
              open={Boolean(activeReadingPost && readerCommentsInitial)}
              onClose={() => {
                setReadingPostId(null);
                setReaderCommentsInitial(false);
              }}
              postId={activeReadingPost?.id ?? ''}
              postTitle={activeReadingPost?.title}
              postAuthorId={activeReadingPost?.author.id}
              commentCount={activeReadingPost?.commentCount ?? 0}
              isAuthor={isMe}
              onCountChange={(delta) => {
                if (!activeReadingPost) return;
                setUserPosts((prev) =>
                  prev.map((p) =>
                    p.id === activeReadingPost.id
                      ? { ...p, commentCount: Math.max(0, p.commentCount + delta) }
                      : p,
                  ),
                );
              }}
            />
          </div>
        )}

        {tab === 'about' && (
          <div className="space-y-6">
            {/* Top 4-KPI Channel Summary Ribbon */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-2xl border border-line bg-surface-1 p-4">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted">
                  <Icon name="calendar" size="sm" className="text-accent" />
                  <span>Signed Up</span>
                </div>
                <p className="mt-1.5 text-base font-extrabold text-fg">{formattedJoinDate}</p>
                <p className="mt-0.5 text-[11px] text-muted">Verified Xhare Member</p>
              </div>

              <div className="rounded-2xl border border-line bg-surface-1 p-4">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted">
                  <Icon name="eye" size="sm" className="text-primary" />
                  <span>Total Channel Views</span>
                </div>
                <p className="mt-1.5 text-xl font-extrabold tabular-nums text-fg">
                  {formatCount(totalChannelViews)}
                </p>
                <p className="mt-0.5 text-[11px] text-muted">
                  Across {totalUserVideosCount.toLocaleString()} published {totalUserVideosCount === 1 ? 'video' : 'videos'}
                </p>
              </div>

              <div className="rounded-2xl border border-line bg-surface-1 p-4">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted">
                  <Icon name="playCircle" size="sm" className="text-emerald-400" />
                  <span>Content Created</span>
                </div>
                <p className="mt-1.5 text-xl font-extrabold tabular-nums text-fg">
                  {(totalUserVideosCount + userPosts.length).toLocaleString()} items
                </p>
                <p className="mt-0.5 text-[11px] text-muted">
                  {formattedTotalRuntime} total video runtime
                </p>
              </div>

              <div className="rounded-2xl border border-line bg-surface-1 p-4">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted">
                  <Icon name="verified" size="sm" className="text-amber-400" />
                  <span>Account Tier</span>
                </div>
                <p className="mt-1.5 text-base font-extrabold text-primary">{formattedTier}</p>
                <p className="mt-0.5 text-[11px] text-muted">
                  {user?.location || activeUser.location || 'Sri Lanka'}
                </p>
              </div>
            </div>

            {/* 2-Column Detailed Breakdown: Creator Dossier & What This Channel Created */}
            <div className="grid gap-5 lg:grid-cols-2">
              {/* Left Column: About Creator, Bio & Channel Reach */}
              <div className="space-y-4 rounded-2xl border border-line bg-surface-1 p-5">
                <div>
                  <h3 className="text-sm font-bold uppercase tracking-wider text-muted">
                    About @{activeUser.username}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-fg">
                    {activeUser.bio || 'Creator & digital storyteller sharing videos and articles on Xhare.'}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 border-t border-line/60 pt-4 sm:grid-cols-3">
                  <div className="rounded-xl bg-surface-2/70 p-3">
                    <span className="text-[11px] font-semibold text-muted">Total Views</span>
                    <p className="mt-0.5 text-base font-bold tabular-nums text-fg">
                      {formatCount(totalChannelViews)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-surface-2/70 p-3">
                    <span className="text-[11px] font-semibold text-muted">Total Likes</span>
                    <p className="mt-0.5 text-base font-bold tabular-nums text-fg">
                      {formatCount(totalVideoLikes)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-surface-2/70 p-3">
                    <span className="text-[11px] font-semibold text-muted">Comments</span>
                    <p className="mt-0.5 text-base font-bold tabular-nums text-fg">
                      {formatCount(totalVideoComments)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-surface-2/70 p-3">
                    <span className="text-[11px] font-semibold text-muted">Followers</span>
                    <p className="mt-0.5 text-base font-bold tabular-nums text-fg">
                      {formatCount(activeUser.followerCount)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-surface-2/70 p-3">
                    <span className="text-[11px] font-semibold text-muted">Following</span>
                    <p className="mt-0.5 text-base font-bold tabular-nums text-fg">
                      {formatCount(activeUser.followingCount)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-surface-2/70 p-3">
                    <span className="text-[11px] font-semibold text-muted">Saves &amp; Shares</span>
                    <p className="mt-0.5 text-base font-bold tabular-nums text-fg">
                      {formatCount(totalVideoSharesSaves)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-4 text-xs">
                  <div className="flex items-center gap-2 text-muted">
                    <Icon name="globe" size="sm" className="text-accent" />
                    <span>xhare.cc/@{activeUser.username}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const url =
                        typeof window !== 'undefined'
                          ? `${window.location.origin}/@${activeUser.username}`
                          : `/@${activeUser.username}`;
                      void navigator.clipboard?.writeText(url);
                      toast.success('Channel link copied');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-3 py-1 font-semibold text-fg transition-colors hover:bg-surface-3"
                  >
                    <Icon name="copy" size={12} />
                    Copy Channel URL
                  </button>
                </div>
              </div>

              {/* Right Column: What This Channel Created (Formats, Topics & Catalog) */}
              <div className="space-y-4 rounded-2xl border border-line bg-surface-1 p-5">
                <div>
                  <h3 className="text-sm font-bold uppercase tracking-wider text-muted">
                    What @{activeUser.username} Created
                  </h3>
                  <p className="mt-1 text-xs text-muted">
                    Complete breakdown of videos, long-form cinema, playlists, and articles published on this channel.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="flex items-center gap-3 rounded-xl border border-line/70 bg-surface-2/50 p-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
                      <Icon name="play" size="sm" />
                    </span>
                    <div>
                      <p className="text-base font-extrabold tabular-nums text-fg">{totalLongVideosCount.toLocaleString()}</p>
                      <p className="text-[11px] text-muted">Long Videos &amp; Movies</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 rounded-xl border border-line/70 bg-surface-2/50 p-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
                      <Icon name="videoFile" size="sm" />
                    </span>
                    <div>
                      <p className="text-base font-extrabold tabular-nums text-fg">{Math.max(0, totalUserVideosCount - totalLongVideosCount).toLocaleString()}</p>
                      <p className="text-[11px] text-muted">Short Clips</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 rounded-xl border border-line/70 bg-surface-2/50 p-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-purple-500/15 text-purple-400">
                      <Icon name="posts" size="sm" />
                    </span>
                    <div>
                      <p className="text-base font-extrabold tabular-nums text-fg">{userPosts.length}</p>
                      <p className="text-[11px] text-muted">Articles &amp; Posts</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 rounded-xl border border-line/70 bg-surface-2/50 p-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                      <Icon name="list" size="sm" />
                    </span>
                    <div>
                      <p className="text-base font-extrabold tabular-nums text-fg">{playlists.length}</p>
                      <p className="text-[11px] text-muted">Curated Playlists</p>
                    </div>
                  </div>
                </div>

                {channelCategories.length > 0 && (
                  <div className="border-t border-line/60 pt-3">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
                      Channel Categories
                    </span>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {channelCategories.map((cat) => (
                        <span
                          key={cat}
                          className="rounded-full border border-line bg-surface-2 px-2.5 py-0.5 text-xs font-semibold text-fg"
                        >
                          {cat}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {channelHashtags.length > 0 && (
                  <div className="border-t border-line/60 pt-3">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
                      Topics &amp; Hashtags Created
                    </span>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {channelHashtags.map((tag) => (
                        <Link
                          key={tag}
                          href={`/tag/${encodeURIComponent(tag)}`}
                          className="rounded-full bg-surface-2 px-2.5 py-1 text-xs font-semibold text-accent transition-colors hover:bg-accent/15"
                        >
                          #{tag}
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Edit Profile Modal Dialog */}
      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit profile"
        description="Update your photo, display name, and bio."
        size="md"
        className="rounded-3xl border border-line/80 bg-surface-1/95 backdrop-blur-xl shadow-2xl"
      >
        <form onSubmit={handleSaveProfile} className="space-y-5 pt-2">
          {/* Banner uploader & presets */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold uppercase tracking-wide text-muted">Profile banner</span>
            <div
              className="group relative h-24 w-full cursor-pointer overflow-hidden rounded-xl border border-line bg-surface-2"
              onClick={() => bannerInputRef.current?.click()}
            >
              <img
                src={editBanner || '/images/og-image.jpg'}
                alt="Banner preview"
                className="h-full w-full object-contain bg-black/80"
              />
              <div className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 transition-opacity group-hover:opacity-100">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-black/75 px-3 py-1 text-xs font-semibold text-white">
                  <Icon name="camera" size="sm" />
                  Upload banner
                </span>
              </div>
            </div>
            <input
              ref={bannerInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleBannerFile}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => bannerInputRef.current?.click()}
              >
                Upload banner
              </Button>
              {PRESET_BANNERS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setEditBanner(preset.url)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    editBanner === preset.url
                      ? 'border-primary bg-primary/15 text-primary'
                      : 'border-line text-muted hover:text-fg'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Avatar selector */}
          <div className="flex flex-col items-center gap-3">
            <div
              className="group relative cursor-pointer"
              onClick={() => fileInputRef.current?.click()}
              title="Upload new profile picture"
            >
              <Avatar src={editAvatar} name={editName} size="xl" className="h-24 w-24 ring-2 ring-primary/60" />
              <div className="absolute inset-0 flex items-center justify-center rounded-full bg-black/60 opacity-0 backdrop-blur-xs transition-opacity group-hover:opacity-100">
                <Icon name="camera" size="sm" className="text-white" />
              </div>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleAvatarFile}
            />

            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              className="text-xs text-primary hover:text-primary-hover"
            >
              Change profile photo
            </Button>

            {/* Quick preset avatars */}
            <div className="flex items-center gap-2 pt-1">
              <span className="text-[11px] text-muted mr-1">Or pick preset:</span>
              {PRESET_AVATARS.map((url, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setEditAvatar(url)}
                  className={`h-7 w-7 rounded-full overflow-hidden border-2 bg-white/90 transition-transform hover:scale-110 ${
                    editAvatar === url ? 'border-primary ring-2 ring-primary/40' : 'border-line/60'
                  }`}
                >
                  <img src={url} alt={`Preset ${i}`} className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          </div>

          <FormField label="Display name" htmlFor="edit-profile-name">
            <input
              id="edit-profile-name"
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className={controlClass}
              placeholder="Your display name"
              required
            />
          </FormField>

          <FormField label="Bio" htmlFor="edit-profile-bio">
            <textarea
              id="edit-profile-bio"
              rows={3}
              value={editBio}
              onChange={(e) => setEditBio(e.target.value)}
              className={controlClass}
              placeholder="Tell viewers about yourself..."
              maxLength={200}
            />
            <span className="text-[11px] text-muted text-right block mt-1">
              {editBio.length} / 200
            </span>
          </FormField>

          <div className="flex items-center justify-between pt-4 border-t border-line">
            <Link
              href="/settings/account"
              className="text-xs text-muted hover:text-fg underline flex items-center gap-1"
              onClick={() => setEditOpen(false)}
            >
              <Icon name="settings" size="sm" />
              Advanced settings
            </Link>

            <div className="flex gap-2">
              <Button type="button" variant="ghost" onClick={() => setEditOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" className="rounded-full px-5">
                Save changes
              </Button>
            </div>
          </div>
        </form>
      </Modal>

      <CreatePlaylistModal
        open={createPlOpen}
        onClose={() => setCreatePlOpen(false)}
        availableVideos={allUserVideos}
        onCreated={() => void refetchPlaylists()}
      />

      <AddToPlaylistModal
        open={Boolean(playlistTargetVideo)}
        onClose={() => setPlaylistTargetVideo(null)}
        video={playlistTargetVideo}
        playlists={playlists}
        onUpdated={() => void refetchPlaylists()}
      />

      <EditVideoModal
        open={Boolean(editingVideo)}
        onClose={() => setEditingVideo(null)}
        video={editingVideo}
      />

      {/* Instagram-Style Mobile Profile Menu & Tools Sheet */}
      <BottomSheet
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        title={
          <div className="flex items-center gap-2.5">
            <Avatar src={activeUser.avatarUrl} name={activeUser.displayName} size="xs" />
            <div className="flex flex-col leading-tight min-w-0">
              <span className="text-sm font-bold text-fg truncate">{activeUser.displayName}</span>
              <span className="text-[11px] text-muted truncate">@{activeUser.username}</span>
            </div>
          </div>
        }
      >
        <div className="divide-y divide-line/60 py-1">
          <div className="py-2 space-y-1">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                router.push(`/profile/${activeUser.username}`);
              }}
              className="flex w-full items-center justify-between rounded-2xl px-3.5 py-3 text-left transition-colors hover:bg-surface-2 active:bg-surface-3"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-2 text-fg">
                  <Icon name="profile" size="sm" />
                </span>
                <div>
                  <p className="text-sm font-bold text-fg">View profile</p>
                  <p className="text-[11px] text-muted">@{activeUser.username}</p>
                </div>
              </div>
              <Icon name="chevronRight" size="sm" className="text-muted" />
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                router.push('/studio');
              }}
              className="flex w-full items-center justify-between rounded-2xl px-3.5 py-3 text-left transition-colors hover:bg-surface-2 active:bg-surface-3"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-2 text-fg">
                  <Icon name="analytics" size="sm" />
                </span>
                <div>
                  <p className="text-sm font-bold text-fg">Creator Studio</p>
                  <p className="text-[11px] text-muted">Analytics, Content &amp; Schedule Planner</p>
                </div>
              </div>
              <Icon name="chevronRight" size="sm" className="text-muted" />
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                router.push('/wallet');
              }}
              className="flex w-full items-center justify-between rounded-2xl px-3.5 py-3 text-left transition-colors hover:bg-surface-2 active:bg-surface-3"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-2 text-fg">
                  <Icon name="wallet" size="sm" />
                </span>
                <div>
                  <p className="text-sm font-bold text-fg">Wallet &amp; Coins</p>
                  <p className="text-[11px] text-muted">Creator tips, coin balance &amp; payouts</p>
                </div>
              </div>
              <Icon name="chevronRight" size="sm" className="text-muted" />
            </button>
          </div>

          <div className="py-2 space-y-1">
            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  router.push('/admin');
                }}
                className="flex w-full items-center justify-between rounded-2xl px-3.5 py-3 text-left transition-colors hover:bg-surface-2 active:bg-surface-3"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-amber-500/10 text-amber-400">
                    <Icon name="lock" size="sm" />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-fg">Admin Console</p>
                    <p className="text-[11px] text-muted">Platform Trust &amp; Safety operations</p>
                  </div>
                </div>
                <Icon name="chevronRight" size="sm" className="text-muted" />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                router.push('/settings');
              }}
              className="flex w-full items-center justify-between rounded-2xl px-3.5 py-3 text-left transition-colors hover:bg-surface-2 active:bg-surface-3"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-2 text-fg">
                  <Icon name="settings" size="sm" />
                </span>
                <div>
                  <p className="text-sm font-bold text-fg">Settings &amp; Privacy</p>
                  <p className="text-[11px] text-muted">Account security, content &amp; preferences</p>
                </div>
              </div>
              <Icon name="chevronRight" size="sm" className="text-muted" />
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                router.push('/settings/language');
              }}
              className="flex w-full items-center justify-between rounded-2xl px-3.5 py-3 text-left transition-colors hover:bg-surface-2 active:bg-surface-3"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-2 text-fg">
                  <Icon name="globe" size="sm" />
                </span>
                <div>
                  <p className="text-sm font-bold text-fg">Language</p>
                  <p className="text-[11px] text-muted">English, Sinhala, Tamil, Japanese...</p>
                </div>
              </div>
              <Icon name="chevronRight" size="sm" className="text-muted" />
            </button>

            <button
              type="button"
              onClick={() => toggleTheme()}
              className="flex w-full items-center justify-between rounded-2xl px-3.5 py-3 text-left transition-colors hover:bg-surface-2 active:bg-surface-3"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-2 text-fg">
                  <Icon name={theme === 'dark' ? 'sun' : 'moon'} size="sm" />
                </span>
                <div>
                  <p className="text-sm font-bold text-fg">{theme === 'dark' ? 'Light mode' : 'Dark mode'}</p>
                  <p className="text-[11px] text-muted">Switch appearance</p>
                </div>
              </div>
              <Icon name="chevronRight" size="sm" className="text-muted" />
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                router.push('/help');
              }}
              className="flex w-full items-center justify-between rounded-2xl px-3.5 py-3 text-left transition-colors hover:bg-surface-2 active:bg-surface-3"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-2 text-fg">
                  <Icon name="help" size="sm" />
                </span>
                <div>
                  <p className="text-sm font-bold text-fg">Help &amp; Support</p>
                  <p className="text-[11px] text-muted">Community Guidelines &amp; FAQs</p>
                </div>
              </div>
              <Icon name="chevronRight" size="sm" className="text-muted" />
            </button>
          </div>

          <div className="pt-2">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                logout();
                router.push('/login');
              }}
              className="flex w-full items-center gap-3 rounded-2xl px-3.5 py-3 text-left text-danger transition-colors hover:bg-danger/10 active:bg-danger/15"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-danger/10 text-danger">
                <Icon name="logout" size="sm" />
              </span>
              <div>
                <p className="text-sm font-bold">Log out</p>
                <p className="text-[11px] text-danger/80">Sign out of @{activeUser.username}</p>
              </div>
            </button>
          </div>
        </div>
      </BottomSheet>
    </PageShell>
  );
}
