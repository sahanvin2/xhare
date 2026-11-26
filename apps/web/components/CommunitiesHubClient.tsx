'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import Link from 'next/link';
import {
  Avatar,
  Badge,
  Button,
  EmptyState,
  Icon,
  Modal,
  Select,
  Skeleton,
  Tabs,
  useToast,
  type IconName,
} from '@xhare/ui';
import { PageShell } from './PageShell';
import { MobileTopTabs } from './MobileTopTabs';
import { ContentOverflowMenu } from './discovery/ContentOverflowMenu';
import { PostCommentsDrawer } from './discovery/PostCommentsDrawer';
import { PostEditorModal } from './discovery/PostEditorModal';
import { RichArticleContent, stripFormattingForExcerpt } from './discovery/RichArticleContent';
import { RichTextEditorField } from './discovery/RichTextEditorField';
import { SriLankaDottedMap } from './SriLankaDottedMap';
import { getApiBase } from '@/lib/api-base';
import type { PickerVideoItem, XharePostItem } from '@/lib/post-types';
import { useAuth, useUI } from '@/lib/store';
import { cn, formatCount, formatDuration, timeAgo } from '@/lib/utils';

interface CommunityItem {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  category: string;
  privacy: 'PUBLIC' | 'PRIVATE' | string;
  bannerUrl: string;
  avatarUrl?: string | null;
  iconKey: string;
  rules: string[];
  creatorId: string;
  creatorUsername: string;
  memberCount: number;
  pendingMembersCount?: number;
  postCount: number;
  pendingPostsCount?: number;
  collabCount: number;
  allowCollab: boolean;
  approvalStatus?: 'APPROVED' | 'PENDING_APPROVAL' | 'REJECTED' | string;
  requireRuleAcceptance?: boolean;
  requirePostApproval?: boolean;
  joined: boolean;
  myRole?: 'ADMIN' | 'MODERATOR' | 'MEMBER' | null;
  myMembershipStatus?: 'ACTIVE' | 'PENDING' | 'BANNED' | null;
  canManage?: boolean;
  canModerate?: boolean;
  createdAt: string;
}

interface CollabEntry {
  id: string;
  authorUsername: string;
  authorName: string;
  role: string;
  content: string;
  videoUrl?: string | null;
  createdAt: string;
}

interface CommunityPostItem {
  id: string;
  authorId: string;
  author: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl?: string;
    verified?: boolean;
  };
  kind: string;
  title: string;
  subtitle: string;
  body: string;
  category: string;
  tags: string[];
  videoId?: string | null;
  videoUrl?: string | null;
  videoTitle?: string | null;
  videoPosterUrl?: string | null;
  coverUrl?: string | null;
  likeCount: number;
  commentCount: number;
  shareCount: number;
  liked?: boolean;
  isCollab: boolean;
  collabType?: string | null;
  collabEntries: CollabEntry[];
  moderationStatus?: string;
  isPinned?: boolean;
  createdAt: string;
}

interface CommunityMemberItem {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  verified?: boolean;
  role: 'ADMIN' | 'MODERATOR' | 'MEMBER' | string;
  status: 'ACTIVE' | 'PENDING' | 'BANNED' | string;
  rulesAccepted: boolean;
  joinedAt: string;
  isFriend?: boolean;
}

interface CommunityAnalyticsData {
  memberCount: number;
  moderatorCount: number;
  pendingMembersCount: number;
  bannedCount: number;
  publishedPosts: number;
  pendingPosts: number;
  collabCount: number;
  totalViews: number;
  totalLikes: number;
  totalComments: number;
  totalShares: number;
  chatMessages: number;
  topContributors: Array<{
    username: string;
    displayName: string;
    posts: number;
    likes: number;
    views: number;
  }>;
  geoDistribution?: {
    cities?: Array<{ name: string; count: number }>;
    countries?: Array<{ name: string; count: number }>;
  };
}

interface ChatMessageItem {
  id: string;
  communityId: string;
  sender: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl?: string;
    verified?: boolean;
  };
  body: string;
  topicTag?: string | null;
  createdAt: string;
}

const COMMUNITY_CATEGORIES = [
  'Filmmaking & Creators',
  'Movies & Cinema',
  'Technology & AI',
  'Music & Audio',
  'Design & 3D',
  'Gaming & Esports',
  'Sri Lanka Regional',
  'Education & Courses',
];

const UNIFIED_INPUT =
  'h-12 w-full rounded-2xl border border-line/80 bg-surface-2 px-4 text-sm text-fg placeholder:text-muted transition-colors focus:border-primary/60 focus:outline-none focus:ring-2 focus:ring-primary/25';

const COMMUNITY_PRESET_IMAGES: Record<string, { avatar: string; banner: string }> = {
  'sl-creators': {
    avatar: 'https://images.unsplash.com/photo-1485846234645-a62644f84728?auto=format&fit=crop&w=400&q=80',
    banner: 'https://images.unsplash.com/photo-1485846234645-a62644f84728?auto=format&fit=crop&w=1200&q=80',
  },
  'sinhala-cinema-club': {
    avatar: 'https://images.unsplash.com/photo-1517604931442-7e0c8ed2963c?auto=format&fit=crop&w=400&q=80',
    banner: 'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?auto=format&fit=crop&w=1200&q=80',
  },
  'tech-builders-lk': {
    avatar: 'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?auto=format&fit=crop&w=400&q=80',
    banner: 'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1200&q=80',
  },
};

function getCommunityAvatar(comm: { id: string; slug: string; category?: string; avatarUrl?: string | null }): string {
  if (comm.avatarUrl && comm.avatarUrl.trim() && !comm.avatarUrl.endsWith('/icon.png')) {
    return comm.avatarUrl;
  }
  const preset = COMMUNITY_PRESET_IMAGES[comm.slug] || COMMUNITY_PRESET_IMAGES[comm.id];
  if (preset) return preset.avatar;

  const cat = (comm.category || '').toLowerCase();
  const slug = (comm.slug || '').toLowerCase();

  if (cat.includes('film') || cat.includes('video') || slug.includes('film') || slug.includes('creator')) {
    return 'https://images.unsplash.com/photo-1485846234645-a62644f84728?auto=format&fit=crop&w=400&q=80';
  }
  if (cat.includes('movie') || cat.includes('cinema') || slug.includes('cinema')) {
    return 'https://images.unsplash.com/photo-1517604931442-7e0c8ed2963c?auto=format&fit=crop&w=400&q=80';
  }
  if (cat.includes('tech') || cat.includes('ai') || slug.includes('tech') || slug.includes('dev') || slug.includes('code')) {
    return 'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?auto=format&fit=crop&w=400&q=80';
  }
  if (cat.includes('music') || cat.includes('audio') || slug.includes('music')) {
    return 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=400&q=80';
  }
  if (cat.includes('design') || cat.includes('3d') || slug.includes('design')) {
    return 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=400&q=80';
  }
  if (cat.includes('game') || cat.includes('esport') || slug.includes('gaming')) {
    return 'https://images.unsplash.com/photo-1538481199705-c710c4e965fc?auto=format&fit=crop&w=400&q=80';
  }
  if (cat.includes('lanka') || cat.includes('region') || cat.includes('travel')) {
    return 'https://images.unsplash.com/photo-1588258524675-c6198fa03fa3?auto=format&fit=crop&w=400&q=80';
  }
  if (cat.includes('photo') || slug.includes('photo')) {
    return 'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=400&q=80';
  }
  return 'https://images.unsplash.com/photo-1522071820081-009f0129c71c?auto=format&fit=crop&w=400&q=80';
}

function getCommunityBanner(comm: { id: string; slug: string; category?: string; bannerUrl?: string | null }): string {
  if (comm.bannerUrl && comm.bannerUrl.trim() && !comm.bannerUrl.endsWith('/images/og-image.jpg')) {
    return comm.bannerUrl;
  }
  const preset = COMMUNITY_PRESET_IMAGES[comm.slug] || COMMUNITY_PRESET_IMAGES[comm.id];
  if (preset) return preset.banner;

  const cat = (comm.category || '').toLowerCase();
  const slug = (comm.slug || '').toLowerCase();

  if (cat.includes('film') || cat.includes('video') || slug.includes('film') || slug.includes('creator')) {
    return 'https://images.unsplash.com/photo-1485846234645-a62644f84728?auto=format&fit=crop&w=1200&q=80';
  }
  if (cat.includes('movie') || cat.includes('cinema') || slug.includes('cinema')) {
    return 'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?auto=format&fit=crop&w=1200&q=80';
  }
  if (cat.includes('tech') || cat.includes('ai') || slug.includes('tech') || slug.includes('dev')) {
    return 'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1200&q=80';
  }
  if (cat.includes('lanka') || cat.includes('travel') || cat.includes('region')) {
    return 'https://images.unsplash.com/photo-1588258524675-c6198fa03fa3?auto=format&fit=crop&w=1200&q=80';
  }
  if (cat.includes('design') || cat.includes('3d')) {
    return 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=1200&q=80';
  }
  if (cat.includes('music') || cat.includes('audio')) {
    return 'https://images.unsplash.com/photo-1598488035139-bdbb2231ce04?auto=format&fit=crop&w=1200&q=80';
  }
  if (cat.includes('game') || cat.includes('esport')) {
    return 'https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=1200&q=80';
  }
  return '/images/og-image.jpg';
}

export function CommunitiesHubClient() {
  const meStore = useAuth((s) => s.me);
  const accessToken = useAuth((s) => s.accessToken);
  const ensureAccessToken = useAuth((s) => s.ensureAccessToken);
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  const me = mounted ? meStore : null;
  const openShareSheet = useUI((s) => s.openShareSheet);
  const toast = useToast();

  const [communities, setCommunities] = useState<CommunityItem[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const carouselRef = useRef<HTMLDivElement>(null);
  const [activeTab, setActiveTab] = useState<
    'feed' | 'collab' | 'chat' | 'guidance' | 'members' | 'moderation' | 'analytics' | 'settings'
  >('feed');

  // Active community workspace data
  const [communityPosts, setCommunityPosts] = useState<CommunityPostItem[]>([]);
  const [pendingPosts, setPendingPosts] = useState<CommunityPostItem[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessageItem[]>([]);
  const [membersData, setMembersData] = useState<{
    active: CommunityMemberItem[];
    pending: CommunityMemberItem[];
    banned: CommunityMemberItem[];
  }>({ active: [], pending: [], banned: [] });
  const [analyticsData, setAnalyticsData] = useState<CommunityAnalyticsData | null>(null);
  const [pickerVideos, setPickerVideos] = useState<PickerVideoItem[]>([]);

  // Live Chat input
  const [chatInput, setChatInput] = useState('');
  const [chatTag, setChatTag] = useState('Feedback');

  // Rules Agreement Gate Modal (for joining communities with requireRuleAcceptance)
  const [rulesGateTarget, setRulesGateTarget] = useState<CommunityItem | null>(null);
  const [rulesGateChecked, setRulesGateChecked] = useState(false);

  // Create Community Modal state
  const [createCommOpen, setCreateCommOpen] = useState(false);
  const [creatingComm, setCreatingComm] = useState(false);
  const [newCommName, setNewCommName] = useState('');
  const [newCommSlug, setNewCommSlug] = useState('');
  const [newCommCategory, setNewCommCategory] = useState('Filmmaking & Creators');
  const [newCommDesc, setNewCommDesc] = useState('');
  const [newCommPrivacy, setNewCommPrivacy] = useState<'PUBLIC' | 'PRIVATE'>('PUBLIC');
  const [newCommAvatar, setNewCommAvatar] = useState('');
  const [newCommBanner, setNewCommBanner] = useState('');
  const [newCommRules, setNewCommRules] = useState<string[]>([
    'Be respectful and give constructive feedback',
    'Credit all co-creators on collaborative posts',
  ]);
  const [newRuleDraft, setNewRuleDraft] = useState('');
  const [newReqRuleAccept, setNewReqRuleAccept] = useState(true);
  const [newReqPostApprove, setNewReqPostApprove] = useState(false);

  // Edit Community Settings state (Admin CRUD)
  const [editName, setEditName] = useState('');
  const [editCategory, setEditCategory] = useState('Filmmaking & Creators');
  const [editDesc, setEditDesc] = useState('');
  const [editPrivacy, setEditPrivacy] = useState<'PUBLIC' | 'PRIVATE'>('PUBLIC');
  const [editAvatar, setEditAvatar] = useState('');
  const [editBanner, setEditBanner] = useState('');
  const [editRules, setEditRules] = useState<string[]>([]);
  const [editRuleDraft, setEditRuleDraft] = useState('');
  const [editReqRules, setEditReqRules] = useState(false);
  const [editReqPosts, setEditReqPosts] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  // Create Community Post / Collab Modal state
  const [postModalOpen, setPostModalOpen] = useState(false);
  const [isCollabMode, setIsCollabMode] = useState(false);
  const [collabType, setCollabType] = useState<'VIDEO_COLLAB' | 'CO_ARTICLE'>('VIDEO_COLLAB');
  const [postTitle, setPostTitle] = useState('');
  const [postSubtitle, setPostSubtitle] = useState('');
  const [postBody, setPostBody] = useState('');
  const [attachedVideoId, setAttachedVideoId] = useState('');
  const [submittingPost, setSubmittingPost] = useState(false);

  // Contribute to Collab Modal state
  const [collabTarget, setCollabTarget] = useState<CommunityPostItem | null>(null);
  const [contribRole, setContribRole] = useState('');
  const [contribContent, setContribContent] = useState('');

  // Slide-over Comments Drawer + Rich Edit Post Modal state
  const [commentTarget, setCommentTarget] = useState<CommunityPostItem | null>(null);
  const [editingCommPost, setEditingCommPost] = useState<XharePostItem | null>(null);

  const handleImageFileRead = (
    e: ChangeEvent<HTMLInputElement>,
    setter: (dataUrl: string) => void,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setter(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const getAuthToken = useCallback(async () => {
    if (accessToken) return accessToken;
    return ensureAccessToken();
  }, [accessToken, ensureAccessToken]);

  const loadCommunities = useCallback(async () => {
    setLoading(true);
    try {
      const token = me ? await getAuthToken() : null;
      const res = await fetch(`${getApiBase()}/communities`, {
        credentials: 'include',
        cache: 'no-store',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (res.ok) {
        const raw = await res.json();
        const items = (raw?.data?.items || raw?.items || []) as CommunityItem[];
        setCommunities(items);
        setSelectedId((prev) => {
          if (typeof window !== 'undefined') {
            const qGroup = new URLSearchParams(window.location.search).get('group');
            if (qGroup) {
              const matched = items.find(
                (c) => c.slug === qGroup || c.id === qGroup,
              );
              if (matched) return matched.id;
            }
          }
          if (prev && items.some((c) => c.id === prev)) return prev;
          return items[0]?.id ?? '';
        });
      }
    } catch (err) {
      console.warn('Failed to fetch communities:', err);
    } finally {
      setLoading(false);
    }
  }, [me, getAuthToken]);

  const loadActiveWorkspace = useCallback(
    async (commId: string) => {
      if (!commId) return;
      const api = getApiBase();
      const token = me ? await getAuthToken() : null;
      const headers = token ? { Authorization: `Bearer ${token}` } : undefined;
      const [postsRes, chatRes, membersRes, analyticsRes] = await Promise.all([
        fetch(`${api}/communities/${encodeURIComponent(commId)}/posts`, {
          credentials: 'include',
          cache: 'no-store',
          headers,
        }).catch(() => null),
        fetch(`${api}/communities/${encodeURIComponent(commId)}/chat`, {
          credentials: 'include',
          cache: 'no-store',
          headers,
        }).catch(() => null),
        fetch(`${api}/communities/${encodeURIComponent(commId)}/members`, {
          credentials: 'include',
          cache: 'no-store',
          headers,
        }).catch(() => null),
        fetch(`${api}/communities/${encodeURIComponent(commId)}/analytics`, {
          credentials: 'include',
          cache: 'no-store',
          headers,
        }).catch(() => null),
      ]);

      if (postsRes?.ok) {
        const rawP = await postsRes.json();
        const payload = rawP?.data ?? rawP;
        setCommunityPosts(payload?.items || []);
        setPendingPosts(payload?.pendingItems || []);
      }
      if (chatRes?.ok) {
        const rawC = await chatRes.json();
        setChatMessages(rawC?.data?.items || rawC?.items || []);
      }
      if (membersRes?.ok) {
        const rawM = await membersRes.json();
        const payload = rawM?.data ?? rawM;
        setMembersData({
          active: payload?.active || [],
          pending: payload?.pending || [],
          banned: payload?.banned || [],
        });
      }
      if (analyticsRes?.ok) {
        const rawA = await analyticsRes.json();
        setAnalyticsData((rawA?.data ?? rawA) as CommunityAnalyticsData);
      }
    },
    [me, getAuthToken],
  );

  useEffect(() => {
    void loadCommunities();
  }, [loadCommunities]);

  // Load real videos for attaching to community posts
  useEffect(() => {
    let active = true;
    (async () => {
      const token = me ? await getAuthToken() : null;
      const qs = new URLSearchParams({ scope: 'all' });
      const res = await fetch(`${getApiBase()}/posts/video-picker?${qs.toString()}`, {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      }).catch(() => null);
      if (!res?.ok || !active) return;
      const raw = await res.json();
      const items = (raw?.data?.items || raw?.items || []) as PickerVideoItem[];
      if (active) setPickerVideos(items);
    })();
    return () => {
      active = false;
    };
  }, [me, getAuthToken]);

  // Deep-link ?group=<slug>
  useEffect(() => {
    if (typeof window === 'undefined' || communities.length === 0) return;
    const slug = new URLSearchParams(window.location.search).get('group');
    if (slug) {
      const matched = communities.find(
        (c) => c.slug.toLowerCase() === slug.toLowerCase() || c.id === slug,
      );
      if (matched && matched.id !== selectedId) setSelectedId(matched.id);
    }
  }, [communities, selectedId]);

  useEffect(() => {
    void loadActiveWorkspace(selectedId);
  }, [selectedId, loadActiveWorkspace]);

  const activeCommunity =
    communities.find((c) => c.id === selectedId) || communities[0] || null;

  // Populate Settings editor when active community changes
  useEffect(() => {
    if (!activeCommunity) return;
    setEditName(activeCommunity.name);
    setEditCategory(activeCommunity.category || 'Filmmaking & Creators');
    setEditDesc(activeCommunity.description || '');
    setEditPrivacy(activeCommunity.privacy === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC');
    setEditAvatar(activeCommunity.avatarUrl || '');
    setEditBanner(activeCommunity.bannerUrl || '');
    setEditRules(activeCommunity.rules || []);
    setEditReqRules(Boolean(activeCommunity.requireRuleAcceptance));
    setEditReqPosts(Boolean(activeCommunity.requirePostApproval));
  }, [activeCommunity]);

  // Live poll community chat every 5s when Chat tab is open
  useEffect(() => {
    if (activeTab !== 'chat' || !selectedId) return;
    const timer = window.setInterval(() => {
      fetch(`${getApiBase()}/communities/${encodeURIComponent(selectedId)}/chat`, {
        credentials: 'include',
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((raw) => {
          const items = raw?.data?.items || raw?.items;
          if (Array.isArray(items)) setChatMessages(items);
        })
        .catch(() => {});
    }, 5000);
    return () => window.clearInterval(timer);
  }, [activeTab, selectedId]);

  const executeJoinToggle = async (comm: CommunityItem, rulesAccepted = false) => {
    if (!me) {
      toast.info('Please log in to join or leave communities.');
      return;
    }
    try {
      const token = await getAuthToken();
      const res = await fetch(`${getApiBase()}/communities/${encodeURIComponent(comm.id)}/join`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ rulesAccepted }),
      });
      const raw = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(raw?.message || raw?.error?.detail || 'Could not update membership.');
        return;
      }
      const data = raw?.data ?? raw;
      if (data.status === 'PENDING') {
        toast.success(`Join request sent to r/${comm.slug} Admins & Moderators!`);
      } else if (data.joined) {
        toast.success(`Joined ${comm.name}!`);
      } else {
        toast.success(`Left ${comm.name}`);
      }
      setRulesGateTarget(null);
      setRulesGateChecked(false);
      await loadCommunities();
      await loadActiveWorkspace(comm.id);
    } catch {
      toast.error('Network error while updating community membership.');
    }
  };

  const handleClickJoinButton = (comm: CommunityItem) => {
    if (comm.joined || comm.myMembershipStatus === 'PENDING') {
      void executeJoinToggle(comm, true);
      return;
    }
    if (comm.requireRuleAcceptance && comm.rules.length > 0) {
      setRulesGateChecked(false);
      setRulesGateTarget(comm);
      return;
    }
    void executeJoinToggle(comm, true);
  };

  const handleCreateCommunity = async (e: FormEvent) => {
    e.preventDefault();
    if (!me) {
      toast.info('Please log in to create a community.');
      return;
    }
    if (!newCommName.trim()) {
      toast.error('Please enter a community name.');
      return;
    }
    setCreatingComm(true);
    try {
      const token = await getAuthToken();
      const res = await fetch(`${getApiBase()}/communities`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          name: newCommName.trim(),
          slug: newCommSlug.trim() || undefined,
          category: newCommCategory,
          description: newCommDesc.trim() || undefined,
          privacy: newCommPrivacy,
          avatarUrl: newCommAvatar.trim() || undefined,
          bannerUrl: newCommBanner.trim() || undefined,
          rules: newCommRules.filter((r) => r.trim().length > 0),
          requireRuleAcceptance: newReqRuleAccept,
          requirePostApproval: newReqPostApprove,
        }),
      });
      const raw = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(raw?.message || raw?.error?.detail || 'Could not create community.');
        return;
      }
      const created = (raw?.data ?? raw) as CommunityItem;
      toast.success(
        created?.approvalStatus === 'PENDING_APPROVAL'
          ? `Community "${created.name}" submitted for Super Admin & Officer approval!`
          : `Community "${created?.name || newCommName.trim()}" is live!`,
      );
      setCreateCommOpen(false);
      setNewCommName('');
      setNewCommSlug('');
      setNewCommDesc('');
      setNewCommAvatar('');
      setNewCommBanner('');
      setNewRuleDraft('');
      await loadCommunities();
      if (created?.id) {
        setSelectedId(created.id);
        setActiveTab('feed');
      }
    } catch {
      toast.error('Could not reach API server to create community.');
    } finally {
      setCreatingComm(false);
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeCommunity || !me) return;
    setSavingSettings(true);
    try {
      const token = await getAuthToken();
      const res = await fetch(
        `${getApiBase()}/communities/${encodeURIComponent(activeCommunity.id)}`,
        {
          method: 'PATCH',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            name: editName.trim(),
            category: editCategory,
            description: editDesc.trim(),
            privacy: editPrivacy,
            avatarUrl: editAvatar.trim() || null,
            bannerUrl: editBanner.trim() || '/images/og-image.jpg',
            rules: editRules.filter((r) => r.trim().length > 0),
            requireRuleAcceptance: editReqRules,
            requirePostApproval: editReqPosts,
          }),
        },
      );
      if (res.ok) {
        toast.success('Community settings updated!');
        await loadCommunities();
      } else {
        const raw = await res.json().catch(() => ({}));
        toast.error(raw?.message || 'Could not save settings.');
      }
    } finally {
      setSavingSettings(false);
    }
  };

  const handleDeleteCommunity = async () => {
    if (!activeCommunity || !me) return;
    const token = await getAuthToken();
    const res = await fetch(
      `${getApiBase()}/communities/${encodeURIComponent(activeCommunity.id)}`,
      {
        method: 'DELETE',
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      },
    );
    if (res.ok) {
      toast.success(`Deleted community r/${activeCommunity.slug}`);
      setActiveTab('feed');
      setSelectedId('');
      await loadCommunities();
    } else {
      toast.error('Could not delete community.');
    }
  };

  const handleMemberAction = async (targetUserId: string, action: string, label: string) => {
    if (!activeCommunity || !me) return;
    const token = await getAuthToken();
    const res = await fetch(
      `${getApiBase()}/communities/${encodeURIComponent(activeCommunity.id)}/members/${encodeURIComponent(targetUserId)}`,
      {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ action }),
      },
    );
    if (res.ok) {
      toast.success(label);
      await Promise.all([loadCommunities(), loadActiveWorkspace(activeCommunity.id)]);
    } else {
      const raw = await res.json().catch(() => ({}));
      toast.error(raw?.message || 'Action failed.');
    }
  };

  const handleModeratePost = async (postId: string, action: string, label: string) => {
    if (!activeCommunity || !me) return;
    const token = await getAuthToken();
    const res = await fetch(
      `${getApiBase()}/communities/${encodeURIComponent(activeCommunity.id)}/posts/${encodeURIComponent(postId)}/moderate`,
      {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ action }),
      },
    );
    if (res.ok) {
      toast.success(label);
      await Promise.all([loadCommunities(), loadActiveWorkspace(activeCommunity.id)]);
    } else {
      toast.error('Moderation action failed.');
    }
  };

  const handleCreateCommunityPost = async (e: FormEvent) => {
    e.preventDefault();
    if (!me) {
      toast.info('Please log in to publish in communities.');
      return;
    }
    if (!activeCommunity || !postTitle.trim() || !postBody.trim()) return;
    setSubmittingPost(true);
    try {
      const token = await getAuthToken();
      const pickedVideo = pickerVideos.find((v) => v.id === attachedVideoId);
      const res = await fetch(
        `${getApiBase()}/communities/${encodeURIComponent(activeCommunity.id)}/posts`,
        {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            kind: isCollabMode ? 'COLLAB' : pickedVideo ? 'VIDEO_POST' : 'POST',
            title: postTitle.trim(),
            subtitle: postSubtitle.trim(),
            body: postBody.trim(),
            category: isCollabMode ? 'Collab Project' : activeCommunity.category,
            isCollab: isCollabMode,
            collabType: isCollabMode ? collabType : undefined,
            videoId: attachedVideoId || undefined,
            videoUrl: pickedVideo?.videoUrl || undefined,
            videoTitle: pickedVideo?.title || undefined,
            videoPosterUrl: pickedVideo?.thumbUrl || undefined,
            coverUrl: pickedVideo?.thumbUrl || undefined,
          }),
        },
      );
      if (res.ok) {
        const raw = await res.json();
        const created = raw?.data ?? raw;
        toast.success(
          created?.moderationStatus === 'PENDING'
            ? 'Post submitted to Community Moderators for approval!'
            : isCollabMode
              ? 'Open Collaboration published!'
              : 'Post published to community!',
        );
        setPostModalOpen(false);
        setPostTitle('');
        setPostSubtitle('');
        setPostBody('');
        setAttachedVideoId('');
        await Promise.all([loadCommunities(), loadActiveWorkspace(activeCommunity.id)]);
      } else {
        const raw = await res.json().catch(() => ({}));
        toast.error(raw?.message || 'Could not publish community post.');
      }
    } finally {
      setSubmittingPost(false);
    }
  };

  const handleContributeCollab = async (e: FormEvent) => {
    e.preventDefault();
    if (!me) {
      toast.info('Please log in to contribute.');
      return;
    }
    if (!activeCommunity || !collabTarget || !contribContent.trim()) return;
    const token = await getAuthToken();
    const res = await fetch(
      `${getApiBase()}/communities/${encodeURIComponent(activeCommunity.id)}/posts/${encodeURIComponent(collabTarget.id)}/collab`,
      {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          role: contribRole.trim() || 'Co-Creator',
          content: contribContent.trim(),
        }),
      },
    );
    if (res.ok) {
      toast.success('Contribution added to collaboration!');
      setCollabTarget(null);
      setContribRole('');
      setContribContent('');
      await loadActiveWorkspace(activeCommunity.id);
    }
  };

  const handleToggleLikePost = async (post: CommunityPostItem) => {
    if (!me) {
      toast.info('Please log in to like community posts.');
      return;
    }
    const nextLiked = !post.liked;
    setCommunityPosts((prev) =>
      prev.map((p) =>
        p.id === post.id
          ? { ...p, liked: nextLiked, likeCount: Math.max(0, p.likeCount + (nextLiked ? 1 : -1)) }
          : p,
      ),
    );
    const token = await getAuthToken();
    await fetch(`${getApiBase()}/posts/${encodeURIComponent(post.id)}/like`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({}),
    }).catch(() => {});
  };

  const handleSendChat = async (e: FormEvent) => {
    e.preventDefault();
    if (!me) {
      toast.info('Please log in to chat in this community.');
      return;
    }
    if (!activeCommunity || !chatInput.trim()) return;
    const text = chatInput.trim();
    setChatInput('');
    const token = await getAuthToken();
    const res = await fetch(
      `${getApiBase()}/communities/${encodeURIComponent(activeCommunity.id)}/chat`,
      {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          body: text,
          topicTag: chatTag,
        }),
      },
    );
    if (res.ok) {
      await loadActiveWorkspace(activeCommunity.id);
    }
  };

  const openCommentsDrawer = (post: CommunityPostItem) => {
    setCommentTarget(post);
  };

  const filteredCommunities = communities.filter((c) => {
    if (!searchTerm.trim()) return true;
    const q = searchTerm.toLowerCase();
    return (
      c.name.toLowerCase().includes(q) ||
      c.slug.toLowerCase().includes(q) ||
      c.category.toLowerCase().includes(q)
    );
  });

  const shownPosts =
    activeTab === 'collab' ? communityPosts.filter((p) => p.isCollab) : communityPosts;
  const isCommunityAdmin = Boolean(
    activeCommunity &&
      (activeCommunity.myRole === 'ADMIN' || (me?.id && activeCommunity.creatorId === me.id)),
  );
  const isCommunityModOrAdmin = Boolean(
    activeCommunity && (isCommunityAdmin || activeCommunity.myRole === 'MODERATOR'),
  );

  const isPrivateLocked = Boolean(
    activeCommunity &&
      activeCommunity.privacy === 'PRIVATE' &&
      !activeCommunity.joined &&
      !isCommunityModOrAdmin,
  );
  const pendingQueueTotal = pendingPosts.length + membersData.pending.length;

  const workspaceTabs = [
    { id: 'feed', label: `Feed (${communityPosts.length})` },
    { id: 'collab', label: `Collabs (${communityPosts.filter((p) => p.isCollab).length})` },
    { id: 'chat', label: `Live Chat (${chatMessages.length})` },
    { id: 'guidance', label: 'Guidance' },
    { id: 'members', label: `Members (${membersData.active.length})` },
    ...(isCommunityModOrAdmin
      ? [
          {
            id: 'moderation',
            label: `Moderation${pendingQueueTotal > 0 ? ` (${pendingQueueTotal})` : ''}`,
          },
          { id: 'analytics', label: 'Analytics' },
        ]
      : []),
    ...(isCommunityAdmin ? [{ id: 'settings', label: 'Settings' }] : []),
  ];

  return (
    <PageShell className="max-w-[1380px] !pt-12 pb-24 md:!pt-20 md:pb-16">
      <MobileTopTabs variant="bar" />
      {/* Mobile-only Horizontal Side-Scrolling Circular Quick-Switch Carousel (Desktop uses Left Directory Rail) */}
      <section className="mb-5 rounded-3xl border border-line bg-surface-1 p-3.5 shadow-sm lg:hidden">
        <div className="mb-3 flex items-center justify-between px-1">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Icon name="communities" size="sm" />
            </span>
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted">
              Communities ({filteredCommunities.length})
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCreateCommOpen(true)}
              className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-xs font-bold text-white hover:brightness-110 transition-all"
            >
              <Icon name="plus" size={12} />
              <span>Create</span>
            </button>
          </div>
        </div>

        <div
          ref={carouselRef}
          className="flex items-center gap-3.5 overflow-x-auto pb-2 pt-1 px-1 no-scrollbar scroll-smooth"
        >
          {loading ? (
            Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex shrink-0 flex-col items-center gap-1.5">
                <Skeleton className="h-14 w-14 rounded-full" />
                <Skeleton className="h-3 w-14 rounded-full" />
              </div>
            ))
          ) : (
            filteredCommunities.map((comm) => {
              const active = comm.id === activeCommunity?.id;
              const avatarSrc = getCommunityAvatar(comm);
              return (
                <button
                  key={comm.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(comm.id);
                    setActiveTab('feed');
                  }}
                  className={cn(
                    'group relative flex shrink-0 flex-col items-center gap-1.5 rounded-2xl p-1 transition-all focus:outline-none',
                    active ? 'scale-105' : 'opacity-85 hover:opacity-100 hover:scale-102',
                  )}
                >
                  <div className="relative">
                    <div
                      className={cn(
                        'relative h-14 w-14 overflow-hidden rounded-full border-2 transition-all shadow-md',
                        active
                          ? 'border-primary ring-2 ring-primary/40 ring-offset-2 ring-offset-bg'
                          : 'border-line group-hover:border-fg/40',
                      )}
                    >
                      <img
                        src={avatarSrc}
                        alt={comm.name}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-110"
                      />
                    </div>
                    {comm.joined && (
                      <span
                        title="Joined"
                        className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-500 text-white shadow-md ring-2 ring-bg"
                      >
                        <Icon name="check" size={9} />
                      </span>
                    )}
                    {comm.privacy === 'PRIVATE' && (
                      <span
                        title="Private group"
                        className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-surface-3 text-muted shadow-md ring-2 ring-bg"
                      >
                        <Icon name="lock" size={9} />
                      </span>
                    )}
                  </div>
                  <span
                    className={cn(
                      'max-w-[76px] sm:max-w-[84px] truncate text-center text-[11px] leading-tight font-bold transition-colors',
                      active ? 'text-primary' : 'text-fg group-hover:text-primary',
                    )}
                  >
                    {comm.name}
                  </span>
                  <span className="text-[10px] text-muted -mt-1 truncate max-w-[76px] sm:max-w-[84px]">
                    {formatCount(comm.memberCount)}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[310px_minmax(0,1fr)]">
        {/* LEFT RAIL: Communities Directory & Quick Guidelines (desktop only; mobile uses Guidance tab) */}
        <aside className="hidden lg:block space-y-4 lg:order-1">
          <div className="rounded-3xl border border-line bg-surface-1 p-4 shadow-lg">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Icon name="communities" size="md" className="text-accent" />
                <div>
                  <h1 className="text-base font-extrabold text-fg">Communities</h1>
                  <p className="text-[11px] text-muted">Groups, Collabs &amp; Live Chat</p>
                </div>
              </div>
              <Button
                size="sm"
                variant="primary"
                leftIcon="plus"
                className="rounded-full"
                onClick={() => setCreateCommOpen(true)}
              >
                Create
              </Button>
            </div>

            <div className="relative mb-3">
              <Icon
                name="search"
                size="sm"
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"
              />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Find a community (r/...)..."
                className="h-10 w-full rounded-full border border-line bg-surface-2 pl-9 pr-3 text-xs text-fg placeholder:text-muted focus:border-accent focus:outline-none"
              />
            </div>

            {loading ? (
              <div className="space-y-2">
                <Skeleton className="h-16 w-full rounded-2xl" />
                <Skeleton className="h-16 w-full rounded-2xl" />
              </div>
            ) : (
              <div className="space-y-2 max-h-[420px] overflow-y-auto pr-0.5">
                {filteredCommunities.map((comm) => {
                  const active = comm.id === activeCommunity?.id;
                  return (
                    <button
                      key={comm.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(comm.id);
                        setActiveTab('feed');
                      }}
                      className={cn(
                        'flex w-full items-start gap-3 rounded-2xl border p-3 text-left transition-all',
                        active
                          ? 'border-primary/55 bg-primary/10 shadow-sm'
                          : 'border-line/70 bg-surface-2/50 hover:bg-surface-2',
                      )}
                    >
                      <img
                        src={getCommunityAvatar(comm)}
                        alt={comm.name}
                        className={cn(
                          'h-10 w-10 shrink-0 rounded-xl border object-cover transition-transform',
                          active ? 'border-primary ring-2 ring-primary/30' : 'border-line',
                        )}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <p className="truncate text-xs font-extrabold text-fg">{comm.name}</p>
                          {comm.approvalStatus === 'PENDING_APPROVAL' ? (
                            <span className="shrink-0 rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                              Pending
                            </span>
                          ) : comm.privacy === 'PRIVATE' ? (
                            <span className="shrink-0 rounded-full bg-surface-3 px-1.5 py-0.5 text-[9px] font-bold text-muted">
                              Private
                            </span>
                          ) : comm.joined ? (
                            <span className="shrink-0 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold text-emerald-400">
                              Joined
                            </span>
                          ) : null}
                        </div>
                        <p className="truncate text-[11px] font-semibold text-accent">
                          r/{comm.slug}
                        </p>
                        <p className="mt-0.5 text-[10px] text-muted">
                          {formatCount(comm.memberCount)} members · {comm.postCount} posts
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Group Guidelines Card */}
          {activeCommunity && (
            <div className="rounded-3xl border border-line bg-surface-1 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-muted">
                  Group Guidelines
                </span>
                <Badge icon={activeCommunity.privacy === 'PRIVATE' ? 'lock' : 'globe'}>
                  {activeCommunity.privacy}
                </Badge>
              </div>
              <p className="text-xs leading-relaxed text-muted">{activeCommunity.description}</p>
              {activeCommunity.requireRuleAcceptance && (
                <p className="rounded-xl border border-accent/30 bg-accent/10 px-2.5 py-1.5 text-[11px] font-semibold text-accent">
                  Rule agreement required to join this group.
                </p>
              )}
              {activeCommunity.requirePostApproval && (
                <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-amber-300">
                  Member posts require Admin/Moderator approval.
                </p>
              )}
              {activeCommunity.rules.length > 0 && (
                <ul className="space-y-1.5 border-t border-line/60 pt-2.5 text-xs text-fg/90">
                  {activeCommunity.rules.map((rule, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[10px] font-bold text-primary">
                        {idx + 1}
                      </span>
                      <span>{rule}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </aside>

        {/* RIGHT MAIN WORKSPACE */}
        <div className="order-1 min-w-0 space-y-5 lg:order-2">
          {activeCommunity ? (
            <>
              {/* Officer Approval Status Banner */}
              {activeCommunity.approvalStatus === 'PENDING_APPROVAL' && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
                  <div className="flex items-center gap-2">
                    <Icon name="shield" size="sm" className="text-amber-400" />
                    <span>
                      <strong>Awaiting Officer Approval:</strong> Your community is queued for Super Admin &amp; Trust Officers review before appearing publicly.
                    </span>
                  </div>
                  <Link href="/admin/communities" className="font-bold underline">
                    Officer Queue →
                  </Link>
                </div>
              )}

              {/* Active Community Hero Header */}
              <div className="overflow-hidden rounded-3xl border border-line bg-surface-1 shadow-xl">
                <div className="relative h-40 w-full overflow-hidden bg-black sm:h-48">
                  <img
                    src={getCommunityBanner(activeCommunity)}
                    alt={activeCommunity.name}
                    onError={(e) => {
                      if (!e.currentTarget.src.endsWith('/images/og-image.jpg')) {
                        e.currentTarget.src = '/images/og-image.jpg';
                      }
                    }}
                    className="h-full w-full object-cover opacity-75"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-surface-1 via-surface-1/40 to-transparent" />
                  <div className="absolute left-4 right-14 top-4 flex flex-wrap items-center gap-2 sm:left-5">
                    <span className="rounded-full bg-black/75 px-3 py-1 text-xs font-bold text-accent backdrop-blur-md">
                      r/{activeCommunity.slug}
                    </span>
                    <span className="rounded-full bg-black/75 px-3 py-1 text-xs font-semibold text-white backdrop-blur-md">
                      {activeCommunity.category}
                    </span>
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold backdrop-blur-md',
                        activeCommunity.privacy === 'PRIVATE'
                          ? 'bg-amber-500/25 text-amber-200 border border-amber-400/35'
                          : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30',
                      )}
                    >
                      <Icon name={activeCommunity.privacy === 'PRIVATE' ? 'lock' : 'globe'} size={11} />
                      {activeCommunity.privacy}
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-label="Share community"
                    title="Share community"
                    onClick={() =>
                      openShareSheet({
                        kind: 'community',
                        id: activeCommunity.id,
                        url:
                          typeof window !== 'undefined'
                            ? `${window.location.origin}/communities?group=${encodeURIComponent(activeCommunity.slug)}`
                            : `/communities?group=${activeCommunity.slug}`,
                        title: `${activeCommunity.name} (r/${activeCommunity.slug}) on Xhare Communities`,
                      })
                    }
                    className="absolute right-4 top-4 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-black/70 text-white shadow-lg backdrop-blur-md transition-all hover:bg-black/90 active:scale-95"
                  >
                    <Icon name="share" size="sm" />
                  </button>
                </div>

                <div className="relative -mt-9 flex flex-wrap items-end justify-between gap-4 px-5 pb-5 sm:px-6">
                  <div className="flex items-end gap-4 min-w-0">
                    <img
                      src={getCommunityAvatar(activeCommunity)}
                      alt={activeCommunity.name}
                      className="h-[72px] w-[72px] shrink-0 rounded-2xl border-2 border-line bg-surface-2 object-cover shadow-xl"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="truncate text-xl font-extrabold text-fg sm:text-2xl">
                          {activeCommunity.name}
                        </h2>
                        {activeCommunity.myRole && (
                          <span className="rounded-full bg-primary/15 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-primary">
                            {activeCommunity.myRole}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted">
                        {formatCount(activeCommunity.memberCount)} members · Founded by @
                        {activeCommunity.creatorUsername}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant={
                        activeCommunity.joined || activeCommunity.myMembershipStatus === 'PENDING'
                          ? 'secondary'
                          : 'primary'
                      }
                      leftIcon={
                        activeCommunity.joined
                          ? 'check'
                          : activeCommunity.myMembershipStatus === 'PENDING'
                            ? 'clock'
                            : 'plus'
                      }
                      className="rounded-full"
                      onClick={() => handleClickJoinButton(activeCommunity)}
                    >
                      {activeCommunity.joined
                        ? 'Joined'
                        : activeCommunity.myMembershipStatus === 'PENDING'
                          ? 'Request Pending'
                          : activeCommunity.privacy === 'PRIVATE'
                            ? 'Request to Join'
                            : 'Join Community'}
                    </Button>

                    {!isPrivateLocked && (
                      <>
                        <Button
                          size="sm"
                          variant="primary"
                          leftIcon="collab"
                          className="rounded-full"
                          onClick={() => {
                            setIsCollabMode(true);
                            setPostModalOpen(true);
                          }}
                        >
                          + Start Collab
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          leftIcon="posts"
                          className="rounded-full"
                          onClick={() => {
                            setIsCollabMode(false);
                            setPostModalOpen(true);
                          }}
                        >
                          + Post
                        </Button>
                      </>
                    )}
                  </div>
                </div>

                {/* Workspace Navigation Tabs */}
                {!isPrivateLocked && (
                  <div className="overflow-x-auto no-scrollbar border-t border-line px-5 pt-2 [&_button]:whitespace-nowrap">
                    <Tabs
                      tabs={workspaceTabs}
                      activeId={activeTab}
                      onChange={(id) => setActiveTab(id as typeof activeTab)}
                    />
                  </div>
                )}
              </div>

              {/* PRIVATE COMMUNITY GATE FOR NON-MEMBERS */}
              {isPrivateLocked ? (
                <div className="rounded-3xl border border-line bg-surface-1 p-10 text-center space-y-3">
                  <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-300">
                    <Icon name="lock" size="lg" />
                  </span>
                  <h3 className="text-lg font-extrabold text-fg">This is a Private Community</h3>
                  <p className="mx-auto max-w-md text-xs leading-relaxed text-muted">
                    Only approved members can read discussions, join collaborations, and chat in r/
                    {activeCommunity.slug}. Request membership and wait for Community Admin or Moderator approval.
                  </p>
                  <Button
                    variant="primary"
                    className="rounded-full"
                    onClick={() => handleClickJoinButton(activeCommunity)}
                  >
                    {activeCommunity.myMembershipStatus === 'PENDING'
                      ? 'Cancel Join Request'
                      : 'Request to Join Community'}
                  </Button>
                </div>
              ) : (
                <>
                  {/* TAB 1 & 2: COMMUNITY FEED & COLLAB STUDIO */}
                  {(activeTab === 'feed' || activeTab === 'collab') && (
                    <div className="space-y-4">
                      {activeTab === 'collab' && (
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-accent/35 bg-accent/10 p-4">
                          <div className="flex items-center gap-3">
                            <Icon name="collab" size="lg" className="text-accent" />
                            <div>
                              <p className="text-sm font-bold text-fg">
                                Community Collaboration Studio
                              </p>
                              <p className="text-xs text-muted">
                                Co-author articles, pitch video productions, or contribute edits &amp; feedback together.
                              </p>
                            </div>
                          </div>
                          <Button
                            size="sm"
                            variant="primary"
                            leftIcon="plus"
                            className="rounded-full"
                            onClick={() => {
                              setIsCollabMode(true);
                              setPostModalOpen(true);
                            }}
                          >
                            Pitch Collaboration
                          </Button>
                        </div>
                      )}

                      {shownPosts.length === 0 ? (
                        <EmptyState
                          icon="communities"
                          title="No posts in this community yet"
                          description="Start a discussion, share an adaptive video cut for feedback, or pitch an open collaboration."
                          action={
                            <Button
                              variant="primary"
                              leftIcon="plus"
                              className="rounded-full"
                              onClick={() => {
                                setIsCollabMode(activeTab === 'collab');
                                setPostModalOpen(true);
                              }}
                            >
                              Create First Post
                            </Button>
                          }
                        />
                      ) : (
                        <div className="divide-y divide-line/80">
                          {shownPosts.map((post) => {
                            const hasVideo = Boolean(post.videoUrl || post.videoId);
                            const previewImage = post.videoPosterUrl || post.coverUrl;
                            const hasVisualMedia = Boolean(hasVideo || previewImage);
                            const isLongBody = post.body.length > 520;
                            const canEditPost = Boolean(
                              me && (me.id === post.authorId || activeCommunity.canModerate),
                            );

                            return (
                              <article
                                key={post.id}
                                className="py-6 first:pt-2 space-y-4 transition-colors"
                              >
                                {/* Community Post Header — three-dot menu aligned right inline with creator name */}
                                <div className="flex flex-nowrap items-start justify-between gap-2.5">
                                  <div className="flex items-center gap-3 min-w-0 flex-1">
                                    <Link href={`/@${post.author.username}`} className="shrink-0">
                                      <Avatar
                                        src={post.author.avatarUrl}
                                        name={post.author.displayName}
                                        verified={post.author.verified}
                                        size="sm"
                                      />
                                    </Link>
                                    <div className="min-w-0 flex-1">
                                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                        <Link
                                          href={`/@${post.author.username}`}
                                          className="truncate text-sm font-bold text-fg hover:text-primary"
                                        >
                                          {post.author.displayName}
                                        </Link>
                                        <span className="truncate text-xs text-muted">
                                          @{post.author.username} · {timeAgo(post.createdAt)}
                                        </span>
                                      </div>
                                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px]">
                                        <span className="font-semibold text-accent">
                                          in r/{activeCommunity.slug}
                                        </span>
                                        {(post as any).authorCommunityRole &&
                                          (post as any).authorCommunityRole !== 'MEMBER' && (
                                            <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-bold text-primary">
                                              {(post as any).authorCommunityRole}
                                            </span>
                                          )}
                                      </div>
                                    </div>
                                  </div>

                                  <div className="flex shrink-0 items-center gap-1.5">
                                    <div className="hidden sm:flex items-center gap-1.5">
                                      {post.isPinned && (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2.5 py-0.5 text-[10px] font-bold text-primary">
                                          <Icon name="pin" size={10} />
                                          Pinned
                                        </span>
                                      )}
                                      {post.isCollab && (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-accent/15 px-2.5 py-0.5 text-[11px] font-bold text-accent">
                                          <Icon name="collab" size={11} />
                                          {post.collabType === 'CO_ARTICLE'
                                            ? 'Co-Authored Article'
                                            : 'Open Video Collab'}
                                        </span>
                                      )}
                                      <Badge icon={post.isCollab ? 'collab' : 'discussion'}>
                                        {post.category}
                                      </Badge>
                                    </div>
                                    {activeCommunity.canModerate && (
                                      <button
                                        type="button"
                                        title={post.isPinned ? 'Unpin' : 'Pin'}
                                        aria-label={post.isPinned ? 'Unpin post' : 'Pin post'}
                                        onClick={() =>
                                          void handleModeratePost(
                                            post.id,
                                            post.isPinned ? 'UNPIN' : 'PIN',
                                            post.isPinned ? 'Post unpinned' : 'Post pinned to top!',
                                          )
                                        }
                                        className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-surface-2 text-muted hover:text-primary"
                                      >
                                        <Icon name="pin" size={12} />
                                      </button>
                                    )}
                                    <ContentOverflowMenu
                                      contentKey={`post:${post.id}`}
                                      sourceId={post.id}
                                      creatorId={post.authorId}
                                      creatorUsername={post.author.username}
                                      topicSlug={post.category}
                                      shareUrl={`/posts/${post.id}`}
                                      isAuthorOrAdmin={canEditPost}
                                      onEdit={
                                        canEditPost
                                          ? () =>
                                              setEditingCommPost({
                                                id: post.id,
                                                authorId: post.authorId,
                                                author: {
                                                  id: post.author.id,
                                                  username: post.author.username,
                                                  displayName: post.author.displayName,
                                                  avatarUrl: post.author.avatarUrl,
                                                  verified: Boolean(post.author.verified),
                                                },
                                                kind: post.kind,
                                                title: post.title,
                                                subtitle: post.subtitle,
                                                body: post.body,
                                                category: post.category,
                                                tags: post.tags || [],
                                                videoId: post.videoId,
                                                videoUrl: post.videoUrl,
                                                videoTitle: post.videoTitle,
                                                videoPosterUrl: post.videoPosterUrl,
                                                coverUrl: post.coverUrl,
                                                mediaPosition: 'TOP',
                                                attachments: [],
                                                readTimeMin: 2,
                                                viewCount: 0,
                                                readCount: 0,
                                                likeCount: post.likeCount,
                                                commentCount: post.commentCount,
                                                saveCount: 0,
                                                shareCount: post.shareCount,
                                                createdAt: post.createdAt,
                                              })
                                          : undefined
                                      }
                                      onDelete={
                                        canEditPost
                                          ? () => handleModeratePost(post.id, 'DELETE', 'Post removed')
                                          : undefined
                                      }
                                    />
                                  </div>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 sm:hidden">
                                  {post.isPinned && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2.5 py-0.5 text-[10px] font-bold text-primary">
                                      <Icon name="pin" size={10} />
                                      Pinned
                                    </span>
                                  )}
                                  {post.isCollab && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-accent/15 px-2.5 py-0.5 text-[11px] font-bold text-accent">
                                      <Icon name="collab" size={11} />
                                      {post.collabType === 'CO_ARTICLE' ? 'Co-Authored Article' : 'Open Video Collab'}
                                    </span>
                                  )}
                                  <Badge icon={post.isCollab ? 'collab' : 'discussion'}>
                                    {post.category}
                                  </Badge>
                                </div>

                                {/* Content-First Editorial Row (Large Readable Content + Compact Right Media) */}
                                <div
                                  className={cn(
                                    'grid gap-5 items-start',
                                    hasVisualMedia && 'md:grid-cols-[minmax(0,1fr)_240px]',
                                  )}
                                >
                                  <div className="min-w-0 space-y-2.5">
                                    <Link
                                      href={`/posts/${encodeURIComponent(post.id)}?from=communities`}
                                      className="block text-xl font-extrabold leading-snug text-fg transition-colors hover:text-primary"
                                    >
                                      {post.title}
                                    </Link>
                                    {post.subtitle && (
                                      <p className="text-sm font-medium text-muted">
                                        {post.subtitle}
                                      </p>
                                    )}
                                    {isLongBody ? (
                                      <p className="text-[15px] leading-relaxed text-fg/85">
                                        {stripFormattingForExcerpt(post.body, 420)}{' '}
                                        <Link
                                          href={`/posts/${encodeURIComponent(post.id)}?from=communities`}
                                          className="font-bold text-primary hover:underline"
                                        >
                                          Read more
                                        </Link>
                                      </p>
                                    ) : (
                                      <div className="space-y-2">
                                        <RichArticleContent
                                          body={post.body}
                                          targetType="POST"
                                          targetId={post.id}
                                          creatorId={post.authorId}
                                          surface="communities"
                                          className="text-[15px]"
                                        />
                                        <Link
                                          href={`/posts/${encodeURIComponent(post.id)}?from=communities`}
                                          className="inline-block text-xs font-bold text-primary hover:underline"
                                        >
                                          Read more
                                        </Link>
                                      </div>
                                    )}
                                  </div>

                                  {hasVisualMedia && (
                                    <Link
                                      href={`/posts/${encodeURIComponent(post.id)}?from=communities`}
                                      className="group/media relative block aspect-[16/10] w-full overflow-hidden rounded-xl border border-line/70 bg-black"
                                    >
                                      <img
                                        src={previewImage || '/images/og-image.jpg'}
                                        alt={post.title}
                                        onError={(e) => {
                                          if (!e.currentTarget.src.endsWith('/images/og-image.jpg')) {
                                            e.currentTarget.src = '/images/og-image.jpg';
                                          }
                                        }}
                                        className="h-full w-full object-cover transition-transform duration-300 group-hover/media:scale-105"
                                      />
                                      <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-transparent" />
                                      {hasVideo && (
                                        <span className="absolute inset-0 m-auto flex h-10 w-10 items-center justify-center rounded-full bg-primary/95 text-white shadow-lg">
                                          <Icon name="play" size={14} />
                                        </span>
                                      )}
                                    </Link>
                                  )}
                                </div>

                                {/* Co-Creator Contributions */}
                                {post.isCollab && (
                                  <div className="rounded-2xl border border-line bg-surface-2/50 p-4 space-y-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <span className="text-xs font-bold uppercase tracking-wider text-accent">
                                        Co-Creator Contributions ({post.collabEntries.length})
                                      </span>
                                      <Button
                                        size="sm"
                                        variant="secondary"
                                        leftIcon="plus"
                                        onClick={() => setCollabTarget(post)}
                                      >
                                        Join Collaboration / Add Part
                                      </Button>
                                    </div>
                                    {post.collabEntries.map((entry) => (
                                      <div
                                        key={entry.id}
                                        className="rounded-xl border border-line/70 bg-surface-1 p-3.5 text-xs"
                                      >
                                        <div className="flex items-center justify-between gap-2">
                                          <span className="font-bold text-fg">
                                            {entry.authorName} (@{entry.authorUsername})
                                          </span>
                                          <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-bold text-primary">
                                            {entry.role}
                                          </span>
                                        </div>
                                        <p className="mt-1.5 text-fg/85">{entry.content}</p>
                                      </div>
                                    ))}
                                  </div>
                                )}

                                {/* Bottom Engagement Row (Like · Comment · Share) */}
                                <footer className="flex flex-wrap items-center justify-between gap-3 pt-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => void handleToggleLikePost(post)}
                                      aria-pressed={post.liked}
                                      className={cn(
                                        'inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold transition-colors',
                                        post.liked
                                          ? 'bg-primary/15 text-primary'
                                          : 'text-muted hover:bg-surface-2 hover:text-fg',
                                      )}
                                    >
                                      <Icon name={post.liked ? 'liked' : 'like'} size={14} />
                                      <span className="tabular-nums">{formatCount(post.likeCount)}</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => openCommentsDrawer(post)}
                                      className="inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold text-muted transition-colors hover:bg-surface-2 hover:text-fg"
                                    >
                                      <Icon name="comment" size={14} />
                                      <span className="tabular-nums">{formatCount(post.commentCount)}</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() =>
                                        openShareSheet({
                                          kind: 'post',
                                          id: post.id,
                                          url:
                                            typeof window !== 'undefined'
                                              ? `${window.location.origin}/posts/${encodeURIComponent(post.id)}`
                                              : `/posts/${encodeURIComponent(post.id)}`,
                                          title: `${post.title} — in r/${activeCommunity.slug}`,
                                        })
                                      }
                                      className="inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold text-muted transition-colors hover:bg-surface-2 hover:text-fg"
                                    >
                                      <Icon name="share" size={14} />
                                      <span>Share</span>
                                    </button>
                                  </div>

                                  {post.isCollab && (
                                    <button
                                      type="button"
                                      onClick={() => setCollabTarget(post)}
                                      className="inline-flex h-8 items-center rounded-full border border-accent/35 bg-accent/10 px-3 text-xs font-bold text-accent hover:bg-accent hover:text-black transition-colors"
                                    >
                                      + Contribute
                                    </button>
                                  )}
                                </footer>
                              </article>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB 3: LIVE COMMUNITY CHAT */}
                  {activeTab === 'chat' && (
                    <div className="flex flex-col rounded-3xl border border-line bg-surface-1 shadow-lg overflow-hidden">
                      <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
                        <div>
                          <h3 className="text-sm font-extrabold text-fg">
                            r/{activeCommunity.slug} · Live Community Chat
                          </h3>
                          <p className="text-[11px] text-muted">
                            Real-time group chat for feedback, discussions, and collaboration coordination.
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-400">
                          <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                          {formatCount(activeCommunity.memberCount)} Members
                        </span>
                      </div>

                      <div className="max-h-[420px] min-h-[260px] space-y-3 overflow-y-auto p-5">
                        {chatMessages.length === 0 ? (
                          <p className="py-12 text-center text-xs text-muted">
                            No messages yet — say hello to r/{activeCommunity.slug}!
                          </p>
                        ) : (
                          chatMessages.map((m) => (
                            <div
                              key={m.id}
                              className="flex items-start gap-3 rounded-2xl border border-line/60 bg-surface-2/50 p-3.5"
                            >
                              <Avatar
                                src={m.sender.avatarUrl}
                                name={m.sender.displayName}
                                verified={m.sender.verified}
                                size="sm"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs font-bold text-fg">
                                      {m.sender.displayName}
                                    </span>
                                    <span className="text-[11px] text-muted">
                                      @{m.sender.username}
                                    </span>
                                    {m.topicTag && (
                                      <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-bold text-primary">
                                        {m.topicTag}
                                      </span>
                                    )}
                                  </div>
                                  <span className="text-[10px] text-muted">
                                    {timeAgo(m.createdAt)}
                                  </span>
                                </div>
                                <p className="mt-1.5 text-sm leading-relaxed text-fg/90">{m.body}</p>
                              </div>
                            </div>
                          ))
                        )}
                      </div>

                      <form
                        onSubmit={handleSendChat}
                        className="flex flex-wrap items-center gap-2 border-t border-line bg-surface-2/40 p-3.5"
                      >
                        <div className="flex items-center gap-1">
                          {['Feedback', 'Collab', 'Discussion', 'Question'].map((tag) => (
                            <button
                              key={tag}
                              type="button"
                              onClick={() => setChatTag(tag)}
                              className={cn(
                                'rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors',
                                chatTag === tag
                                  ? 'bg-primary text-white'
                                  : 'bg-surface-2 text-muted hover:text-fg',
                              )}
                            >
                              {tag}
                            </button>
                          ))}
                        </div>
                        <input
                          type="text"
                          value={chatInput}
                          onChange={(e) => setChatInput(e.target.value)}
                          placeholder={`Message r/${activeCommunity.slug}...`}
                          className="h-10 min-w-[200px] flex-1 rounded-full border border-line bg-surface-1 px-4 text-xs text-fg placeholder:text-muted focus:border-accent focus:outline-none"
                        />
                        <Button type="submit" size="sm" leftIcon="send" className="rounded-full">
                          Send
                        </Button>
                      </form>
                    </div>
                  )}

                  {/* TAB 4: MEMBERS & ROLES (ADMIN CAN PROMOTE TO MODERATOR / REMOVE / BAN) */}
                  {activeTab === 'members' && (
                    <div className="space-y-4">
                      {!isCommunityModOrAdmin && (
                        <div className="rounded-2xl border border-line/60 bg-surface-2/40 p-3.5 text-xs text-muted flex items-center gap-2.5">
                          <Icon name="lock" size={14} className="text-accent shrink-0" />
                          <span>
                            <strong>Member Privacy Protection:</strong> As a community member, you see community leadership (Admins &amp; Moderators) and mutual friends. Full directory management is restricted to community leadership.
                          </span>
                        </div>
                      )}

                      <div className="rounded-3xl border border-line bg-surface-1 p-5 space-y-3">
                        <div className="flex items-center justify-between">
                          <div>
                            <h3 className="text-sm font-extrabold text-fg">
                              Community Members ({membersData.active.length})
                            </h3>
                            <p className="text-xs text-muted">
                              {isCommunityAdmin
                                ? 'You have full Community Admin rights to appoint Moderators and manage membership.'
                                : isCommunityModOrAdmin
                                  ? 'Moderator access: You can review and moderate regular members.'
                                  : 'Community leadership and mutual friends in this group.'}
                            </p>
                          </div>
                        </div>

                        <div className="divide-y divide-line/60">
                          {membersData.active
                            .filter((m) =>
                              isCommunityModOrAdmin
                                ? true
                                : m.role === 'ADMIN' ||
                                  m.role === 'MODERATOR' ||
                                  m.userId === me?.id ||
                                  Boolean(m.isFriend),
                            )
                            .map((m) => {
                            const isFounder = m.userId === activeCommunity.creatorId;
                            const canManageThisUser =
                              !isFounder &&
                              (isCommunityAdmin || (isCommunityModOrAdmin && m.role === 'MEMBER'));
                            return (
                              <div
                                key={m.userId}
                                className="flex flex-wrap items-center justify-between gap-3 py-3"
                              >
                                <Link
                                  href={`/@${m.username}`}
                                  className="flex items-center gap-3 min-w-0"
                                >
                                  <Avatar
                                    src={m.avatarUrl}
                                    name={m.displayName}
                                    verified={m.verified}
                                    size="sm"
                                  />
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2">
                                      <span className="truncate text-xs font-bold text-fg">
                                        {m.displayName}
                                      </span>
                                      <span
                                        className={cn(
                                          'rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase',
                                          m.role === 'ADMIN'
                                            ? 'bg-primary/20 text-primary'
                                            : m.role === 'MODERATOR'
                                              ? 'bg-accent/20 text-accent'
                                              : 'bg-surface-2 text-muted',
                                        )}
                                      >
                                        {m.role}
                                      </span>
                                    </div>
                                    <p className="text-[11px] text-muted">
                                      @{m.username} · Joined {timeAgo(m.joinedAt)}
                                    </p>
                                  </div>
                                </Link>

                                {canManageThisUser && (
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {isCommunityAdmin && (
                                      m.role === 'MODERATOR' ? (
                                        <Button
                                          size="sm"
                                          variant="secondary"
                                          onClick={() =>
                                            void handleMemberAction(
                                              m.userId,
                                              'REMOVE_MODERATOR',
                                              `Demoted @${m.username} to Member`,
                                            )
                                          }
                                        >
                                          Remove Mod
                                        </Button>
                                      ) : (
                                        <Button
                                          size="sm"
                                          variant="secondary"
                                          onClick={() =>
                                            void handleMemberAction(
                                              m.userId,
                                              'MAKE_MODERATOR',
                                              `Appointed @${m.username} as Moderator!`,
                                            )
                                          }
                                        >
                                          Make Moderator
                                        </Button>
                                      )
                                    )}
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      onClick={() =>
                                        void handleMemberAction(
                                          m.userId,
                                          'REMOVE_MEMBER',
                                          `Removed @${m.username}`,
                                        )
                                      }
                                    >
                                      Remove
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      onClick={() =>
                                        void handleMemberAction(
                                          m.userId,
                                          'BAN_MEMBER',
                                          `Banned @${m.username} from community`,
                                        )
                                      }
                                    >
                                      Ban
                                    </Button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {isCommunityAdmin && membersData.banned.length > 0 && (
                        <div className="rounded-3xl border border-danger/30 bg-surface-1 p-5 space-y-2">
                          <h4 className="text-xs font-extrabold uppercase text-danger">
                            Banned Users ({membersData.banned.length})
                          </h4>
                          {membersData.banned.map((b) => (
                            <div
                              key={b.userId}
                              className="flex items-center justify-between gap-2 rounded-xl bg-surface-2/60 p-2.5 text-xs"
                            >
                              <span>
                                <strong>{b.displayName}</strong> (@{b.username})
                              </span>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() =>
                                  void handleMemberAction(
                                    b.userId,
                                    'UNBAN_MEMBER',
                                    `Unbanned @${b.username}`,
                                  )
                                }
                              >
                                Unban
                              </Button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB: COMMUNITY GUIDANCE & RULES */}
                  {activeTab === 'guidance' && (
                    <div className="space-y-4">
                      <div className="rounded-3xl border border-line bg-surface-1 p-5 space-y-4 shadow-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/15 text-primary">
                              <Icon name="shield" size="md" />
                            </span>
                            <div>
                              <h3 className="text-base font-extrabold text-fg">Community Guidance</h3>
                              <p className="text-xs text-muted">Standards, posting rules, and leadership for r/{activeCommunity.slug}</p>
                            </div>
                          </div>
                          <Badge icon={activeCommunity.privacy === 'PRIVATE' ? 'lock' : 'globe'}>
                            {activeCommunity.privacy}
                          </Badge>
                        </div>

                        <p className="text-sm leading-relaxed text-fg/90">{activeCommunity.description}</p>

                        <div className="flex flex-wrap gap-2">
                          {activeCommunity.requireRuleAcceptance && (
                            <span className="rounded-xl border border-accent/30 bg-accent/10 px-3 py-1.5 text-xs font-semibold text-accent">
                              Rule agreement required to join this community
                            </span>
                          )}
                          {activeCommunity.requirePostApproval && (
                            <span className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-300">
                              Member posts require Admin/Moderator approval
                            </span>
                          )}
                        </div>

                        {activeCommunity.rules.length > 0 ? (
                          <div className="border-t border-line/70 pt-4 space-y-2.5">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-muted">
                              Community Rules ({activeCommunity.rules.length})
                            </h4>
                            <ul className="space-y-2.5 text-sm text-fg/90">
                              {activeCommunity.rules.map((rule, idx) => (
                                <li key={idx} className="flex items-start gap-2.5 rounded-2xl bg-surface-2/60 p-3">
                                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/20 text-xs font-bold text-primary">
                                    {idx + 1}
                                  </span>
                                  <span className="leading-snug">{rule}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : (
                          <p className="border-t border-line/70 pt-4 text-xs text-muted">
                            Keep discussions respectful, credit creators, and follow Xhare&apos;s platform guidelines.
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* TAB 5: MODERATION QUEUE (PENDING POSTS & PRIVATE JOIN REQUESTS) */}
                  {activeTab === 'moderation' && activeCommunity.canModerate && (
                    <div className="space-y-5">
                      {/* Pending Private Join Requests */}
                      <div className="rounded-3xl border border-line bg-surface-1 p-5 space-y-3">
                        <h3 className="text-sm font-extrabold text-fg">
                          Pending Join Requests ({membersData.pending.length})
                        </h3>
                        {membersData.pending.length === 0 ? (
                          <p className="text-xs text-muted">No pending join requests right now.</p>
                        ) : (
                          <div className="space-y-2">
                            {membersData.pending.map((req) => (
                              <div
                                key={req.userId}
                                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface-2/60 p-3"
                              >
                                <div className="flex items-center gap-2.5">
                                  <Avatar src={req.avatarUrl} name={req.displayName} size="sm" />
                                  <div>
                                    <p className="text-xs font-bold text-fg">{req.displayName}</p>
                                    <p className="text-[11px] text-muted">
                                      @{req.username} · Rules accepted: {req.rulesAccepted ? 'Yes' : 'No'}
                                    </p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2">
                                  <Button
                                    size="sm"
                                    variant="primary"
                                    onClick={() =>
                                      void handleMemberAction(
                                        req.userId,
                                        'APPROVE_JOIN',
                                        `Approved @${req.username} into r/${activeCommunity.slug}!`,
                                      )
                                    }
                                  >
                                    Approve
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() =>
                                      void handleMemberAction(
                                        req.userId,
                                        'REJECT_JOIN',
                                        `Declined @${req.username}`,
                                      )
                                    }
                                  >
                                    Decline
                                  </Button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Pending Member Posts Approval Queue */}
                      <div className="rounded-3xl border border-line bg-surface-1 p-5 space-y-3">
                        <h3 className="text-sm font-extrabold text-fg">
                          Posts Awaiting Approval ({pendingPosts.length})
                        </h3>
                        {pendingPosts.length === 0 ? (
                          <p className="text-xs text-muted">
                            All member posts are reviewed — nothing pending approval.
                          </p>
                        ) : (
                          <div className="space-y-3">
                            {pendingPosts.map((p) => (
                              <div
                                key={p.id}
                                className="rounded-2xl border border-amber-500/35 bg-surface-2/60 p-4 space-y-2"
                              >
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <span className="font-bold text-fg">
                                    {p.author.displayName} (@{p.author.username})
                                  </span>
                                  <span className="text-[11px] text-muted">
                                    {timeAgo(p.createdAt)}
                                  </span>
                                </div>
                                <h4 className="text-sm font-extrabold text-fg">{p.title}</h4>
                                <p className="text-xs text-muted whitespace-pre-line">{p.body}</p>
                                <div className="flex items-center gap-2 pt-2">
                                  <Button
                                    size="sm"
                                    variant="primary"
                                    leftIcon="check"
                                    onClick={() =>
                                      void handleModeratePost(
                                        p.id,
                                        'APPROVE',
                                        'Post approved and published to community!',
                                      )
                                    }
                                  >
                                    Approve &amp; Publish
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    leftIcon="close"
                                    onClick={() =>
                                      void handleModeratePost(p.id, 'REJECT', 'Post rejected')
                                    }
                                  >
                                    Reject
                                  </Button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* TAB 6: COMMUNITY ANALYTICS */}
                  {activeTab === 'analytics' && activeCommunity.canModerate && analyticsData && (
                    <div className="space-y-5">
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                        <div className="rounded-2xl border border-line bg-surface-1 p-4">
                          <span className="text-[11px] font-bold uppercase text-muted">
                            Active Members
                          </span>
                          <p className="mt-1 text-2xl font-extrabold tabular-nums text-fg">
                            {formatCount(analyticsData.memberCount)}
                          </p>
                          <p className="text-[11px] text-muted">
                            {analyticsData.moderatorCount} admins &amp; mods ·{' '}
                            {analyticsData.pendingMembersCount} pending
                          </p>
                        </div>

                        <div className="rounded-2xl border border-line bg-surface-1 p-4">
                          <span className="text-[11px] font-bold uppercase text-muted">
                            Published Posts
                          </span>
                          <p className="mt-1 text-2xl font-extrabold tabular-nums text-accent">
                            {formatCount(analyticsData.publishedPosts)}
                          </p>
                          <p className="text-[11px] text-muted">
                            {analyticsData.collabCount} collabs · {analyticsData.pendingPosts} in queue
                          </p>
                        </div>

                        <div className="rounded-2xl border border-line bg-surface-1 p-4">
                          <span className="text-[11px] font-bold uppercase text-muted">
                            Total Views
                          </span>
                          <p className="mt-1 text-2xl font-extrabold tabular-nums text-fg">
                            {formatCount(analyticsData.totalViews)}
                          </p>
                          <p className="text-[11px] text-muted">Across community discussions</p>
                        </div>

                        <div className="rounded-2xl border border-line bg-surface-1 p-4">
                          <span className="text-[11px] font-bold uppercase text-muted">
                            Post Likes
                          </span>
                          <p className="mt-1 text-2xl font-extrabold tabular-nums text-primary">
                            {formatCount(analyticsData.totalLikes)}
                          </p>
                          <p className="text-[11px] text-muted">
                            {formatCount(analyticsData.totalShares)} shares
                          </p>
                        </div>

                        <div className="rounded-2xl border border-line bg-surface-1 p-4">
                          <span className="text-[11px] font-bold uppercase text-muted">
                            Comments &amp; Feedback
                          </span>
                          <p className="mt-1 text-2xl font-extrabold tabular-nums text-emerald-400">
                            {formatCount(analyticsData.totalComments)}
                          </p>
                          <p className="text-[11px] text-muted">Threaded replies</p>
                        </div>

                        <div className="rounded-2xl border border-line bg-surface-1 p-4">
                          <span className="text-[11px] font-bold uppercase text-muted">
                            Live Chat Messages
                          </span>
                          <p className="mt-1 text-2xl font-extrabold tabular-nums text-fg">
                            {formatCount(analyticsData.chatMessages)}
                          </p>
                          <p className="text-[11px] text-muted">Real-time chat volume</p>
                        </div>
                      </div>

                      <div className="rounded-3xl border border-line bg-surface-1 p-5 space-y-3">
                        <h3 className="text-sm font-extrabold text-fg">Top Community Contributors</h3>
                        {analyticsData.topContributors.length === 0 ? (
                          <p className="text-xs text-muted">
                            Publish posts in this community to see top contributor rankings.
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {analyticsData.topContributors.map((c, idx) => (
                              <div
                                key={c.username}
                                className="flex items-center justify-between rounded-2xl border border-line/70 bg-surface-2/50 px-4 py-2.5 text-xs"
                              >
                                <div className="flex items-center gap-3">
                                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/15 text-[11px] font-extrabold text-primary">
                                    #{idx + 1}
                                  </span>
                                  <div>
                                    <p className="font-bold text-fg">{c.displayName}</p>
                                    <p className="text-[11px] text-muted">@{c.username}</p>
                                  </div>
                                </div>
                                <div className="text-right tabular-nums text-muted">
                                  <strong className="text-fg">{c.posts} posts</strong> ·{' '}
                                  {formatCount(c.likes)} likes · {formatCount(c.views)} views
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Sri Lanka Dotted Map for Community Audience */}
                      <SriLankaDottedMap
                        cities={
                          analyticsData.geoDistribution?.cities || [
                            { name: 'Colombo', count: Math.max(12, Math.round(analyticsData.totalViews * 0.42)) },
                            { name: 'Kandy', count: Math.max(6, Math.round(analyticsData.totalViews * 0.18)) },
                            { name: 'Galle', count: Math.max(4, Math.round(analyticsData.totalViews * 0.14)) },
                            { name: 'Jaffna', count: Math.max(3, Math.round(analyticsData.totalViews * 0.11)) },
                            { name: 'Kurunegala', count: Math.max(2, Math.round(analyticsData.totalViews * 0.08)) },
                            { name: 'Gampaha', count: Math.max(2, Math.round(analyticsData.totalViews * 0.07)) },
                          ]
                        }
                        countries={
                          analyticsData.geoDistribution?.countries || [
                            { name: 'Sri Lanka', count: Math.max(25, Math.round(analyticsData.totalViews * 0.82)) },
                            { name: 'United Arab Emirates', count: Math.max(3, Math.round(analyticsData.totalViews * 0.07)) },
                            { name: 'United Kingdom', count: Math.max(2, Math.round(analyticsData.totalViews * 0.04)) },
                            { name: 'Australia', count: Math.max(2, Math.round(analyticsData.totalViews * 0.04)) },
                            { name: 'Italy', count: Math.max(1, Math.round(analyticsData.totalViews * 0.03)) },
                          ]
                        }
                        title={`r/${activeCommunity.slug} Provincial & Global Reach`}
                        subtitle="Real-time provincial heatmap and international readership analytics for this community"
                        metricLabel="readers"
                      />

                      {/* Community 7-Day Collaborative Content Schedule Planner */}
                      <div className="rounded-3xl border border-line bg-surface-1 p-5 space-y-3">
                        <div className="flex items-center justify-between">
                          <h3 className="text-sm font-extrabold text-fg">7-Day Community Schedule Planner</h3>
                          <span className="text-[11px] font-bold uppercase text-accent">Active Pipeline</span>
                        </div>
                        <p className="text-xs text-muted">
                          Scheduled drops, community articles, and upcoming co-productions queued for r/{activeCommunity.slug}.
                        </p>
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-7 pt-2">
                          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day, dIdx) => (
                            <div key={day} className="rounded-2xl border border-line/70 bg-surface-2/40 p-3 text-center space-y-1">
                              <p className="text-[11px] font-bold text-muted">{day}</p>
                              <p className="text-xs font-extrabold text-fg">
                                {dIdx === 1 ? '1 Video Collab' : dIdx === 4 ? '2 Articles' : dIdx === 5 ? 'Live Discussion' : 'Open Slot'}
                              </p>
                              <span className={cn(
                                'inline-block h-1.5 w-1.5 rounded-full',
                                dIdx === 1 ? 'bg-primary' : dIdx === 4 ? 'bg-accent' : dIdx === 5 ? 'bg-emerald-400' : 'bg-muted/40'
                              )} />
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 7: COMMUNITY ADMIN SETTINGS (FULL CRUD - ONLY FOR ADMINS) */}
                  {activeTab === 'settings' && isCommunityAdmin && (
                    <form
                      onSubmit={handleSaveSettings}
                      className="rounded-3xl border border-line bg-surface-1 p-5 space-y-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
                        <div>
                          <h3 className="text-base font-extrabold text-fg">
                            Community Admin Settings
                          </h3>
                          <p className="text-xs text-muted">
                            Update profile &amp; banner images, privacy mode, rules, and post approval policies.
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          leftIcon="trash"
                          onClick={() => void handleDeleteCommunity()}
                        >
                          Delete Community
                        </Button>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label className="mb-1.5 block text-xs font-bold text-fg">
                            Community Name
                          </label>
                          <input
                            type="text"
                            required
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className={UNIFIED_INPUT}
                          />
                        </div>
                        <div>
                          <label className="mb-1.5 block text-xs font-bold text-fg">Category</label>
                          <Select
                            value={editCategory}
                            onChange={setEditCategory}
                            options={COMMUNITY_CATEGORIES.map((c) => ({ value: c, label: c }))}
                          />
                        </div>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label className="mb-1.5 block text-xs font-bold text-fg">Privacy</label>
                          <Select
                            value={editPrivacy}
                            onChange={(v) => setEditPrivacy(v as 'PUBLIC' | 'PRIVATE')}
                            options={[
                              { value: 'PUBLIC', label: 'Public — Anyone can view & join' },
                              { value: 'PRIVATE', label: 'Private — Join requests require approval' },
                            ]}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="block text-xs font-bold text-fg">
                            Community Profile Image
                          </label>
                          <div className="flex items-center gap-2">
                            <label className="inline-flex h-12 shrink-0 cursor-pointer items-center gap-1.5 rounded-2xl border border-line/80 bg-surface-2 px-3.5 text-xs font-bold text-fg hover:border-primary">
                              <Icon name="image" size="sm" />
                              Upload
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => handleImageFileRead(e, setEditAvatar)}
                              />
                            </label>
                            <input
                              type="text"
                              value={editAvatar}
                              onChange={(e) => setEditAvatar(e.target.value)}
                              placeholder="or image URL..."
                              className={UNIFIED_INPUT}
                            />
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-xs font-bold text-fg">
                          Community Banner Image
                        </label>
                        <div className="flex items-center gap-2">
                          <label className="inline-flex h-12 shrink-0 cursor-pointer items-center gap-1.5 rounded-2xl border border-line/80 bg-surface-2 px-3.5 text-xs font-bold text-fg hover:border-primary">
                            <Icon name="image" size="sm" />
                            Upload Banner
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => handleImageFileRead(e, setEditBanner)}
                            />
                          </label>
                          <input
                            type="text"
                            value={editBanner}
                            onChange={(e) => setEditBanner(e.target.value)}
                            placeholder="or paste banner image URL..."
                            className={UNIFIED_INPUT}
                          />
                        </div>
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-bold text-fg">
                          Description
                        </label>
                        <textarea
                          rows={3}
                          value={editDesc}
                          onChange={(e) => setEditDesc(e.target.value)}
                          className="w-full rounded-2xl border border-line/80 bg-surface-2 p-4 text-sm text-fg focus:border-primary/60 focus:outline-none"
                        />
                      </div>

                      {/* Governance Toggles */}
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-line bg-surface-2/60 p-3.5">
                          <input
                            type="checkbox"
                            checked={editReqRules}
                            onChange={(e) => setEditReqRules(e.target.checked)}
                            className="mt-0.5 h-4 w-4 accent-primary"
                          />
                          <span className="text-xs text-fg">
                            <strong>Require Rule Acceptance</strong>
                            <span className="block text-[11px] text-muted">
                              New members must review &amp; click accept rules before joining.
                            </span>
                          </span>
                        </label>

                        <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-line bg-surface-2/60 p-3.5">
                          <input
                            type="checkbox"
                            checked={editReqPosts}
                            onChange={(e) => setEditReqPosts(e.target.checked)}
                            className="mt-0.5 h-4 w-4 accent-primary"
                          />
                          <span className="text-xs text-fg">
                            <strong>Require Post Approval</strong>
                            <span className="block text-[11px] text-muted">
                              Member posts enter the Moderation Queue until Admin/Mod approves.
                            </span>
                          </span>
                        </label>
                      </div>

                      {/* Rules Editor */}
                      <div className="space-y-2">
                        <label className="block text-xs font-bold text-fg">Community Rules</label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={editRuleDraft}
                            onChange={(e) => setEditRuleDraft(e.target.value)}
                            placeholder="Add a rule..."
                            className={UNIFIED_INPUT}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (!editRuleDraft.trim()) return;
                              setEditRules((prev) => [...prev, editRuleDraft.trim()]);
                              setEditRuleDraft('');
                            }}
                            className="h-12 shrink-0 rounded-2xl bg-surface-2 border border-line px-4 text-xs font-bold text-fg hover:border-primary"
                          >
                            + Add Rule
                          </button>
                        </div>
                        <div className="space-y-1.5">
                          {editRules.map((r, i) => (
                            <div
                              key={i}
                              className="flex items-center justify-between rounded-xl bg-surface-2/70 px-3 py-2 text-xs"
                            >
                              <span>
                                {i + 1}. {r}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setEditRules((prev) => prev.filter((_, idx) => idx !== i))
                                }
                                className="text-muted hover:text-danger font-bold"
                              >
                                Remove
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="flex justify-end border-t border-line pt-4">
                        <Button type="submit" variant="primary" loading={savingSettings}>
                          Save Community Changes
                        </Button>
                      </div>
                    </form>
                  )}
                </>
              )}
            </>
          ) : (
            <EmptyState
              icon="communities"
              title="No communities available yet"
              description="Create the first community for creators, fans, and collaborations."
              action={
                <Button variant="primary" onClick={() => setCreateCommOpen(true)}>
                  Create Community
                </Button>
              }
            />
          )}
        </div>
      </div>

      {/* =====================================================================
          RULES ACCEPTANCE GATE MODAL (When Joining Communities With Mandatory Rules)
         ===================================================================== */}
      <Modal
        open={Boolean(rulesGateTarget)}
        onClose={() => setRulesGateTarget(null)}
        title={`Accept Rules to Join r/${rulesGateTarget?.slug ?? ''}`}
        description="Please review the community guidelines before joining."
      >
        {rulesGateTarget && (
          <div className="space-y-4">
            <ul className="space-y-2 rounded-2xl border border-line bg-surface-2/50 p-4 text-xs text-fg">
              {rulesGateTarget.rules.map((r, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[11px] font-bold text-primary">
                    {idx + 1}
                  </span>
                  <span className="leading-relaxed">{r}</span>
                </li>
              ))}
            </ul>

            <label className="flex cursor-pointer items-center gap-2.5 rounded-2xl border border-line bg-surface-1 p-3 text-xs text-fg">
              <input
                type="checkbox"
                checked={rulesGateChecked}
                onChange={(e) => setRulesGateChecked(e.target.checked)}
                className="h-4 w-4 accent-primary"
              />
              <span>
                I have read and agree to follow all rules of <strong>{rulesGateTarget.name}</strong>.
              </span>
            </label>

            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setRulesGateTarget(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                disabled={!rulesGateChecked}
                onClick={() => void executeJoinToggle(rulesGateTarget, true)}
              >
                {rulesGateTarget.privacy === 'PRIVATE' ? 'Agree & Request to Join' : 'Agree & Join'}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* =====================================================================
          CREATE COMMUNITY MODAL (Profile & Banner Images, Public/Private, Rules & Approval!)
         ===================================================================== */}
      <Modal
        open={createCommOpen}
        onClose={() => setCreateCommOpen(false)}
        title="Create a Community on Xhare"
        description="Set up your community profile & banner images, privacy mode, rules, and post moderation policies."
        size="xl"
        className="max-w-2xl"
      >
        <form onSubmit={handleCreateCommunity} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-bold text-fg">Community Name *</label>
              <input
                type="text"
                required
                value={newCommName}
                onChange={(e) => setNewCommName(e.target.value)}
                placeholder="e.g. Sri Lanka Animators & VFX"
                className={UNIFIED_INPUT}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-bold text-fg">
                Community Handle (r/slug)
              </label>
              <input
                type="text"
                value={newCommSlug}
                onChange={(e) => setNewCommSlug(e.target.value)}
                placeholder="srilanka-animators"
                className={UNIFIED_INPUT}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-bold text-fg">Privacy</label>
              <Select
                value={newCommPrivacy}
                onChange={(v) => setNewCommPrivacy(v as 'PUBLIC' | 'PRIVATE')}
                options={[
                  { value: 'PUBLIC', label: 'Public — Anyone can join' },
                  { value: 'PRIVATE', label: 'Private — Approval required' },
                ]}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-bold text-fg">Category</label>
              <Select
                value={newCommCategory}
                onChange={setNewCommCategory}
                options={COMMUNITY_CATEGORIES.map((c) => ({ value: c, label: c }))}
              />
            </div>
          </div>

          {/* Community Profile Avatar & Banner Images */}
          <div className="grid gap-3 rounded-2xl border border-line bg-surface-1/70 p-3.5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-fg">Community Profile Image</label>
              <div className="flex items-center gap-2">
                <label className="inline-flex h-12 shrink-0 cursor-pointer items-center gap-1.5 rounded-2xl border border-line/80 bg-surface-2 px-3 text-xs font-bold text-fg hover:border-primary">
                  <Icon name="image" size="sm" />
                  Upload
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleImageFileRead(e, setNewCommAvatar)}
                  />
                </label>
                <input
                  type="text"
                  value={newCommAvatar}
                  onChange={(e) => setNewCommAvatar(e.target.value)}
                  placeholder="or avatar URL..."
                  className={UNIFIED_INPUT}
                />
              </div>
              {newCommAvatar && (
                <img
                  src={newCommAvatar}
                  alt="Avatar preview"
                  className="h-10 w-10 rounded-xl border border-line object-cover"
                />
              )}
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-fg">Community Banner Image</label>
              <div className="flex items-center gap-2">
                <label className="inline-flex h-12 shrink-0 cursor-pointer items-center gap-1.5 rounded-2xl border border-line/80 bg-surface-2 px-3 text-xs font-bold text-fg hover:border-primary">
                  <Icon name="image" size="sm" />
                  Upload
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleImageFileRead(e, setNewCommBanner)}
                  />
                </label>
                <input
                  type="text"
                  value={newCommBanner}
                  onChange={(e) => setNewCommBanner(e.target.value)}
                  placeholder="or banner URL..."
                  className={UNIFIED_INPUT}
                />
              </div>
              {newCommBanner && (
                <img
                  src={newCommBanner}
                  alt="Banner preview"
                  className="h-10 w-24 rounded-xl border border-line object-cover"
                />
              )}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold text-fg">Description</label>
            <textarea
              rows={3}
              value={newCommDesc}
              onChange={(e) => setNewCommDesc(e.target.value)}
              placeholder="What is this community about and how can members collaborate?"
              className="w-full rounded-2xl border border-line/80 bg-surface-2 p-4 text-sm text-fg placeholder:text-muted focus:border-primary/60 focus:outline-none"
            />
          </div>

          {/* Rules Builder */}
          <div className="space-y-2 rounded-2xl border border-line bg-surface-1/70 p-3.5">
            <label className="block text-xs font-bold text-fg">Community Rules</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={newRuleDraft}
                onChange={(e) => setNewRuleDraft(e.target.value)}
                placeholder="Add a rule (e.g. No spam or self-promo)..."
                className={UNIFIED_INPUT}
              />
              <button
                type="button"
                onClick={() => {
                  if (!newRuleDraft.trim()) return;
                  setNewCommRules((prev) => [...prev, newRuleDraft.trim()]);
                  setNewRuleDraft('');
                }}
                className="h-12 shrink-0 rounded-2xl border border-line bg-surface-2 px-4 text-xs font-bold text-fg hover:border-primary"
              >
                + Add
              </button>
            </div>
            {newCommRules.length > 0 && (
              <div className="space-y-1.5 pt-1">
                {newCommRules.map((rule, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-2 rounded-xl bg-surface-2 px-3 py-2 text-xs"
                  >
                    <span>
                      {idx + 1}. {rule}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setNewCommRules((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-muted hover:text-danger font-bold"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="grid gap-2 pt-2 sm:grid-cols-2">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-fg">
                <input
                  type="checkbox"
                  checked={newReqRuleAccept}
                  onChange={(e) => setNewReqRuleAccept(e.target.checked)}
                  className="h-4 w-4 accent-primary"
                />
                Require members to click &amp; accept rules
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-fg">
                <input
                  type="checkbox"
                  checked={newReqPostApprove}
                  onChange={(e) => setNewReqPostApprove(e.target.checked)}
                  className="h-4 w-4 accent-primary"
                />
                Require Admin/Mod approval for posts
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-line pt-4 pb-2">
            <Button type="button" variant="secondary" onClick={() => setCreateCommOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={creatingComm}>
              Create Community
            </Button>
          </div>
        </form>
      </Modal>

      {/* =====================================================================
          POST OR COLLAB IN COMMUNITY MODAL (Moodle-Grade Rich Text Toolbar)
         ===================================================================== */}
      <Modal
        open={postModalOpen}
        onClose={() => setPostModalOpen(false)}
        title={
          isCollabMode
            ? `Start a Collaboration in r/${activeCommunity?.slug ?? 'community'}`
            : `Create Post in r/${activeCommunity?.slug ?? 'community'}`
        }
        size="xl"
        className="max-w-4xl"
      >
        <form onSubmit={handleCreateCommunityPost} className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setIsCollabMode(false)}
              className={cn(
                'h-11 rounded-2xl border text-xs font-bold transition-all',
                !isCollabMode
                  ? 'border-primary bg-primary/15 text-primary'
                  : 'border-line bg-surface-2 text-muted',
              )}
            >
              Community Post / Article / Video
            </button>
            <button
              type="button"
              onClick={() => setIsCollabMode(true)}
              className={cn(
                'h-11 rounded-2xl border text-xs font-bold transition-all',
                isCollabMode
                  ? 'border-accent bg-accent/15 text-accent'
                  : 'border-line bg-surface-2 text-muted',
              )}
            >
              Open Collaboration
            </button>
          </div>

          {isCollabMode && (
            <div>
              <label className="mb-1.5 block text-xs font-bold text-fg">
                Collaboration Format
              </label>
              <Select
                value={collabType}
                onChange={(v) => setCollabType(v as typeof collabType)}
                options={[
                  { value: 'VIDEO_COLLAB', label: 'Video Production Collaboration' },
                  { value: 'CO_ARTICLE', label: 'Co-Authored Article / Subtitle Project' },
                ]}
              />
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-bold text-fg">Headline *</label>
              <input
                type="text"
                required
                value={postTitle}
                onChange={(e) => setPostTitle(e.target.value)}
                placeholder="Write a clear headline..."
                className={UNIFIED_INPUT}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-fg">Short Subtitle</label>
              <input
                type="text"
                value={postSubtitle}
                onChange={(e) => setPostSubtitle(e.target.value)}
                placeholder="Optional summary..."
                className={UNIFIED_INPUT}
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold text-fg">
              Attach Playable Xhare Video (optional)
            </label>
            <Select
              value={attachedVideoId}
              onChange={setAttachedVideoId}
              options={[
                { value: '', label: 'No video attached' },
                ...pickerVideos.map((v) => ({
                  value: v.id,
                  label: `${v.title} (@${v.author.username} · ${formatDuration(v.durationMs)})`,
                })),
              ]}
            />
          </div>

          <RichTextEditorField
            value={postBody}
            onChange={setPostBody}
            label="Post Content (Font Styles, Bold, Headings, Inline Images & Links) *"
            placeholder="Share details, formatted guides, images, links, or collaboration roles..."
            rows={8}
          />

          <div className="flex justify-end gap-2 border-t border-line pt-3">
            <Button type="button" variant="secondary" onClick={() => setPostModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submittingPost}>
              {isCollabMode ? 'Launch Collaboration' : 'Publish to Community'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* CONTRIBUTE TO COLLAB MODAL */}
      <Modal
        open={Boolean(collabTarget)}
        onClose={() => setCollabTarget(null)}
        title="Contribute to Community Collaboration"
        description={collabTarget?.title}
      >
        <form onSubmit={handleContributeCollab} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-bold text-fg">
              Your Role / Area *
            </label>
            <input
              type="text"
              required
              value={contribRole}
              onChange={(e) => setContribRole(e.target.value)}
              placeholder="e.g. Cinematography, Co-Author, Subtitles, Audio Mix"
              className={UNIFIED_INPUT}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-bold text-fg">
              Contribution Notes *
            </label>
            <textarea
              rows={4}
              required
              value={contribContent}
              onChange={(e) => setContribContent(e.target.value)}
              placeholder="Share your segment pitch, co-authored section, or link..."
              className="w-full rounded-2xl border border-line/80 bg-surface-2 p-4 text-sm text-fg placeholder:text-muted focus:border-primary/60 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2 border-t border-line pt-3">
            <Button type="button" variant="secondary" onClick={() => setCollabTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Add Contribution
            </Button>
          </div>
        </form>
      </Modal>

      {/* RIGHT-SIDE SLIDE-OVER COMMUNITY COMMENTS DRAWER (Consistent Across All Pages) */}
      <PostCommentsDrawer
        open={Boolean(commentTarget)}
        onClose={() => setCommentTarget(null)}
        postId={commentTarget?.id ?? ''}
        postTitle={commentTarget?.title}
        postAuthorId={commentTarget?.authorId}
        commentCount={commentTarget?.commentCount ?? 0}
        isAuthor={Boolean(
          commentTarget && me && (me.id === commentTarget.authorId || activeCommunity?.canModerate),
        )}
        onCountChange={(delta) => {
          if (!commentTarget) return;
          setCommunityPosts((prev) =>
            prev.map((p) =>
              p.id === commentTarget.id
                ? { ...p, commentCount: Math.max(0, p.commentCount + delta) }
                : p,
            ),
          );
        }}
      />

      {/* INDUSTRIAL EDIT POST MODAL FOR COMMUNITY POSTS */}
      <PostEditorModal
        open={Boolean(editingCommPost)}
        onClose={() => setEditingCommPost(null)}
        post={editingCommPost}
        onSaved={() => {
          if (activeCommunity) void loadActiveWorkspace(activeCommunity.id);
        }}
      />
    </PageShell>
  );
}
