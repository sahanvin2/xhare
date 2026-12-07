'use client';

import { create } from 'zustand';

import { RoleKey } from '@xhare/config';
import { getApiBase } from './api-base';
import { DEFAULT_ACCOUNTS, SAHAN_ADMIN, SEEDED_ROLE_ACCOUNTS } from './mock/data';
import type { CoinLedgerEntryView, CoinPack, GiftItem, PayoutView } from './mock/admin';
import type { ReportTarget, UserView } from './mock/types';
import { getConversations, getMessages } from './mock/db';

export { DEFAULT_ACCOUNTS, SEEDED_ROLE_ACCOUNTS };

function isJwtValid(token: string | null | undefined): boolean {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  try {
    const base64 = parts[1]!.replace(/-/g, '+').replace(/_/g, '/');
    const json =
      typeof atob === 'function'
        ? atob(base64)
        : Buffer.from(base64, 'base64').toString('utf8');
    const payload = JSON.parse(json) as { exp?: number };
    if (typeof payload.exp === 'number') {
      return payload.exp * 1000 > Date.now() + 30_000;
    }
    return true;
  } catch {
    return false;
  }
}

let refreshInFlight: Promise<string | null> | null = null;

const STALE_LEGACY_USERNAMES = new Set([
  'admin',
  'superadmin',
  'adriana_blaze',
  'adulttime',
  'admin_carol',
  'mod_erin',
  'senior_frank',
  'agent_gina',
  'support_henry',
  'creator_bob',
  'creator_alice',
  'business_dave',
  'teen_maya',
  'livemod_iris',
  'alice',
  'alina_violet',
  'danielletewalt',
  'amina',
]);

function normalizeCachedUser(user: UserView | null | undefined): UserView | null {
  if (!user || !user.username) return null;
  const lower = user.username.toLowerCase();
  if (lower === 'admin' || lower === 'superadmin' || lower === 'sahan') {
    return {
      ...SAHAN_ADMIN,
      avatarUrl: user.avatarUrl || SAHAN_ADMIN.avatarUrl,
      bannerUrl: user.bannerUrl || SAHAN_ADMIN.bannerUrl,
      bio: user.bio ? user.bio : SAHAN_ADMIN.bio,
    };
  }
  if (STALE_LEGACY_USERNAMES.has(lower)) return null;
  if (user.email?.toLowerCase() === 'admin@rnovia.club') return null;
  return user;
}

/* ---------------------------------------------------------------------------
 * useAuth — viewer sessions & multi-account management with local persistence
 * ------------------------------------------------------------------------- */

export interface LoginCredentials {
  email?: string;
  username?: string;
  password?: string;
  user?: UserView;
}

export interface SignupData {
  email: string;
  username: string;
  password?: string;
  dob?: string;
}

const STORAGE_KEYS = {
  auth: 'xhare-auth',
  user: 'xhare-user',
  currentUser: 'xhare-current-user',
  accounts: 'xhare-accounts',
  token: 'xhare-access-token',
  accountTokens: 'xhare-account-tokens',
  theme: 'xhare-theme',
} as const;

function readSavedTokenForUser(user: UserView | null | undefined): string | null {
  if (typeof window === 'undefined' || !user) return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.accountTokens);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, string>;
    return map[user.id] ?? map[user.username.toLowerCase()] ?? null;
  } catch {
    return null;
  }
}

function saveTokenForUser(user: UserView | null | undefined, token: string | null): void {
  if (typeof window === 'undefined' || !user) return;
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.accountTokens);
    const map: Record<string, string> = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    if (token) {
      map[user.id] = token;
      map[user.username.toLowerCase()] = token;
    } else {
      delete map[user.id];
      delete map[user.username.toLowerCase()];
    }
    localStorage.setItem(STORAGE_KEYS.accountTokens, JSON.stringify(map));
  } catch {}
}

const getInitialAccounts = (): UserView[] => {
  if (typeof window !== 'undefined') {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.accounts);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const cleaned: UserView[] = [];
          const seen = new Set<string>();
          for (const item of parsed) {
            const norm = normalizeCachedUser(item);
            if (norm && !seen.has(norm.username.toLowerCase())) {
              seen.add(norm.username.toLowerCase());
              cleaned.push(norm);
            }
          }
          if (cleaned.length !== parsed.length) {
            localStorage.setItem(STORAGE_KEYS.accounts, JSON.stringify(cleaned));
          }
          return cleaned;
        }
      }
    } catch {}
  }
  return [];
};

const getInitialUser = (): UserView | null => {
  if (typeof window !== 'undefined') {
    try {
      const auth = localStorage.getItem(STORAGE_KEYS.auth);
      if (auth !== 'true') return null;

      const saved = localStorage.getItem(STORAGE_KEYS.user);
      if (saved) {
        const norm = normalizeCachedUser(JSON.parse(saved));
        if (norm) {
          localStorage.setItem(STORAGE_KEYS.user, JSON.stringify(norm));
          return norm;
        }
      }

      const accounts = getInitialAccounts();
      const currentId = localStorage.getItem(STORAGE_KEYS.currentUser);
      if (currentId) {
        const found = accounts.find(
          (a) => a.id === currentId || a.username.toLowerCase() === currentId.toLowerCase(),
        );
        if (found) return found;
      }
    } catch {}
  }
  return null;
};

const getInitialLoggedIn = (): boolean => {
  if (typeof window !== 'undefined') {
    try {
      return localStorage.getItem(STORAGE_KEYS.auth) === 'true';
    } catch {}
  }
  return false;
};

interface AuthState {
  me: UserView | null;
  accessToken: string | null;
  isLoggedIn: boolean;
  accounts: UserView[];
  login: (credentials?: LoginCredentials) => UserView;
  loginWithOAuth: (user: UserView, accessToken?: string) => UserView;
  signup: (data: SignupData) => UserView;
  logout: () => void;
  invalidateAccessToken: () => void;
  ensureAccessToken: (forceRefresh?: boolean) => Promise<string | null>;
  switchAccount: (userId: string) => UserView | null;
  removeAccount: (userId: string) => void;
  updateProfile: (patch: Partial<UserView>) => void;
}

function persistSession(user: UserView, accounts: UserView[], accessToken?: string | null) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEYS.auth, 'true');
    localStorage.setItem(STORAGE_KEYS.currentUser, user.id);
    localStorage.setItem(STORAGE_KEYS.user, JSON.stringify(user));
    localStorage.setItem(STORAGE_KEYS.accounts, JSON.stringify(accounts));
    if (accessToken) {
      localStorage.setItem(STORAGE_KEYS.token, accessToken);
      saveTokenForUser(user, accessToken);
    } else if (accessToken === null) {
      localStorage.removeItem(STORAGE_KEYS.token);
    }
  } catch {}
}

export const useAuth = create<AuthState>()((set, get) => ({
  me: getInitialUser(),
  accessToken: (() => {
    if (typeof window === 'undefined') return null;
    try {
      const t = localStorage.getItem(STORAGE_KEYS.token);
      if (isJwtValid(t)) return t;
      localStorage.removeItem(STORAGE_KEYS.token);
    } catch {}
    return null;
  })(),
  isLoggedIn: getInitialLoggedIn(),
  accounts: getInitialAccounts(),
  login: (credentials) => {
    const knownUsers = [...get().accounts, ...DEFAULT_ACCOUNTS];
    let targetUser: UserView;

    if (credentials?.user) {
      targetUser = credentials.user;
    } else if (credentials?.email || credentials?.username) {
      const rawInput = (credentials.username || credentials.email || '').toLowerCase().trim();
      const cleanInput = rawInput.replace(/^@/, '');
      const prefix = cleanInput.includes('@') ? cleanInput.split('@')[0]! : cleanInput;

      const isAdminAlias = [
        'admin',
        'superadmin',
        'sahan',
        'sahan nawarathne',
        'admin@xhare.cc',
        'snawarathne60@gmail.com',
      ].includes(cleanInput);

      const found = isAdminAlias
        ? SAHAN_ADMIN
        : knownUsers.find(
            (a) =>
              a.username.toLowerCase() === cleanInput ||
              a.username.toLowerCase() === prefix ||
              (a.email && a.email.toLowerCase() === cleanInput) ||
              a.id.toLowerCase() === cleanInput,
          );

      if (found) {
        targetUser = found;
      } else {
        const rawUsername = cleanInput.includes('@') ? cleanInput.split('@')[0]! : cleanInput;
        const cleanUsername = rawUsername.toLowerCase().replace(/[^a-z0-9._]/g, '');
        targetUser = {
          id: `usr_${Date.now()}`,
          username: cleanUsername || 'user',
          email: cleanInput.includes('@') ? cleanInput : `${cleanUsername || 'user'}@xhare.cc`,
          displayName: rawUsername || 'Xhare User',
          bio: 'Creator on Xhare',
          avatarUrl: '',
          bannerUrl: '/images/og-image.jpg',
          verified: false,
          followerCount: 0,
          followingCount: 0,
          likeCount: 0,
          videoCount: 0,
          role: RoleKey.USER,
        };
      }
    } else {
      targetUser = SAHAN_ADMIN;
    }

    const existingAccounts = get().accounts;
    const updatedAccounts = existingAccounts.some((a) => a.id === targetUser.id)
      ? existingAccounts.map((a) => (a.id === targetUser.id ? targetUser : a))
      : [targetUser, ...existingAccounts];

    const savedToken = readSavedTokenForUser(targetUser);
    const validToken = isJwtValid(savedToken) ? savedToken : null;
    persistSession(targetUser, updatedAccounts, validToken);
    set({ me: targetUser, isLoggedIn: true, accounts: updatedAccounts, accessToken: validToken });
    return targetUser;
  },
  loginWithOAuth: (user, accessToken) => {
    const existingAccounts = get().accounts;
    const normalizedUser: UserView =
      user.email?.toLowerCase() === 'snawarathne60@gmail.com'
        ? { ...SAHAN_ADMIN, ...user, role: RoleKey.SUPER_ADMIN, verified: true }
        : user;
    const updatedAccounts = existingAccounts.some(
      (a) => a.id === normalizedUser.id || a.username === normalizedUser.username,
    )
      ? existingAccounts.map((a) =>
          a.id === normalizedUser.id || a.username === normalizedUser.username ? normalizedUser : a,
        )
      : [normalizedUser, ...existingAccounts];

    const validToken = accessToken && accessToken.trim() ? accessToken.trim() : readSavedTokenForUser(normalizedUser);
    persistSession(normalizedUser, updatedAccounts, validToken);
    set({
      me: normalizedUser,
      isLoggedIn: true,
      accounts: updatedAccounts,
      accessToken: validToken ?? null,
    });
    return normalizedUser;
  },
  ensureAccessToken: async (forceRefresh = false) => {
    const currentToken = get().accessToken;
    if (!forceRefresh && isJwtValid(currentToken)) {
      return currentToken!;
    }
    const me = get().me;
    if (!forceRefresh && me) {
      const saved = readSavedTokenForUser(me);
      if (isJwtValid(saved)) {
        persistSession(me, get().accounts, saved);
        set({ accessToken: saved });
        return saved!;
      }
    }
    if (refreshInFlight) return refreshInFlight;
    refreshInFlight = (async () => {
      try {
        const res = await fetch(`${getApiBase()}/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
        });
        if (!res.ok) return null;
        const raw = await res.json().catch(() => ({}));
        const data = raw?.data ?? raw;
        if (typeof data?.accessToken === 'string' && isJwtValid(data.accessToken)) {
          const baseUser = get().me ?? data.user;
          if (baseUser) {
            const mergedUser: UserView = {
              ...(baseUser as UserView),
              ...(data.user ?? {}),
              verified: Boolean(
                data.user?.isVerified ?? data.user?.verified ?? (baseUser as UserView).verified,
              ),
              avatarUrl: data.user?.avatarUrl || (baseUser as UserView).avatarUrl || '/icon.png',
              bannerUrl: data.user?.bannerUrl || (baseUser as UserView).bannerUrl || '/images/og-image.jpg',
              bio: data.user?.bio || (baseUser as UserView).bio || 'Creator on Xhare.',
            };
            const existingAccounts = get().accounts;
            const nextAccounts = existingAccounts.some(
              (a) => a.id === mergedUser.id || a.username === mergedUser.username,
            )
              ? existingAccounts.map((a) =>
                  a.id === mergedUser.id || a.username === mergedUser.username ? mergedUser : a,
                )
              : [mergedUser, ...existingAccounts];
            persistSession(mergedUser, nextAccounts, data.accessToken);
            set({
              me: mergedUser,
              isLoggedIn: true,
              accounts: nextAccounts,
              accessToken: data.accessToken,
            });
          } else {
            if (typeof window !== 'undefined') {
              localStorage.setItem(STORAGE_KEYS.token, data.accessToken);
            }
            set({ accessToken: data.accessToken });
          }
          return data.accessToken as string;
        }
        return null;
      } catch {
        return null;
      } finally {
        refreshInFlight = null;
      }
    })();
    return refreshInFlight;
  },
  signup: (data) => {
    const existingAccounts = get().accounts;
    const cleanUsername = data.username.toLowerCase().replace(/[^a-z0-9._]/g, '');

    const newUser: UserView = {
      id: `usr_${Date.now()}`,
      username: cleanUsername,
      email: data.email,
      displayName: data.username,
      bio: 'Creator on Xhare',
      avatarUrl: '',
      bannerUrl: '/images/og-image.jpg',
      verified: false,
      followerCount: 0,
      followingCount: 0,
      likeCount: 0,
      videoCount: 0,
      role: RoleKey.USER,
    };

    const updatedAccounts = [newUser, ...existingAccounts.filter((a) => a.username !== cleanUsername)];
    persistSession(newUser, updatedAccounts, null);
    set({ me: newUser, isLoggedIn: true, accounts: updatedAccounts, accessToken: null });
    return newUser;
  },
  invalidateAccessToken: () => {
    const currentMe = get().me;
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(STORAGE_KEYS.token);
        saveTokenForUser(currentMe, null);
      } catch {}
    }
    set({ accessToken: null });
  },
  logout: () => {
    const currentMe = get().me;
    const currentToken = get().accessToken;
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEYS.auth, 'false');
        localStorage.removeItem(STORAGE_KEYS.currentUser);
        localStorage.removeItem(STORAGE_KEYS.user);
        localStorage.removeItem(STORAGE_KEYS.token);
        saveTokenForUser(currentMe, null);
      } catch {}
      fetch(`${getApiBase()}/auth/logout`, {
        method: 'POST',
        credentials: 'include',
        headers: currentToken ? { Authorization: `Bearer ${currentToken}` } : undefined,
      }).catch(() => {});
    }
    set({ me: null, isLoggedIn: false, accessToken: null });
  },
  switchAccount: (userId) => {
    const target = get().accounts.find((a) => a.id === userId || a.username === userId);
    if (!target) return null;
    const savedToken = readSavedTokenForUser(target);
    const validToken = isJwtValid(savedToken) ? savedToken : null;
    persistSession(target, get().accounts, validToken);
    set({ me: target, isLoggedIn: true, accessToken: validToken });
    return target;
  },
  removeAccount: (userId) => {
    const currentAccounts = get().accounts.filter((a) => a.id !== userId);
    const isCurrent = get().me?.id === userId;
    const nextUser = isCurrent ? (currentAccounts[0] ?? null) : get().me;

    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEYS.accounts, JSON.stringify(currentAccounts));
        if (isCurrent) {
          if (nextUser) {
            localStorage.setItem(STORAGE_KEYS.currentUser, nextUser.id);
            localStorage.setItem(STORAGE_KEYS.user, JSON.stringify(nextUser));
          } else {
            localStorage.setItem(STORAGE_KEYS.auth, 'false');
            localStorage.removeItem(STORAGE_KEYS.currentUser);
            localStorage.removeItem(STORAGE_KEYS.user);
          }
        }
      } catch {}
    }

    set({
      accounts: currentAccounts,
      me: nextUser,
      isLoggedIn: isCurrent ? Boolean(nextUser) : get().isLoggedIn,
    });
  },
  updateProfile: (patch) => {
    set((state) => {
      const current = state.me ?? SAHAN_ADMIN;
      const updated: UserView = {
        ...current,
        ...patch,
        id: current.id,
        username: patch.username ?? current.username,
        displayName: patch.displayName ?? current.displayName,
        bio: patch.bio ?? current.bio,
        avatarUrl: patch.avatarUrl ?? current.avatarUrl,
        bannerUrl: patch.bannerUrl ?? current.bannerUrl,
        verified: patch.verified ?? current.verified,
        followerCount: patch.followerCount ?? current.followerCount,
        followingCount: patch.followingCount ?? current.followingCount,
        likeCount: patch.likeCount ?? current.likeCount,
        videoCount: patch.videoCount ?? current.videoCount,
        role: patch.role ?? current.role,
      };
      const updatedAccounts = state.accounts.map((a) => (a.id === updated.id ? updated : a));
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(STORAGE_KEYS.user, JSON.stringify(updated));
          localStorage.setItem(STORAGE_KEYS.accounts, JSON.stringify(updatedAccounts));
        } catch {}
      }
      return { me: updated, accounts: updatedAccounts };
    });
  },
}));

/**
 * Extracts a human-readable message from RFC 7807 problem details
 * (`{ detail }`), wrapped errors (`{ error: { detail } }`) or `{ message }`.
 */
export function extractApiError(raw: unknown, fallback: string): string {
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Record<string, unknown>;
  const err = obj.error && typeof obj.error === 'object' ? (obj.error as Record<string, unknown>) : null;
  const candidate = obj.detail ?? obj.message ?? err?.detail ?? err?.message;
  if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
  if (Array.isArray(candidate) && typeof candidate[0] === 'string') return candidate[0];
  return fallback;
}

/**
 * Authenticated fetch: sends the Bearer token + cookies and, on a 401, drops the
 * stale token, rotates via the refresh cookie and retries once. If refresh fails
 * it retries without the Bearer header so a valid httpOnly cookie can still work.
 */
export async function fetchWithAuth(url: string, init: RequestInit = {}): Promise<Response> {
  const build = (token: string | null): RequestInit => {
    const headers = new Headers(init.headers);
    if (token) headers.set('Authorization', `Bearer ${token}`);
    else headers.delete('Authorization');
    return { ...init, credentials: 'include', headers };
  };

  const auth = useAuth.getState();
  const initialToken = auth.isLoggedIn ? await auth.ensureAccessToken() : null;
  const first = await fetch(url, build(initialToken));
  if (first.status !== 401) return first;

  useAuth.getState().invalidateAccessToken();
  const refreshed = await useAuth.getState().ensureAccessToken(true);
  if (refreshed) return fetch(url, build(refreshed));
  if (initialToken) return fetch(url, build(null));
  return first;
}

/* ---------------------------------------------------------------------------
 * useUI — transient application UI state (overlays, layout, mobile tab)
 * ------------------------------------------------------------------------- */

export type MobileTab = 'home' | 'discover' | 'inbox' | 'profile';

export interface ShareSheetPayload {
  kind: 'video' | 'playlist' | 'profile' | 'live' | 'post' | 'community' | 'game' | 'music';
  id: string;
  url: string;
  title?: string;
  embedUrl?: string;
}

interface UIState {
  activeCommentVideoId: string | null;
  shareSheetVideoId: string | null;
  shareSheetPayload: ShareSheetPayload | null;
  reportTarget: ReportTarget | null;
  isSidebarCollapsed: boolean;
  isMuted: boolean;
  mobileTab: MobileTab;
  hasUnreadNotifications: boolean;
  setActiveCommentVideoId: (id: string | null) => void;
  setShareSheetVideoId: (id: string | null) => void;
  openShareSheet: (payload: ShareSheetPayload | null) => void;
  closeShareSheet: () => void;
  setReportTarget: (target: ReportTarget | null) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setIsMuted: (muted: boolean) => void;
  toggleMuted: () => void;
  setMobileTab: (tab: MobileTab) => void;
  setHasUnreadNotifications: (unread: boolean) => void;
  markNotificationsAsRead: () => void;
}

const NOTIFS_READ_KEY = 'xhare-notifications-read';

function getInitialHasUnreadNotifications(): boolean {
  return false;
}

export const useUI = create<UIState>()((set) => ({
  activeCommentVideoId: null,
  shareSheetVideoId: null,
  shareSheetPayload: null,
  reportTarget: null,
  isSidebarCollapsed: false,
  isMuted: false,
  mobileTab: 'home',
  hasUnreadNotifications: getInitialHasUnreadNotifications(),
  setActiveCommentVideoId: (id) => set({ activeCommentVideoId: id }),
  setShareSheetVideoId: (id) =>
    set({
      shareSheetVideoId: id,
      shareSheetPayload: null,
    }),
  openShareSheet: (payload) =>
    set({
      shareSheetPayload: payload,
      shareSheetVideoId: payload?.kind === 'video' ? payload.id : null,
    }),
  closeShareSheet: () => set({ shareSheetVideoId: null, shareSheetPayload: null }),
  setReportTarget: (target) => set({ reportTarget: target }),
  setSidebarCollapsed: (collapsed) => set({ isSidebarCollapsed: collapsed }),
  setIsMuted: (muted) => set({ isMuted: muted }),
  toggleMuted: () => set((state) => ({ isMuted: !state.isMuted })),
  setMobileTab: (tab) => set({ mobileTab: tab }),
  setHasUnreadNotifications: (unread) => {
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(NOTIFS_READ_KEY, unread ? 'false' : 'true');
      }
    } catch {}
    set({ hasUnreadNotifications: unread });
  },
  markNotificationsAsRead: () => {
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(NOTIFS_READ_KEY, 'true');
      }
    } catch {}
    set({ hasUnreadNotifications: false });
  },
}));

/* ---------------------------------------------------------------------------
 * useTheme — dark/light theme with DOM + localStorage persistence
 * ------------------------------------------------------------------------- */

type Theme = 'dark' | 'light';

function applyTheme(theme: Theme): void {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = theme;
  }
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(STORAGE_KEYS.theme, theme);
  }
}

interface ThemeState {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggle: () => void;
}

export const useTheme = create<ThemeState>()((set, get) => ({
  theme: 'dark',
  setTheme: (theme) => {
    applyTheme(theme);
    set({ theme });
  },
  toggle: () => {
    const next: Theme = get().theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    set({ theme: next });
  },
}));

/* ---------------------------------------------------------------------------
 * useEngagement — optimistic like/save/follow/pin toggles
 * ------------------------------------------------------------------------- */

function getInitialPinned(): Record<string, boolean> {
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem('xhare-pinned-videos');
      if (raw) return JSON.parse(raw);
    } catch {}
  }
  return {};
}

interface PostSyncState {
  liked: boolean;
  saved: boolean;
  likeCount: number;
  saveCount: number;
  commentCount: number;
}

interface EngagementState {
  likedVideos: Record<string, boolean>;
  savedVideos: Record<string, boolean>;
  pinnedVideos: Record<string, boolean>;
  following: Record<string, boolean>;
  posts: Record<string, PostSyncState>;
  hiddenKeys: Record<string, boolean>;
  mutedCreators: Record<string, boolean>;
  blockedCreators: Record<string, boolean>;
  toggleLike: (videoId: string) => void;
  toggleSave: (videoId: string) => void;
  togglePin: (videoId: string, defaultPinned?: boolean) => void;
  toggleFollow: (userId: string) => void;
  setFollowState: (userId: string, isFollowing: boolean) => void;
  hydratePost: (postId: string, data: Partial<PostSyncState>) => void;
  togglePostLike: (postId: string, fallback: { liked?: boolean; likeCount?: number }) => { nextLiked: boolean; nextCount: number };
  togglePostSave: (postId: string, fallback: { saved?: boolean; saveCount?: number }) => { nextSaved: boolean; nextCount: number };
  adjustPostCommentCount: (postId: string, delta: number, fallbackCount?: number) => void;
  hideContentKey: (contentKey: string) => void;
  muteCreator: (creatorId: string) => void;
  blockCreator: (creatorId: string) => void;
}

export const useEngagement = create<EngagementState>()((set, get) => ({
  likedVideos: {},
  savedVideos: {},
  pinnedVideos: getInitialPinned(),
  following: {},
  posts: {},
  hiddenKeys: {},
  mutedCreators: {},
  blockedCreators: {},
  toggleLike: (videoId) =>
    set((state) => ({
      likedVideos: { ...state.likedVideos, [videoId]: !state.likedVideos[videoId] },
    })),
  toggleSave: (videoId) =>
    set((state) => ({
      savedVideos: { ...state.savedVideos, [videoId]: !state.savedVideos[videoId] },
    })),
  togglePin: (videoId, defaultPinned = false) =>
    set((state) => {
      const current = state.pinnedVideos[videoId] ?? defaultPinned;
      const next = { ...state.pinnedVideos, [videoId]: !current };
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem('xhare-pinned-videos', JSON.stringify(next));
        } catch {}
      }
      return { pinnedVideos: next };
    }),
  toggleFollow: (userId) =>
    set((state) => ({
      following: { ...state.following, [userId]: !state.following[userId] },
    })),
  setFollowState: (userId, isFollowing) =>
    set((state) => ({
      following: { ...state.following, [userId]: isFollowing },
    })),
  hydratePost: (postId, data) =>
    set((state) => {
      const cur = state.posts[postId];
      return {
        posts: {
          ...state.posts,
          [postId]: {
            liked: data.liked ?? cur?.liked ?? false,
            saved: data.saved ?? cur?.saved ?? false,
            likeCount: data.likeCount ?? cur?.likeCount ?? 0,
            saveCount: data.saveCount ?? cur?.saveCount ?? 0,
            commentCount: data.commentCount ?? cur?.commentCount ?? 0,
          },
        },
      };
    }),
  togglePostLike: (postId, fallback) => {
    const cur = get().posts[postId];
    const prevLiked = cur?.liked ?? Boolean(fallback.liked);
    const prevCount = cur?.likeCount ?? Number(fallback.likeCount ?? 0);
    const nextLiked = !prevLiked;
    const nextCount = Math.max(0, prevCount + (nextLiked ? 1 : -1));
    set((state) => ({
      posts: {
        ...state.posts,
        [postId]: {
          liked: nextLiked,
          saved: cur?.saved ?? false,
          likeCount: nextCount,
          saveCount: cur?.saveCount ?? 0,
          commentCount: cur?.commentCount ?? 0,
        },
      },
    }));
    return { nextLiked, nextCount };
  },
  togglePostSave: (postId, fallback) => {
    const cur = get().posts[postId];
    const prevSaved = cur?.saved ?? Boolean(fallback.saved);
    const prevCount = cur?.saveCount ?? Number(fallback.saveCount ?? 0);
    const nextSaved = !prevSaved;
    const nextCount = Math.max(0, prevCount + (nextSaved ? 1 : -1));
    set((state) => ({
      posts: {
        ...state.posts,
        [postId]: {
          liked: cur?.liked ?? false,
          saved: nextSaved,
          likeCount: cur?.likeCount ?? 0,
          saveCount: nextCount,
          commentCount: cur?.commentCount ?? 0,
        },
      },
    }));
    return { nextSaved, nextCount };
  },
  adjustPostCommentCount: (postId, delta, fallbackCount = 0) =>
    set((state) => {
      const cur = state.posts[postId];
      const base = cur?.commentCount ?? fallbackCount;
      return {
        posts: {
          ...state.posts,
          [postId]: {
            liked: cur?.liked ?? false,
            saved: cur?.saved ?? false,
            likeCount: cur?.likeCount ?? 0,
            saveCount: cur?.saveCount ?? 0,
            commentCount: Math.max(0, base + delta),
          },
        },
      };
    }),
  hideContentKey: (contentKey) =>
    set((state) => ({
      hiddenKeys: { ...state.hiddenKeys, [contentKey]: true },
    })),
  muteCreator: (creatorId) =>
    set((state) => ({
      mutedCreators: { ...state.mutedCreators, [creatorId]: true },
    })),
  blockCreator: (creatorId) =>
    set((state) => ({
      blockedCreators: { ...state.blockedCreators, [creatorId]: true },
    })),
}));

/* ---------------------------------------------------------------------------
 * useWallet — coins, purchases, 60% creator / 40% platform gifts, payouts
 * ------------------------------------------------------------------------- */

export function calculateGiftSplit(coins: number): { creatorCoins: number; platformCoins: number } {
  const creatorCoins = Math.floor((coins * 60) / 100);
  const platformCoins = Math.max(0, coins - creatorCoins);
  return { creatorCoins, platformCoins };
}

export interface PayhereOrderView {
  id: string;
  orderId: string;
  kind: string;
  coins: number;
  amount: number;
  currency: string;
  recurrence?: string | null;
  status: string;
  statusMessage?: string | null;
  subscriptionId?: string | null;
  createdAt: string;
}

interface PersistedWallet {
  withdrawableEarnedCoins?: number;
  balanceCoins: number;
  totalEarnedCoins: number;
  totalSpentCoins: number;
  platformRevenueCoins: number;
  creatorEarnings: Record<string, number>;
  ledger: CoinLedgerEntryView[];
  payouts: PayoutView[];
  payhereOrders: PayhereOrderView[];
}

const DEFAULT_WALLET: PersistedWallet = {
  balanceCoins: 0,
  totalEarnedCoins: 0,
  totalSpentCoins: 0,
  platformRevenueCoins: 0,
  creatorEarnings: {},
  ledger: [],
  payouts: [],
  payhereOrders: [],
};

function getInitialWallet(): PersistedWallet {
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem('xhare-wallet');
      if (raw) {
        return { ...DEFAULT_WALLET, ...JSON.parse(raw) };
      }
    } catch {}
  }
  return DEFAULT_WALLET;
}

function saveWallet(data: PersistedWallet) {
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem('xhare-wallet', JSON.stringify(data));
    } catch {}
  }
}

interface WalletState extends PersistedWallet {
  buyCoinPack: (pack: CoinPack, accessToken?: string | null) => Promise<{ totalCoins: number }>;
  createPayhereCheckout: (params: {
    kind: 'COIN_PACK' | 'GIFT_DIRECT' | 'PREAPPROVE';
    packId?: string;
    giftId?: string;
    toUserId?: string;
    videoId?: string;
    currency: 'USD' | 'LKR';
    autoRenew?: boolean;
    accessToken?: string | null;
  }) => Promise<{
    ok: boolean;
    error?: string;
    orderId?: string;
    payment?: Record<string, unknown>;
    coins?: number;
    amount?: number;
    currency?: string;
    sandbox?: boolean;
  }>;
  confirmPayhereOrder: (
    orderId: string,
    accessToken?: string | null,
  ) => Promise<{ ok: boolean; error?: string; wallet?: unknown }>;
  simulateSandboxPayhere: (
    orderId: string,
    accessToken?: string | null,
  ) => Promise<{ ok: boolean; error?: string; wallet?: unknown }>;
  cancelPayhereSubscription: (
    subscriptionId: string,
    accessToken?: string | null,
  ) => Promise<{ ok: boolean; message?: string }>;
  sendGift: (params: {
    gift: GiftItem;
    toUserId: string;
    toUsername: string;
    videoId?: string;
    accessToken?: string | null;
  }) => Promise<{ ok: boolean; error?: string; creatorCoins: number; platformCoins: number }>;
  requestPayout: (params: {
    amountUsd: number;
    method: string;
    accountRef: string;
    accessToken?: string | null;
  }) => Promise<{ ok: boolean; error?: string }>;
  syncFromApi: (accessToken?: string | null) => Promise<void>;
}

const pendingPayoutRequests = new Map<string, string>();

export const useWallet = create<WalletState>()((set, get) => ({
  ...getInitialWallet(),

  createPayhereCheckout: async ({
    kind,
    packId,
    giftId,
    toUserId,
    videoId,
    currency,
    autoRenew,
    accessToken,
  }) => {
    const token =
      (accessToken && isJwtValid(accessToken) ? accessToken : null) ??
      (await useAuth.getState().ensureAccessToken());
    try {
      const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
      const res = await fetch(`${getApiBase()}/wallet/payhere/checkout`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          kind,
          packId,
          giftId,
          toUserId,
          videoId,
          currency,
          autoRenew: Boolean(autoRenew),
          origin,
        }),
      });
      const raw = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          ok: false,
          error:
            res.status === 401
              ? 'Please sign in at /login before starting a PayHere checkout.'
              : raw?.error?.detail || raw?.message || `Checkout failed (${res.status})`,
        };
      }
      const data = raw?.data ?? raw;
      return { ok: true, ...data };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Network error creating PayHere order.' };
    }
  },

  confirmPayhereOrder: async (orderId, accessToken) => {
    const token =
      (accessToken && isJwtValid(accessToken) ? accessToken : null) ??
      (await useAuth.getState().ensureAccessToken());
    try {
      const res = await fetch(`${getApiBase()}/wallet/payhere/confirm`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ orderId }),
      });
      const raw = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, error: raw?.error?.detail || raw?.message || 'Could not confirm PayHere order.' };
      }
      const data = raw?.data ?? raw;
      await get().syncFromApi(token);
      return { ok: true, wallet: data.wallet };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Verification request failed.' };
    }
  },

  simulateSandboxPayhere: async (orderId, accessToken) => {
    const token =
      (accessToken && isJwtValid(accessToken) ? accessToken : null) ??
      (await useAuth.getState().ensureAccessToken());
    try {
      const res = await fetch(`${getApiBase()}/wallet/payhere/sandbox-simulate`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ orderId }),
      });
      const raw = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          ok: false,
          error: raw?.error?.detail || raw?.message || 'Sandbox simulation is disabled or failed.',
        };
      }
      const data = raw?.data ?? raw;
      await get().syncFromApi(token);
      return { ok: true, wallet: data.wallet };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Sandbox simulation failed.' };
    }
  },

  cancelPayhereSubscription: async (subscriptionId, accessToken) => {
    const token =
      (accessToken && isJwtValid(accessToken) ? accessToken : null) ??
      (await useAuth.getState().ensureAccessToken());
    const res = await fetch(`${getApiBase()}/wallet/payhere/subscriptions/cancel`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ subscriptionId }),
    }).catch(() => null);
    if (res?.ok) {
      await get().syncFromApi(token);
      return { ok: true, message: 'Auto-renewal subscription canceled.' };
    }
    return { ok: false, message: 'Could not cancel subscription.' };
  },

  buyCoinPack: async (pack, accessToken) => {
    const totalCoins = pack.coins + pack.bonus;
    const token =
      (accessToken && isJwtValid(accessToken) ? accessToken : null) ??
      (await useAuth.getState().ensureAccessToken());
    await fetch(`${getApiBase()}/wallet/purchase`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ packId: `pack-${pack.coins}`, paymentMethod: 'card' }),
    }).catch(() => {});

    set((state) => {
      const nextBalance = state.balanceCoins + totalCoins;
      const entry: CoinLedgerEntryView = {
        id: `led_${Date.now()}`,
        amount: totalCoins,
        type: 'PURCHASE',
        reason: `Purchased ${pack.coins.toLocaleString()} coins${pack.bonus ? ` (+${pack.bonus} bonus)` : ''} · $${pack.priceUsd}`,
        balanceAfter: nextBalance,
        createdAt: new Date().toISOString(),
      };
      const nextState: PersistedWallet = {
        balanceCoins: nextBalance,
        totalEarnedCoins: state.totalEarnedCoins,
        totalSpentCoins: state.totalSpentCoins,
        platformRevenueCoins: state.platformRevenueCoins,
        creatorEarnings: state.creatorEarnings,
        ledger: [entry, ...state.ledger],
        payouts: state.payouts,
        payhereOrders: state.payhereOrders,
      };
      saveWallet(nextState);
      return nextState;
    });

    return { totalCoins };
  },

  sendGift: async ({ gift, toUserId, toUsername, videoId, accessToken }) => {
    const state = get();
    const { creatorCoins, platformCoins } = calculateGiftSplit(gift.coins);

    if (state.balanceCoins < gift.coins) {
      return {
        ok: false,
        error: `Insufficient coins. You need ${gift.coins.toLocaleString()} coins (balance: ${state.balanceCoins.toLocaleString()}).`,
        creatorCoins,
        platformCoins,
      };
    }

    const token =
      (accessToken && isJwtValid(accessToken) ? accessToken : null) ??
      (await useAuth.getState().ensureAccessToken());
    await fetch(`${getApiBase()}/wallet/gifts`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ giftId: gift.id, toUserId, videoId }),
    }).catch(() => {});

    set((curr) => {
      const nextBalance = curr.balanceCoins - gift.coins;
      const prevCreator = curr.creatorEarnings[toUserId] ?? 0;
      const entry: CoinLedgerEntryView = {
        id: `led_${Date.now()}`,
        amount: -gift.coins,
        type: 'SPEND',
        reason: `Sent ${gift.name} to @${toUsername} (${creatorCoins} creator 60% · ${platformCoins} platform 40%)`,
        balanceAfter: nextBalance,
        createdAt: new Date().toISOString(),
      };
      const nextState: PersistedWallet = {
        balanceCoins: nextBalance,
        totalEarnedCoins: curr.totalEarnedCoins + creatorCoins,
        totalSpentCoins: curr.totalSpentCoins + gift.coins,
        platformRevenueCoins: curr.platformRevenueCoins + platformCoins,
        creatorEarnings: {
          ...curr.creatorEarnings,
          [toUserId]: prevCreator + creatorCoins,
        },
        ledger: [entry, ...curr.ledger],
        payouts: curr.payouts,
        payhereOrders: curr.payhereOrders,
      };
      saveWallet(nextState);
      return nextState;
    });

    return { ok: true, creatorCoins, platformCoins };
  },

  requestPayout: async ({ amountUsd, method, accountRef, accessToken }) => {
    if (!Number.isFinite(amountUsd) || amountUsd <= 0) return { ok: false, error: 'Enter a valid USD payout amount.' };
    const token = (accessToken && isJwtValid(accessToken) ? accessToken : null) ??
      (await useAuth.getState().ensureAccessToken());
    if (!token) return { ok: false, error: 'Log in to request a payout.' };
    const requestKey = JSON.stringify([useAuth.getState().me?.id, amountUsd, method, accountRef]);
    const requestId = pendingPayoutRequests.get(requestKey) || crypto.randomUUID();
    pendingPayoutRequests.set(requestKey, requestId);
    try {
      const response = await fetch(`${getApiBase()}/wallet/payouts`, {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ amountUsd, method, accountRef, requestId }),
      });
      const body = await response.json();
      if (!response.ok) return { ok: false, error: body.detail || body.message || 'Payout request was rejected.' };
      pendingPayoutRequests.delete(requestKey);
      await get().syncFromApi(token);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Could not confirm the payout request. Retry with the same details to avoid a duplicate.' };
    }
  },

  syncFromApi: async (accessToken) => {
    const token =
      (accessToken && isJwtValid(accessToken) ? accessToken : null) ??
      (await useAuth.getState().ensureAccessToken());
    if (!token) return;
    try {
      const apiBase = getApiBase();
      const [wRes, lRes, pRes, payoutRes] = await Promise.all([
        fetch(`${apiBase}/wallet`, { credentials: 'include', headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${apiBase}/wallet/ledger`, { credentials: 'include', headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${apiBase}/wallet/payhere/orders`, { credentials: 'include', headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${apiBase}/wallet/payouts`, { credentials: 'include', headers: { Authorization: `Bearer ${token}` } }),
      ]);
      if (!wRes.ok) return;
      const wRaw = await wRes.json();
      const lRaw = lRes.ok ? await lRes.json() : { items: [] };
      const pRaw = pRes.ok ? await pRes.json() : { items: [] };
      const payoutRaw = payoutRes.ok ? await payoutRes.json() : null;
      const payoutData = payoutRaw?.data ?? payoutRaw;
      const w = wRaw?.data ?? wRaw;
      const l = lRaw?.data ?? lRaw;
      const p = pRaw?.data ?? pRaw;
      set((curr) => {
        const nextState: PersistedWallet = {
          ...curr,
          balanceCoins: w.balanceCoins ?? curr.balanceCoins,
          withdrawableEarnedCoins: w.withdrawableEarnedCoins ?? 0,
          totalEarnedCoins: w.totalEarnedCoins ?? curr.totalEarnedCoins,
          totalSpentCoins: w.totalSpentCoins ?? curr.totalSpentCoins,
          ledger: Array.isArray(l.items) ? l.items : curr.ledger,
          payhereOrders: Array.isArray(p.items) ? p.items : curr.payhereOrders,
          payouts: Array.isArray(payoutData?.items) ? payoutData.items.map((item: any) => ({
            id: item.id, amount: item.amountUsd, currency: 'USD', status: item.status,
            method: item.method, createdAt: item.createdAt, paidAt: item.processedAt ?? null,
          })) : curr.payouts,
        };
        saveWallet(nextState);
        return nextState;
      });
    } catch {}
  },
}));

/* ---------------------------------------------------------------------------
 * useMessagesStore — direct messages + in-app Share Video to Friends
 * ------------------------------------------------------------------------- */

export type ChatSharedCardKind =
  | 'video'
  | 'post'
  | 'game'
  | 'music'
  | 'live'
  | 'community'
  | 'profile';

export interface ChatSharedCard {
  kind: ChatSharedCardKind;
  id: string;
  url: string;
  title: string;
  subtitle?: string;
  thumbUrl?: string;
  avatarUrl?: string;
  durationMs?: number;
  badge?: string;
  meta?: Record<string, string | number | boolean>;
}

export interface ChatMessageReaction {
  emoji: string;
  count: number;
  userIds: string[];
}

export interface ChatMessageAttachment {
  id?: string;
  type: 'image' | 'audio';
  url: string;
  key?: string;
  mimeType?: string;
  sizeBytes?: number;
  width?: number;
  height?: number;
  durationMs?: number;
}

export interface ChatReplyPreview {
  id: string;
  senderId: string;
  senderName: string;
  senderUsername: string;
  body: string;
  sharedCardKind?: ChatSharedCardKind;
  sharedCardTitle?: string;
}

export interface DirectThreadMessage {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  cleanBody?: string;
  type?: string;
  videoId?: string;
  videoTitle?: string;
  videoUrl?: string;
  replyToId?: string | null;
  replyTo?: ChatReplyPreview | null;
  sharedCard?: ChatSharedCard | null;
  attachments?: ChatMessageAttachment[];
  reactions?: ChatMessageReaction[];
  sender?: DirectThreadUser;
  createdAt: string;
}

export interface DirectThreadUser {
  id: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  verified?: boolean;
}

export interface DirectThread {
  id: string;
  otherUserId: string;
  otherUser?: DirectThreadUser;
  lastMessageAt: string;
  lastMessagePreview?: string;
  unreadCount: number;
  messages: DirectThreadMessage[];
}

function mapApiMessage(m: any, fallbackConvId?: string): DirectThreadMessage {
  const reactions: ChatMessageReaction[] = Array.isArray(m?.reactions)
    ? m.reactions
        .filter((r: any) => r && typeof r.emoji === 'string')
        .map((r: any) => ({
          emoji: r.emoji,
          count: Number(r.count ?? (Array.isArray(r.userIds) ? r.userIds.length : 1)),
          userIds: Array.isArray(r.userIds) ? r.userIds.map(String) : [],
        }))
    : [];
  const rawCard = m?.sharedCard ?? m?.shared_card ?? null;
  const sharedCard: ChatSharedCard | null =
    rawCard && typeof rawCard === 'object' && rawCard.kind && rawCard.url
      ? {
          kind: rawCard.kind,
          id: String(rawCard.id ?? ''),
          url: String(rawCard.url),
          title: String(rawCard.title ?? ''),
          subtitle: rawCard.subtitle ? String(rawCard.subtitle) : undefined,
          thumbUrl: rawCard.thumbUrl ? String(rawCard.thumbUrl) : undefined,
          avatarUrl: rawCard.avatarUrl ? String(rawCard.avatarUrl) : undefined,
          durationMs: typeof rawCard.durationMs === 'number' ? rawCard.durationMs : undefined,
          badge: rawCard.badge ? String(rawCard.badge) : undefined,
          meta: rawCard.meta && typeof rawCard.meta === 'object' ? rawCard.meta : undefined,
        }
      : null;
  const rawReply = m?.replyTo ?? null;
  const replyTo: ChatReplyPreview | null =
    rawReply && typeof rawReply === 'object' && rawReply.id
      ? {
          id: String(rawReply.id),
          senderId: String(rawReply.senderId ?? ''),
          senderName: String(rawReply.senderName ?? rawReply.senderUsername ?? 'User'),
          senderUsername: String(rawReply.senderUsername ?? 'user'),
          body: String(rawReply.body ?? ''),
          sharedCardKind: rawReply.sharedCardKind,
          sharedCardTitle: rawReply.sharedCardTitle,
        }
      : null;
  const attachments: ChatMessageAttachment[] = Array.isArray(m?.attachments)
    ? m.attachments
        .filter((a: any) => a && typeof a.url === 'string' && a.url.length > 0)
        .map((a: any) => ({
          id: a.id ? String(a.id) : undefined,
          type: String(a.type || '').toLowerCase() === 'audio' ? 'audio' : 'image',
          url: String(a.url),
          key: a.key ? String(a.key) : undefined,
          mimeType: a.mimeType ? String(a.mimeType) : undefined,
          sizeBytes: typeof a.sizeBytes === 'number' ? a.sizeBytes : undefined,
          width: typeof a.width === 'number' ? a.width : undefined,
          height: typeof a.height === 'number' ? a.height : undefined,
          durationMs: typeof a.durationMs === 'number' ? a.durationMs : undefined,
        }))
    : [];
  return {
    id: String(m.id),
    conversationId: String(m.conversationId ?? fallbackConvId ?? ''),
    senderId: String(m.senderId),
    body: String(m.body ?? ''),
    cleanBody: typeof m.cleanBody === 'string' ? m.cleanBody : undefined,
    type: m.type ? String(m.type) : undefined,
    replyToId: m.replyToId ?? m.reply_to_id ?? replyTo?.id ?? null,
    replyTo,
    sharedCard,
    attachments,
    reactions,
    sender: m.sender
      ? {
          id: String(m.sender.id),
          username: String(m.sender.username ?? ''),
          displayName: String(m.sender.displayName ?? m.sender.username ?? ''),
          avatarUrl: m.sender.avatarUrl || undefined,
          verified: Boolean(m.sender.verified ?? m.sender.isVerified),
        }
      : undefined,
    createdAt: String(m.createdAt ?? new Date().toISOString()),
  };
}

const MESSAGES_STORAGE_KEY = 'xhare-messages-v1';

function buildInitialThreads(): DirectThread[] {
  if (process.env.NEXT_PUBLIC_DATA_LAYER === 'api') {
    return [];
  }
  const baseConvs = getConversations();
  const seeded: DirectThread[] = baseConvs.map((c) => {
    const otherUserId = c.participantIds[1] ?? c.participantIds[0] ?? 'usr_vindula';
    const msgs = getMessages(c.id).map((m) => ({
      id: m.id,
      conversationId: c.id,
      senderId: m.senderId,
      body: m.body,
      createdAt: m.createdAt,
    }));
    return {
      id: c.id,
      otherUserId,
      lastMessageAt: c.lastMessageAt,
      unreadCount: c.unreadCount,
      messages: msgs,
    };
  });
  if (typeof window !== 'undefined') {
    try {
      const saved = localStorage.getItem(MESSAGES_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
  }
  return seeded;
}

function saveThreads(threads: DirectThread[]) {
  if (process.env.NEXT_PUBLIC_DATA_LAYER === 'api') return;
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(MESSAGES_STORAGE_KEY, JSON.stringify(threads));
    } catch {}
  }
}

interface MessagesState {
  threads: DirectThread[];
  contacts: DirectThreadUser[];
  loadingThreads: boolean;
  syncConversations: (opts?: { accessToken?: string | null; myUserId?: string | null }) => Promise<void>;
  loadContacts: (opts?: { accessToken?: string | null; query?: string }) => Promise<void>;
  loadThreadMessages: (conversationId: string, opts?: { accessToken?: string | null }) => Promise<void>;
  openOrCreateThread: (
    otherUserId: string,
    peerUser?: DirectThreadUser,
    accessToken?: string | null,
  ) => string;
  openOrCreateThreadAsync: (
    otherUserId: string,
    peerUser?: DirectThreadUser,
    accessToken?: string | null,
  ) => Promise<string>;
  markThreadRead: (threadId: string, accessToken?: string | null) => void;
  sendMessage: (
    otherUserId: string,
    body: string,
    opts?: {
      videoId?: string;
      videoTitle?: string;
      videoUrl?: string;
      replyToId?: string | null;
      replyTo?: ChatReplyPreview | null;
      sharedCard?: ChatSharedCard | null;
      attachment?: ChatMessageAttachment | null;
      accessToken?: string | null;
      peerUser?: DirectThreadUser;
    },
  ) => Promise<boolean>;
  uploadChatMedia: (params: {
    kind: 'image' | 'audio';
    dataUri: string;
    filename?: string;
    mimeType?: string;
    durationMs?: number;
    accessToken?: string | null;
  }) => Promise<ChatMessageAttachment | null>;
  toggleReaction: (
    conversationId: string,
    messageId: string,
    emoji: string,
    accessToken?: string | null,
  ) => Promise<void>;
  deleteMessage: (
    conversationId: string,
    messageId: string,
    accessToken?: string | null,
  ) => Promise<boolean>;
  applyIncomingMessage: (raw: any, activeConvId?: string | null, myUserId?: string | null) => void;
  applyReactionUpdate: (conversationId: string, messageId: string, reactions: ChatMessageReaction[]) => void;
  applyDeletedMessage: (conversationId: string, messageId: string) => void;
  applyReadUpdate: (conversationId: string, userId: string, myUserId?: string | null) => void;
}

export const useMessagesStore = create<MessagesState>()((set, get) => ({
  threads: buildInitialThreads(),
  contacts: [],
  loadingThreads: false,

  syncConversations: async (opts) => {
    const token =
      (opts?.accessToken && isJwtValid(opts.accessToken) ? opts.accessToken : null) ??
      (await useAuth.getState().ensureAccessToken());
    if (!token) return;
    set({ loadingThreads: get().threads.length === 0 });
    try {
      const myId = opts?.myUserId || useAuth.getState().me?.id;
      const res = await fetch(`${getApiBase()}/messages/conversations?limit=40`, {
        credentials: 'include',
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const json = await res.json();
      const payload = json?.data ?? json;
      const list = Array.isArray(payload?.items) ? payload.items : [];
      const existingById = new Map(get().threads.map((t) => [t.id, t]));
      const mapped: DirectThread[] = list.map((c: any) => {
        const members = Array.isArray(c.members) ? c.members : [];
        const otherMember =
          members.find((m: any) => m.userId !== myId && m.user?.id !== myId) ?? members[0];
        const peer = otherMember?.user;
        const rawMsgs = Array.isArray(c.messages) ? [...c.messages].reverse() : [];
        const prev = existingById.get(c.id);
        const mappedMsgs: DirectThreadMessage[] = rawMsgs.map((m: any) => mapApiMessage(m, c.id));
        const mergedMessages =
          prev && prev.messages.length > mappedMsgs.length ? prev.messages : mappedMsgs;
        return {
          id: c.id,
          otherUserId: peer?.id || otherMember?.userId || '',
          otherUser: peer
            ? {
                id: peer.id,
                username: peer.username,
                displayName: peer.displayName,
                avatarUrl: peer.avatarUrl || '',
                verified: Boolean(peer.verified ?? peer.isVerified),
              }
            : prev?.otherUser,
          lastMessageAt: c.lastMessageAt || mappedMsgs[mappedMsgs.length - 1]?.createdAt || c.createdAt || new Date().toISOString(),
          lastMessagePreview: typeof c.lastMessagePreview === 'string' ? c.lastMessagePreview : undefined,
          unreadCount: Number(c.unreadCount ?? 0),
          messages: mergedMessages,
        };
      });
      set({ threads: mapped });
    } catch {
    } finally {
      set({ loadingThreads: false });
    }
  },

  loadContacts: async (opts) => {
    const token =
      (opts?.accessToken && isJwtValid(opts.accessToken) ? opts.accessToken : null) ??
      (await useAuth.getState().ensureAccessToken());
    if (!token) return;
    try {
      const qs = opts?.query?.trim() ? `?q=${encodeURIComponent(opts.query.trim())}` : '';
      const res = await fetch(`${getApiBase()}/messages/contacts${qs}`, {
        credentials: 'include',
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const json = await res.json();
      const payload = json?.data ?? json;
      if (Array.isArray(payload?.items)) {
        set({ contacts: payload.items });
      }
    } catch {}
  },

  loadThreadMessages: async (conversationId, opts) => {
    if (!conversationId || conversationId.startsWith('conv_')) return;
    const token =
      (opts?.accessToken && isJwtValid(opts.accessToken) ? opts.accessToken : null) ??
      (await useAuth.getState().ensureAccessToken());
    if (!token) return;
    try {
      const res = await fetch(
        `${getApiBase()}/messages/conversations/${encodeURIComponent(conversationId)}/messages?limit=50`,
        {
          credentials: 'include',
          cache: 'no-store',
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (!res.ok) return;
      const json = await res.json();
      const payload = json?.data ?? json;
      const items = Array.isArray(payload?.items) ? [...payload.items].reverse() : [];
      const mapped: DirectThreadMessage[] = items.map((m: any) => mapApiMessage(m, conversationId));
      set((state) => ({
        threads: state.threads.map((t) =>
          t.id === conversationId ? { ...t, messages: mapped } : t,
        ),
      }));
    } catch {}
  },

  openOrCreateThread: (otherUserId, peerUser) => {
    const existing = get().threads.find((t) => t.otherUserId === otherUserId);
    if (existing) {
      if (existing.unreadCount > 0 || (peerUser && !existing.otherUser)) {
        const updated = get().threads.map((t) =>
          t.id === existing.id
            ? { ...t, unreadCount: 0, otherUser: peerUser ?? t.otherUser }
            : t,
        );
        saveThreads(updated);
        set({ threads: updated });
      }
      return existing.id;
    }
    const newThread: DirectThread = {
      id: `conv_${otherUserId}`,
      otherUserId,
      otherUser: peerUser,
      lastMessageAt: new Date().toISOString(),
      unreadCount: 0,
      messages: [],
    };
    const next = [newThread, ...get().threads];
    saveThreads(next);
    set({ threads: next });
    return newThread.id;
  },

  openOrCreateThreadAsync: async (otherUserId, peerUser, accessToken) => {
    const localId = get().openOrCreateThread(otherUserId, peerUser);
    const token =
      (accessToken && isJwtValid(accessToken) ? accessToken : null) ??
      (await useAuth.getState().ensureAccessToken());
    if (!token) return localId;
    try {
      const res = await fetch(`${getApiBase()}/messages/conversations`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ otherUserId }),
      });
      if (res.ok) {
        const json = await res.json();
        const conv = json?.data ?? json;
        if (conv?.id) {
          set((state) => {
            const alreadyReal = state.threads.some((t) => t.id === conv.id);
            const filtered = state.threads.filter((t) => t.id !== localId);
            if (alreadyReal) {
              return { threads: filtered };
            }
            const nextThreads = state.threads.map((t) =>
              t.id === localId || t.otherUserId === otherUserId
                ? { ...t, id: conv.id, otherUser: peerUser ?? t.otherUser }
                : t,
            );
            return { threads: nextThreads };
          });
          await get().loadThreadMessages(conv.id, { accessToken: token });
          return conv.id;
        }
      }
    } catch {}
    return localId;
  },

  markThreadRead: (threadId, accessToken) => {
    const current = get().threads;
    if (current.some((t) => t.id === threadId && t.unreadCount > 0)) {
      const next = current.map((t) => (t.id === threadId ? { ...t, unreadCount: 0 } : t));
      saveThreads(next);
      set({ threads: next });
    }
    if (!threadId.startsWith('conv_')) {
      void (async () => {
        const token =
          (accessToken && isJwtValid(accessToken) ? accessToken : null) ??
          (await useAuth.getState().ensureAccessToken());
        if (!token) return;
        await fetch(`${getApiBase()}/messages/conversations/${encodeURIComponent(threadId)}/read`, {
          method: 'POST',
          credentials: 'include',
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => {});
      })();
    }
  },

  uploadChatMedia: async (params) => {
    const token =
      (params.accessToken && isJwtValid(params.accessToken) ? params.accessToken : null) ??
      (await useAuth.getState().ensureAccessToken());
    if (!token) return null;
    const res = await fetch(`${getApiBase()}/messages/media`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        kind: params.kind,
        dataUri: params.dataUri,
        ...(params.filename ? { filename: params.filename } : {}),
        ...(params.mimeType ? { mimeType: params.mimeType } : {}),
        ...(typeof params.durationMs === 'number' && params.durationMs > 0
          ? { durationMs: Math.round(params.durationMs) }
          : {}),
      }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    const d = json?.data ?? json;
    if (!d?.url) return null;
    return {
      type: d.type === 'audio' ? 'audio' : 'image',
      url: String(d.url),
      key: d.key ? String(d.key) : undefined,
      mimeType: d.mimeType ? String(d.mimeType) : undefined,
      sizeBytes: typeof d.sizeBytes === 'number' ? d.sizeBytes : undefined,
      durationMs: typeof d.durationMs === 'number' ? d.durationMs : params.durationMs,
    };
  },

  sendMessage: async (otherUserId, body, opts) => {
    const localThreadId = get().openOrCreateThread(otherUserId, opts?.peerUser);
    const now = new Date().toISOString();
    const tempId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const myId = useAuth.getState().me?.id || 'me';
    const att = opts?.attachment ?? null;
    const fmtDur = (ms?: number) => {
      const s = Math.max(0, Math.round((ms || 0) / 1000));
      return `${Math.floor(s / 60)}:${s % 60 < 10 ? '0' : ''}${s % 60}`;
    };
    const message: DirectThreadMessage = {
      id: tempId,
      conversationId: localThreadId,
      senderId: myId,
      body: body || (att ? (att.type === 'image' ? '📷 Photo' : `🎤 Voice message (${fmtDur(att.durationMs)})`) : ''),
      cleanBody: opts?.sharedCard || att ? body : undefined,
      type: att ? (att.type === 'image' ? 'IMAGE' : 'AUDIO') : opts?.videoId || opts?.sharedCard?.kind === 'video' ? 'VIDEO' : 'TEXT',
      videoId: opts?.videoId,
      videoTitle: opts?.videoTitle,
      videoUrl: opts?.videoUrl,
      replyToId: opts?.replyToId ?? null,
      replyTo: opts?.replyTo ?? null,
      sharedCard: opts?.sharedCard ?? null,
      attachments: att ? [att] : [],
      reactions: [],
      createdAt: now,
    };

    const previewLabel = att
      ? att.type === 'image'
        ? body.trim()
          ? `📷 ${body.trim().slice(0, 70)}`
          : '📷 Photo'
        : `🎤 Voice message${att.durationMs ? ` (${fmtDur(att.durationMs)})` : ''}`
      : opts?.sharedCard
        ? `${opts.sharedCard.kind === 'game' ? '🎮' : opts.sharedCard.kind === 'video' ? '🎬' : opts.sharedCard.kind === 'post' ? '📰' : '🔗'} ${opts.sharedCard.title}`
        : body;

    set((state) => {
      const next = state.threads.map((t) =>
        t.id === localThreadId || t.otherUserId === otherUserId
          ? { ...t, lastMessageAt: now, lastMessagePreview: previewLabel, messages: [...t.messages, message] }
          : t,
      );
      next.sort((a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime());
      saveThreads(next);
      return { threads: next };
    });

    const token =
      (opts?.accessToken && isJwtValid(opts.accessToken) ? opts.accessToken : null) ??
      (await useAuth.getState().ensureAccessToken());
    if (token) {
      try {
        const apiBase = getApiBase();
        const existingConvId = localThreadId.startsWith('conv_') ? null : localThreadId;
        let convId = existingConvId;
        if (!convId) {
          const convRes = await fetch(`${apiBase}/messages/conversations`, {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ otherUserId }),
          });
          if (convRes.ok) {
            const convJson = await convRes.json();
            convId = convJson?.data?.id ?? convJson?.id ?? null;
          }
        }
        if (convId) {
          const hasUrlAlready = opts?.videoUrl ? body.includes(opts.videoUrl) : false;
          const payloadBody = opts?.videoUrl && !hasUrlAlready ? `${body}\n${opts.videoUrl}`.trim() : body;
          const sendRes = await fetch(`${apiBase}/messages/conversations/${encodeURIComponent(convId)}/messages`, {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              body: payloadBody,
              type: att ? (att.type === 'image' ? 'IMAGE' : 'AUDIO') : opts?.videoId || opts?.sharedCard?.kind === 'video' ? 'VIDEO' : 'TEXT',
              ...(opts?.replyToId ? { replyToId: opts.replyToId } : {}),
              ...(opts?.sharedCard ? { sharedCard: opts.sharedCard } : {}),
              ...(att ? { attachment: att } : {}),
            }),
          });
          if (sendRes.ok) {
            const sendJson = await sendRes.json();
            const rawSaved = sendJson?.data ?? sendJson;
            const savedMsg = rawSaved?.id ? mapApiMessage(rawSaved, convId) : null;
            set((state) => ({
              threads: state.threads.map((t) => {
                if (t.id !== localThreadId && t.id !== convId && t.otherUserId !== otherUserId) return t;
                const withoutDup = savedMsg
                  ? t.messages.filter((m) => m.id !== savedMsg.id)
                  : t.messages;
                return {
                  ...t,
                  id: convId as string,
                  lastMessageAt: savedMsg?.createdAt || now,
                  messages: withoutDup.map((m) =>
                    m.id === tempId ? (savedMsg ?? { ...m, conversationId: convId as string }) : m,
                  ),
                };
              }),
            }));
            return true;
          }
          return false;
        }
        return false;
      } catch {
        return false;
      }
    }
    return process.env.NEXT_PUBLIC_DATA_LAYER !== 'api';
  },

  toggleReaction: async (conversationId, messageId, emoji, accessToken) => {
    if (!conversationId || !messageId || messageId.startsWith('msg_')) return;
    const myId = useAuth.getState().me?.id || 'me';
    // Optimistic Instagram/WhatsApp single-reaction toggle
    set((state) => ({
      threads: state.threads.map((t) => {
        if (t.id !== conversationId) return t;
        return {
          ...t,
          messages: t.messages.map((m) => {
            if (m.id !== messageId) return m;
            const prev = m.reactions ?? [];
            const hadSame = prev.some((r) => r.emoji === emoji && r.userIds.includes(myId));
            const stripped = prev
              .map((r) => {
                const userIds = r.userIds.filter((u) => u !== myId);
                return { ...r, userIds, count: userIds.length };
              })
              .filter((r) => r.count > 0);
            if (!hadSame) {
              const existing = stripped.find((r) => r.emoji === emoji);
              if (existing) {
                existing.userIds = [...existing.userIds, myId];
                existing.count = existing.userIds.length;
              } else {
                stripped.push({ emoji, count: 1, userIds: [myId] });
              }
            }
            return { ...m, reactions: stripped };
          }),
        };
      }),
    }));

    const token =
      (accessToken && isJwtValid(accessToken) ? accessToken : null) ??
      (await useAuth.getState().ensureAccessToken());
    if (!token) return;
    try {
      const res = await fetch(
        `${getApiBase()}/messages/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/reactions`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ emoji }),
        },
      );
      if (res.ok) {
        const json = await res.json();
        const data = json?.data ?? json;
        if (Array.isArray(data?.reactions)) {
          get().applyReactionUpdate(conversationId, messageId, data.reactions);
        }
      }
    } catch {}
  },

  deleteMessage: async (conversationId, messageId, accessToken) => {
    if (!conversationId || !messageId || messageId.startsWith('msg_')) return false;
    const token =
      (accessToken && isJwtValid(accessToken) ? accessToken : null) ??
      (await useAuth.getState().ensureAccessToken());
    if (!token) return false;
    try {
      const res = await fetch(
        `${getApiBase()}/messages/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}`,
        {
          method: 'DELETE',
          credentials: 'include',
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (res.ok) {
        get().applyDeletedMessage(conversationId, messageId);
        return true;
      }
    } catch {}
    return false;
  },

  applyIncomingMessage: (raw, activeConvId, myUserId) => {
    if (!raw || !raw.id || !raw.conversationId) return;
    const msg = mapApiMessage(raw);
    const firstAtt = msg.attachments?.[0];
    const preview = firstAtt
      ? firstAtt.type === 'image'
        ? msg.cleanBody?.trim()
          ? `📷 ${msg.cleanBody.trim().slice(0, 70)}`
          : '📷 Photo'
        : '🎤 Voice message'
      : msg.sharedCard
        ? `${msg.sharedCard.kind === 'game' ? '🎮' : msg.sharedCard.kind === 'video' ? '🎬' : msg.sharedCard.kind === 'post' ? '📰' : msg.sharedCard.kind === 'music' ? '🎵' : msg.sharedCard.kind === 'live' ? '🔴' : '🔗'} ${msg.sharedCard.title}`
        : msg.body;
    const fromOther = Boolean(myUserId && msg.senderId !== myUserId);
    const isActive = activeConvId === msg.conversationId;

    set((state) => {
      const existsThread = state.threads.some((t) => t.id === msg.conversationId);
      if (!existsThread) {
        // Trigger background sync when a brand-new conversation arrives
        void get().syncConversations({ myUserId });
        return state;
      }
      const next = state.threads.map((t) => {
        if (t.id !== msg.conversationId) return t;
        if (t.messages.some((m) => m.id === msg.id)) {
          return {
            ...t,
            messages: t.messages.map((m) => (m.id === msg.id ? msg : m)),
          };
        }
        // Replace optimistic pending message if same sender + matching body within 10s
        const tempIdx = !fromOther
          ? t.messages.findIndex(
              (m) =>
                m.id.startsWith('msg_') &&
                (m.body === msg.body ||
                  m.cleanBody === msg.cleanBody ||
                  (m.attachments?.[0]?.url && m.attachments[0].url === msg.attachments?.[0]?.url) ||
                  (m.sharedCard && m.sharedCard.url === msg.sharedCard?.url)),
            )
          : -1;
        const nextMessages =
          tempIdx >= 0
            ? t.messages.map((m, i) => (i === tempIdx ? msg : m))
            : [...t.messages, msg];
        return {
          ...t,
          lastMessageAt: msg.createdAt,
          lastMessagePreview: preview,
          unreadCount: fromOther && !isActive ? Math.min(99, t.unreadCount + 1) : isActive ? 0 : t.unreadCount,
          messages: nextMessages,
        };
      });
      next.sort((a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime());
      return { threads: next };
    });
  },

  applyReactionUpdate: (conversationId, messageId, reactions) => {
    set((state) => ({
      threads: state.threads.map((t) =>
        t.id === conversationId
          ? {
              ...t,
              messages: t.messages.map((m) =>
                m.id === messageId ? { ...m, reactions } : m,
              ),
            }
          : t,
      ),
    }));
  },

  applyDeletedMessage: (conversationId, messageId) => {
    set((state) => ({
      threads: state.threads.map((t) =>
        t.id === conversationId
          ? { ...t, messages: t.messages.filter((m) => m.id !== messageId) }
          : t,
      ),
    }));
  },

  applyReadUpdate: (conversationId, userId, myUserId) => {
    if (!myUserId || userId !== myUserId) return;
    set((state) => ({
      threads: state.threads.map((t) =>
        t.id === conversationId ? { ...t, unreadCount: 0 } : t,
      ),
    }));
  },
}));
