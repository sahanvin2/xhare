import {
  LiveStreamStatus,
  MessageType,
  NotificationType,
  RoleKey,
  VideoKind,
} from '@xhare/config';

import type {
  CategoryView,
  CommentView,
  ConversationView,
  HashtagView,
  LiveStreamView,
  MessageView,
  NotificationView,
  PlaylistView,
  SoundView,
  StoryView,
  UserView,
  VideoView,
} from './types';

const NOW = Date.now();
function iso(daysAgo: number, extraMs = 0): string {
  return new Date(NOW - daysAgo * 86_400_000 - extraMs).toISOString();
}

/* ---------------------------------------------------------------------------
 * Staff & Community Profiles (Clean Xhare Launch Roster)
 * ------------------------------------------------------------------------- */

export interface SeededAccountView extends UserView {
  email: string;
  roleName: string;
  roleDescription: string;
}

export const SAHAN_ADMIN: SeededAccountView = {
  id: 'usr_sahan',
  username: 'sahan',
  email: 'snawarathne60@gmail.com',
  displayName: 'Sahan Nawarathne',
  roleName: 'Admin',
  roleDescription: 'Founder & Platform Administrator at Xhare.',
  bio: 'Founder & Platform Administrator at Xhare.',
  avatarUrl: '/icon.png',
  bannerUrl: '/images/og-image.jpg',
  verified: true,
  followerCount: 0,
  followingCount: 0,
  likeCount: 0,
  videoCount: 1,
  role: RoleKey.SUPER_ADMIN,
};

export const SEEDED_ROLE_ACCOUNTS: SeededAccountView[] = [SAHAN_ADMIN];

export const COMMUNITY_MEMBERS: UserView[] = [
  {
    id: 'usr_vindula',
    username: 'vindula',
    displayName: 'Vindula',
    email: 'vindula@xhare.cc',
    bio: 'Creator & digital storyteller on Xhare.',
    avatarUrl: '',
    bannerUrl: '/images/og-image.jpg',
    verified: true,
    followerCount: 0,
    followingCount: 0,
    likeCount: 0,
    videoCount: 1,
    role: RoleKey.VERIFIED_CREATOR,
  },
  {
    id: 'usr_vinura',
    username: 'vinura',
    displayName: 'Vinura',
    email: 'vinura@xhare.cc',
    bio: 'Tech, gaming & creative edits on Xhare.',
    avatarUrl: '',
    bannerUrl: '/images/og-image.jpg',
    verified: true,
    followerCount: 0,
    followingCount: 0,
    likeCount: 0,
    videoCount: 0,
    role: RoleKey.CREATOR,
  },
  {
    id: 'usr_janith',
    username: 'janith',
    displayName: 'Janith',
    email: 'janith@xhare.cc',
    bio: 'Photography, vlogs & travel stories on Xhare.',
    avatarUrl: '',
    bannerUrl: '/images/og-image.jpg',
    verified: false,
    followerCount: 0,
    followingCount: 0,
    likeCount: 0,
    videoCount: 0,
    role: RoleKey.CREATOR,
  },
  {
    id: 'usr_kasun',
    username: 'kasun',
    displayName: 'Kasun',
    email: 'kasun@xhare.cc',
    bio: 'Exploring and sharing everyday moments on Xhare.',
    avatarUrl: '',
    bannerUrl: '/images/og-image.jpg',
    verified: false,
    followerCount: 0,
    followingCount: 0,
    likeCount: 0,
    videoCount: 0,
    role: RoleKey.USER,
  },
];

export const DEFAULT_ACCOUNTS: UserView[] = [SAHAN_ADMIN, ...COMMUNITY_MEMBERS];

export const me: UserView = SAHAN_ADMIN;

export const users: UserView[] = [SAHAN_ADMIN, ...COMMUNITY_MEMBERS];

export const suggestedAccounts: UserView[] = COMMUNITY_MEMBERS;

/* ---------------------------------------------------------------------------
 * Clean Platform Hashtags (Zero views & zero counts at launch)
 * ------------------------------------------------------------------------- */

export const hashtags: HashtagView[] = [
  { id: 'h_xhare', name: 'xhare', slug: 'xhare', videoCount: 2, viewCount: 0, isTrending: true },
  { id: 'h_creative', name: 'creative', slug: 'creative', videoCount: 1, viewCount: 0, isTrending: true },
  { id: 'h_tech', name: 'tech', slug: 'tech', videoCount: 1, viewCount: 0, isTrending: true },
  { id: 'h_travel', name: 'travel', videoCount: 0, slug: 'travel', viewCount: 0, isTrending: true },
  { id: 'h_music', name: 'music', slug: 'music', videoCount: 0, viewCount: 0, isTrending: true },
  { id: 'h_vlog', name: 'vlog', slug: 'vlog', videoCount: 0, viewCount: 0, isTrending: true },
  { id: 'h_photography', name: 'photography', slug: 'photography', videoCount: 0, viewCount: 0, isTrending: false },
  { id: 'h_gaming', name: 'gaming', slug: 'gaming', videoCount: 0, viewCount: 0, isTrending: false },
];

/* ---------------------------------------------------------------------------
 * Launch Showcase Videos (Clean brand clips, zeroed metrics)
 * ------------------------------------------------------------------------- */

export const videos: VideoView[] = [
  {
    id: 'cmwqm_crochet_handbag_1080p',
    authorId: 'usr_vindula',
    kind: VideoKind.SHORT,
    title: 'Woman Presenting Crochet Handbag',
    caption: 'Woman Presenting Crochet Handbag #xhare #creative',
    description: 'Woman Presenting Crochet Handbag — streaming on Xhare Bunny Stream CDN.',
    durationMs: 14000,
    thumbUrl: 'https://vz-06af7a96-1ff.b-cdn.net/1649290e-50b7-4502-a885-3ac464a4d5f6/thumbnail.jpg',
    previewUrl: 'https://vz-06af7a96-1ff.b-cdn.net/1649290e-50b7-4502-a885-3ac464a4d5f6/preview.webp',
    videoUrl: 'https://vz-06af7a96-1ff.b-cdn.net/1649290e-50b7-4502-a885-3ac464a4d5f6/playlist.m3u8',
    bunnyGuid: '1649290e-50b7-4502-a885-3ac464a4d5f6',
    availableResolutions: ['1080p', '720p', '480p', '360p', '240p'],
    qualities: [
      { label: 'Auto', src: 'https://vz-06af7a96-1ff.b-cdn.net/1649290e-50b7-4502-a885-3ac464a4d5f6/playlist.m3u8' },
      { label: '1080p', height: 1080, src: 'https://vz-06af7a96-1ff.b-cdn.net/1649290e-50b7-4502-a885-3ac464a4d5f6/1080p/video.m3u8' },
      { label: '720p', height: 720, src: 'https://vz-06af7a96-1ff.b-cdn.net/1649290e-50b7-4502-a885-3ac464a4d5f6/720p/video.m3u8' },
      { label: '480p', height: 480, src: 'https://vz-06af7a96-1ff.b-cdn.net/1649290e-50b7-4502-a885-3ac464a4d5f6/480p/video.m3u8' },
      { label: '360p', height: 360, src: 'https://vz-06af7a96-1ff.b-cdn.net/1649290e-50b7-4502-a885-3ac464a4d5f6/360p/video.m3u8' },
      { label: '240p', height: 240, src: 'https://vz-06af7a96-1ff.b-cdn.net/1649290e-50b7-4502-a885-3ac464a4d5f6/240p/video.m3u8' },
    ],
    viewCount: 0,
    likeCount: 0,
    commentCount: 0,
    shareCount: 0,
    saveCount: 0,
    hashtags: ['xhare', 'creative'],
    soundId: 'snd_vindula',
    publishedAt: iso(0, 10000),
    isPinned: false,
  },
  {
    id: 'bunny_86f70a6b',
    authorId: 'usr_vindula',
    kind: VideoKind.LONG,
    title: 'Ratatouille 2007 1080p @sinhalafilmsgo',
    caption: 'Ratatouille 2007 1080p @sinhalafilmsgo #xhare #creative',
    description: 'Ratatouille 2007 1080p @sinhalafilmsgo — streaming on Xhare Bunny Stream CDN.',
    durationMs: 6633000,
    thumbUrl: 'https://vz-06af7a96-1ff.b-cdn.net/86f70a6b-5bda-4deb-a323-795170272ba5/thumbnail.jpg',
    previewUrl: 'https://vz-06af7a96-1ff.b-cdn.net/86f70a6b-5bda-4deb-a323-795170272ba5/preview.webp',
    videoUrl: 'https://vz-06af7a96-1ff.b-cdn.net/86f70a6b-5bda-4deb-a323-795170272ba5/playlist.m3u8',
    bunnyGuid: '86f70a6b-5bda-4deb-a323-795170272ba5',
    availableResolutions: ['720p', '480p', '360p', '240p'],
    qualities: [
      { label: 'Auto', src: 'https://vz-06af7a96-1ff.b-cdn.net/86f70a6b-5bda-4deb-a323-795170272ba5/playlist.m3u8' },
      { label: '720p', height: 720, src: 'https://vz-06af7a96-1ff.b-cdn.net/86f70a6b-5bda-4deb-a323-795170272ba5/720p/video.m3u8' },
      { label: '480p', height: 480, src: 'https://vz-06af7a96-1ff.b-cdn.net/86f70a6b-5bda-4deb-a323-795170272ba5/480p/video.m3u8' },
      { label: '360p', height: 360, src: 'https://vz-06af7a96-1ff.b-cdn.net/86f70a6b-5bda-4deb-a323-795170272ba5/360p/video.m3u8' },
      { label: '240p', height: 240, src: 'https://vz-06af7a96-1ff.b-cdn.net/86f70a6b-5bda-4deb-a323-795170272ba5/240p/video.m3u8' },
    ],
    viewCount: 0,
    likeCount: 0,
    commentCount: 0,
    shareCount: 0,
    saveCount: 0,
    hashtags: ['xhare', 'creative'],
    soundId: 'snd_vindula',
    publishedAt: iso(0, 20000),
    isPinned: false,
  },
];

/* ---------------------------------------------------------------------------
 * Sounds
 * ------------------------------------------------------------------------- */

export const sounds: SoundView[] = [
  {
    id: 'snd_sahan',
    title: 'Xhare Launch Theme',
    artist: 'Sahan Nawarathne',
    coverUrl: '/icon.png',
    audioUrl: '/Dark.mp4',
    durationMs: 6000,
    original: true,
    useCount: 0,
  },
  {
    id: 'snd_vindula',
    title: 'Original Sound — Vindula',
    artist: 'Vindula',
    coverUrl: '/icon.png',
    audioUrl: '/Light.mp4',
    durationMs: 6000,
    original: true,
    useCount: 0,
  },
];

/* ---------------------------------------------------------------------------
 * Comments (Clean start)
 * ------------------------------------------------------------------------- */

export const comments: CommentView[] = [];

/* ---------------------------------------------------------------------------
 * Notifications
 * ------------------------------------------------------------------------- */

export const notifications: NotificationView[] = [
  {
    id: 'n1',
    type: NotificationType.SYSTEM,
    actorId: null,
    title: 'Welcome to Xhare! 🎉',
    body: 'Welcome to Xhare! Your creator workspace, storage, and Google Sign-In experience are ready. Tap to view your welcome letter & platform guide.',
    read: false,
    createdAt: iso(0, 60000),
  },
  {
    id: 'n2',
    type: NotificationType.SYSTEM,
    actorId: null,
    title: 'Xhare Official Welcome Video Message 🎬',
    body: 'Watch the official Xhare welcome video broadcast to discover HD cinema, communities, and monetization.',
    videoUrl: '/Dark.mp4',
    isVideoMessage: true,
    read: false,
    createdAt: iso(0, 120000),
  },
];

/* ---------------------------------------------------------------------------
 * Conversations + Messages
 * ------------------------------------------------------------------------- */

export const conversations: ConversationView[] = [
  {
    id: 'conv_welcome',
    participantIds: ['usr_sahan', 'usr_vindula'],
    lastMessageAt: iso(0, 3600000),
    unreadCount: 0,
  },
];

export const messages: MessageView[] = [
  {
    id: 'm1',
    conversationId: 'conv_welcome',
    senderId: 'usr_sahan',
    type: MessageType.TEXT,
    body: 'Welcome to Xhare!',
    createdAt: iso(0, 7200000),
  },
];

/* ---------------------------------------------------------------------------
 * Playlists
 * ------------------------------------------------------------------------- */

export const playlists: PlaylistView[] = [
  {
    id: 'pl1',
    userId: 'usr_sahan',
    name: 'Featured on Xhare',
    description: 'Clean showcase videos on Xhare.',
    coverUrl: '/images/og-image.jpg',
    itemCount: videos.length,
    videoIds: videos.map((v) => v.id),
  },
];

/* ---------------------------------------------------------------------------
 * Categories
 * ------------------------------------------------------------------------- */

const CATEGORY_DEFS: ReadonlyArray<{ name: string; icon: CategoryView['icon'] }> = [
  { name: 'Featured', icon: 'sparkles' },
  { name: 'Tech', icon: 'grid' },
  { name: 'Music', icon: 'music' },
  { name: 'Travel', icon: 'explore' },
  { name: 'Vlogs', icon: 'live' },
  { name: 'Creative', icon: 'image' },
];

export const categories: CategoryView[] = CATEGORY_DEFS.map((def, index) => ({
  id: `cat${index + 1}`,
  name: def.name,
  icon: def.icon,
  videoCount: index === 0 ? videos.length : 0,
  thumbnailUrl: '/images/og-image.jpg',
}));

/* ---------------------------------------------------------------------------
 * Live streams
 * ------------------------------------------------------------------------- */

export const liveStreams: LiveStreamView[] = [];

/* ---------------------------------------------------------------------------
 * Stories
 * ------------------------------------------------------------------------- */

export const stories: StoryView[] = [];
