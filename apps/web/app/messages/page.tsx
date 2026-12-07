'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { io, type Socket } from 'socket.io-client';

import { Avatar, Button, Dropdown, EmptyState, Icon, useToast } from '@xhare/ui';

import {
  ChatImageBubble,
  ChatImageLightbox,
  ChatVoiceBubble,
  formatVoiceTime,
} from '@/components/ChatMediaBubbles';
import { PageShell } from '@/components/PageShell';
import { getApiBase } from '@/lib/api-base';
import { getUserById } from '@/lib/mock/db';
import {
  useAuth,
  useMessagesStore,
  useUI,
  type ChatMessageReaction,
  type ChatReplyPreview,
  type ChatSharedCard,
  type DirectThreadMessage,
} from '@/lib/store';
import { cn, formatDuration, timeAgo } from '@/lib/utils';

const QUICK_REACTIONS = ['❤️', '😂', '😮', '😢', '🙏', '👍', '🔥'] as const;

function toInternalHref(url: string, card: ChatSharedCard): string {
  try {
    const parsed = new URL(url, typeof window !== 'undefined' ? window.location.origin : 'https://xhare.cc');
    if (
      parsed.hostname.endsWith('xhare.cc') ||
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1'
    ) {
      return `${parsed.pathname}${parsed.search}${parsed.hash}` || '/';
    }
  } catch {}
  switch (card.kind) {
    case 'video':
      return `/watch/${encodeURIComponent(card.id)}`;
    case 'post':
      return `/posts/${encodeURIComponent(card.id)}`;
    case 'game':
      return card.meta?.roomCode
        ? `/games?room=${encodeURIComponent(String(card.meta.roomCode))}${card.meta?.gameId ? `&game=${encodeURIComponent(String(card.meta.gameId))}` : ''}`
        : card.meta?.gameId
          ? `/games?game=${encodeURIComponent(String(card.meta.gameId))}`
          : '/games';
    case 'music':
      return `/music?track=${encodeURIComponent(card.id)}`;
    case 'live':
      return `/live/${encodeURIComponent(card.id)}`;
    case 'community':
      return `/communities?group=${encodeURIComponent(card.id)}`;
    case 'profile':
      return `/@${encodeURIComponent(card.id)}`;
    default:
      return url;
  }
}

function renderBodyWithLinks(text: string, isFromMe: boolean) {
  const urlRegex = /(https?:\/\/[^\s)]+)/g;
  const parts = text.split(urlRegex);
  return parts.map((part, index) => {
    if (/^https?:\/\//i.test(part)) {
      const cleanHref = part
        .replace(/^https?:\/\/a\.xhare\.cc(?=\/|$|\?|#)/i, 'https://xhare.cc')
        .replace(/[.,;!?]+$/, '');
      return (
        <a
          key={index}
          href={cleanHref}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            'font-medium underline break-all',
            isFromMe ? 'text-white/95 hover:text-white' : 'text-primary hover:underline',
          )}
        >
          {part}
        </a>
      );
    }
    return part;
  });
}

function SharedChatCard({ card, fromMe }: { card: ChatSharedCard; fromMe: boolean }) {
  const href = toInternalHref(card.url, card);

  if (card.kind === 'game') {
    const accent = typeof card.meta?.accent === 'string' ? card.meta.accent : '#FE2C55';
    const roomCode = card.meta?.roomCode ? String(card.meta.roomCode) : '';
    return (
      <Link
        href={href}
        className="group block w-[250px] sm:w-[276px] overflow-hidden rounded-2xl border border-white/15 bg-gradient-to-br from-[#1b1028] via-[#131420] to-[#0c1a24] text-white shadow-lg transition-all hover:scale-[1.01] hover:border-accent/60"
      >
        <div
          className="relative flex items-center justify-between px-3.5 py-3"
          style={{ background: `linear-gradient(135deg, ${accent}38, transparent 70%)` }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-md"
              style={{ backgroundColor: accent }}
            >
              <Icon name="gamepad" size="md" />
            </span>
            <div className="min-w-0">
              <span className="inline-block rounded-full bg-white/15 px-2 py-0.5 text-[9.5px] font-black uppercase tracking-wider text-accent">
                {card.badge || (roomCode ? 'GAME INVITE' : 'ARCADE')}
              </span>
              <p className="truncate text-sm font-extrabold leading-tight mt-0.5">{card.title}</p>
            </div>
          </div>
        </div>
        <div className="border-t border-white/10 bg-black/30 px-3.5 py-2.5 space-y-2">
          <p className="line-clamp-2 text-[11.5px] text-white/75 leading-snug">
            {card.subtitle || 'Play live right inside XHARE'}
          </p>
          <div className="flex items-center justify-between gap-2">
            {roomCode ? (
              <span className="rounded-md bg-white/10 px-2 py-0.5 font-mono text-[11px] font-black tracking-wider text-accent">
                CODE: {roomCode}
              </span>
            ) : (
              <span className="text-[11px] font-semibold text-white/60">Cross-play Mobile & Web</span>
            )}
            <span className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-[11px] font-extrabold text-white shadow-sm group-hover:brightness-110">
              {roomCode ? 'Join Match →' : 'Play Now →'}
            </span>
          </div>
        </div>
      </Link>
    );
  }

  if (card.kind === 'video' || card.kind === 'live') {
    const isLive = card.kind === 'live';
    const isSi = card.badge?.includes('සිංහල') || Boolean(card.meta?.hasSinhalaAi);
    return (
      <Link
        href={href}
        className={cn(
          'group block w-[248px] sm:w-[276px] overflow-hidden rounded-2xl border shadow-md transition-all hover:shadow-xl',
          fromMe
            ? 'border-white/20 bg-[#121218] text-white'
            : 'border-line bg-surface-1 text-fg hover:border-primary/40',
        )}
      >
        <div className="relative aspect-video w-full overflow-hidden bg-black">
          <img
            src={card.thumbUrl || '/images/og-image.jpg'}
            alt={card.title}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
          <div className="absolute inset-0 flex items-center justify-center bg-black/25 group-hover:bg-black/35 transition-colors">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/95 text-white shadow-xl transition-transform group-hover:scale-110">
              <Icon name="play" size="sm" className="ml-0.5" />
            </span>
          </div>
          {card.badge && (
            <span
              className={cn(
                'absolute left-2 top-2 rounded-full px-2 py-0.5 text-[9.5px] font-black uppercase tracking-wide shadow',
                isLive
                  ? 'bg-red-600 text-white'
                  : isSi
                    ? 'bg-accent text-black'
                    : 'bg-black/75 text-white',
              )}
            >
              {isLive ? `● ${card.badge}` : card.badge}
            </span>
          )}
          {card.durationMs && card.durationMs > 0 ? (
            <span className="absolute bottom-2 right-2 rounded-md bg-black/80 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white">
              {formatDuration(card.durationMs)}
            </span>
          ) : null}
        </div>
        <div className="p-2.5 sm:p-3">
          <p className="line-clamp-2 text-xs font-bold leading-snug">{card.title}</p>
          <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] opacity-80">
            <span className="truncate font-medium">{card.subtitle || 'XHARE'}</span>
            <span className="shrink-0 font-bold text-primary">
              {isLive ? 'Join LIVE →' : 'Watch →'}
            </span>
          </div>
        </div>
      </Link>
    );
  }

  // Post / Music / Community / Profile rich card
  const iconName =
    card.kind === 'music'
      ? 'headphones'
      : card.kind === 'community'
        ? 'following'
        : card.kind === 'profile'
          ? 'profile'
          : 'posts';
  const cta =
    card.kind === 'music'
      ? 'Listen →'
      : card.kind === 'community'
        ? 'Open →'
        : card.kind === 'profile'
          ? 'Profile →'
          : 'Read →';

  return (
    <Link
      href={href}
      className={cn(
        'group block w-[248px] sm:w-[276px] overflow-hidden rounded-2xl border shadow-sm transition-all hover:shadow-lg',
        fromMe
          ? 'border-white/20 bg-[#14141b] text-white'
          : 'border-line bg-surface-1 text-fg hover:border-primary/40',
      )}
    >
      {card.thumbUrl && card.kind !== 'profile' && (
        <div className="relative h-28 w-full overflow-hidden bg-surface-3">
          <img
            src={card.thumbUrl}
            alt={card.title}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
          {card.badge && (
            <span className="absolute left-2 top-2 rounded-full bg-black/75 px-2 py-0.5 text-[9.5px] font-black uppercase text-white">
              {card.badge}
            </span>
          )}
        </div>
      )}
      <div className="flex items-center gap-2.5 p-3">
        {card.avatarUrl ? (
          <Avatar src={card.avatarUrl} name={card.title} size="sm" />
        ) : (
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
            <Icon name={iconName} size="sm" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-xs font-bold leading-snug">{card.title}</p>
          {card.subtitle && (
            <p className="truncate text-[11px] opacity-75 mt-0.5">{card.subtitle}</p>
          )}
        </div>
        <span className="shrink-0 text-[11px] font-bold text-primary">{cta}</span>
      </div>
    </Link>
  );
}

/**
 * Instagram / WhatsApp-grade cross-platform Direct Messaging Inbox:
 * - Real-time Socket.IO `/messages` (instant Web ↔ Mobile sync, typing indicator, live reactions, unsend)
 * - Double-click/double-tap heart ❤️ + emoji reaction bar (❤️ 😂 😮 😢 🙏 👍 🔥)
 * - Quote replies with jump-to-original highlight
 * - Rich in-app cards for Videos/Reels, Posts/Articles, Live 1v1 Games, Music, LIVE, Communities & Profiles
 * - Quick `+` picker inside chat to drop a video or arcade game directly into the thread
 */
export default function MessagesPage() {
  const router = useRouter();
  const me = useAuth((state) => state.me);
  const isLoggedIn = useAuth((state) => state.isLoggedIn);
  const accessToken = useAuth((state) => state.accessToken);
  const threads = useMessagesStore((state) => state.threads);
  const contacts = useMessagesStore((state) => state.contacts);
  const loadingThreads = useMessagesStore((state) => state.loadingThreads);
  const syncConversations = useMessagesStore((state) => state.syncConversations);
  const loadContacts = useMessagesStore((state) => state.loadContacts);
  const loadThreadMessages = useMessagesStore((state) => state.loadThreadMessages);
  const openOrCreateThreadAsync = useMessagesStore((state) => state.openOrCreateThreadAsync);
  const markThreadRead = useMessagesStore((state) => state.markThreadRead);
  const sendMessage = useMessagesStore((state) => state.sendMessage);
  const toggleReaction = useMessagesStore((state) => state.toggleReaction);
  const deleteMessage = useMessagesStore((state) => state.deleteMessage);
  const applyIncomingMessage = useMessagesStore((state) => state.applyIncomingMessage);
  const applyReactionUpdate = useMessagesStore((state) => state.applyReactionUpdate);
  const applyDeletedMessage = useMessagesStore((state) => state.applyDeletedMessage);
  const applyReadUpdate = useMessagesStore((state) => state.applyReadUpdate);
  const uploadChatMedia = useMessagesStore((state) => state.uploadChatMedia);
  const setReportTarget = useUI((state) => state.setReportTarget);
  const toast = useToast();

  const [mounted, setMounted] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(threads[0]?.id ?? null);
  const [draft, setDraft] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [contactFilter, setContactFilter] = useState('');
  const [mobileThreadOpen, setMobileThreadOpen] = useState(false);
  const [replyingTo, setReplyingTo] = useState<ChatReplyPreview | null>(null);
  const [openMenuMsgId, setOpenMenuMsgId] = useState<string | null>(null);
  const [highlightMsgId, setHighlightMsgId] = useState<string | null>(null);
  const [heartPopMsgId, setHeartPopMsgId] = useState<string | null>(null);
  const [peerTyping, setPeerTyping] = useState(false);
  const [socketConnected, setSocketConnected] = useState(false);

  // Quick share (+) drawer inside composer
  const [sharePickerOpen, setSharePickerOpen] = useState(false);
  const [shareTab, setShareTab] = useState<'videos' | 'games'>('videos');
  const [shareQuery, setShareQuery] = useState('');
  const [shareLoading, setShareLoading] = useState(false);
  const [quickVideos, setQuickVideos] = useState<ChatSharedCard[]>([]);
  const [quickGames, setQuickGames] = useState<ChatSharedCard[]>([]);

  // Photo attachment & voice note recorder state
  const [pendingPhoto, setPendingPhoto] = useState<{ dataUri: string; name: string; mimeType: string } | null>(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [lightbox, setLightbox] = useState<{ src: string; caption?: string } | null>(null);
  const [recordingVoice, setRecordingVoice] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [recordLevels, setRecordLevels] = useState<number[]>([0.2, 0.25, 0.18]);
  const [deepLinkConvId, setDeepLinkConvId] = useState<string | null>(null);

  const photoInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordStartedAtRef = useRef<number>(0);
  const recordIntervalRef = useRef<number | undefined>(undefined);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const cancelVoiceRef = useRef<boolean>(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const socketRef = useRef<Socket | null>(null);
  const activeIdRef = useRef<string | null>(activeId);
  const typingTimerRef = useRef<number | undefined>(undefined);
  const lastTypingEmitRef = useRef<number>(0);

  activeIdRef.current = activeId;

  useEffect(() => {
    setMounted(true);
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      const conv = (sp.get('conv') || sp.get('conversation') || '').trim();
      if (conv) setDeepLinkConvId(conv);
    }
  }, []);

  // Initial sync + slow 25s fallback poll (Socket.IO handles instant delivery)
  useEffect(() => {
    if (!mounted || !isLoggedIn) return;
    void syncConversations({ accessToken, myUserId: me?.id });
    void loadContacts({ accessToken });
    const interval = window.setInterval(() => {
      void syncConversations({ accessToken, myUserId: me?.id });
    }, 25000);
    return () => window.clearInterval(interval);
  }, [mounted, isLoggedIn, accessToken, me?.id, syncConversations, loadContacts]);

  // Real-time Socket.IO `/messages` connection
  useEffect(() => {
    if (!mounted || !isLoggedIn) return;
    let cancelled = false;
    void (async () => {
      const token = accessToken || (await useAuth.getState().ensureAccessToken());
      if (!token || cancelled) return;
      const origin = getApiBase().replace(/\/api\/v1\/?$/, '');
      const sock = io(`${origin}/messages`, {
        transports: ['websocket', 'polling'],
        auth: { token },
        reconnection: true,
        reconnectionDelay: 1200,
      });
      socketRef.current = sock;

      sock.on('connect', () => {
        setSocketConnected(true);
        const cur = activeIdRef.current;
        if (cur && !cur.startsWith('conv_')) {
          sock.emit('join:conversation', { conversationId: cur });
        }
      });
      sock.on('disconnect', () => setSocketConnected(false));

      sock.on('message:new', (msg: any) => {
        applyIncomingMessage(msg, activeIdRef.current, me?.id);
        if (msg?.conversationId === activeIdRef.current && msg?.senderId !== me?.id) {
          setPeerTyping(false);
          sock.emit('read', { conversationId: msg.conversationId });
        }
      });

      sock.on(
        'message:reaction',
        (payload: { conversationId?: string; messageId?: string; reactions?: ChatMessageReaction[] }) => {
          if (payload?.conversationId && payload?.messageId && Array.isArray(payload.reactions)) {
            applyReactionUpdate(payload.conversationId, payload.messageId, payload.reactions);
          }
        },
      );

      sock.on('message:deleted', (payload: { conversationId?: string; messageId?: string }) => {
        if (payload?.conversationId && payload?.messageId) {
          applyDeletedMessage(payload.conversationId, payload.messageId);
        }
      });

      sock.on('typing:update', (payload: { conversationId?: string; userId?: string; typing?: boolean }) => {
        if (payload?.conversationId === activeIdRef.current && payload?.userId !== me?.id) {
          setPeerTyping(Boolean(payload.typing));
          window.clearTimeout(typingTimerRef.current);
          if (payload.typing) {
            typingTimerRef.current = window.setTimeout(() => setPeerTyping(false), 3500);
          }
        }
      });

      sock.on('read:update', (payload: { conversationId?: string; userId?: string }) => {
        if (payload?.conversationId && payload?.userId) {
          applyReadUpdate(payload.conversationId, payload.userId, me?.id);
        }
      });
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(typingTimerRef.current);
      socketRef.current?.disconnect();
      socketRef.current = null;
      setSocketConnected(false);
    };
  }, [mounted, isLoggedIn, accessToken, me?.id, applyIncomingMessage, applyReactionUpdate, applyDeletedMessage, applyReadUpdate]);

  useEffect(() => {
    if (deepLinkConvId && threads.some((t) => t.id === deepLinkConvId)) {
      setActiveId(deepLinkConvId);
      setMobileThreadOpen(true);
      setDeepLinkConvId(null);
      return;
    }
    if (!activeId && threads[0]?.id) {
      setActiveId(threads[0].id);
    }
  }, [activeId, threads, deepLinkConvId]);

  const activeThread = threads.find((t) => t.id === activeId) ?? threads[0] ?? null;
  const other = activeThread
    ? activeThread.otherUser ?? getUserById(activeThread.otherUserId)
    : null;
  const activeMessages = activeThread?.messages ?? [];

  // Join active conversation socket room + fetch messages
  useEffect(() => {
    if (!mounted || !isLoggedIn || !activeThread?.id) return;
    const cid = activeThread.id;
    setPeerTyping(false);
    setReplyingTo(null);
    setOpenMenuMsgId(null);
    void loadThreadMessages(cid, { accessToken });
    if (!cid.startsWith('conv_') && socketRef.current?.connected) {
      socketRef.current.emit('join:conversation', { conversationId: cid });
    }
    return () => {
      if (!cid.startsWith('conv_') && socketRef.current?.connected) {
        socketRef.current.emit('leave:conversation', { conversationId: cid });
      }
    };
  }, [mounted, isLoggedIn, activeThread?.id, accessToken, loadThreadMessages]);

  useEffect(() => {
    if (activeMessages.length > 0) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeMessages.length, activeId]);

  // Quick share (+) catalog search
  const loadQuickShare = useCallback(
    async (q: string) => {
      setShareLoading(true);
      try {
        const token = accessToken || (await useAuth.getState().ensureAccessToken());
        if (!token) return;
        const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
        const res = await fetch(`${getApiBase()}/messages/quick-share${qs}`, {
          credentials: 'include',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const json = await res.json();
        const data = json?.data ?? json;
        setQuickVideos(Array.isArray(data?.videos) ? data.videos : []);
        setQuickGames(Array.isArray(data?.games) ? data.games : []);
      } finally {
        setShareLoading(false);
      }
    },
    [accessToken],
  );

  useEffect(() => {
    if (!sharePickerOpen || !isLoggedIn) return;
    const t = window.setTimeout(() => void loadQuickShare(shareQuery), shareQuery.trim() ? 220 : 0);
    return () => window.clearTimeout(t);
  }, [sharePickerOpen, shareQuery, isLoggedIn, loadQuickShare]);

  useEffect(() => {
    if (!mounted || !isLoggedIn || !pickerOpen) return;
    const clean = contactFilter.trim();
    const delay = clean.length >= 2 ? 260 : 0;
    const timer = window.setTimeout(() => {
      if (clean.length === 0 || clean.length >= 2) {
        void loadContacts({ accessToken, query: clean || undefined });
      }
    }, delay);
    return () => window.clearTimeout(timer);
  }, [mounted, isLoggedIn, pickerOpen, contactFilter, accessToken, loadContacts]);

  const filteredContacts = contacts.filter((u) => {
    if (me && u.id === me.id) return false;
    const q = contactFilter.trim().replace(/^@+/, '').toLowerCase();
    if (!q) return true;
    return (
      u.username.toLowerCase().includes(q) ||
      u.displayName.toLowerCase().includes(q)
    );
  });

  const emitTyping = (typing: boolean) => {
    const cid = activeThread?.id;
    if (!cid || cid.startsWith('conv_') || !socketRef.current?.connected) return;
    const now = Date.now();
    if (typing && now - lastTypingEmitRef.current < 1800) return;
    lastTypingEmitRef.current = typing ? now : 0;
    socketRef.current.emit('typing', { conversationId: cid, typing });
  };

  const cleanupVoiceRecorder = useCallback(() => {
    window.clearInterval(recordIntervalRef.current);
    recordIntervalRef.current = undefined;
    try {
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    } catch {}
    mediaStreamRef.current = null;
    try {
      void audioCtxRef.current?.close();
    } catch {}
    audioCtxRef.current = null;
    mediaRecorderRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      cancelVoiceRef.current = true;
      try {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
      } catch {}
      cleanupVoiceRecorder();
    };
  }, [cleanupVoiceRecorder]);

  const stageImageFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      toast.error('Please select an image file (JPG, PNG, WebP, or GIF).');
      return;
    }
    if (file.size > 11 * 1024 * 1024) {
      toast.error('Image exceeds 11 MB limit.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPendingPhoto({
          dataUri: reader.result,
          name: file.name || 'photo.jpg',
          mimeType: file.type || 'image/jpeg',
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const startVoiceRecording = async () => {
    if (!activeThread || recordingVoice || uploadingMedia) return;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      toast.error('Voice recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const preferredTypes = [
        'audio/mp4',
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/ogg;codecs=opus',
      ];
      const chosenMime = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || '';
      const recorder = chosenMime ? new MediaRecorder(stream, { mimeType: chosenMime }) : new MediaRecorder(stream);
      audioChunksRef.current = [];
      cancelVoiceRef.current = false;
      recordStartedAtRef.current = Date.now();

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      const targetThread = activeThread;
      const targetOther = other ?? undefined;
      const replySnapshot = replyingTo;

      recorder.onstop = () => {
        const wasCancelled = cancelVoiceRef.current;
        const durationMs = Math.max(0, Date.now() - recordStartedAtRef.current);
        const chunks = audioChunksRef.current.slice();
        const mime = (recorder.mimeType || chosenMime || 'audio/webm').split(';')[0] || 'audio/webm';
        cleanupVoiceRecorder();
        setRecordingVoice(false);
        setRecordSeconds(0);
        setRecordLevels([0.2, 0.25, 0.18]);
        if (wasCancelled) return;
        const blob = new Blob(chunks, { type: mime });
        if (blob.size < 400 || durationMs < 400) {
          toast.error('Voice message was too short.');
          return;
        }
        setUploadingMedia(true);
        const reader = new FileReader();
        reader.onload = async () => {
          try {
            if (typeof reader.result !== 'string') return;
            const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
            const uploaded = await uploadChatMedia({
              kind: 'audio',
              dataUri: reader.result,
              filename: `voice_${Date.now()}.${ext}`,
              mimeType: mime,
              durationMs,
              accessToken,
            });
            if (!uploaded) {
              toast.error('Could not upload voice message.');
              return;
            }
            setReplyingTo(null);
            const ok = await sendMessage(targetThread.otherUserId, '', {
              attachment: uploaded,
              replyToId: replySnapshot?.id,
              replyTo: replySnapshot,
              accessToken,
              peerUser: targetOther,
            });
            if (!ok) toast.error('Could not send voice message.');
          } finally {
            setUploadingMedia(false);
          }
        };
        reader.readAsDataURL(blob);
      };

      let analyser: AnalyserNode | null = null;
      let freqData: Uint8Array<ArrayBuffer> | null = null;
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        const src = ctx.createMediaStreamSource(stream);
        analyser = ctx.createAnalyser();
        analyser.fftSize = 64;
        src.connect(analyser);
        freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
        audioCtxRef.current = ctx;
      } catch {}

      mediaRecorderRef.current = recorder;
      recorder.start(200);
      setRecordingVoice(true);
      setRecordSeconds(0);
      setRecordLevels([0.18, 0.24, 0.2]);

      recordIntervalRef.current = window.setInterval(() => {
        const elapsedSec = Math.floor((Date.now() - recordStartedAtRef.current) / 1000);
        setRecordSeconds(elapsedSec);
        let level = 0.25 + Math.random() * 0.2;
        if (analyser && freqData) {
          analyser.getByteTimeDomainData(freqData);
          let peak = 0;
          for (let i = 0; i < freqData.length; i++) {
            const v = Math.abs((freqData[i]! - 128) / 128);
            if (v > peak) peak = v;
          }
          level = Math.max(0.14, Math.min(1, peak * 2.4));
        }
        setRecordLevels((prev) => [...prev.slice(-26), level]);
        if (elapsedSec >= 178 && recorder.state === 'recording') {
          recorder.stop();
        }
      }, 150);
    } catch {
      cleanupVoiceRecorder();
      toast.error('Allow microphone permission to record voice notes.');
    }
  };

  const stopVoiceRecording = (cancel: boolean) => {
    cancelVoiceRef.current = cancel;
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    } else {
      cleanupVoiceRecorder();
      setRecordingVoice(false);
      setRecordSeconds(0);
    }
  };

  const handleSend = async () => {
    const body = draft.trim();
    const photo = pendingPhoto;
    if ((!body && !photo) || !activeThread || uploadingMedia) return;
    const replySnapshot = replyingTo;
    setDraft('');
    setPendingPhoto(null);
    setReplyingTo(null);
    emitTyping(false);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    let uploadedAtt = null;
    if (photo) {
      setUploadingMedia(true);
      try {
        uploadedAtt = await uploadChatMedia({
          kind: 'image',
          dataUri: photo.dataUri,
          filename: photo.name,
          mimeType: photo.mimeType,
          accessToken,
        });
        if (!uploadedAtt) {
          setPendingPhoto(photo);
          toast.error('Could not upload photo. Please try again.');
          return;
        }
      } finally {
        setUploadingMedia(false);
      }
    }
    const ok = await sendMessage(activeThread.otherUserId, body, {
      attachment: uploadedAtt,
      replyToId: replySnapshot?.id,
      replyTo: replySnapshot,
      accessToken,
      peerUser: other ?? undefined,
    });
    if (!ok) {
      toast.error('Could not deliver message. Please check your connection and sign in.');
    }
  };

  const handleSendQuickCard = async (card: ChatSharedCard) => {
    if (!activeThread) return;
    setSharePickerOpen(false);
    const note = draft.trim();
    if (note) setDraft('');
    const replySnapshot = replyingTo;
    setReplyingTo(null);
    const ok = await sendMessage(activeThread.otherUserId, note || card.title, {
      videoId: card.kind === 'video' ? card.id : undefined,
      videoTitle: card.title,
      videoUrl: card.url,
      sharedCard: card,
      replyToId: replySnapshot?.id,
      replyTo: replySnapshot,
      accessToken,
      peerUser: other ?? undefined,
    });
    if (!ok) {
      toast.error('Could not share item into chat.');
    }
  };

  const handleDoubleClickHeart = (msg: DirectThreadMessage) => {
    if (!activeThread || msg.id.startsWith('msg_')) return;
    setHeartPopMsgId(msg.id);
    window.setTimeout(() => setHeartPopMsgId((cur) => (cur === msg.id ? null : cur)), 650);
    void toggleReaction(activeThread.id, msg.id, '❤️', accessToken);
  };

  const jumpToMessage = (messageId: string) => {
    const el = document.getElementById(`dm-msg-${messageId}`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightMsgId(messageId);
    window.setTimeout(() => setHighlightMsgId((cur) => (cur === messageId ? null : cur)), 1300);
  };

  useEffect(() => {
    if (activeThread?.id && activeThread.unreadCount > 0) {
      markThreadRead(activeThread.id, accessToken);
    }
  }, [activeThread?.id, activeThread?.unreadCount, markThreadRead, accessToken]);

  if (!mounted) {
    return (
      <PageShell className="max-w-[1280px] !pt-3 md:!pt-20 !pb-24 md:!pb-6">
        <div className="h-[calc(100dvh-165px)] md:h-[calc(100dvh-125px)] animate-pulse rounded-2xl border border-line bg-surface-1" />
      </PageShell>
    );
  }

  if (process.env.NEXT_PUBLIC_DATA_LAYER === 'api' && !isLoggedIn) {
    return (
      <PageShell className="max-w-[920px] !pt-4 md:!pt-20 !pb-24 md:!pb-12">
        <div className="rounded-3xl border border-line bg-surface-1 p-8 text-center shadow-xl">
          <EmptyState
            icon="messages"
            title="Log in to use Xhare Messages"
            description="Chat instantly across Mobile & Web — send videos, articles, and live 1v1 game invites directly inside conversations with emoji reactions and replies."
            action={
              <Link href="/login">
                <Button className="rounded-full px-6 font-bold">Log in</Button>
              </Link>
            }
          />
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell className="max-w-[1280px] !pt-2 md:!pt-20 !pb-24 md:!pb-6">
      <div
        className="flex h-[calc(100dvh-156px)] md:h-[calc(100dvh-125px)] overflow-hidden rounded-2xl border border-line bg-surface-1 shadow-2xl"
        onClick={() => {
          if (openMenuMsgId) setOpenMenuMsgId(null);
        }}
      >
        {/* Conversations Sidebar */}
        <aside
          aria-label="Conversations"
          className={cn(
            'flex flex-col border-r border-line md:w-[330px] md:shrink-0',
            mobileThreadOpen ? 'hidden md:flex' : 'flex w-full',
          )}
        >
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-extrabold text-fg">Messages</h1>
              {socketConnected && (
                <span
                  title="Real-time Web ↔ Mobile sync active"
                  className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-400"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  Live
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setPickerOpen((v) => !v);
                if (isLoggedIn) void loadContacts({ accessToken });
              }}
              className="rounded-full border border-line bg-surface-2 px-3 py-1 text-xs font-bold text-fg hover:border-primary hover:text-primary transition-colors"
            >
              + New chat
            </button>
          </div>

          {pickerOpen && (
            <div className="border-b border-line bg-surface-2 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Start chat</p>
                <input
                  type="search"
                  value={contactFilter}
                  onChange={(e) => setContactFilter(e.target.value)}
                  placeholder="Search @username..."
                  className="h-7 w-44 rounded-full border border-line bg-bg px-2.5 text-xs text-fg placeholder:text-muted focus:border-accent focus:outline-none"
                />
              </div>
              <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
                {filteredContacts.length === 0 ? (
                  <p className="text-xs text-muted py-1">
                    {contactFilter.trim().length >= 2
                      ? 'No matching creators found.'
                      : 'Follow creators or type an @username (2+ chars) to chat.'}
                  </p>
                ) : (
                  filteredContacts.map((person) => (
                    <button
                      key={person.id}
                      type="button"
                      onClick={async () => {
                        const tid = await openOrCreateThreadAsync(person.id, person, accessToken);
                        setActiveId(tid);
                        setPickerOpen(false);
                        setContactFilter('');
                        setMobileThreadOpen(true);
                      }}
                      className="flex items-center gap-1.5 rounded-full border border-line bg-bg px-2.5 py-1 text-xs font-medium text-fg hover:border-primary transition-colors"
                    >
                      <Avatar src={person.avatarUrl} name={person.displayName} size="xs" />
                      <span>@{person.username}</span>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}

          <div className="flex-1 overflow-y-auto">
            {loadingThreads && threads.length === 0 ? (
              <div className="space-y-3 p-4">
                <div className="h-14 animate-pulse rounded-xl bg-surface-2" />
                <div className="h-14 animate-pulse rounded-xl bg-surface-2" />
              </div>
            ) : threads.length === 0 ? (
              <EmptyState
                icon="messages"
                title="No conversations yet"
                description="Tap + New chat above to start messaging or send videos & game invites."
              />
            ) : (
              threads.map((thread) => {
                const peer = thread.otherUser ?? getUserById(thread.otherUserId);
                const last = thread.messages[thread.messages.length - 1];
                const subtitle =
                  thread.lastMessagePreview ||
                  (last?.sharedCard
                    ? `${last.sharedCard.kind === 'game' ? '🎮' : last.sharedCard.kind === 'video' ? '🎬' : '🔗'} ${last.sharedCard.title}`
                    : last?.cleanBody || last?.body || 'Start chatting');
                return (
                  <button
                    key={thread.id}
                    type="button"
                    onClick={() => {
                      setActiveId(thread.id);
                      setMobileThreadOpen(true);
                      markThreadRead(thread.id, accessToken);
                    }}
                    aria-current={thread.id === activeThread?.id ? 'true' : undefined}
                    className={cn(
                      'flex w-full items-center gap-3 border-b border-line/60 px-4 py-3 text-left transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent',
                      thread.id === activeThread?.id && 'bg-surface-2',
                    )}
                  >
                    <Avatar src={peer?.avatarUrl} name={peer?.displayName} verified={peer?.verified} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={cn(
                            'truncate text-sm text-fg',
                            thread.unreadCount > 0 ? 'font-extrabold' : 'font-semibold',
                          )}
                        >
                          {peer?.displayName ?? peer?.username ?? thread.otherUserId}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {thread.unreadCount > 0 && (
                            <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-primary px-1.5 text-[10px] font-black text-white">
                              {thread.unreadCount}
                            </span>
                          )}
                          {last && mounted && (
                            <span className="text-[11px] text-muted">{timeAgo(last.createdAt)}</span>
                          )}
                        </div>
                      </div>
                      <p
                        className={cn(
                          'truncate text-xs mt-0.5',
                          thread.unreadCount > 0 ? 'font-semibold text-fg' : 'text-muted',
                        )}
                      >
                        {subtitle}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {mobileThreadOpen && (
          <div
            aria-hidden="true"
            onClick={() => setMobileThreadOpen(false)}
            className="fixed inset-0 z-[115] bg-black/70 backdrop-blur-sm md:hidden"
          />
        )}

        {/* Active Conversation Thread */}
        <section
          className={cn(
            'min-w-0 flex-1 flex-col',
            mobileThreadOpen
              ? 'fixed inset-x-2 top-[72px] bottom-2.5 z-[120] flex overflow-hidden rounded-3xl border border-line bg-surface-1 shadow-2xl md:relative md:inset-auto md:z-auto md:flex md:w-auto md:rounded-none md:border-0 md:bg-transparent md:shadow-none'
              : 'hidden md:flex',
          )}
        >
          {activeThread && other ? (
            <>
              <header className="flex h-14 shrink-0 items-center gap-2.5 border-b border-line bg-surface-1/95 px-3 backdrop-blur-md sm:px-4">
                <button
                  type="button"
                  onClick={() => setMobileThreadOpen(false)}
                  aria-label="Back to conversations"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-fg hover:bg-surface-2 active:scale-95 transition-transform md:hidden"
                >
                  <Icon name="chevronLeft" size="md" />
                </button>
                <Avatar
                  src={other.avatarUrl}
                  name={other.displayName}
                  verified={other.verified}
                  size="sm"
                  onClick={() => router.push(`/@${other.username}`)}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-fg leading-tight">{other.displayName}</p>
                  <p className="truncate text-[11px] leading-tight text-muted">
                    {peerTyping ? (
                      <span className="font-semibold text-accent">typing...</span>
                    ) : (
                      `@${other.username}`
                    )}
                  </p>
                </div>
                <Dropdown
                  label="Conversation options"
                  trigger={
                    <span className="flex h-8 w-8 items-center justify-center rounded-full text-fg hover:bg-surface-2 cursor-pointer">
                      <Icon name="more" size="sm" />
                    </span>
                  }
                  items={[
                    {
                      key: 'view-profile',
                      label: `View @${other.username}`,
                      icon: 'profile',
                      onSelect: () => router.push(`/@${other.username}`),
                    },
                    {
                      key: 'share-game',
                      label: 'Send a Game Invite',
                      icon: 'gamepad',
                      onSelect: () => {
                        setShareTab('games');
                        setSharePickerOpen(true);
                      },
                    },
                    {
                      key: 'privacy-guide',
                      label: 'Messaging & privacy guide',
                      icon: 'help',
                      onSelect: () => router.push('/help/privacy-controls'),
                    },
                    {
                      key: 'report-user',
                      label: 'Report user',
                      icon: 'report',
                      danger: true,
                      separatorBefore: true,
                      onSelect: () =>
                        setReportTarget({
                          type: 'profile',
                          id: other.id,
                          label: `@${other.username}`,
                        }),
                    },
                  ]}
                />
              </header>

              {/* Message Feed */}
              <div className="flex-1 space-y-2.5 overflow-y-auto px-3 sm:px-4 py-4">
                {activeMessages.length === 0 ? (
                  <div className="py-12 text-center space-y-3">
                    <p className="text-sm text-muted">
                      Say hi to <strong className="text-fg">{other.displayName}</strong> — share videos, articles, or challenge them to a live game right here!
                    </p>
                    <p className="text-[11px] text-muted/80">
                      Tip: Double-click any message to send a ❤️ reaction, or hover to reply.
                    </p>
                  </div>
                ) : (
                  activeMessages.map((message) => {
                    const fromMe = message.senderId === 'me' || message.senderId === me?.id;
                    const card = message.sharedCard ?? null;
                    const displayBody =
                      typeof message.cleanBody === 'string'
                        ? message.cleanBody
                        : card
                          ? ''
                          : message.body;
                    const reactions = message.reactions ?? [];
                    const isMenuOpen = openMenuMsgId === message.id;
                    const isHighlighted = highlightMsgId === message.id;
                    const isPending = message.id.startsWith('msg_');

                    return (
                      <div
                        key={message.id}
                        id={`dm-msg-${message.id}`}
                        className={cn(
                          'group/row flex items-end gap-2 rounded-xl transition-colors duration-500 px-1 py-0.5',
                          fromMe ? 'justify-end' : 'justify-start',
                          isHighlighted && 'bg-primary/15',
                          reactions.length > 0 && 'mb-3',
                        )}
                      >
                        {!fromMe && (
                          <div className="hidden sm:block shrink-0 mb-4">
                            <Avatar src={other.avatarUrl} name={other.displayName} size="xs" />
                          </div>
                        )}

                        {/* Hover Actions (left side for my messages) */}
                        {fromMe && !isPending && (
                          <div className="relative mb-5 flex items-center gap-0.5 opacity-0 transition-opacity group-hover/row:opacity-100 focus-within:opacity-100">
                            <button
                              type="button"
                              title="React"
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenMenuMsgId(isMenuOpen ? null : message.id);
                              }}
                              className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-2 text-xs hover:bg-surface-3 border border-line/60"
                            >
                              😊
                            </button>
                            <button
                              type="button"
                              title="Reply"
                              onClick={() => {
                                setReplyingTo({
                                  id: message.id,
                                  senderId: message.senderId,
                                  senderName: 'You',
                                  senderUsername: me?.username || 'you',
                                  body:
  displayBody ||
  (message.attachments?.[0]?.type === 'image'
    ? '📷 Photo'
    : message.attachments?.[0]?.type === 'audio'
      ? '🎤 Voice message'
      : card?.title || message.body),
                                  sharedCardKind: card?.kind,
                                  sharedCardTitle: card?.title,
                                });
                                textareaRef.current?.focus();
                              }}
                              className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-2 text-muted hover:text-fg hover:bg-surface-3 border border-line/60"
                            >
                              ↩
                            </button>
                            <button
                              type="button"
                              title="Unsend message"
                              onClick={() => void deleteMessage(activeThread.id, message.id, accessToken)}
                              className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-2 text-muted hover:text-danger hover:bg-danger/10 border border-line/60"
                            >
                              <Icon name="close" size={12} />
                            </button>
                          </div>
                        )}

                        <div
                          className={cn(
                            'relative max-w-[84%] sm:max-w-[72%] flex flex-col',
                            fromMe ? 'items-end' : 'items-start',
                          )}
                        >
                          {/* Floating Emoji Reaction Bar */}
                          {isMenuOpen && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className={cn(
                                'absolute -top-11 z-40 flex items-center gap-1 rounded-full border border-line bg-surface-1 px-2 py-1 shadow-2xl',
                                fromMe ? 'right-0' : 'left-0',
                              )}
                            >
                              {QUICK_REACTIONS.map((emoji) => {
                                const active = reactions.some(
                                  (r) => r.emoji === emoji && r.userIds.includes(me?.id || ''),
                                );
                                return (
                                  <button
                                    key={emoji}
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuMsgId(null);
                                      void toggleReaction(activeThread.id, message.id, emoji, accessToken);
                                    }}
                                    className={cn(
                                      'flex h-7 w-7 items-center justify-center rounded-full text-base transition-transform hover:scale-125',
                                      active && 'bg-primary/20 ring-1 ring-primary',
                                    )}
                                  >
                                    {emoji}
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          {/* Quoted Reply Reference */}
                          {message.replyTo && (
                            <button
                              type="button"
                              onClick={() => jumpToMessage(message.replyTo!.id)}
                              className={cn(
                                'mb-1 max-w-full rounded-xl border-l-2 border-primary bg-surface-2/85 px-2.5 py-1 text-left text-[11px] hover:bg-surface-3 transition-colors',
                                fromMe ? 'self-end' : 'self-start',
                              )}
                            >
                              <p className="font-bold text-primary truncate">
                                Replying to {message.replyTo.senderId === me?.id ? 'yourself' : message.replyTo.senderName}
                              </p>
                              <p className="truncate text-muted max-w-[240px]">{message.replyTo.body}</p>
                            </button>
                          )}

                          {/* Bubble + Rich Card (double-click to heart ❤️) */}
                          <div
                            onDoubleClick={() => handleDoubleClickHeart(message)}
                            className="relative select-text"
                          >
                            {heartPopMsgId === message.id && (
                              <span className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center text-4xl animate-ping">
                                ❤️
                              </span>
                            )}

                            {card && !displayBody && !(message.attachments && message.attachments.length > 0) ? (
                              <SharedChatCard card={card} fromMe={fromMe} />
                            ) : (
                              <div
                                className={cn(
                                  'rounded-2xl text-sm shadow-sm',
                                  message.attachments?.some((a) => a.type === 'image') && !displayBody && !card
                                    ? 'p-1'
                                    : 'px-3.5 py-2',
                                  fromMe
                                    ? 'rounded-br-sm bg-primary text-white'
                                    : 'rounded-bl-sm border border-line/70 bg-surface-2 text-fg',
                                )}
                              >
                                {message.attachments?.map((att, idx) => (
                                  <div key={att.id || `${message.id}-att-${idx}`} className={displayBody || card ? 'mb-1.5' : ''}>
                                    {att.type === 'image' ? (
                                      <ChatImageBubble
                                        attachment={att}
                                        caption={displayBody || undefined}
                                        onOpenLightbox={(src, cap) => setLightbox({ src, caption: cap })}
                                      />
                                    ) : (
                                      <ChatVoiceBubble
                                        messageId={message.id}
                                        attachment={att}
                                        fromMe={fromMe}
                                      />
                                    )}
                                  </div>
                                ))}
                                {displayBody ? (
                                  <p className="leading-relaxed whitespace-pre-wrap break-words">
                                    {renderBodyWithLinks(displayBody, fromMe)}
                                  </p>
                                ) : null}
                                {card && (
                                  <div className="mt-2">
                                    <SharedChatCard card={card} fromMe={fromMe} />
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Reactions Pills docked at bottom corner (Instagram/WhatsApp style) */}
                            {reactions.length > 0 && (
                              <div
                                className={cn(
                                  'absolute -bottom-3.5 z-20 flex flex-wrap items-center gap-1',
                                  fromMe ? 'right-1.5' : 'left-1.5',
                                )}
                              >
                                {reactions.map((rx) => {
                                  const mine = rx.userIds.includes(me?.id || '');
                                  return (
                                    <button
                                      key={rx.emoji}
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        void toggleReaction(activeThread.id, message.id, rx.emoji, accessToken);
                                      }}
                                      className={cn(
                                        'inline-flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[11px] font-bold shadow-md transition-transform hover:scale-110',
                                        mine
                                          ? 'border-primary bg-surface-1 text-primary'
                                          : 'border-line bg-surface-1 text-fg',
                                      )}
                                    >
                                      <span>{rx.emoji}</span>
                                      {rx.count > 1 && <span className="text-[10px]">{rx.count}</span>}
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>

                          {mounted && (
                            <div
                              className={cn(
                                'mt-1 flex items-center gap-1.5 text-[10px] text-muted',
                                reactions.length > 0 && 'mt-4',
                                fromMe && 'justify-end',
                              )}
                            >
                              <span>{timeAgo(message.createdAt)}</span>
                              {fromMe && (
                                <span className="inline-flex items-center gap-0.5">
                                  <Icon name="check" size="sm" />
                                  {isPending ? 'Sending' : 'Sent'}
                                </span>
                              )}
                              {/* Compact mobile tap actions */}
                              {!isPending && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setOpenMenuMsgId(isMenuOpen ? null : message.id);
                                  }}
                                  className="sm:hidden text-[11px] opacity-75 hover:opacity-100"
                                  aria-label="React to message"
                                >
                                  😊
                                </button>
                              )}
                              {!isPending && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReplyingTo({
                                      id: message.id,
                                      senderId: message.senderId,
                                      senderName: fromMe ? 'You' : other.displayName,
                                      senderUsername: fromMe ? me?.username || 'you' : other.username,
                                      body:
  displayBody ||
  (message.attachments?.[0]?.type === 'image'
    ? '📷 Photo'
    : message.attachments?.[0]?.type === 'audio'
      ? '🎤 Voice message'
      : card?.title || message.body),
                                      sharedCardKind: card?.kind,
                                      sharedCardTitle: card?.title,
                                    });
                                    textareaRef.current?.focus();
                                  }}
                                  className="sm:hidden text-[11px] opacity-75 hover:opacity-100"
                                  aria-label="Reply to message"
                                >
                                  Reply
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Hover Actions (right side for peer's messages) */}
                        {!fromMe && !isPending && (
                          <div className="relative mb-5 flex items-center gap-0.5 opacity-0 transition-opacity group-hover/row:opacity-100 focus-within:opacity-100">
                            <button
                              type="button"
                              title="React"
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenMenuMsgId(isMenuOpen ? null : message.id);
                              }}
                              className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-2 text-xs hover:bg-surface-3 border border-line/60"
                            >
                              😊
                            </button>
                            <button
                              type="button"
                              title="Reply"
                              onClick={() => {
                                setReplyingTo({
                                  id: message.id,
                                  senderId: message.senderId,
                                  senderName: other.displayName,
                                  senderUsername: other.username,
                                  body:
  displayBody ||
  (message.attachments?.[0]?.type === 'image'
    ? '📷 Photo'
    : message.attachments?.[0]?.type === 'audio'
      ? '🎤 Voice message'
      : card?.title || message.body),
                                  sharedCardKind: card?.kind,
                                  sharedCardTitle: card?.title,
                                });
                                textareaRef.current?.focus();
                              }}
                              className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-2 text-muted hover:text-fg hover:bg-surface-3 border border-line/60"
                            >
                              ↩
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}

                {peerTyping && (
                  <div className="flex items-center gap-2 px-1">
                    <Avatar src={other.avatarUrl} name={other.displayName} size="xs" />
                    <div className="rounded-2xl rounded-bl-sm border border-line bg-surface-2 px-3 py-2 text-xs text-muted">
                      <span className="inline-flex gap-1">
                        <span className="h-1.5 w-1.5 rounded-full bg-muted animate-bounce" />
                        <span className="h-1.5 w-1.5 rounded-full bg-muted animate-bounce [animation-delay:120ms]" />
                        <span className="h-1.5 w-1.5 rounded-full bg-muted animate-bounce [animation-delay:240ms]" />
                      </span>
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Quick Share (+) Popover Tray for Videos & Games */}
              {sharePickerOpen && (
                <div className="shrink-0 border-t border-line bg-surface-2/95 p-3 space-y-2.5 max-h-64 overflow-y-auto">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setShareTab('videos')}
                        className={cn(
                          'rounded-full px-3 py-1 text-xs font-bold transition-colors',
                          shareTab === 'videos'
                            ? 'bg-primary text-white'
                            : 'bg-surface-1 text-muted hover:text-fg border border-line',
                        )}
                      >
                        🎬 Videos
                      </button>
                      <button
                        type="button"
                        onClick={() => setShareTab('games')}
                        className={cn(
                          'rounded-full px-3 py-1 text-xs font-bold transition-colors',
                          shareTab === 'games'
                            ? 'bg-primary text-white'
                            : 'bg-surface-1 text-muted hover:text-fg border border-line',
                        )}
                      >
                        🎮 Games
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="search"
                        value={shareQuery}
                        onChange={(e) => setShareQuery(e.target.value)}
                        placeholder={shareTab === 'videos' ? 'Search videos...' : 'Search games...'}
                        className="h-7 w-40 sm:w-52 rounded-full border border-line bg-bg px-3 text-xs text-fg focus:border-accent focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setSharePickerOpen(false)}
                        className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-1 text-muted hover:text-fg"
                        aria-label="Close picker"
                      >
                        <Icon name="close" size={13} />
                      </button>
                    </div>
                  </div>

                  {shareLoading ? (
                    <p className="py-4 text-center text-xs text-muted">Loading...</p>
                  ) : shareTab === 'videos' ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {quickVideos.map((v) => (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => void handleSendQuickCard(v)}
                          className="flex items-center gap-2.5 rounded-xl border border-line bg-surface-1 p-1.5 text-left hover:border-primary transition-colors"
                        >
                          <img
                            src={v.thumbUrl || '/images/og-image.jpg'}
                            alt={v.title}
                            className="h-12 w-16 shrink-0 rounded-lg object-cover bg-black"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="line-clamp-2 text-[11.5px] font-bold text-fg leading-snug">{v.title}</p>
                            <p className="truncate text-[10px] text-muted">{v.badge} · {v.subtitle}</p>
                          </div>
                        </button>
                      ))}
                      {quickVideos.length === 0 && (
                        <p className="text-xs text-muted py-2">No matching videos.</p>
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {quickGames.map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => void handleSendQuickCard(g)}
                          className="flex items-center gap-2 rounded-xl border border-line bg-surface-1 px-2.5 py-2 text-left hover:border-accent transition-colors"
                        >
                          <span
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white"
                            style={{ backgroundColor: String(g.meta?.accent || '#FE2C55') }}
                          >
                            <Icon name="gamepad" size="sm" />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-fg">{g.title}</p>
                            <p className="truncate text-[10px] text-muted">{g.badge}</p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Composer */}
              <div className="shrink-0 border-t border-line bg-surface-1/95 p-3 backdrop-blur-md pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                {replyingTo && (
                  <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border-l-2 border-primary bg-surface-2 px-3 py-1.5 text-xs">
                    <div className="min-w-0">
                      <p className="font-bold text-primary truncate">
                        Replying to {replyingTo.senderId === me?.id ? 'yourself' : replyingTo.senderName}
                      </p>
                      <p className="truncate text-muted">{replyingTo.body}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReplyingTo(null)}
                      aria-label="Cancel reply"
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface-3 hover:text-fg"
                    >
                      <Icon name="close" size={12} />
                    </button>
                  </div>
                )}
                {pendingPhoto && (
                  <div className="mb-2 flex items-center gap-3 rounded-2xl border border-line bg-surface-2 p-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={pendingPhoto.dataUri}
                      alt="Photo preview"
                      className="h-14 w-14 shrink-0 rounded-xl object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-fg">
                        {uploadingMedia ? 'Uploading photo...' : 'Photo ready to send'}
                      </p>
                      <p className="truncate text-[11px] text-muted">
                        Add an optional caption or press Send
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={uploadingMedia}
                      onClick={() => setPendingPhoto(null)}
                      aria-label="Remove photo"
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-3 text-muted hover:text-fg"
                    >
                      <Icon name="close" size={12} />
                    </button>
                  </div>
                )}
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) stageImageFile(file);
                  }}
                />
                {recordingVoice ? (
                  <div className="flex items-center gap-2.5 rounded-full border border-primary/50 bg-surface-2 px-2.5 py-1.5">
                    <button
                      type="button"
                      onClick={() => stopVoiceRecording(true)}
                      aria-label="Cancel voice recording"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-danger/15 text-danger hover:bg-danger/25"
                    >
                      <Icon name="close" size={13} />
                    </button>
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-primary animate-pulse" />
                    <span className="text-xs font-black tabular-nums text-fg">
                      {formatVoiceTime(recordSeconds)}
                    </span>
                    <div className="flex h-6 flex-1 items-center justify-end gap-[2.5px] overflow-hidden px-1">
                      {recordLevels.slice(-26).map((lv, i) => (
                        <span
                          key={i}
                          style={{ height: `${Math.round(4 + lv * 18)}px` }}
                          className="w-[2.5px] rounded-full bg-primary transition-all duration-100"
                        />
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => stopVoiceRecording(false)}
                      aria-label="Send voice message"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-white shadow-sm hover:brightness-110 active:scale-95"
                    >
                      <Icon name="send" size="sm" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-end gap-1.5 sm:gap-2">
                    <button
                      type="button"
                      onClick={() => setSharePickerOpen((v) => !v)}
                      title="Send a Video or Game right into chat"
                      aria-label="Share video or game"
                      className={cn(
                        'flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition-all active:scale-95',
                        sharePickerOpen
                          ? 'border-primary bg-primary text-white'
                          : 'border-line bg-surface-2 text-fg hover:border-primary hover:text-primary',
                      )}
                    >
                      <Icon name={sharePickerOpen ? 'close' : 'plus'} size="sm" />
                    </button>
                    <button
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      disabled={uploadingMedia}
                      title="Send photo"
                      aria-label="Send photo"
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line bg-surface-2 text-fg transition-all hover:border-accent hover:text-accent active:scale-95 disabled:opacity-40"
                    >
                      <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] fill-none stroke-current stroke-[1.8]" aria-hidden="true">
                        <rect x="3" y="5" width="18" height="14" rx="3" />
                        <circle cx="8.5" cy="10" r="1.5" className="fill-current stroke-none" />
                        <path d="M21 15l-4.5-4.5L9 18" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </button>
                    <textarea
                      ref={textareaRef}
                      rows={1}
                      value={draft}
                      onChange={(event) => {
                        setDraft(event.target.value);
                        emitTyping(event.target.value.trim().length > 0);
                        event.target.style.height = 'auto';
                        event.target.style.height = `${Math.min(event.target.scrollHeight, 140)}px`;
                      }}
                      onPaste={(event) => {
                        const items = event.clipboardData?.items;
                        if (!items) return;
                        for (let i = 0; i < items.length; i++) {
                          const it = items[i]!;
                          if (it.type.startsWith('image/')) {
                            const f = it.getAsFile();
                            if (f) {
                              event.preventDefault();
                              stageImageFile(f);
                              break;
                            }
                          }
                        }
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' && !event.shiftKey) {
                          if (typeof window !== 'undefined' && window.innerWidth >= 768) {
                            event.preventDefault();
                            void handleSend();
                          }
                        }
                      }}
                      placeholder={pendingPhoto ? 'Add a caption...' : `Message @${other.username}...`}
                      aria-label="Message"
                      className="min-h-[42px] max-h-[140px] flex-1 resize-none rounded-2xl border border-line bg-surface-2 px-4 py-2.5 text-sm text-fg placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent leading-relaxed"
                    />
                    {draft.trim() || pendingPhoto || uploadingMedia ? (
                      <button
                        type="button"
                        onClick={() => void handleSend()}
                        disabled={uploadingMedia || (!draft.trim() && !pendingPhoto)}
                        aria-label="Send message"
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-white transition-all hover:brightness-110 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        <Icon name="send" size="md" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void startVoiceRecording()}
                        title="Record voice message"
                        aria-label="Record voice message"
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line bg-surface-2 text-fg transition-all hover:border-primary hover:bg-primary/10 hover:text-primary active:scale-95"
                      >
                        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] fill-none stroke-current stroke-[1.9]" aria-hidden="true">
                          <rect x="9" y="3" width="6" height="11" rx="3" />
                          <path d="M5 11a7 7 0 0 0 14 0" strokeLinecap="round" />
                          <path d="M12 18v3m-3 0h6" strokeLinecap="round" />
                        </svg>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center">
              <EmptyState
                icon="messages"
                title="Select a conversation"
                description="Choose a thread to chat across Mobile & Web."
              />
            </div>
          )}
        </section>
      </div>
      {lightbox && (
        <ChatImageLightbox
          src={lightbox.src}
          caption={lightbox.caption}
          onClose={() => setLightbox(null)}
        />
      )}
    </PageShell>
  );
}
