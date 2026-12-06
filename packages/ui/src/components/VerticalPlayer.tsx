'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, PointerEvent as ReactPointerEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { cn } from '../cn';
import { useVisibilityPlayback } from '../hooks';
import { Icon } from '../icons';
import { findActiveSubtitleCue, parseSubtitleText, type SubtitleCue } from '../utils/subtitles';
import { adaptiveHlsConfig, attachAdaptiveHls, attachNativeAdaptive, levelAtOrBelow, shortSide, type AdaptiveHls } from '../utils/adaptive-playback';
import { ProgressBar, type ProgressBarChapter } from './ProgressBar';

let globalAudioUnlocked = false;
const audioUnlockListeners = new Set<() => void>();
let audioUnlockInstalled = false;

function ensureGlobalAudioUnlockListener(): void {
  if (typeof window === 'undefined' || audioUnlockInstalled) return;
  audioUnlockInstalled = true;
  const unlock = () => {
    if (globalAudioUnlocked) return;
    globalAudioUnlocked = true;
    audioUnlockListeners.forEach((cb) => cb());
    window.removeEventListener('pointerdown', unlock, true);
    window.removeEventListener('keydown', unlock, true);
    window.removeEventListener('click', unlock, true);
  };
  window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
  window.addEventListener('keydown', unlock, { capture: true, passive: true });
  window.addEventListener('click', unlock, { capture: true, passive: true });
}

function markGlobalAudioUnlocked(): void {
  if (!globalAudioUnlocked) {
    globalAudioUnlocked = true;
    audioUnlockListeners.forEach((cb) => cb());
  }
}

export interface HlsAudioTrackInfo {
  id: number;
  name?: string;
  lang?: string;
  default?: boolean;
}

export interface HlsLike extends AdaptiveHls {
  loadSource(url: string): void;
  attachMedia(video: HTMLVideoElement): void;
  detachMedia?(): void;
  destroy(): void;
  audioTracks?: HlsAudioTrackInfo[];
  audioTrack?: number;
  on?(event: string, listener: (...args: unknown[]) => void): void;
  off?(event: string, listener: (...args: unknown[]) => void): void;
}

export interface VerticalPlayerAudioTrack {
  id: number;
  label: string;
  shortLabel: string;
  lang: string;
}

function formatAudioTrackShort(lang?: string, name?: string): string {
  const code = (lang || '').toLowerCase().trim();
  const nm = (name || '').toLowerCase();
  if (code.startsWith('si') || nm.includes('sinhala') || nm.includes('සිංහල')) return 'සිං';
  if (code.startsWith('ta') || nm.includes('tamil') || nm.includes('தமிழ்')) return 'தமி';
  if (code.startsWith('hi') || nm.includes('hindi')) return 'हिं';
  if (code.startsWith('en') || nm.includes('english') || nm.includes('original')) return 'EN';
  return (code.slice(0, 2) || name?.slice(0, 3) || 'AUD').toUpperCase();
}

function formatAudioTrackLabel(lang?: string, name?: string, index = 0): string {
  if (name && name.trim() && name.trim().toLowerCase() !== 'audio') return name.trim();
  const code = (lang || '').toLowerCase().trim();
  if (code.startsWith('si')) return 'සිංහල (AI)';
  if (code.startsWith('ta')) return 'தமிழ்';
  if (code.startsWith('hi')) return 'हिन्दी';
  if (code.startsWith('en')) return 'Original (EN)';
  return index === 0 ? 'Original' : `Track ${index + 1}`;
}

export type HlsConstructor = (new (config?: Record<string, unknown>) => HlsLike) & {
  isSupported(): boolean;
};

export interface VerticalPlayerCaptions {
  src: string;
  label?: string;
  srclang?: string;
  default?: boolean;
}

export interface VerticalPlayerQuality {
  label: string;
  src: string;
  level?: number;
}

export interface VerticalPlayerChapter {
  time: number;
  title: string;
}

export interface SharedSubtitleTrack {
  id: string;
  lang: string;
  label: string;
  uploaderName?: string;
  originalFilename?: string;
  url: string;
}

export const SUBTITLE_LANGUAGES: ReadonlyArray<{ code: string; label: string }> = [
  { code: 'si', label: 'Sinhala' },
  { code: 'en', label: 'English' },
  { code: 'ta', label: 'Tamil' },
  { code: 'hi', label: 'Hindi' },
  { code: 'ja', label: 'Japanese' },
  { code: 'ko', label: 'Korean' },
  { code: 'es', label: 'Spanish' },
  { code: 'fr', label: 'French' },
];

export interface VerticalPlayerProps {
  src: string;
  poster?: string;
  title?: string;
  /** 'feed' for vertical TikTok-style feed cards; 'watch' for full theater / Watch page; 'embedded' for compact inline post/article cards. */
  mode?: 'feed' | 'watch' | 'embedded';
  loop?: boolean;
  muted?: boolean;
  isActive?: boolean;
  durationMs?: number;
  viewCount?: number;
  isLive?: boolean;
  initialOrientation?: 'portrait' | 'landscape';
  chapters?: VerticalPlayerChapter[];
  onMuteChange?: (muted: boolean) => void;
  onVolumeChange?: (volume: number) => void;
  onOrientationChange?: (orientation: 'portrait' | 'landscape') => void;
  onEnded?: () => void;
  hls?: HlsConstructor | null;
  qualities?: VerticalPlayerQuality[];
  captions?: VerticalPlayerCaptions[];
  sharedSubtitles?: SharedSubtitleTrack[];
  onUploadSharedSubtitle?: (payload: {
    lang: string;
    label: string;
    filename: string;
    content: string;
  }) => Promise<SharedSubtitleTrack | null>;
  onLike?: () => void;
  onReady?: () => void;
  className?: string;
}

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

const BURST_PARTICLES = [
  { x: 0, y: -64, scale: 1 },
  { x: 42, y: -44, scale: 0.9 },
  { x: -42, y: -44, scale: 0.9 },
  { x: 54, y: 0, scale: 0.8 },
  { x: -54, y: 0, scale: 0.8 },
  { x: 22, y: -84, scale: 0.7 },
];

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds)) return '0:00';
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/**
 * Unified Xhare video player used across Feed, Watch, and Short Video surfaces:
 * - Volume slider expands strictly on sound-pill hover/focus (never on general player hover)
 * - Auto-hiding top chrome during playback so watching stays cinema-clean
 * - Mobile bottom bar lifted cleanly above the floating "+" nav button with a single
 *   Hamburger menu opening a curved premium sheet for Quality, Speed, Subtitles & Clean Mode
 * - Accurate 90deg rotated mobile landscape scrubbing and double-tap seek zones
 * - Zero-lag desktop controls with instant menu dismiss and community shared .srt/.vtt subtitles
 */
export function VerticalPlayer({
  src,
  poster,
  title,
  mode = 'feed',
  loop = mode === 'feed',
  muted: initialMuted = false,
  isActive = true,
  durationMs = 0,
  viewCount = 0,
  isLive = false,
  initialOrientation = mode === 'watch' ? 'landscape' : 'portrait',
  chapters,
  onMuteChange,
  onVolumeChange,
  onOrientationChange,
  onEnded,
  hls,
  qualities,
  captions,
  sharedSubtitles,
  onUploadSharedSubtitle,
  onLike,
  onReady,
  className,
}: VerticalPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const [compactControls, setCompactControls] = useState(false);
  const subtitleInputRef = useRef<HTMLInputElement>(null);
  const [muted, setMuted] = useState(initialMuted);
  const [volume, setVolume] = useState<number>(() => {
    if (typeof window === 'undefined') return 1;
    const raw = window.localStorage.getItem('xhare-player-volume');
    if (raw === null || raw === '') return 1;
    const saved = Number(raw);
    return Number.isFinite(saved) && saved > 0 && saved <= 1 ? saved : 1;
  });
  const [volumeOpen, setVolumeOpen] = useState(false);
  const [browserLockedMute, setBrowserLockedMute] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fallbackFullscreen, setFallbackFullscreen] = useState(false);
  const [fullscreenFill, setFullscreenFill] = useState(false);
  const [rotatedTheater, setRotatedTheater] = useState(false);
  const [isLandscapeVideo, setIsLandscapeVideo] = useState(initialOrientation === 'landscape');
  const [seekFeedback, setSeekFeedback] = useState<{ label: string; side: 'left' | 'right'; key: number } | null>(null);
  const [uploadSubLang, setUploadSubLang] = useState('si');
  const [uploadingSub, setUploadingSub] = useState(false);
  const [activeSharedSubId, setActiveSharedSubId] = useState<string | null>(null);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  const p2pMetaRef = useRef({ durationMs, viewCount, isLive, mode });
  p2pMetaRef.current = { durationMs, viewCount, isLive, mode };
  const highBitrate = mode === 'watch' || durationMs >= 60_000 || isLive;
  const maxAutoResolution = highBitrate ? 720 : mode === 'embedded' ? 360 : 480;

  const { ref: videoRef, paused, play, pause } = useVisibilityPlayback({
    threshold: mode === 'watch' ? 0.35 : 0.7,
    enabled: isActive,
    onAutoplayBlocked: () => {
      if (!globalAudioUnlocked) {
        setBrowserLockedMute(true);
      }
    },
  });
  const reduced = useReducedMotion();

  const [speed, setSpeed] = useState(1);
  const [speedOpen, setSpeedOpen] = useState(false);
  const [qualityIdx, setQualityIdx] = useState(0);
  const [discoveredQualities, setDiscoveredQualities] = useState<VerticalPlayerQuality[]>([]);
  const hlsInstanceRef = useRef<HlsLike | null>(null);
  const [qualityOpen, setQualityOpen] = useState(false);
  const [ccMenuOpen, setCcMenuOpen] = useState(false);
  const [audioTracks, setAudioTracks] = useState<VerticalPlayerAudioTrack[]>([]);
  const [activeAudioTrackId, setActiveAudioTrackId] = useState<number>(0);
  const [audioMenuOpen, setAudioMenuOpen] = useState(false);
  const savedSeekRef = useRef<{ time: number; resumePlay: boolean } | null>(null);
  const [captionsOn, setCaptionsOn] = useState(false);
  const [localCues, setLocalCues] = useState<SubtitleCue[]>([]);
  const [localSubName, setLocalSubName] = useState<string | null>(null);
  const [clearDisplay, setClearDisplay] = useState(false);
  const [topChromeVisible, setTopChromeVisible] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [burst, setBurst] = useState<{ x: number; y: number; key: number } | null>(null);
  const [centerPulse, setCenterPulse] = useState<{ type: 'play' | 'pause'; key: number } | null>(null);

  const topHideTimer = useRef<number | undefined>(undefined);
  const tapTimerRef = useRef<number | undefined>(undefined);
  const lastTap = useRef<{ time: number; x: number; y: number } | null>(null);

  const anyMenuOpen = qualityOpen || speedOpen || ccMenuOpen || audioMenuOpen;

  useEffect(() => {
    const element = controlsRef.current;
    if (!element) return;
    const update = () => setCompactControls(element.clientWidth < 390);
    update();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(element);
    window.addEventListener('resize', update);
    return () => { observer?.disconnect(); window.removeEventListener('resize', update); };
  }, []);

  const closeAllMenus = useCallback(() => {
    setQualityOpen(false);
    setSpeedOpen(false);
    setCcMenuOpen(false);
    setAudioMenuOpen(false);
  }, []);

  const clearPendingTap = useCallback(() => {
    if (tapTimerRef.current !== undefined) {
      window.clearTimeout(tapTimerRef.current);
      tapTimerRef.current = undefined;
    }
    lastTap.current = null;
  }, []);

  useEffect(() => {
    setMuted(initialMuted);
    if (initialMuted || globalAudioUnlocked) {
      setBrowserLockedMute(false);
    }
    const video = videoRef.current;
    if (video && isActive && globalAudioUnlocked) {
      video.muted = initialMuted;
    }
  }, [initialMuted, isActive, videoRef]);

  useEffect(() => {
    ensureGlobalAudioUnlockListener();
    const syncUnlock = () => {
      setBrowserLockedMute(false);
      const video = videoRef.current;
      if (video && !mutedRef.current && isActive) {
        video.muted = false;
        if (video.paused) {
          video.play().catch(() => {});
        }
      }
    };
    audioUnlockListeners.add(syncUnlock);
    if (globalAudioUnlocked && browserLockedMute) {
      syncUnlock();
    }
    return () => {
      audioUnlockListeners.delete(syncUnlock);
    };
  }, [browserLockedMute, isActive, videoRef]);

  useEffect(() => {
    const getFsEl = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      return doc.fullscreenElement || doc.webkitFullscreenElement || null;
    };
    const onFs = () => {
      const container = containerRef.current;
      const fsEl = getFsEl();
      const fs = Boolean(container && fsEl && (fsEl === container || container.contains(fsEl)));
      setIsFullscreen(fs);
      if (!fs) setFallbackFullscreen(false);
    };
    const videoEl = videoRef.current;
    const onWebkitBegin = () => setIsFullscreen(true);
    const onWebkitEnd = () => {
      setIsFullscreen(false);
      setFallbackFullscreen(false);
    };
    const onOrient = () => {
      if (window.innerWidth > window.innerHeight && rotatedTheater) {
        setRotatedTheater(false);
      }
    };
    document.addEventListener('fullscreenchange', onFs);
    document.addEventListener('webkitfullscreenchange', onFs);
    videoEl?.addEventListener('webkitbeginfullscreen', onWebkitBegin);
    videoEl?.addEventListener('webkitendfullscreen', onWebkitEnd);
    window.addEventListener('orientationchange', onOrient);
    window.addEventListener('resize', onOrient);
    return () => {
      document.removeEventListener('fullscreenchange', onFs);
      document.removeEventListener('webkitfullscreenchange', onFs);
      videoEl?.removeEventListener('webkitbeginfullscreen', onWebkitBegin);
      videoEl?.removeEventListener('webkitendfullscreen', onWebkitEnd);
      window.removeEventListener('orientationchange', onOrient);
      window.removeEventListener('resize', onOrient);
    };
  }, [rotatedTheater, videoRef]);

  useEffect(() => {
    if (!fallbackFullscreen && !rotatedTheater) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [fallbackFullscreen, rotatedTheater]);

  const revealTopChromeBriefly = useCallback(
    (ms = 2400) => {
      if (clearDisplay) return;
      setTopChromeVisible(true);
      window.clearTimeout(topHideTimer.current);
      topHideTimer.current = window.setTimeout(() => {
        setTopChromeVisible(false);
      }, ms);
    },
    [clearDisplay],
  );

  useEffect(() => {
    return () => {
      window.clearTimeout(topHideTimer.current);
      window.clearTimeout(tapTimerRef.current);
    };
  }, []);

  const effectiveQualities = useMemo<VerticalPlayerQuality[]>(() => {
    if (discoveredQualities.length > 0) return discoveredQualities;
    if (qualities && qualities.length > 0) return qualities;
    return [{ label: 'Auto', src }];
  }, [qualities, src, discoveredQualities]);

  const usesHlsLevels = Boolean(hls?.isSupported() && src.includes('.m3u8'));
  const activeSrc = usesHlsLevels ? src : effectiveQualities[qualityIdx]?.src || src;

  useEffect(() => {
    setQualityIdx(0);
    setDiscoveredQualities([]);
    setAudioTracks([]);
    setActiveAudioTrackId(0);
    setAudioMenuOpen(false);
  }, [src]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let instance: HlsLike | null = null;
    let cleanupAdaptive: (() => void) | undefined;
    let cleanupP2p: (() => void) | undefined;
    const isHlsSource = activeSrc.includes('.m3u8');

    const restoreSavedPosition = () => {
      const pending = savedSeekRef.current;
      if (!pending) return;
      savedSeekRef.current = null;
      try {
        if (pending.time > 0) video.currentTime = pending.time;
        if (pending.resumePlay) void video.play().catch(() => {});
      } catch {}
    };

    video.addEventListener('loadedmetadata', restoreSavedPosition, { once: true });

    const syncNativeAudioTracks = () => {
      const nativeList = (video as unknown as {
        audioTracks?: { length: number; [idx: number]: { language?: string; label?: string; enabled?: boolean } };
      }).audioTracks;
      if (!nativeList || nativeList.length <= 1) return;
      const mapped: VerticalPlayerAudioTrack[] = [];
      let enabledIdx = 0;
      for (let i = 0; i < nativeList.length; i += 1) {
        const t = nativeList[i];
        if (!t) continue;
        if (t.enabled) enabledIdx = i;
        mapped.push({
          id: i,
          label: formatAudioTrackLabel(t.language, t.label, i),
          shortLabel: formatAudioTrackShort(t.language, t.label),
          lang: (t.language || '').toLowerCase(),
        });
      }
      if (mapped.length > 1) {
        setAudioTracks(mapped);
        setActiveAudioTrackId(enabledIdx);
      }
    };

    const syncHlsAudioTracks = (hlsInst: HlsLike) => {
      const rawTracks = Array.isArray(hlsInst.audioTracks) ? hlsInst.audioTracks : [];
      if (rawTracks.length <= 1) {
        setAudioTracks([]);
        return;
      }
      const mapped: VerticalPlayerAudioTrack[] = rawTracks.map((t, idx) => ({
        id: typeof t.id === 'number' ? t.id : idx,
        label: formatAudioTrackLabel(t.lang, t.name, idx),
        shortLabel: formatAudioTrackShort(t.lang, t.name),
        lang: (t.lang || '').toLowerCase(),
      }));
      setAudioTracks(mapped);

      let preferredLang = '';
      try {
        preferredLang = (window.localStorage.getItem('xhare-preferred-audio-lang') || '').toLowerCase();
      } catch {}
      if (preferredLang) {
        const prefMatch = mapped.find((m) => m.lang === preferredLang || m.lang.startsWith(preferredLang));
        if (prefMatch && hlsInst.audioTrack !== prefMatch.id) {
          hlsInst.audioTrack = prefMatch.id;
          setActiveAudioTrackId(prefMatch.id);
          return;
        }
      }
      if (typeof hlsInst.audioTrack === 'number' && hlsInst.audioTrack >= 0) {
        setActiveAudioTrackId(hlsInst.audioTrack);
      } else {
        setActiveAudioTrackId(mapped[0]?.id ?? 0);
      }
    };

    let cleanupAudioEvents: (() => void) | undefined;

    if (hls && isHlsSource && hls.isSupported()) {
      instance = new hls(adaptiveHlsConfig({ highBitrate }));
      hlsInstanceRef.current = instance;
      const inst = instance;
      const onAudioUpdate = () => syncHlsAudioTracks(inst);
      const onAudioSwitched = (...args: unknown[]) => {
        const data = args[1] as { id?: number } | undefined;
        if (typeof data?.id === 'number') setActiveAudioTrackId(data.id);
      };
      inst.on?.('hlsManifestParsed', onAudioUpdate);
      inst.on?.('hlsAudioTracksUpdated', onAudioUpdate);
      inst.on?.('hlsAudioTrackSwitched', onAudioSwitched);
      cleanupAudioEvents = () => {
        inst.off?.('hlsManifestParsed', onAudioUpdate);
        inst.off?.('hlsAudioTracksUpdated', onAudioUpdate);
        inst.off?.('hlsAudioTrackSwitched', onAudioSwitched);
      };
      cleanupAdaptive = attachAdaptiveHls(
        instance,
        (levels) => {
          setDiscoveredQualities([
            { label: 'Auto', src: activeSrc },
            ...levels.map((level, index) => ({ label: `${shortSide(level)}p`, src: activeSrc, level: index }))
              .filter((quality) => quality.label !== '0p')
              .sort((a, b) => parseInt(b.label) - parseInt(a.label)),
          ]);
          syncHlsAudioTracks(inst);
        },
        maxAutoResolution,
      );
      const attachP2p = (
        window as unknown as {
          __xhareAttachP2p?: (
            hlsInstance: unknown,
            meta: { src: string; durationMs?: number; viewCount?: number; isLive?: boolean; mode?: string },
          ) => (() => void) | undefined;
        }
      ).__xhareAttachP2p;
      if (attachP2p) {
        cleanupP2p = attachP2p(instance, { src: activeSrc, ...p2pMetaRef.current });
      }
      instance.loadSource(activeSrc);
      instance.attachMedia(video);
    } else if (isHlsSource && video.canPlayType('application/vnd.apple.mpegurl')) {
      video.addEventListener('loadedmetadata', syncNativeAudioTracks);
      cleanupAudioEvents = () => video.removeEventListener('loadedmetadata', syncNativeAudioTracks);
      if (qualityIdx === 0) {
        cleanupAdaptive = attachNativeAdaptive(video, activeSrc, (variants) => {
          if (variants.length) setDiscoveredQualities([
            { label: 'Auto', src },
            ...variants.map((variant) => ({ label: `${shortSide(variant)}p`, src: variant.src }))
              .sort((a, b) => parseInt(b.label) - parseInt(a.label)),
          ]);
        });
      } else video.src = activeSrc;
    } else {
      video.src = activeSrc;
    }

    onReadyRef.current?.();
    return () => {
      video.removeEventListener('loadedmetadata', restoreSavedPosition);
      video.pause();
      cleanupAudioEvents?.();
      cleanupP2p?.();
      cleanupAdaptive?.();
      hlsInstanceRef.current = null;
      instance?.detachMedia?.();
      instance?.destroy();
    };
  }, [activeSrc, hls, videoRef, highBitrate, maxAutoResolution]);

  useEffect(() => {
    const instance = hlsInstanceRef.current;
    if (!instance?.levels?.length) return;
    const selected = effectiveQualities[qualityIdx];
    const auto = !selected || selected.label.startsWith('Auto');
    instance.autoLevelCapping = auto ? levelAtOrBelow(instance.levels, maxAutoResolution) : -1;
    instance.nextLevel = auto ? -1 : selected.level ?? levelAtOrBelow(instance.levels, parseInt(selected.label));
  }, [qualityIdx, effectiveQualities, maxAutoResolution]);

  const switchQuality = useCallback(
    (nextIndex: number) => {
      const video = videoRef.current;
      if (video && !hlsInstanceRef.current) {
        savedSeekRef.current = {
          time: video.currentTime || 0,
          resumePlay: !video.paused,
        };
      }
      setQualityIdx(nextIndex);
      setQualityOpen(false);
    },
    [videoRef],
  );

  const switchAudioTrack = useCallback(
    (track: VerticalPlayerAudioTrack) => {
      const inst = hlsInstanceRef.current;
      if (inst && Array.isArray(inst.audioTracks)) {
        inst.audioTrack = track.id;
      } else {
        const nativeList = (videoRef.current as unknown as {
          audioTracks?: { length: number; [idx: number]: { enabled?: boolean } };
        } | null)?.audioTracks;
        if (nativeList) {
          for (let i = 0; i < nativeList.length; i += 1) {
            const item = nativeList[i];
            if (item) item.enabled = i === track.id;
          }
        }
      }
      setActiveAudioTrackId(track.id);
      setAudioMenuOpen(false);
      try {
        if (track.lang) window.localStorage.setItem('xhare-preferred-audio-lang', track.lang);
      } catch {}
    },
    [videoRef],
  );

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = muted || browserLockedMute;
  }, [muted, browserLockedMute, videoRef]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = volume;
  }, [volume, videoRef]);

  const handleVolumeChange = useCallback(
    (nextVol: number) => {
      const clamped = Math.max(0, Math.min(1, nextVol));
      setVolume(clamped);
      try {
        window.localStorage.setItem('xhare-player-volume', String(clamped));
      } catch {}
      const video = videoRef.current;
      if (video) {
        video.volume = clamped;
        video.muted = clamped === 0;
      }
      if (clamped === 0) {
        setMuted(true);
        onMuteChange?.(true);
      } else {
        setBrowserLockedMute(false);
        setMuted(false);
        onMuteChange?.(false);
      }
      onVolumeChange?.(clamped);
      revealTopChromeBriefly(2800);
    },
    [onMuteChange, onVolumeChange, revealTopChromeBriefly, videoRef],
  );

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.playbackRate = speed;
  }, [speed, videoRef]);

  const triggerCenterPulse = useCallback((type: 'play' | 'pause') => {
    setCenterPulse({ type, key: Date.now() });
    window.setTimeout(() => setCenterPulse(null), 650);
  }, []);

  const togglePlay = useCallback(() => {
    if (paused) {
      triggerCenterPulse('play');
      play();
    } else {
      triggerCenterPulse('pause');
      pause();
    }
  }, [paused, play, pause, triggerCenterPulse]);

  const toggleMute = useCallback(() => {
    clearPendingTap();
    markGlobalAudioUnlocked();
    const isCurrentlyEffectiveMuted = muted || browserLockedMute || volume === 0;
    if (isCurrentlyEffectiveMuted) {
      setBrowserLockedMute(false);
      if (volume === 0) {
        setVolume(1);
        try {
          window.localStorage.setItem('xhare-player-volume', '1');
        } catch {}
        if (videoRef.current) videoRef.current.volume = 1;
        onVolumeChange?.(1);
      }
      setMuted(false);
      onMuteChange?.(false);
      if (videoRef.current) videoRef.current.muted = false;
    } else {
      setMuted(true);
      onMuteChange?.(true);
      if (videoRef.current) videoRef.current.muted = true;
    }
    revealTopChromeBriefly(2400);
  }, [browserLockedMute, clearPendingTap, muted, onMuteChange, onVolumeChange, revealTopChromeBriefly, videoRef, volume]);

  const toggleFullscreen = useCallback(async () => {
    clearPendingTap();
    const el = containerRef.current as (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> | void }) | null;
    if (!el) return;
    setRotatedTheater(false);
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const fsEl = doc.fullscreenElement || doc.webkitFullscreenElement || null;
    const isThisElFs = Boolean(fsEl && (fsEl === el || el.contains(fsEl)));
    const activeFs = isThisElFs || fallbackFullscreen;
    if (activeFs) {
      setFallbackFullscreen(false);
      if (doc.fullscreenElement) {
        await doc.exitFullscreen().catch(() => {});
      } else if (doc.webkitFullscreenElement && doc.webkitExitFullscreen) {
        try {
          await doc.webkitExitFullscreen();
        } catch {}
      }
      try {
        await (screen.orientation as { unlock?: () => void })?.unlock?.();
      } catch {}
    } else {
      setFullscreenFill(!isLandscapeVideo);
      try {
        if (el.requestFullscreen) {
          await el.requestFullscreen();
        } else if (el.webkitRequestFullscreen) {
          await el.webkitRequestFullscreen();
        } else {
          throw new Error('Fullscreen API unavailable');
        }
        if (isLandscapeVideo) {
          try {
            await (screen.orientation as { lock?: (o: string) => Promise<void> })?.lock?.('landscape');
          } catch {}
        }
      } catch {
        const webkitVid = videoRef.current as { webkitEnterFullscreen?: () => void } | null;
        let openedNative = false;
        if (webkitVid?.webkitEnterFullscreen) {
          try {
            webkitVid.webkitEnterFullscreen();
            openedNative = true;
          } catch {}
        }
        if (!openedNative) {
          setFallbackFullscreen(true);
        }
      }
    }
    revealTopChromeBriefly(2400);
  }, [clearPendingTap, fallbackFullscreen, isLandscapeVideo, revealTopChromeBriefly, videoRef]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (anyMenuOpen) {
          closeAllMenus();
        } else if (rotatedTheater) {
          setRotatedTheater(false);
        } else if (fallbackFullscreen) {
          setFallbackFullscreen(false);
        }
        return;
      }
      if (!isFullscreen && !fallbackFullscreen && !rotatedTheater && mode !== 'watch') return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === ' ' || key === 'k') {
        event.preventDefault();
        togglePlay();
        revealTopChromeBriefly(1800);
      } else if (key === 'f') {
        event.preventDefault();
        void toggleFullscreen();
      } else if (key === 'm') {
        event.preventDefault();
        toggleMute();
      } else if (event.key === 'ArrowLeft') {
        const v = videoRef.current;
        if (v) {
          event.preventDefault();
          v.currentTime = Math.max(0, v.currentTime - 10);
          setCurrentTime(v.currentTime);
          revealTopChromeBriefly(1800);
        }
      } else if (event.key === 'ArrowRight') {
        const v = videoRef.current;
        if (v && Number.isFinite(v.duration)) {
          event.preventDefault();
          v.currentTime = Math.min(v.duration, v.currentTime + 10);
          setCurrentTime(v.currentTime);
          revealTopChromeBriefly(1800);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    anyMenuOpen,
    closeAllMenus,
    fallbackFullscreen,
    isFullscreen,
    mode,
    revealTopChromeBriefly,
    rotatedTheater,
    toggleFullscreen,
    toggleMute,
    togglePlay,
    videoRef,
  ]);

  const toggleRotate = useCallback(async () => {
    clearPendingTap();
    if (typeof window === 'undefined') return;
    const isPortraitDevice = window.innerHeight > window.innerWidth;
    const isMobileTouch =
      window.matchMedia?.('(pointer: coarse)').matches ||
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    if (!rotatedTheater) {
      if (isLandscapeVideo && isPortraitDevice && isMobileTouch) {
        if (document.fullscreenElement) {
          await document.exitFullscreen().catch(() => {});
        }
        setFallbackFullscreen(false);
        setFullscreenFill(false);
        setRotatedTheater(true);
      } else {
        await toggleFullscreen();
      }
    } else {
      setRotatedTheater(false);
      try {
        (screen.orientation as { unlock?: () => void })?.unlock?.();
      } catch {}
    }
    revealTopChromeBriefly(2800);
  }, [clearPendingTap, isLandscapeVideo, revealTopChromeBriefly, rotatedTheater, toggleFullscreen]);

  const toggleCaptions = useCallback(() => {
    const video = videoRef.current;
    const next = !captionsOn;
    setCaptionsOn(next);
    if (video) {
      for (let i = 0; i < video.textTracks.length; i += 1) {
        const track = video.textTracks[i];
        if (track) track.mode = next ? 'showing' : 'hidden';
      }
    }
  }, [captionsOn, videoRef]);

  const selectSharedSubtitle = useCallback(async (track: SharedSubtitleTrack) => {
    try {
      const res = await fetch(track.url);
      if (!res.ok) return;
      const text = await res.text();
      const parsed = parseSubtitleText(text);
      if (parsed.length > 0) {
        setLocalCues(parsed);
        setLocalSubName(
          track.uploaderName ? `${track.label} (${track.uploaderName})` : track.label,
        );
        setActiveSharedSubId(track.id);
        setCaptionsOn(true);
        setCcMenuOpen(false);
      }
    } catch {}
  }, []);

  const handleLoadSubtitleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0];
    event.target.value = '';
    if (!picked) return;
    const text = await picked.text();
    const parsed = parseSubtitleText(text);
    if (parsed.length === 0) return;

    const langObj = SUBTITLE_LANGUAGES.find((l) => l.code === uploadSubLang);
    const label = langObj?.label || 'Custom';
    setLocalCues(parsed);
    setLocalSubName(`${label} · ${picked.name}`);
    setCaptionsOn(true);

    if (onUploadSharedSubtitle) {
      setUploadingSub(true);
      try {
        const saved = await onUploadSharedSubtitle({
          lang: uploadSubLang,
          label,
          filename: picked.name,
          content: text,
        });
        if (saved) {
          setActiveSharedSubId(saved.id);
          setLocalSubName(
            saved.uploaderName ? `${saved.label} (${saved.uploaderName})` : saved.label,
          );
        }
      } finally {
        setUploadingSub(false);
      }
    }
    setCcMenuOpen(false);
  };

  const activeSubtitleText = useMemo(
    () => (captionsOn && localCues.length > 0 ? findActiveSubtitleCue(localCues, currentTime) : null),
    [captionsOn, localCues, currentTime],
  );

  const triggerLike = useCallback(
    (clientX: number, clientY: number) => {
      onLike?.();
      const rect = containerRef.current?.getBoundingClientRect();
      const x = rect ? clientX - rect.left : 0;
      const y = rect ? clientY - rect.top : 0;
      setBurst({ x, y, key: Date.now() });
      window.setTimeout(() => setBurst(null), 800);
    },
    [onLike],
  );

  const handleSurfacePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      // Only handle primary button / touch
      if (event.isPrimary === false) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      const target = event.target as HTMLElement | null;
      if (
        target?.closest(
          'button, a, input, label, [role="slider"], [role="menu"], [role="dialog"], [data-player-control]',
        )
      ) {
        clearPendingTap();
        return;
      }

      // If any player menu is open, tapping video cleanly closes menus without fighting playback
      if (anyMenuOpen) {
        clearPendingTap();
        closeAllMenus();
        return;
      }

      const now = Date.now();
      const prev = lastTap.current;
      const { clientX, clientY } = event;

      const isDoubleTap =
        prev &&
        now - prev.time < 320 &&
        Math.abs(prev.x - clientX) < 56 &&
        Math.abs(prev.y - clientY) < 56;

      if (isDoubleTap) {
        clearPendingTap();
        const rect = containerRef.current?.getBoundingClientRect();
        // When rotated 90deg clockwise, visual left-to-right maps to viewport top-to-bottom (clientY)
        const relAxis = rect
          ? rotatedTheater
            ? rect.height > 0
              ? (clientY - rect.top) / rect.height
              : 0.5
            : rect.width > 0
              ? (clientX - rect.left) / rect.width
              : 0.5
          : 0.5;
        const vid = videoRef.current;

        if (vid && duration > 12 && relAxis < 0.28) {
          vid.currentTime = Math.max(0, vid.currentTime - 10);
          setCurrentTime(vid.currentTime);
          setSeekFeedback({ label: '« 10s', side: 'left', key: now });
          window.setTimeout(() => setSeekFeedback(null), 650);
          revealTopChromeBriefly(2200);
        } else if (vid && duration > 12 && relAxis > 0.72) {
          vid.currentTime = Math.min(duration, vid.currentTime + 10);
          setCurrentTime(vid.currentTime);
          setSeekFeedback({ label: '10s »', side: 'right', key: now });
          window.setTimeout(() => setSeekFeedback(null), 650);
          revealTopChromeBriefly(2200);
        } else if (onLike) {
          triggerLike(clientX, clientY);
        } else {
          void toggleFullscreen();
        }
        return;
      }

      // Watch mode on desktop mouse without double-tap like: immediate snappy single-click toggle
      if (mode === 'watch' && event.pointerType === 'mouse' && !onLike) {
        lastTap.current = { time: now, x: clientX, y: clientY };
        tapTimerRef.current = window.setTimeout(() => {
          tapTimerRef.current = undefined;
          lastTap.current = null;
          togglePlay();
          revealTopChromeBriefly(2400);
        }, 180);
        return;
      }

      lastTap.current = { time: now, x: clientX, y: clientY };
      tapTimerRef.current = window.setTimeout(() => {
        tapTimerRef.current = undefined;
        lastTap.current = null;
        togglePlay();
        revealTopChromeBriefly(2400);
      }, 240);
    },
    [
      anyMenuOpen,
      clearPendingTap,
      closeAllMenus,
      duration,
      mode,
      onLike,
      revealTopChromeBriefly,
      rotatedTheater,
      toggleFullscreen,
      togglePlay,
      triggerLike,
      videoRef,
    ],
  );

  const handleSeek = useCallback(
    (fraction: number) => {
      const video = videoRef.current;
      if (!video || !Number.isFinite(duration) || duration <= 0 || !Number.isFinite(fraction)) return;
      clearPendingTap();
      const nextTime = Math.min(1, Math.max(0, fraction)) * duration;
      video.currentTime = nextTime;
      setCurrentTime(nextTime);
    },
    [duration, videoRef, clearPendingTap],
  );

  const progress = duration > 0 ? currentTime / duration : 0;
  const effectiveFullscreen = isFullscreen || fallbackFullscreen;

  // Keep top floating pills cleanly hidden during passive playback so mouse hover isn't annoying;
  // show when paused, muted-locked, hovering/operating the sound pill, in fullscreen/rotated, or briefly after tap.
  const showTopBar =
    !clearDisplay &&
    (paused ||
      browserLockedMute ||
      volumeOpen ||
      anyMenuOpen ||
      topChromeVisible ||
      rotatedTheater);

  const chapterMarkers = useMemo<ProgressBarChapter[] | undefined>(() => {
    if (!chapters || chapters.length === 0 || !duration) return undefined;
    return chapters.map((ch) => ({
      fraction: Math.min(1, Math.max(0, ch.time / duration)),
      label: ch.title,
    }));
  }, [chapters, duration]);

  const detectVideoOrientation = useCallback(
    (el: HTMLVideoElement) => {
      if (el.videoWidth > 0 && el.videoHeight > 0) {
        const landscape = el.videoWidth > el.videoHeight;
        setIsLandscapeVideo(landscape);
        onOrientationChange?.(landscape ? 'landscape' : 'portrait');
      }
    },
    [onOrientationChange],
  );

  const isFeedMobileOffset = mode === 'feed' && !effectiveFullscreen && !rotatedTheater;

  return (
    <div
      ref={containerRef}
      data-xhare-fullscreen={effectiveFullscreen || rotatedTheater ? 'true' : undefined}
      className={cn(
        'select-none touch-manipulation overflow-hidden bg-black',
        rotatedTheater || effectiveFullscreen
          ? undefined
          : mode === 'watch'
            ? 'relative aspect-video w-full'
            : 'relative h-full w-full',
        className,
        (rotatedTheater || effectiveFullscreen) &&
          'fixed inset-0 z-[250] flex !h-[100dvh] !max-h-none !w-[100vw] !aspect-auto items-center justify-center bg-black',
      )}
      onPointerDown={handleSurfacePointerDown}
      onMouseLeave={() => {
        setVolumeOpen(false);
        if (!paused && !anyMenuOpen) {
          window.clearTimeout(topHideTimer.current);
          setTopChromeVisible(false);
        }
      }}
      onContextMenu={(event) => event.preventDefault()}
    >
      <div
        className={cn(
          'relative flex items-center justify-center',
          rotatedTheater ? 'h-[100vw] w-[100dvh] shrink-0 rotate-90' : 'h-full w-full',
        )}
      >
        <video
          ref={videoRef}
          poster={poster}
          loop={loop}
          playsInline
          preload="metadata"
          controlsList="nodownload noplaybackrate"
          disablePictureInPicture
          disableRemotePlayback
          draggable={false}
          onContextMenu={(event) => event.preventDefault()}
          className={cn(
            'h-full w-full',
            effectiveFullscreen && fullscreenFill ? 'object-cover' : 'object-contain',
          )}
          onLoadedMetadata={(event) => {
            const el = event.currentTarget;
            setDuration(el.duration);
            el.muted = muted || browserLockedMute || !isActive;
            detectVideoOrientation(el);
          }}
          onLoadedData={(event) => detectVideoOrientation(event.currentTarget)}
          onCanPlay={(event) => detectVideoOrientation(event.currentTarget)}
          onResize={(event) => detectVideoOrientation(event.currentTarget)}
          onDurationChange={(event) => setDuration(event.currentTarget.duration)}
          onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
          onEnded={() => onEnded?.()}
        >
          {captions?.map((track) => (
            <track
              key={track.src}
              kind="captions"
              src={track.src}
              label={track.label ?? 'Captions'}
              srcLang={track.srclang}
              default={track.default}
            />
          ))}
        </video>

        {/* Center subtle play indicator when paused (Dead center on both mobile & desktop) */}
        <AnimatePresence>
          {paused && !clearDisplay && (
            <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
              <motion.button
                type="button"
                data-player-control="true"
                aria-label="Play video"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  clearPendingTap();
                  togglePlay();
                  revealTopChromeBriefly(1600);
                }}
                initial={{ opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ duration: reduced ? 0 : 0.16 }}
                className="pointer-events-auto flex h-16 w-16 items-center justify-center rounded-full bg-black/60 text-white shadow-2xl backdrop-blur-md ring-1 ring-white/20 transition-transform hover:scale-110 active:scale-95 hover:bg-black/80"
              >
                <Icon name="play" size="xl" className="translate-x-0.5" />
              </motion.button>
            </div>
          )}
        </AnimatePresence>

        {/* Center pulse play/pause feedback badge on toggle */}
        <AnimatePresence>
          {centerPulse && !paused && (
            <div key={centerPulse.key} className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
              <motion.div
                initial={{ opacity: 0, scale: 0.6 }}
                animate={{ opacity: [0, 0.95, 0], scale: [0.6, 1.2, 1.3] }}
                transition={{ duration: 0.55, ease: 'easeOut' }}
                className="flex h-16 w-16 items-center justify-center rounded-full bg-black/70 text-white shadow-2xl backdrop-blur-md ring-2 ring-white/30"
              >
                <Icon name={centerPulse.type} size="xl" className={centerPulse.type === 'play' ? 'translate-x-0.5' : ''} />
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Like-burst overlay */}
        <AnimatePresence>
          {burst && (
            <div key={burst.key} className="pointer-events-none absolute inset-0 z-20">
              <span
                className="absolute"
                style={{ left: burst.x, top: burst.y, transform: 'translate(-50%, -50%)' }}
              >
                <motion.span
                  className="block text-primary"
                  initial={{ scale: 0, opacity: 0 }}
                  animate={{ scale: [0, 1.25, 1], opacity: [0, 1, 0] }}
                  transition={{ duration: reduced ? 0 : 0.5, ease: 'easeOut' }}
                >
                  <Icon name="heart" solid size="xl" />
                </motion.span>
              </span>
              {BURST_PARTICLES.map((particle, index) => (
                <span
                  key={index}
                  className="absolute"
                  style={{ left: burst.x, top: burst.y, transform: 'translate(-50%, -50%)' }}
                >
                  <motion.span
                    className="block text-primary"
                    initial={{ x: 0, y: 0, scale: 0.4, opacity: 0 }}
                    animate={{
                      x: particle.x,
                      y: particle.y,
                      scale: [0.4, 1.1 * particle.scale, 0.8],
                      opacity: [0, 1, 0],
                    }}
                    transition={{ duration: reduced ? 0 : 0.7, ease: 'easeOut' }}
                  >
                    <Icon name="heart" solid size="lg" />
                  </motion.span>
                </span>
              ))}
            </div>
          )}
        </AnimatePresence>

        {/* Double-tap left/right seek feedback */}
        <AnimatePresence>
          {seekFeedback && (
            <motion.div
              key={seekFeedback.key}
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className={cn(
                'pointer-events-none absolute top-1/2 z-30 -translate-y-1/2 rounded-full bg-black/75 px-3.5 py-2 text-xs font-bold text-white shadow-xl backdrop-blur-md',
                seekFeedback.side === 'left' ? 'left-6' : 'right-6',
              )}
            >
              {seekFeedback.label}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Top gradient + Watch title */}
        <div
          className={cn(
            'pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-black/55 to-transparent transition-opacity duration-200',
            showTopBar ? 'opacity-100' : 'opacity-0',
          )}
        />
        {title && mode === 'watch' && !clearDisplay && (
          <div
            className={cn(
              'pointer-events-none absolute left-4 top-3.5 z-20 max-w-[60%] truncate text-sm font-semibold text-white drop-shadow transition-opacity duration-200',
              showTopBar ? 'opacity-100' : 'opacity-0',
            )}
          >
            {title}
          </div>
        )}

        {/* Top floating pill controls (hidden in inline embedded cards & clean mode) */}
        {!clearDisplay && (mode !== 'embedded' || effectiveFullscreen || rotatedTheater) && (
        <div
          data-player-control="true"
          onPointerDown={(e) => e.stopPropagation()}
          onMouseEnter={() => {
            window.clearTimeout(topHideTimer.current);
            setTopChromeVisible(true);
          }}
          className={cn(
            'absolute z-30 flex items-center gap-2 transition-opacity duration-200',
            rotatedTheater || effectiveFullscreen
              ? 'right-4 top-3.5'
              : mode === 'watch'
                ? 'right-3 top-3'
                : 'right-3 top-[60px] md:left-3 md:right-auto md:top-3',
            // Always keep subtly reachable on hover of the corner area, and fully crisp when active
            showTopBar
              ? 'opacity-100'
              : 'opacity-45 hover:opacity-100 focus-within:opacity-100',
          )}
        >
          {browserLockedMute && !muted && (
            <button
              type="button"
              onClick={toggleMute}
              className="rounded-full bg-black/70 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm transition-colors hover:bg-black/85"
            >
              Tap for sound
            </button>
          )}

          {/* Speaker pill: slider expands strictly when hovering/focusing THIS pill */}
          <div
            className="flex items-center gap-1 rounded-full bg-black/55 p-1 text-white backdrop-blur-md transition-all hover:bg-black/75"
            onMouseEnter={() => setVolumeOpen(true)}
            onMouseLeave={() => setVolumeOpen(false)}
            onFocus={() => setVolumeOpen(true)}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setVolumeOpen(false);
              }
            }}
          >
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted || browserLockedMute || volume === 0 ? 'Unmute' : 'Mute'}
              title={muted || browserLockedMute || volume === 0 ? 'Unmute (M)' : 'Mute (M)'}
              className="flex h-7 w-7 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <Icon name={muted || browserLockedMute || volume === 0 ? 'mute' : 'volume'} size="sm" />
            </button>
            <div
              className={cn(
                'flex items-center overflow-hidden transition-all duration-200',
                volumeOpen ? 'w-20 pr-2 opacity-100' : 'w-0 opacity-0 pointer-events-none',
              )}
            >
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted || browserLockedMute ? 0 : volume}
                aria-label="Audio volume"
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                className="h-1 w-full cursor-pointer accent-primary"
              />
            </div>
          </div>

          {effectiveFullscreen && (
            <button
              type="button"
              onClick={() => {
                setFullscreenFill((v) => !v);
                revealTopChromeBriefly(2400);
              }}
              aria-label={fullscreenFill ? 'Fit video to frame' : 'Fill full screen'}
              className="rounded-full bg-black/60 px-2.5 py-1.5 text-[11px] font-bold text-white backdrop-blur-md transition-colors hover:bg-black/80"
            >
              {fullscreenFill ? 'Fit' : 'Fill'}
            </button>
          )}

          {isLandscapeVideo && (
            <button
              type="button"
              onClick={() => void toggleRotate()}
              aria-label={rotatedTheater ? 'Exit rotated view' : 'Rotate screen orientation'}
              title={rotatedTheater ? 'Exit rotated view' : 'Rotate to landscape'}
              className={cn(
                'flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md transition-colors hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent md:hidden',
                rotatedTheater && 'bg-primary text-white hover:bg-primary/90',
              )}
            >
              <Icon name={rotatedTheater ? 'close' : 'rotate'} size="sm" />
            </button>
          )}

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            aria-label={effectiveFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            title={effectiveFullscreen ? 'Exit fullscreen (F)' : 'Watch fullscreen (F)'}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md transition-colors hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Icon name={effectiveFullscreen ? 'compress' : 'fullscreen'} size="sm" />
          </button>
        </div>
        )}

        {/* Synchronized .srt / .vtt subtitle display */}
        {activeSubtitleText && (
          <div
            className={cn(
              'pointer-events-none absolute inset-x-4 z-20 flex justify-center',
              mode === 'watch' || effectiveFullscreen || rotatedTheater
                ? 'bottom-16 md:bottom-16'
                : 'bottom-[168px] md:bottom-[148px]',
            )}
          >
            <div className="max-w-[88%] sm:max-w-[78%] rounded-xl bg-black/80 px-3.5 py-1.5 text-center text-[13px] sm:text-[15px] font-semibold leading-snug text-white shadow-lg backdrop-blur-sm whitespace-pre-line">
              {activeSubtitleText}
            </div>
          </div>
        )}

        {/* Hidden local subtitle file picker */}
        <input
          ref={subtitleInputRef}
          type="file"
          accept=".srt,.vtt,text/plain,text/vtt"
          onChange={handleLoadSubtitleFile}
          className="sr-only"
          aria-label="Load subtitle file from device"
        />

        {/* Restore controls button when Clear Display is active */}
        {clearDisplay && (
          <button
            type="button"
            data-player-control="true"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => setClearDisplay(false)}
            aria-label="Restore controls"
            className={cn(
              'absolute right-3 z-40 flex h-9 items-center gap-1.5 rounded-full bg-black/70 px-3 text-xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-black/90',
              isFeedMobileOffset ? 'bottom-7 md:bottom-3' : 'bottom-3',
            )}
          >
            <Icon name="eye" size="sm" />
            <span>Controls</span>
          </button>
        )}

        {/* Bottom controls bar (Mobile lifted above floating "+" nav button + Hamburger Menu) */}
        <div
          ref={controlsRef}
          data-player-control="true"
          onPointerDown={(e) => e.stopPropagation()}
          className={cn(
            'absolute inset-x-0 bottom-0 z-40 flex items-end justify-between gap-2.5 px-3 transition-opacity duration-200',
            effectiveFullscreen || rotatedTheater
              ? 'px-4 pb-4'
              : mode === 'watch'
                ? 'px-3.5 pb-3'
                : 'pb-7 md:pb-2.5',
            clearDisplay ? 'pointer-events-none opacity-0' : 'opacity-100',
          )}
        >
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/85 via-black/40 to-transparent" />

          {/* Play/Pause & quick seek controls (Desktop always available, Mobile in fullscreen/rotated) */}
          <div className="relative z-10 flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                clearPendingTap();
                togglePlay();
              }}
              aria-label={paused ? 'Play' : 'Pause'}
              title={paused ? 'Play (Space)' : 'Pause (Space)'}
              className={cn(
                'h-8 w-8 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-sm transition-colors hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                effectiveFullscreen || rotatedTheater || mode === 'watch' || mode === 'embedded' || !compactControls ? 'flex' : 'hidden',
              )}
            >
              <Icon name={paused ? 'play' : 'pause'} size="sm" />
            </button>

            {!compactControls && (effectiveFullscreen || rotatedTheater || mode === 'watch') && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const v = videoRef.current;
                    if (v) {
                      v.currentTime = Math.max(0, v.currentTime - 10);
                      setCurrentTime(v.currentTime);
                    }
                  }}
                  aria-label="Rewind 10 seconds"
                  className="hidden sm:flex h-8 items-center justify-center rounded-full bg-black/50 px-2 text-[11px] font-bold text-white backdrop-blur-sm transition-colors hover:bg-black/75"
                >
                  -10s
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const v = videoRef.current;
                    if (v && Number.isFinite(v.duration)) {
                      v.currentTime = Math.min(v.duration, v.currentTime + 10);
                      setCurrentTime(v.currentTime);
                    }
                  }}
                  aria-label="Forward 10 seconds"
                  className="hidden sm:flex h-8 items-center justify-center rounded-full bg-black/50 px-2 text-[11px] font-bold text-white backdrop-blur-sm transition-colors hover:bg-black/75"
                >
                  +10s
                </button>
              </>
            )}
          </div>

          {/* Scrubber + Timestamp */}
          <div className="relative z-10 flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-white drop-shadow">
              <span className="tabular-nums">{formatTime(currentTime)}</span>
              <span className="text-white/60">/ {formatTime(duration)}</span>
            </div>
            <ProgressBar
              value={progress}
              onSeek={handleSeek}
              chapters={chapterMarkers}
              rotated90={rotatedTheater}
              label="Video progress"
            />
          </div>

          {/* Right Controls: Inline embedded has clean Mute + Fullscreen; Watch/Feed/Fullscreen has Audio, Quality, Speed, CC, Clean, Fullscreen */}
          {mode === 'embedded' && !effectiveFullscreen && !rotatedTheater ? (
            <div className="relative z-10 flex items-center gap-1.5">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={muted ? 'Unmute' : 'Mute'}
                title={muted ? 'Unmute' : 'Mute'}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-sm transition-colors hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <Icon name={muted ? 'mute' : 'volume'} size="sm" />
              </button>
              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                aria-label={effectiveFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                title={effectiveFullscreen ? 'Exit fullscreen (F)' : 'Fullscreen (F)'}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-sm transition-colors hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <Icon name={effectiveFullscreen ? 'compress' : 'fullscreen'} size="sm" />
              </button>
            </div>
          ) : (
            <div className="relative z-10 flex items-center gap-1">
              {/* Sleek inline Audio / Quality / Speed / CC / Clean buttons on ALL video sizes (no modal popup) */}
              <div className="flex items-center gap-1">
                {audioTracks.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      clearPendingTap();
                      setCcMenuOpen(false);
                      setSpeedOpen(false);
                      setQualityOpen(false);
                      setAudioMenuOpen((prev) => !prev);
                    }}
                    aria-label="Audio language"
                    aria-haspopup="menu"
                    aria-expanded={audioMenuOpen}
                    title="Switch audio language"
                    className={cn(
                      'flex items-center gap-1 rounded-full bg-black/55 font-semibold text-white backdrop-blur-sm transition-colors hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                      compactControls ? 'h-7 px-2 text-[10px]' : 'h-8 px-2.5 text-xs',
                      audioTracks.find((t) => t.id === activeAudioTrackId)?.lang.startsWith('si') && 'bg-accent/25 text-accent',
                      audioMenuOpen && 'bg-primary text-white',
                    )}
                  >
                    <Icon name="volume" size={12} />
                    <span>{audioTracks.find((t) => t.id === activeAudioTrackId)?.shortLabel || 'EN'}</span>
                  </button>
                )}
                {effectiveQualities.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      clearPendingTap();
                      setCcMenuOpen(false);
                      setSpeedOpen(false);
                      setAudioMenuOpen(false);
                      setQualityOpen((prev) => !prev);
                    }}
                    aria-label="Video quality"
                    aria-haspopup="menu"
                    aria-expanded={qualityOpen}
                    className={cn(
                      'flex items-center rounded-full bg-black/55 font-semibold text-white backdrop-blur-sm transition-colors hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                      compactControls ? 'h-7 px-2 text-[10px]' : 'h-8 px-2.5 text-xs',
                      qualityOpen && 'ring-1 ring-accent bg-black/80 text-white',
                    )}
                  >
                    {effectiveQualities[qualityIdx]?.label || 'Auto'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    clearPendingTap();
                    setCcMenuOpen(false);
                    setQualityOpen(false);
                    setAudioMenuOpen(false);
                    setSpeedOpen((prev) => !prev);
                  }}
                  aria-label="Playback speed"
                  aria-haspopup="menu"
                  aria-expanded={speedOpen}
                  className={cn(
                    'flex items-center rounded-full bg-black/55 font-semibold text-white backdrop-blur-sm transition-colors hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                    compactControls ? 'h-7 px-1.5 text-[10px]' : 'h-8 px-2 text-xs',
                    speedOpen && 'ring-1 ring-accent bg-black/80 text-white',
                  )}
                >
                  {speed}x
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearPendingTap();
                    setSpeedOpen(false);
                    setQualityOpen(false);
                    setAudioMenuOpen(false);
                    setCcMenuOpen((prev) => !prev);
                  }}
                  aria-label="Subtitles and captions"
                  aria-haspopup="menu"
                  aria-expanded={ccMenuOpen}
                  className={cn(
                    'flex items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition-colors hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                    compactControls ? 'h-7 px-2' : 'h-8 px-2.5',
                    captionsOn && (localCues.length > 0 || (captions && captions.length > 0)) && 'bg-accent/25 text-accent',
                    ccMenuOpen && 'ring-1 ring-accent bg-black/80',
                  )}
                >
                  <span className={cn('font-bold leading-none', compactControls ? 'text-[10px]' : 'text-[11px]')}>CC</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearPendingTap();
                    closeAllMenus();
                    setClearDisplay((prev) => !prev);
                  }}
                  aria-label={clearDisplay ? 'Restore controls' : 'Clear display'}
                  aria-pressed={clearDisplay}
                  title="Hide player overlays"
                  className={cn(
                    'flex items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition-colors hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                    compactControls ? 'h-7 w-7' : 'h-8 w-8',
                  )}
                >
                  <Icon name={clearDisplay ? 'eye' : 'eyeOff'} size="sm" />
                </button>
                <button
                  type="button"
                  onClick={() => void toggleFullscreen()}
                  aria-label={effectiveFullscreen || rotatedTheater ? 'Exit fullscreen' : 'Fullscreen'}
                  title={effectiveFullscreen || rotatedTheater ? 'Exit fullscreen (F)' : 'Fullscreen (F)'}
                  className={cn(
                    'flex items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition-colors hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                    compactControls ? 'h-7 w-7' : 'h-8 w-8',
                    (effectiveFullscreen || rotatedTheater) && 'bg-primary/90 text-white hover:bg-primary',
                  )}
                >
                  <Icon name={effectiveFullscreen || rotatedTheater ? 'compress' : 'fullscreen'} size="sm" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Inline Audio Language menu */}
        <AnimatePresence>
          {audioMenuOpen && !clearDisplay && audioTracks.length > 1 && (
            <motion.div
              role="menu"
              data-player-control="true"
              onPointerDown={(e) => e.stopPropagation()}
              aria-label="Audio language"
              style={{
                backgroundColor: 'var(--menu-bg, #0a0a0a)',
                color: 'var(--menu-text, #ffffff)',
                borderColor: 'var(--menu-border, rgba(255,255,255,0.2))',
              }}
              className="absolute bottom-14 right-3 z-50 max-h-48 min-w-[168px] overflow-y-auto rounded-2xl border py-1 shadow-2xl"
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: reduced ? 0 : 0.14 }}
            >
              <p className="px-3.5 pb-1 pt-1.5 text-[10px] font-bold uppercase tracking-wider text-muted">
                Audio Track
              </p>
              {audioTracks.map((track) => {
                const active = activeAudioTrackId === track.id;
                return (
                  <button
                    key={`${track.id}-${track.lang}`}
                    type="button"
                    role="menuitemradio"
                    aria-checked={active}
                    onClick={() => switchAudioTrack(track)}
                    className={cn(
                      'flex w-full items-center justify-between gap-3 px-3.5 py-2 text-left text-xs font-semibold hover:bg-surface-2',
                      active && 'text-primary',
                    )}
                  >
                    <span className="truncate">{track.label}</span>
                    {active && <Icon name="check" size="sm" />}
                  </button>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Inline Shared Subtitles + .srt/.vtt Upload Menu */}
        <AnimatePresence>
          {ccMenuOpen && !clearDisplay && (
            <motion.div
              role="menu"
              data-player-control="true"
              onPointerDown={(e) => e.stopPropagation()}
              aria-label="Subtitles and captions"
              style={{
                backgroundColor: 'var(--menu-bg, #0a0a0a)',
                color: 'var(--menu-text, #ffffff)',
                borderColor: 'var(--menu-border, rgba(255,255,255,0.2))',
              }}
              className="absolute bottom-14 right-2 sm:right-3 z-50 max-h-56 w-64 sm:w-72 max-w-[calc(100%-16px)] overflow-y-auto rounded-2xl border p-2 shadow-2xl"
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: reduced ? 0 : 0.14 }}
            >
              {sharedSubtitles && sharedSubtitles.length > 0 && (
                <div className="mb-2 border-b border-white/10 pb-2">
                  <p className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-muted">
                    Available Subtitles ({sharedSubtitles.length})
                  </p>
                  <div className="max-h-36 space-y-0.5 overflow-y-auto">
                    {sharedSubtitles.map((track) => {
                      const active = captionsOn && activeSharedSubId === track.id;
                      return (
                        <button
                          key={track.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={active}
                          onClick={() => void selectSharedSubtitle(track)}
                          className={cn(
                            'flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-surface-2',
                            active && 'bg-primary/15 font-bold text-primary',
                          )}
                        >
                          <span className="truncate">
                            {track.label}{' '}
                            {track.uploaderName && (
                              <span className="text-[10px] font-normal text-muted">
                                · {track.uploaderName}
                              </span>
                            )}
                          </span>
                          {active && <Icon name="check" size="sm" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="mb-1.5 px-1.5">
                <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-muted">
                  Add Subtitle (.srt / .vtt)
                </p>
                <div className="mb-1.5 flex flex-wrap gap-1">
                  {SUBTITLE_LANGUAGES.slice(0, 4).map((l) => (
                    <button
                      key={l.code}
                      type="button"
                      onClick={() => setUploadSubLang(l.code)}
                      className={cn(
                        'rounded-full px-2 py-0.5 text-[10px] font-semibold transition-colors',
                        uploadSubLang === l.code
                          ? 'bg-primary text-white'
                          : 'bg-surface-2 text-muted hover:text-fg',
                      )}
                    >
                      {l.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  role="menuitem"
                  disabled={uploadingSub}
                  onClick={() => subtitleInputRef.current?.click()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-surface-2 px-3 py-2 text-xs font-semibold text-fg transition-colors hover:bg-primary hover:text-white disabled:opacity-50"
                >
                  <Icon name="upload" size="sm" />
                  <span>
                    {uploadingSub
                      ? 'Saving & sharing...'
                      : onUploadSharedSubtitle
                        ? 'Upload & Share .srt / .vtt'
                        : 'Load .srt / .vtt from device'}
                  </span>
                </button>
              </div>

              {localSubName && (
                <div className="mx-1.5 my-1 rounded-lg bg-surface-2 px-2.5 py-1.5 text-[11px] text-muted truncate">
                  Active: <strong className="text-fg">{localSubName}</strong>
                </div>
              )}
              {(localCues.length > 0 || (captions && captions.length > 0)) && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    toggleCaptions();
                    setCcMenuOpen(false);
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-xs font-semibold hover:bg-surface-2"
                >
                  <span>{captionsOn ? 'Turn subtitles off' : 'Show subtitles'}</span>
                  <Icon name={captionsOn ? 'check' : 'eyeOff'} size="sm" />
                </button>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Desktop Quality menu */}
        <AnimatePresence>
          {qualityOpen && !clearDisplay && effectiveQualities.length > 1 && (
            <motion.div
              role="menu"
              data-player-control="true"
              onPointerDown={(e) => e.stopPropagation()}
              aria-label="Video quality"
              style={{
                backgroundColor: 'var(--menu-bg, #0a0a0a)',
                color: 'var(--menu-text, #ffffff)',
                borderColor: 'var(--menu-border, rgba(255,255,255,0.2))',
              }}
              className="absolute bottom-14 right-16 sm:right-24 z-50 max-h-48 min-w-[124px] overflow-y-auto rounded-2xl border py-1 shadow-2xl"
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: reduced ? 0 : 0.14 }}
            >
              {effectiveQualities.map((q, idx) => (
                <button
                  key={q.label + q.src}
                  type="button"
                  role="menuitemradio"
                  aria-checked={qualityIdx === idx}
                  onClick={() => switchQuality(idx)}
                  className={cn(
                    'flex w-full items-center justify-between gap-3 px-4 py-2 text-left text-xs font-semibold hover:bg-surface-2',
                    qualityIdx === idx && 'text-primary',
                  )}
                >
                  <span>{q.label}</span>
                  {qualityIdx === idx && <Icon name="check" size="sm" />}
                </button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Desktop Speed menu */}
        <AnimatePresence>
          {speedOpen && !clearDisplay && (
            <motion.div
              role="menu"
              data-player-control="true"
              onPointerDown={(e) => e.stopPropagation()}
              aria-label="Playback speed"
              style={{
                backgroundColor: 'var(--menu-bg, #0a0a0a)',
                color: 'var(--menu-text, #ffffff)',
                borderColor: 'var(--menu-border, rgba(255,255,255,0.2))',
              }}
              className="absolute bottom-14 right-10 sm:right-14 z-50 max-h-48 min-w-[104px] overflow-y-auto rounded-2xl border py-1 shadow-2xl"
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: reduced ? 0 : 0.14 }}
            >
              {SPEEDS.map((option) => (
                <button
                  key={option}
                  type="button"
                  role="menuitemradio"
                  aria-checked={speed === option}
                  onClick={() => {
                    setSpeed(option);
                    setSpeedOpen(false);
                  }}
                  className={cn(
                    'flex w-full items-center justify-between gap-3 px-4 py-2 text-left text-sm hover:bg-surface-2',
                    speed === option && 'font-semibold text-primary',
                  )}
                >
                  <span>{option}x</span>
                  {speed === option && <Icon name="check" size="sm" />}
                </button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

    </div>
  );
}
