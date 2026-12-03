'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { useRouter } from 'next/navigation';
import { io, type Socket } from 'socket.io-client';

import { LiveStreamStatus } from '@xhare/config';
import { Avatar, Badge, BottomSheet, Button, Dropdown, Icon, IconButton, useToast } from '@xhare/ui';

import { GiftModal } from './GiftModal';
import { getApiBase } from '@/lib/api-base';
import { useAuth, useUI } from '@/lib/store';
import { cn, formatCount } from '@/lib/utils';

interface ChatMessage {
  id: string;
  author: string;
  body: string;
  fromHost: boolean;
  isGift?: boolean;
}

interface FloatingHeart {
  id: number;
  leftPct: number;
  color: string;
}

export interface LiveRoomProps {
  streamId: string;
  hostUserId: string;
  streamTitle: string;
  description?: string;
  categoryName?: string | null;
  tags?: string[];
  thumbUrl?: string | null;
  initialStatus: string;
  scheduledFor?: string | null;
  startedAt?: string | null;
  endedAt?: string | null;
  username: string;
  displayName: string;
  avatarUrl: string;
  verified: boolean;
  viewerCount: number;
  peakViewerCount?: number;
  totalViews?: number;
  initialLikeCount?: number;
  initialPlaybackUrl?: string | null;
  replayFallbackUrl?: string | null;
  replayReady?: boolean;
}

const HEART_COLORS = ['#fe2c55', '#25f4ee', '#fbbf24', '#ec4899', '#a855f7'];
const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:global.stun.twilio.com:3478' },
  ],
  iceCandidatePoolSize: 2,
};

function getCountdownLabel(iso?: string | null): string {
  if (!iso) return 'Starting soon';
  const diff = new Date(iso).getTime() - Date.now();
  if (Number.isNaN(diff) || diff <= 0) return 'Ready to go LIVE';
  const s = Math.floor(diff / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${d > 0 ? `${d}d ` : ''}${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${String(sec).padStart(2, '0')}s`;
}

function formatDurationClock(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function LiveRoom({
  streamId,
  hostUserId,
  streamTitle,
  description,
  categoryName,
  tags = [],
  thumbUrl: initialThumbUrl,
  initialStatus,
  scheduledFor,
  startedAt: initialStartedAt,
  endedAt: initialEndedAt,
  username,
  displayName,
  avatarUrl,
  verified,
  viewerCount,
  peakViewerCount: initialPeakViewerCount = 1,
  totalViews: initialTotalViews = 1,
  initialLikeCount = 0,
}: LiveRoomProps) {
  const router = useRouter();
  const toast = useToast();
  const me = useAuth((s) => s.me);
  const accessToken = useAuth((s) => s.accessToken);
  const isLoggedIn = useAuth((s) => s.isLoggedIn);
  const ensureAccessToken = useAuth((s) => s.ensureAccessToken);

  const isHost = Boolean(me && (me.id === hostUserId || me.username.toLowerCase() === username.toLowerCase()));
  const apiOrigin = useMemo(() => getApiBase().replace(/\/api\/v1$/, ''), []);

  const [status, setStatus] = useState<string>(initialStatus);
  const [liveViewerCount, setLiveViewerCount] = useState<number>(Math.max(0, viewerCount));
  const [peakViewerCount, setPeakViewerCount] = useState<number>(Math.max(1, initialPeakViewerCount));
  const [totalViews, setTotalViews] = useState<number>(Math.max(1, initialTotalViews));
  const [startedAt, setStartedAt] = useState<string | null>(initialStartedAt ?? null);
  const [endedAt, setEndedAt] = useState<string | null>(initialEndedAt ?? null);
  const [thumbUrl, setThumbUrl] = useState<string | null>(
    initialThumbUrl
      ? initialThumbUrl.startsWith('http')
        ? initialThumbUrl
        : `${apiOrigin}${initialThumbUrl}`
      : null,
  );
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [likes, setLikes] = useState<number>(initialLikeCount);
  const [hearts, setHearts] = useState<FloatingHeart[]>([]);
  const [countdownText, setCountdownText] = useState(() => getCountdownLabel(scheduledFor));
  const [reminded, setReminded] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      author: displayName,
      body: description?.trim() || 'Welcome to Xhare LIVE — tap Cheer, vote below, or send a Gift!',
      fromHost: true,
    },
  ]);
  const [draft, setDraft] = useState('');
  const [chatMuted, setChatMuted] = useState(false);
  const [giftCount, setGiftCount] = useState(0);
  const [giftOpen, setGiftOpen] = useState(false);
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const [giftBanner, setGiftBanner] = useState<{
    giftName: string;
    sender: string;
    creatorCoins: number;
  } | null>(null);

  // Audience Poll state (real votes starting cleanly at 0; Host can customize labels)
  const [pollVotes, setPollVotes] = useState<{ a: number; b: number }>({ a: 0, b: 0 });
  const [votedOption, setVotedOption] = useState<'a' | 'b' | null>(null);
  const [pollOptionA, setPollOptionA] = useState('Drop more behind-the-scenes clips!');
  const [pollOptionB, setPollOptionB] = useState('Do a live Q&A session next!');
  const [editingPoll, setEditingPoll] = useState(false);

  // Real WebRTC Broadcast + Viewer Playback refs
  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);
  const coverUploadRef = useRef<HTMLInputElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const hostPeersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const viewerPeerRef = useRef<RTCPeerConnection | null>(null);
  const hostRemoteSetRef = useRef<Set<string>>(new Set());
  const pendingHostIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const viewerRemoteSetRef = useRef(false);
  const pendingViewerIceRef = useRef<RTCIceCandidateInit[]>([]);
  const autoThumbCapturedRef = useRef(Boolean(initialThumbUrl));

  const [broadcastSource, setBroadcastSource] = useState<'none' | 'camera' | 'screen'>('none');
  const [micMuted, setMicMuted] = useState(false);
  const [remoteStreamActive, setRemoteStreamActive] = useState(false);
  const [viewerMuted, setViewerMuted] = useState(true);
  const viewerMutedRef = useRef(viewerMuted);
  viewerMutedRef.current = viewerMuted;
  const [liveDims, setLiveDims] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [showRtmp, setShowRtmp] = useState(false);
  const [hostKeys, setHostKeys] = useState<{ rtmpUrl?: string; streamKey?: string } | null>(null);

  const giftTotal = useMemo(() => messages.filter((m) => m.isGift).length, [messages]);

  // Increment cumulative views cleanly when viewer visits
  useEffect(() => {
    if (isHost) return;
    fetch(`${getApiBase()}/live/${encodeURIComponent(streamId)}/view`, { method: 'POST' })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        const v = (json?.data ?? json)?.totalViews;
        if (typeof v === 'number') setTotalViews(v);
      })
      .catch(() => {});
  }, [isHost, streamId]);

  useEffect(() => {
    if (status === LiveStreamStatus.SCHEDULED) {
      const t = window.setInterval(() => setCountdownText(getCountdownLabel(scheduledFor)), 1000);
      return () => window.clearInterval(t);
    }
    if (status === LiveStreamStatus.LIVE) {
      const t = window.setInterval(() => setNowTick(Date.now()), 1000);
      return () => window.clearInterval(t);
    }
    return undefined;
  }, [scheduledFor, status]);

  const elapsedSeconds = useMemo(() => {
    if (!startedAt) return 0;
    const endMs = endedAt ? new Date(endedAt).getTime() : nowTick;
    return Math.max(0, Math.floor((endMs - new Date(startedAt).getTime()) / 1000));
  }, [startedAt, endedAt, nowTick]);

  const closeAllPeers = useCallback(() => {
    hostPeersRef.current.forEach((pc) => pc.close());
    hostPeersRef.current.clear();
    if (viewerPeerRef.current) {
      viewerPeerRef.current.close();
      viewerPeerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
      closeAllPeers();
    };
  }, [closeAllPeers]);

  // Connect Socket.IO /live for real-time chat, viewer counts & WebRTC stream signaling
  useEffect(() => {
    let mounted = true;
    const wsOrigin = getApiBase().replace(/\/api\/v1$/, '');
    const token = accessToken || '';

    const socket = io(`${wsOrigin}/live`, {
      transports: ['websocket', 'polling'],
      withCredentials: true,
      auth: token ? { token } : undefined,
    });
    socketRef.current = socket;

    const createHostOfferForWatcher = async (watcherId: string) => {
      const localStream = mediaStreamRef.current;
      if (!localStream || !mounted) return;
      const prev = hostPeersRef.current.get(watcherId);
      if (prev) prev.close();
      hostRemoteSetRef.current.delete(watcherId);
      pendingHostIceRef.current.delete(watcherId);

      const pc = new RTCPeerConnection(RTC_CONFIG);
      hostPeersRef.current.set(watcherId, pc);
      localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          socket.emit('rtc:ice', { toSocketId: watcherId, candidate: ev.candidate });
        }
      };
      pc.onconnectionstatechange = () => {
        if (['failed', 'closed', 'disconnected'].includes(pc.connectionState)) {
          hostPeersRef.current.delete(watcherId);
          hostRemoteSetRef.current.delete(watcherId);
          pendingHostIceRef.current.delete(watcherId);
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      socket.emit('rtc:offer', { toSocketId: watcherId, liveStreamId: streamId, sdp: offer });
    };

    const handleViewerOffer = async (fromSocketId: string, sdp: RTCSessionDescriptionInit) => {
      if (viewerPeerRef.current) {
        viewerPeerRef.current.close();
      }
      viewerRemoteSetRef.current = false;
      pendingViewerIceRef.current = [];
      const pc = new RTCPeerConnection(RTC_CONFIG);
      viewerPeerRef.current = pc;

      pc.ontrack = (ev) => {
        const remoteStream = ev.streams[0] || new MediaStream([ev.track]);
        if (videoPreviewRef.current && remoteStream) {
          videoPreviewRef.current.srcObject = remoteStream;
          videoPreviewRef.current.muted = viewerMutedRef.current;
          void videoPreviewRef.current.play().catch(() => {});
          setRemoteStreamActive(true);
        }
      };

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          socket.emit('rtc:ice', { toSocketId: fromSocketId, candidate: ev.candidate });
        }
      };

      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      viewerRemoteSetRef.current = true;
      for (const queued of pendingViewerIceRef.current) {
        await pc.addIceCandidate(new RTCIceCandidate(queued)).catch(() => {});
      }
      pendingViewerIceRef.current = [];
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      socket.emit('rtc:answer', { toSocketId: fromSocketId, sdp: answer });
    };

    socket.on('connect', () => {
      socket.emit('join:stream', { liveStreamId: streamId });
      if (isHost && mediaStreamRef.current) {
        socket.emit('rtc:broadcaster-ready', { liveStreamId: streamId });
      }
    });

    socket.on(
      'joined:stream',
      (payload: { viewerCount?: number; peakViewerCount?: number; broadcasterSocketId?: string | null }) => {
        if (typeof payload.viewerCount === 'number') {
          setLiveViewerCount(payload.viewerCount);
          setPeakViewerCount((p) => Math.max(p, payload.peakViewerCount ?? payload.viewerCount!));
        }
        if (!isHost && payload.broadcasterSocketId) {
          socket.emit('rtc:watcher', { liveStreamId: streamId });
        }
      },
    );

    socket.on('stream:viewers', (payload: { viewerCount?: number }) => {
      if (typeof payload.viewerCount === 'number') {
        setLiveViewerCount(payload.viewerCount);
        setPeakViewerCount((p) => Math.max(p, payload.viewerCount!));
      }
    });

    socket.on('rtc:broadcaster-online', () => {
      if (!isHost) {
        socket.emit('rtc:watcher', { liveStreamId: streamId });
      }
    });

    socket.on('rtc:broadcaster-offline', () => {
      if (!isHost) {
        if (viewerPeerRef.current) {
          viewerPeerRef.current.close();
          viewerPeerRef.current = null;
        }
        if (videoPreviewRef.current) videoPreviewRef.current.srcObject = null;
        setRemoteStreamActive(false);
      }
    });

    socket.on('stream:ended', () => {
      if (viewerPeerRef.current) {
        viewerPeerRef.current.close();
        viewerPeerRef.current = null;
      }
      if (videoPreviewRef.current) videoPreviewRef.current.srcObject = null;
      setRemoteStreamActive(false);
      setStatus(LiveStreamStatus.ENDED);
      setEndedAt(new Date().toISOString());
    });

    socket.on('rtc:watcher', (payload: { watcherId?: string; watcherSocketId?: string }) => {
      const wid = payload?.watcherId || payload?.watcherSocketId;
      if (isHost && wid) {
        void createHostOfferForWatcher(wid);
      }
    });

    socket.on('rtc:offer', (payload: { fromSocketId: string; sdp: RTCSessionDescriptionInit }) => {
      if (!isHost && payload?.fromSocketId && payload?.sdp) {
        void handleViewerOffer(payload.fromSocketId, payload.sdp);
      }
    });

    socket.on('rtc:answer', async (payload: { fromSocketId: string; sdp: RTCSessionDescriptionInit }) => {
      const pc = hostPeersRef.current.get(payload.fromSocketId);
      if (pc && payload.sdp) {
        await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp)).catch(() => {});
        hostRemoteSetRef.current.add(payload.fromSocketId);
        const queued = pendingHostIceRef.current.get(payload.fromSocketId) || [];
        for (const cand of queued) {
          await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
        }
        pendingHostIceRef.current.delete(payload.fromSocketId);
      }
    });

    socket.on('rtc:ice', async (payload: { fromSocketId: string; candidate: RTCIceCandidateInit }) => {
      if (!payload?.candidate) return;
      if (isHost) {
        const pc = hostPeersRef.current.get(payload.fromSocketId);
        if (pc && hostRemoteSetRef.current.has(payload.fromSocketId)) {
          await pc.addIceCandidate(new RTCIceCandidate(payload.candidate)).catch(() => {});
        } else {
          const list = pendingHostIceRef.current.get(payload.fromSocketId) || [];
          list.push(payload.candidate);
          pendingHostIceRef.current.set(payload.fromSocketId, list);
        }
      } else {
        const pc = viewerPeerRef.current;
        if (pc && viewerRemoteSetRef.current) {
          await pc.addIceCandidate(new RTCIceCandidate(payload.candidate)).catch(() => {});
        } else {
          pendingViewerIceRef.current.push(payload.candidate);
        }
      }
    });

    socket.on('chat:new', (m: any) => {
      if (!m?.id) return;
      setMessages((prev) => {
        if (prev.some((x) => x.id === m.id)) return prev;
        return [
          ...prev,
          {
            id: m.id,
            author: m.user?.displayName || m.user?.username || 'Viewer',
            body: m.body,
            fromHost: m.userId === hostUserId,
          },
        ];
      });
    });

    socket.on(
      'poll:state',
      (p: { optionA?: string; optionB?: string; votesA?: number; votesB?: number }) => {
        if (p.optionA) setPollOptionA(p.optionA);
        if (p.optionB) setPollOptionB(p.optionB);
        if (typeof p.votesA === 'number' && typeof p.votesB === 'number') {
          setPollVotes({ a: p.votesA, b: p.votesB });
        }
      },
    );

    socket.on('like:update', (p: { likeCount?: number }) => {
      if (typeof p?.likeCount === 'number') {
        setLikes(p.likeCount);
      }
    });

    return () => {
      mounted = false;
      if (isHost) {
        socket.emit('rtc:broadcaster-stop', { liveStreamId: streamId });
      }
      socket.disconnect();
      socketRef.current = null;
    };
  }, [accessToken, hostUserId, isHost, streamId]);

  useEffect(() => {
    if (videoPreviewRef.current && !isHost) {
      videoPreviewRef.current.muted = viewerMuted;
    }
  }, [viewerMuted, isHost]);

  // Initial + fallback persisted live chat fetch
  useEffect(() => {
    let active = true;
    const loadChat = async () => {
      try {
        const res = await fetch(`${getApiBase()}/live/${encodeURIComponent(streamId)}/chat?limit=50`, {
          cache: 'no-store',
        });
        if (!res.ok || !active) return;
        const json = await res.json();
        const items = (json?.data ?? json)?.items;
        if (Array.isArray(items) && items.length > 0 && active) {
          setMessages((prev) => {
            const localGifts = prev.filter((m) => m.isGift);
            const serverMsgs: ChatMessage[] = items.map((m: any) => ({
              id: m.id,
              author: m.user?.displayName || m.user?.username || 'Viewer',
              body: m.body,
              fromHost: m.userId === hostUserId,
            }));
            return [
              prev[0]!,
              ...serverMsgs.filter((sm) => !localGifts.some((lg) => lg.id === sm.id)),
              ...localGifts,
            ];
          });
        }
      } catch {}
    };
    void loadChat();
    const interval = window.setInterval(loadChat, 6000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [hostUserId, streamId]);

  // Load RTMP keys strictly when signed-in user is the host
  useEffect(() => {
    if (!isHost) return;
    void (async () => {
      const token = accessToken || (await ensureAccessToken());
      if (!token) return;
      const res = await fetch(`${getApiBase()}/live/${encodeURIComponent(streamId)}`, {
        credentials: 'include',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => null);
      if (res?.ok) {
        const raw = await res.json();
        const s = raw?.data ?? raw;
        if (s?.streamKey || s?.rtmpUrl) {
          setHostKeys({ rtmpUrl: s.rtmpUrl, streamKey: s.streamKey });
        }
      }
    })();
  }, [accessToken, ensureAccessToken, isHost, streamId]);

  const uploadLiveCoverBlob = useCallback(
    async (blob: Blob, filename = 'cover.jpg') => {
      const token = accessToken || (await ensureAccessToken());
      if (!token) return;
      const res = await fetch(`${getApiBase()}/live/${encodeURIComponent(streamId)}/thumbnail-binary`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': blob.type || 'image/jpeg',
          'X-Filename': filename,
        },
        body: blob,
      }).catch(() => null);
      if (res?.ok) {
        const json = await res.json().catch(() => ({}));
        const pathUrl = (json?.data ?? json)?.thumbUrl;
        if (typeof pathUrl === 'string') {
          setThumbUrl(pathUrl.startsWith('http') ? pathUrl : `${apiOrigin}${pathUrl}`);
        }
      }
    },
    [accessToken, apiOrigin, ensureAccessToken, streamId],
  );

  const stopLocalMedia = () => {
    mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    mediaStreamRef.current = null;
    if (videoPreviewRef.current) videoPreviewRef.current.srcObject = null;
    setBroadcastSource('none');
    socketRef.current?.emit('rtc:broadcaster-stop', { liveStreamId: streamId });
    hostPeersRef.current.forEach((pc) => pc.close());
    hostPeersRef.current.clear();
  };

  const pushStreamToPeers = (stream: MediaStream) => {
    mediaStreamRef.current = stream;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = !micMuted;
    });
    if (videoPreviewRef.current) {
      videoPreviewRef.current.srcObject = stream;
      videoPreviewRef.current.muted = true;
      void videoPreviewRef.current.play().catch(() => {});
    }
    const videoTrack = stream.getVideoTracks()[0];
    if (videoTrack) {
      videoTrack.onended = () => stopLocalMedia();
    }
    hostPeersRef.current.forEach((pc) => {
      stream.getTracks().forEach((track) => {
        const sender = pc.getSenders().find((s) => s.track?.kind === track.kind);
        if (sender) void sender.replaceTrack(track).catch(() => {});
        else pc.addTrack(track, stream);
      });
    });
    socketRef.current?.emit('rtc:broadcaster-ready', { liveStreamId: streamId });

    // Auto-capture a real live video thumbnail snapshot to Backblaze B2 if none uploaded yet
    if (!autoThumbCapturedRef.current && isHost) {
      autoThumbCapturedRef.current = true;
      window.setTimeout(() => {
        const vid = videoPreviewRef.current;
        if (!vid || vid.videoWidth <= 0 || vid.videoHeight <= 0) return;
        try {
          const canvas = document.createElement('canvas');
          canvas.width = Math.min(1280, vid.videoWidth);
          canvas.height = Math.round((canvas.width * vid.videoHeight) / vid.videoWidth);
          const ctx = canvas.getContext('2d');
          ctx?.drawImage(vid, 0, 0, canvas.width, canvas.height);
          canvas.toBlob(
            (blob) => {
              if (blob && blob.size > 0) void uploadLiveCoverBlob(blob, 'live-frame.jpg');
            },
            'image/jpeg',
            0.84,
          );
        } catch {}
      }, 1500);
    }
  };

  const toggleCamera = async () => {
    if (!isHost) return;
    if (broadcastSource === 'camera') {
      stopLocalMedia();
      return;
    }
    try {
      stopLocalMedia();
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      pushStreamToPeers(stream);
      setBroadcastSource('camera');
      toast.success('Camera & microphone broadcasting LIVE to all room viewers!');
    } catch {
      toast.error('Allow camera/microphone permissions in your browser to broadcast.');
    }
  };

  const toggleScreenShare = async () => {
    if (!isHost) return;
    if (broadcastSource === 'screen') {
      stopLocalMedia();
      return;
    }
    try {
      stopLocalMedia();
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      pushStreamToPeers(stream);
      setBroadcastSource('screen');
      toast.success('Screen share broadcasting LIVE to viewers!');
    } catch {
      toast.info('Screen share canceled.');
    }
  };

  const handleGoLiveNow = async () => {
    if (!isHost) return;
    const token = accessToken || (await ensureAccessToken());
    const res = await fetch(`${getApiBase()}/live/${encodeURIComponent(streamId)}/go-live`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    }).catch(() => null);
    if (res?.ok) {
      setStatus(LiveStreamStatus.LIVE);
      setStartedAt(new Date().toISOString());
      toast.success('Broadcast is now LIVE!');
    } else {
      toast.error('Could not transition stream to LIVE.');
    }
  };

  const toggleMic = () => {
    const nextMuted = !micMuted;
    setMicMuted(nextMuted);
    mediaStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    toast.info(nextMuted ? 'Microphone muted' : 'Microphone live');
  };

  const handleEndBroadcast = async () => {
    if (!isHost) return;
    stopLocalMedia();
    socketRef.current?.emit('rtc:broadcaster-stop', { liveStreamId: streamId, ended: true });
    const token = accessToken || (await ensureAccessToken());
    const res = await fetch(`${getApiBase()}/live/${encodeURIComponent(streamId)}/end`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    }).catch(() => null);
    if (res?.ok) {
      setStatus(LiveStreamStatus.ENDED);
      setEndedAt(new Date().toISOString());
      toast.info('Broadcast ended.');
    }
  };

  const handleDeleteStream = async () => {
    if (!isHost) return;
    stopLocalMedia();
    const token = accessToken || (await ensureAccessToken());
    const res = await fetch(`${getApiBase()}/live/${encodeURIComponent(streamId)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    }).catch(() => null);
    if (res?.ok) {
      toast.success('Broadcast deleted.');
      router.push('/live');
    } else {
      toast.error('Could not delete stream.');
    }
  };

  const handleManualCoverPick = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f || !f.type.startsWith('image/')) return;
    void uploadLiveCoverBlob(f, f.name);
    toast.success('Updating broadcast cover thumbnail...');
  };

  const handleLikeBurst = async () => {
    if (isHost) {
      toast.info('Hosts cannot cheer their own live stream.');
      return;
    }
    if (status === LiveStreamStatus.ENDED) {
      toast.info('This broadcast has already ended.');
      return;
    }

    const token = accessToken || (await ensureAccessToken().catch(() => null));
    setLikes((c) => c + 1);
    const id = Date.now() + Math.random();
    const color = HEART_COLORS[Math.floor(Math.random() * HEART_COLORS.length)]!;
    const leftPct = 70 + Math.random() * 22;
    setHearts((prev) => [...prev.slice(-12), { id, leftPct, color }]);
    window.setTimeout(() => {
      setHearts((prev) => prev.filter((h) => h.id !== id));
    }, 1100);

    try {
      const res = await fetch(`${getApiBase()}/live/${encodeURIComponent(streamId)}/like`, {
        method: 'POST',
        credentials: 'include',
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      });
      if (res.ok) {
        const json = await res.json();
        const count = (json?.data ?? json)?.likeCount;
        if (typeof count === 'number') {
          setLikes(count);
          socketRef.current?.emit('stream:cheer', { liveStreamId: streamId, likeCount: count });
        }
      } else {
        setLikes((c) => Math.max(0, c - 1));
      }
    } catch {}
  };

  const send = async () => {
    const body = draft.trim();
    if (!body) return;
    if (chatMuted) {
      toast.info('Chat is muted for this room.');
      return;
    }
    const token = accessToken || (await ensureAccessToken());
    if (!token && !isLoggedIn) {
      toast.info('Sign in to chat in LIVE streams');
      router.push('/login');
      return;
    }

    const tempId = `local-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      {
        id: tempId,
        author: me?.displayName || me?.username || 'You',
        body,
        fromHost: isHost,
      },
    ]);
    setDraft('');

    try {
      await fetch(`${getApiBase()}/live/${encodeURIComponent(streamId)}/chat`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ body }),
      });
    } catch {}
  };

  const isLive = status === LiveStreamStatus.LIVE;
  const isScheduled = status === LiveStreamStatus.SCHEDULED;
  const hasActiveVideo = broadcastSource !== 'none' || remoteStreamActive;
  const totalVotes = pollVotes.a + pollVotes.b;

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-4 px-4 pb-24 pt-4 md:flex-row md:px-6 md:pb-8 md:pt-[84px]">
      <section className="min-w-0 flex-1 space-y-3">
        {/* Host Identity & Rich Metadata Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface-1 p-3.5 shadow-sm">
          <div className="flex items-center gap-3 min-w-0">
            <Avatar src={avatarUrl} name={displayName} verified={verified} live={isLive} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="truncate text-sm font-bold text-fg">{displayName}</p>
                <span className="truncate text-xs text-muted">@{username}</span>
                {categoryName && (
                  <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-accent">
                    {categoryName}
                  </span>
                )}
              </div>
              <p className="truncate text-sm font-semibold text-fg">{streamTitle}</p>
              {tags.length > 0 && (
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {tags.map((tag) => (
                    <span key={tag} className="text-[11px] font-medium text-muted">
                      #{tag}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(isLive || status === LiveStreamStatus.ENDED) && elapsedSeconds > 0 && (
              <span className="flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2.5 py-1 font-mono text-xs font-bold text-fg">
                <Icon name="clock" size="sm" className="text-muted" />
                {formatDurationClock(elapsedSeconds)}
              </span>
            )}
            <Badge variant={isLive ? 'live' : isScheduled ? 'creator' : 'default'}>
              {isLive ? 'LIVE' : isScheduled ? 'Upcoming' : 'Ended'}
            </Badge>
            {isHost && isScheduled && (
              <Button size="sm" variant="primary" leftIcon="live" onClick={handleGoLiveNow}>
                Go Live Now
              </Button>
            )}
            {isHost && isLive && (
              <Button size="sm" variant="danger" onClick={handleEndBroadcast}>
                End LIVE
              </Button>
            )}
            {isHost && (
              <Button size="sm" variant="secondary" leftIcon="trash" onClick={handleDeleteStream}>
                Delete
              </Button>
            )}
          </div>
        </div>

        {/* Main Broadcast Video Stage (Adapts cleanly to Portrait 9:16, Square 1:1, and Landscape 16:9 without cutting edges) */}
        <div
          onContextMenu={(e) => e.preventDefault()}
          className={cn(
            'relative mx-auto flex items-center justify-center overflow-hidden rounded-2xl border border-line bg-black shadow-2xl select-none',
            liveDims.w > 0 && liveDims.h > 0
              ? liveDims.h > liveDims.w * 1.1
                ? 'aspect-[9/16] max-h-[76vh] w-auto max-w-full'
                : Math.abs(liveDims.w - liveDims.h) / Math.max(liveDims.w, liveDims.h) < 0.15
                  ? 'aspect-square max-h-[76vh] w-auto max-w-full'
                  : 'aspect-video w-full'
              : 'aspect-video w-full',
          )}
        >
          <video
            ref={videoPreviewRef}
            poster={thumbUrl ?? undefined}
            autoPlay
            playsInline
            muted={isHost || viewerMuted}
            controlsList="nodownload noplaybackrate"
            disablePictureInPicture
            onContextMenu={(e) => e.preventDefault()}
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              if (v.videoWidth > 0 && v.videoHeight > 0) {
                setLiveDims({ w: v.videoWidth, h: v.videoHeight });
              }
            }}
            onResize={(e) => {
              const v = e.currentTarget;
              if (v.videoWidth > 0 && v.videoHeight > 0) {
                setLiveDims({ w: v.videoWidth, h: v.videoHeight });
              }
            }}
            className={cn('h-full w-full object-contain', !hasActiveVideo && 'hidden')}
          />

          {!hasActiveVideo && (
            <div className="relative flex h-full w-full flex-col items-center justify-center p-6 text-center text-white">
              {thumbUrl && (
                <img
                  src={thumbUrl}
                  alt={streamTitle}
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35"
                />
              )}
              <div className="relative z-10 flex flex-col items-center">
                <div className="mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-white/10 backdrop-blur-md">
                  <Icon name="live" size="xl" className={isLive ? 'text-primary animate-pulse' : 'text-accent'} />
                </div>
                <h2 className="text-lg font-bold">{streamTitle}</h2>
                {isScheduled ? (
                  <div className="mt-3 space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wider text-accent">
                      Broadcast starts in
                    </p>
                    <p className="font-mono text-2xl font-extrabold text-white">{countdownText}</p>
                    {!isHost && (
                      <Button
                        size="sm"
                        variant={reminded ? 'secondary' : 'primary'}
                        onClick={() => {
                          setReminded((r) => !r);
                          toast.success(reminded ? 'Reminder removed' : `Reminder set for @${username}'s LIVE!`);
                        }}
                      >
                        {reminded ? 'Reminder Set ✓' : 'Notify Me When Live'}
                      </Button>
                    )}
                  </div>
                ) : (
                  <p className="mt-1.5 max-w-md text-xs text-white/75">
                    {isHost
                      ? 'Click "Start Camera" or "Share Screen" below to stream live to everyone watching this room.'
                      : status === LiveStreamStatus.ENDED
                        ? 'This LIVE broadcast has ended. Live streams are watchable only while live.'
                        : 'Waiting for host to turn on camera or screen broadcast... Chat & gifts are open!'}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Top-Left Live Metrics Pill */}
          <div className="absolute left-3 top-3 flex flex-wrap items-center gap-2 rounded-full bg-black/75 px-3 py-1 text-xs font-semibold text-white backdrop-blur-sm">
            <span className={cn('h-2 w-2 rounded-full', isLive ? 'bg-primary animate-ping' : 'bg-accent')} />
            <Icon name="eye" size="sm" />
            <span>{formatCount(liveViewerCount)}</span>
            <span className="opacity-50">·</span>
            <span>{formatCount(totalViews)} views</span>
            {elapsedSeconds > 0 && (
              <>
                <span className="opacity-50">·</span>
                <span className="font-mono">{formatDurationClock(elapsedSeconds)}</span>
              </>
            )}
            <span className="opacity-50">·</span>
            <span className="text-rose-400">♥ {formatCount(likes)}</span>
          </div>

          {/* Viewer Unmute / Sound Button */}
          {!isHost && remoteStreamActive && (
            <button
              type="button"
              onClick={() => setViewerMuted((m) => !m)}
              className="absolute right-3 top-3 z-20 flex items-center gap-1.5 rounded-full bg-black/70 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-sm hover:bg-black/85"
            >
              <Icon name={viewerMuted ? 'mute' : 'volume'} size="sm" className={viewerMuted ? 'text-primary' : 'text-accent'} />
              {viewerMuted ? 'Tap for sound' : 'Sound On'}
            </button>
          )}

          {/* Animated Gift Celebration Overlay */}
          {giftBanner && (
            <div className="absolute bottom-4 left-4 z-20 flex items-center gap-2.5 rounded-2xl border border-amber-400/50 bg-black/80 px-4 py-2.5 text-white shadow-xl backdrop-blur-md">
              <Icon name="gift" size="lg" className="text-amber-400" />
              <div>
                <p className="text-xs font-bold text-amber-300">
                  {giftBanner.sender} sent {giftBanner.giftName}!
                </p>
                <p className="text-[11px] text-white/80">+{giftBanner.creatorCoins} coins to @{username}</p>
              </div>
            </div>
          )}

          {/* Rising Animated Hearts */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            {hearts.map((h) => (
              <span
                key={h.id}
                style={{ left: `${h.leftPct}%`, color: h.color }}
                className="absolute bottom-6 animate-bounce text-2xl drop-shadow"
              >
                ♥
              </span>
            ))}
          </div>
        </div>

        {/* Role-Separated Interactive Stage Action Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface-1 p-3">
          <div className="flex flex-wrap items-center gap-2">
            {!isHost ? (
              <>
                <Button size="sm" variant="primary" leftIcon="heart" onClick={handleLikeBurst}>
                  Cheer ({formatCount(likes)})
                </Button>
                <Button size="sm" variant="secondary" leftIcon="gift" onClick={() => setGiftOpen(true)}>
                  Gifts (Coming Soon)
                </Button>
              </>
            ) : (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface-2 px-3 py-1.5 text-xs">
                <span className="font-bold text-fg">Host Telemetry:</span>
                <span className="text-muted">{formatCount(totalViews)} views</span>
                <span className="text-muted">· Peak {formatCount(peakViewerCount)}</span>
                <span className="text-rose-400">· ♥ {formatCount(likes)}</span>
                <span className="text-amber-400">· {giftTotal} gifts</span>
              </div>
            )}

            <Button
              size="sm"
              variant="secondary"
              leftIcon="share"
              onClick={() =>
                useUI.getState().openShareSheet({
                  kind: 'live',
                  id: streamId,
                  url: typeof window !== 'undefined' ? window.location.href : `/live/${streamId}`,
                  title: `${streamTitle} — @${username} LIVE on Xhare`,
                })
              }
            >
              Share
            </Button>
          </div>

          {isHost && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant={broadcastSource === 'camera' ? 'primary' : 'secondary'}
                leftIcon="camera"
                onClick={toggleCamera}
              >
                {broadcastSource === 'camera' ? 'Stop Camera' : 'Start Camera'}
              </Button>
              <Button
                size="sm"
                variant={broadcastSource === 'screen' ? 'primary' : 'secondary'}
                leftIcon="live"
                onClick={toggleScreenShare}
              >
                {broadcastSource === 'screen' ? 'Stop Screen' : 'Share Screen'}
              </Button>
              {broadcastSource !== 'none' && (
                <Button
                  size="sm"
                  variant={micMuted ? 'danger' : 'secondary'}
                  leftIcon={micMuted ? 'mute' : 'volume'}
                  onClick={toggleMic}
                >
                  {micMuted ? 'Mic Muted' : 'Mic On'}
                </Button>
              )}
              <input
                ref={coverUploadRef}
                type="file"
                accept="image/*"
                onChange={handleManualCoverPick}
                className="sr-only"
                aria-label="Update broadcast cover image"
              />
              <Button size="sm" variant="secondary" leftIcon="image" onClick={() => coverUploadRef.current?.click()}>
                Cover
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setShowRtmp((v) => !v)}>
                {showRtmp ? 'Hide OBS Keys' : 'OBS / Stream Key'}
              </Button>
            </div>
          )}
        </div>

        {/* Private Host-Only RTMP Drawer */}
        {isHost && showRtmp && (
          <div className="rounded-2xl border border-line bg-surface-1 p-4 text-xs space-y-2">
            <p className="font-bold text-fg">Host Encoder Setup (Private to @{username})</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="rounded-xl border border-line bg-surface-2 p-2.5">
                <p className="text-[11px] text-muted">Ingest Server</p>
                <p className="mt-0.5 truncate font-mono text-fg">
                  {hostKeys?.rtmpUrl ?? 'rtmp://live.xhare.cc/live'}
                </p>
              </div>
              <div className="rounded-xl border border-line bg-surface-2 p-2.5">
                <p className="text-[11px] text-muted">Stream Key</p>
                <p className="mt-0.5 truncate font-mono text-fg">
                  {hostKeys?.streamKey ?? 'Private host key active'}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Interactive Audience Poll Card */}
        <div className="rounded-2xl border border-line bg-surface-1 p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-fg">Live Audience Poll</span>
            <div className="flex items-center gap-2">
              {isHost && (
                <button
                  type="button"
                  onClick={() => {
                    if (editingPoll) {
                      socketRef.current?.emit('poll:update', {
                        liveStreamId: streamId,
                        optionA: pollOptionA,
                        optionB: pollOptionB,
                      });
                      toast.success('Poll synced to live viewers!');
                    }
                    setEditingPoll((v) => !v);
                  }}
                  className="font-semibold text-accent hover:underline"
                >
                  {editingPoll ? 'Save & Sync' : 'Edit options'}
                </button>
              )}
              <span className="text-muted">
                {totalVotes} {totalVotes === 1 ? 'vote' : 'votes'}
              </span>
            </div>
          </div>

          {isHost && editingPoll ? (
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                value={pollOptionA}
                onChange={(e) => setPollOptionA(e.target.value)}
                maxLength={80}
                aria-label="Poll option 1"
                className="rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-fg focus:outline-none focus:ring-2 focus:ring-accent"
              />
              <input
                value={pollOptionB}
                onChange={(e) => setPollOptionB(e.target.value)}
                maxLength={80}
                aria-label="Poll option 2"
                className="rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-fg focus:outline-none focus:ring-2 focus:ring-accent"
              />
            </div>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {[
                { id: 'a' as const, label: pollOptionA, votes: pollVotes.a },
                { id: 'b' as const, label: pollOptionB, votes: pollVotes.b },
              ].map((opt) => {
                const pct = totalVotes > 0 ? Math.round((opt.votes / totalVotes) * 100) : 0;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={isHost}
                    onClick={() => {
                      if (isHost) return;
                      if (votedOption === opt.id) return;
                      socketRef.current?.emit('poll:vote', { liveStreamId: streamId, option: opt.id });
                      setPollVotes((prev) => ({
                        ...prev,
                        [opt.id]: prev[opt.id] + 1,
                        ...(votedOption ? { [votedOption]: Math.max(0, prev[votedOption] - 1) } : {}),
                      }));
                      setVotedOption(opt.id);
                      toast.success('Vote counted!');
                    }}
                    className={cn(
                      'relative overflow-hidden rounded-xl border p-2.5 text-left text-xs font-semibold transition-all',
                      votedOption === opt.id
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-line bg-surface-2 text-fg hover:border-primary/40 disabled:cursor-default disabled:hover:border-line',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span>{opt.label}</span>
                      <span className="tabular-nums font-bold">{pct}%</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Mobile Chat Bar Trigger (opens smooth Share-style Bottom Sheet) */}
      {(() => {
        const lastMessage = messages[messages.length - 1];
        const chatHeaderActions = (
          <div className="flex gap-1">
            <IconButton
              icon="muteChat"
              label={chatMuted ? 'Unmute chat' : 'Mute chat'}
              size="sm"
              onClick={() => {
                setChatMuted((m) => !m);
                toast.info(chatMuted ? 'Chat unmuted' : 'Chat muted');
              }}
            />
            <Dropdown
              label="Chat options"
              trigger={
                <span className="flex h-8 w-8 items-center justify-center rounded-full text-fg hover:bg-surface-2">
                  <Icon name="more" size="sm" />
                </span>
              }
              items={[
                {
                  key: 'copy-stream',
                  label: 'Copy stream link',
                  icon: 'link',
                  onSelect: () => {
                    void navigator.clipboard?.writeText(window.location.href);
                    toast.success('Stream link copied');
                  },
                },
                {
                  key: 'guidelines',
                  label: 'Live Community Guidelines',
                  icon: 'shield',
                  onSelect: () => {
                    window.location.href = '/legal/live-terms';
                  },
                },
              ]}
            />
          </div>
        );
        const giftSplitBar = (
          <div className="flex items-center gap-2 border-b border-line bg-surface-2 px-4 py-2 text-xs text-muted">
            <Icon name="gift" size="sm" className="text-primary" />
            <span>
              {giftCount} gifts · Gifting coming soon
            </span>
          </div>
        );
        const messageNodes = (
          <div className="flex-1 space-y-2.5 overflow-y-auto px-4 py-3">
            {messages.map((message) => (
              <div
                key={message.id}
                className={cn(
                  'rounded-xl px-2.5 py-1.5 text-sm leading-5',
                  message.isGift && 'border border-amber-400/30 bg-amber-400/10',
                )}
              >
                <span className={cn('font-bold', message.fromHost ? 'text-primary' : 'text-accent')}>
                  {message.author}
                  {message.fromHost ? ' (Host)' : ''}:
                </span>{' '}
                <span className="text-fg">{message.body}</span>
              </div>
            ))}
          </div>
        );
        const composerBar = (
          <div className="border-t border-line p-3 bg-surface-1">
            <div className="flex items-center gap-2">
              <input
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    void send();
                  }
                }}
                placeholder={chatMuted ? 'Chat muted...' : isHost ? 'Message your viewers...' : 'Say hi to the host...'}
                aria-label="Chat message"
                className="min-w-0 flex-1 rounded-full border border-line bg-surface-2 px-4 py-2 text-sm text-fg placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent"
              />
              <button
                type="button"
                onClick={() => void send()}
                disabled={!draft.trim()}
                aria-label="Send chat message"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-white transition-colors hover:brightness-110 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <Icon name="send" size="md" />
              </button>
            </div>
          </div>
        );

        return (
          <>
            {/* Mobile Compact Chat Drawer Trigger (< md) */}
            <div className="md:hidden">
              <button
                type="button"
                onClick={() => setMobileChatOpen(true)}
                className="flex w-full items-center justify-between gap-3 rounded-2xl border border-line bg-surface-1 px-4 py-3 text-left shadow-sm transition-colors hover:bg-surface-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold uppercase tracking-wide text-primary">
                      Live Chat ({messages.length})
                    </span>
                    <span className="text-[11px] text-muted">· Tap to open chat</span>
                  </div>
                  {lastMessage && (
                    <p className="mt-1 truncate text-xs text-muted">
                      <span className="font-semibold text-fg">{lastMessage.author}:</span> {lastMessage.body}
                    </p>
                  )}
                </div>
                <span className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-primary px-3.5 text-xs font-bold text-white">
                  <Icon name="comment" size="sm" />
                  Chat
                </span>
              </button>

              <BottomSheet
                open={mobileChatOpen}
                onClose={() => setMobileChatOpen(false)}
                title={
                  <div className="flex items-center gap-2">
                    <span>Live Chat ({messages.length})</span>
                    {chatHeaderActions}
                  </div>
                }
                expandedHeight={0.74}
                className="md:hidden"
              >
                <div className="-mx-5 -my-4 flex h-[58dvh] flex-col">
                  {giftSplitBar}
                  {messageNodes}
                  {composerBar}
                </div>
              </BottomSheet>
            </div>

            {/* Desktop Right Live Chat & Gifting Rail (preserved identically for desktop >= md) */}
            <aside className="hidden md:flex md:sticky md:top-[84px] md:h-[calc(100dvh-104px)] w-full flex-col rounded-2xl border border-line bg-surface-1 md:w-[360px] md:shrink-0 shadow-sm">
              <div className="flex items-center justify-between border-b border-line px-4 py-3">
                <h2 className="text-sm font-bold text-fg">Live Chat</h2>
                {chatHeaderActions}
              </div>
              {giftSplitBar}
              {messageNodes}
              {composerBar}
            </aside>
          </>
        );
      })()}

      {/* GiftModal locked strictly to this Live Host and disabled if viewer === host */}
      {!isHost && (
        <GiftModal
          open={giftOpen}
          onClose={() => setGiftOpen(false)}
          defaultCreatorId={hostUserId}
          defaultCreatorUsername={username}
          defaultCreatorDisplayName={displayName}
          onGiftSent={(gift, creatorUsername, creatorCoins) => {
            setGiftCount((c) => c + 1);
            const senderName = me?.displayName || me?.username || 'You';
            setGiftBanner({ giftName: gift.name, sender: senderName, creatorCoins });
            window.setTimeout(() => setGiftBanner(null), 5000);
            setMessages((prev) => [
              ...prev,
              {
                id: `gift-${Date.now()}`,
                author: senderName,
                body: `Sent ${gift.name} (${gift.coins} coins -> +${creatorCoins} creator share) to @${creatorUsername}`,
                fromHost: false,
                isGift: true,
              },
            ]);
          }}
        />
      )}
    </div>
  );
}
