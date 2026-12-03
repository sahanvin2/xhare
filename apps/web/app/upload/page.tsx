'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';

import { MAX_CAPTION, publishVideoSchema } from '@xhare/config';
import { Badge, Button, FormField, Icon, Select, type IconName, type SelectOption, controlClass, useToast } from '@xhare/ui';

import { PageShell } from '@/components/PageShell';
import { SchedulePicker } from '@/components/SchedulePicker';
import { Toggle } from '@/components/Toggle';
import { getApiBase } from '@/lib/api-base';
import { hashtags as allHashtags, users as allUsers } from '@/lib/mock/data';
import { addUploadedVideo } from '@/lib/mock/db';
import type { VideoView } from '@/lib/mock/types';
import { useAuth } from '@/lib/store';
import { cn } from '@/lib/utils';

type Phase = 'select' | 'editor' | 'publish';
type EditorTab = 'trim' | 'split' | 'speed' | 'filters' | 'music' | 'text' | 'stickers';
type Visibility = 'PUBLIC' | 'FRIENDS' | 'FOLLOWERS' | 'PRIVATE' | 'SCHEDULED';

const EDITOR_TABS: { id: EditorTab; label: string; icon: IconName }[] = [
  { id: 'trim', label: 'Trim', icon: 'play' },
  { id: 'split', label: 'Split', icon: 'stitch' },
  { id: 'speed', label: 'Speed', icon: 'sparkles' },
  { id: 'filters', label: 'Filters', icon: 'image' },
  { id: 'music', label: 'Music', icon: 'music' },
  { id: 'text', label: 'Text', icon: 'edit' },
  { id: 'stickers', label: 'Stickers', icon: 'star' },
];

interface StickerItem {
  id: string;
  name: string;
  icon: IconName;
  category: 'creative' | 'reactions';
  color: string;
}

/**
 * Curated Flaticon UIcon stickers for Xhare Studio video overlay.
 */
const STUDIO_STICKERS: StickerItem[] = [
  { id: 'sparkles', name: 'Sparkles', icon: 'sparkles', category: 'creative', color: '#fbbf24' },
  { id: 'flame', name: 'On Fire', icon: 'flame', category: 'reactions', color: '#f97316' },
  { id: 'crown', name: 'VIP Crown', icon: 'crown', category: 'creative', color: '#eab308' },
  { id: 'heart', name: 'Love Heart', icon: 'heart', category: 'reactions', color: '#ef4444' },
  { id: 'magic', name: 'Magic Wand', icon: 'wand', category: 'creative', color: '#a855f7' },
  { id: 'party', name: 'Party Time', icon: 'faceParty', category: 'reactions', color: '#ec4899' },
  { id: 'smile-hearts', name: 'Sweet Love', icon: 'faceSmileHearts', category: 'reactions', color: '#f43f5e' },
  { id: 'star', name: 'Gold Star', icon: 'star', category: 'creative', color: '#facc15' },
  { id: 'gift', name: 'Gift Box', icon: 'gift', category: 'reactions', color: '#10b981' },
  { id: 'music', name: 'Music Vibe', icon: 'music', category: 'creative', color: '#38bdf8' },
];

const VISIBILITY_OPTIONS: SelectOption<Visibility>[] = [
  { value: 'PUBLIC', label: 'Public', description: 'Anyone on Xhare can watch' },
  { value: 'FRIENDS', label: 'Friends only', description: 'Only mutual followers can view' },
  { value: 'FOLLOWERS', label: 'Followers only', description: 'Only your followers can view' },
  { value: 'PRIVATE', label: 'Private', description: 'Only visible to you' },
  { value: 'SCHEDULED', label: 'Scheduled', description: 'Publish at a future date and time' },
];

const CATEGORY_OPTIONS: SelectOption[] = [
  { value: 'entertainment', label: 'Entertainment & Comedy' },
  { value: 'gaming', label: 'Gaming' },
  { value: 'music', label: 'Music & Dance' },
  { value: 'lifestyle', label: 'Lifestyle & Vlogs' },
  { value: 'education', label: 'Education & How-To' },
  { value: 'tech', label: 'Tech & Gadgets' },
  { value: 'sports', label: 'Sports & Fitness' },
  { value: 'art', label: 'Art & Animation' },
];

const FILTER_PRESETS: { id: string; name: string; filter: string }[] = [
  { id: 'normal', name: 'Normal', filter: 'none' },
  { id: 'vibrant', name: 'Vibrant', filter: 'saturate(1.4) contrast(1.1)' },
  { id: 'warm', name: 'Warm Sunset', filter: 'sepia(0.25) saturate(1.2) hue-rotate(-10deg)' },
  { id: 'moody', name: 'Moody B&W', filter: 'grayscale(1) contrast(1.2)' },
  { id: 'vintage', name: 'Vintage 90s', filter: 'sepia(0.35) contrast(0.9) brightness(1.05)' },
  { id: 'cyberpunk', name: 'Cyber Neon', filter: 'contrast(1.3) hue-rotate(180deg) saturate(1.5)' },
];

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2];

const TOGGLE_FIELDS = [
  { key: 'allowComments', label: 'Allow comments' },
  { key: 'allowDuet', label: 'Allow Duet' },
  { key: 'allowStitch', label: 'Allow Stitch' },
  { key: 'allowDownload', label: 'Allow video download' },
] as const;

type ToggleKey = (typeof TOGGLE_FIELDS)[number]['key'];

function formatMsClock(ms: number): string {
  if (!ms || ms <= 0 || !Number.isFinite(ms)) return '0:00';
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function buildAutoSeo(opts: {
  caption: string;
  fileName?: string | null;
  category: string;
  location: string;
  creatorUsername?: string;
}): { title: string; description: string; keywords: string[] } {
  const cleanCaption = opts.caption.replace(/[#@][\w.-]+/g, ' ').replace(/\s+/g, ' ').trim();
  const baseFile = (opts.fileName || '')
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .trim();
  const headline = cleanCaption.slice(0, 56) || baseFile.slice(0, 56) || 'Creator Video';
  const categoryLabel =
    CATEGORY_OPTIONS.find((c) => c.value === opts.category)?.label || opts.category || 'Entertainment';
  const title = `${headline}${cleanCaption.length > 56 ? '…' : ''} | Xhare`;

  const creatorPart = opts.creatorUsername ? ` by @${opts.creatorUsername}` : '';
  const locPart = opts.location.trim() ? ` · ${opts.location.trim()}` : '';
  const descBase = cleanCaption || `${headline} — watch ${categoryLabel.toLowerCase()} video${creatorPart}${locPart} on Xhare.`;
  const description = `${descBase.slice(0, 130)}${locPart ? ` (${opts.location.trim()})` : ''} · Watch & share on Xhare.`.slice(0, 160);

  const hashTokens = Array.from(opts.caption.matchAll(/#([\w]+)/g)).map((m) => m[1]!.toLowerCase());
  const wordTokens = headline
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !['the', 'and', 'for', 'with', 'this', 'that'].includes(w));
  const keywords = Array.from(
    new Set([
      ...hashTokens,
      ...wordTokens.slice(0, 6),
      opts.category.toLowerCase(),
      'xhare',
      'video',
    ]),
  ).slice(0, 12);

  return { title, description, keywords };
}

export default function UploadPage() {
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const me = useAuth((s) => s.me);
  const accessToken = useAuth((s) => s.accessToken);
  const isLoggedIn = useAuth((s) => s.isLoggedIn);
  const ensureAccessToken = useAuth((s) => s.ensureAccessToken);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const thumbInputRef = useRef<HTMLInputElement>(null);
  const captionRef = useRef<HTMLTextAreaElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const thumbVideoRef = useRef<HTMLVideoElement>(null);
  const bgAudioRef = useRef<HTMLAudioElement>(null);

  const [phase, setPhase] = useState<Phase>('select');
  const [file, setFile] = useState<File | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [realDurationMs, setRealDurationMs] = useState<number>(0);
  const [detectedAspect, setDetectedAspect] = useState<number | null>(null);
  const [thumbFile, setThumbFile] = useState<File | null>(null);
  const [thumbPreviewUrl, setThumbPreviewUrl] = useState<string | null>(null);
  const [thumbSource, setThumbSource] = useState<'auto' | 'frame' | 'custom'>('auto');
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState(0);
  const [uploadStats, setUploadStats] = useState<{
    percent: number;
    loadedMb: string;
    totalMb: string;
    speedMbps: string;
    stage: string;
    b2Folder?: string;
  } | null>(null);

  // Editor states
  const [editorTab, setEditorTab] = useState<EditorTab>('trim');
  const [speed, setSpeed] = useState(1);
  const [filterId, setFilterId] = useState('normal');
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(100);
  const [overlayText, setOverlayText] = useState('');
  const [overlayColor, setOverlayColor] = useState('#ffffff');
  const [selectedSticker, setSelectedSticker] = useState<StickerItem | null>(null);
  const [stickerTab, setStickerTab] = useState<'all' | 'creative' | 'reactions'>('all');
  const [stickerSize, setStickerSize] = useState<'sm' | 'md' | 'lg' | 'xl'>('lg');
  const [stickerColor, setStickerColor] = useState<string>('#ff0055');
  const [stickerPosition, setStickerPosition] = useState<'br' | 'tr' | 'bl' | 'center'>('br');
  const [bgMusic, setBgMusic] = useState('none');
  const [soundQuery, setSoundQuery] = useState('');
  const [catalogSounds, setCatalogSounds] = useState<
    Array<{
      id: string;
      title: string;
      artist: string;
      isOriginal: boolean;
      useCount: number;
      audioUrl: string | null;
      creatorUsername?: string;
    }>
  >([]);
  const [customAudioFile, setCustomAudioFile] = useState<File | null>(null);
  const [customAudioTitle, setCustomAudioTitle] = useState('');
  const [customAudioUrl, setCustomAudioUrl] = useState<string | null>(null);
  const [muteOriginalAudio, setMuteOriginalAudio] = useState(false);
  const [previewPlayingId, setPreviewPlayingId] = useState<string | null>(null);

  useEffect(() => {
    const apiBase = getApiBase();
    const preSound =
      typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('sound') : null;
    if (preSound) {
      setBgMusic(preSound);
      setMuteOriginalAudio(true);
    }
    void fetch(`${apiBase}/sounds?limit=40`)
      .then((r) => (r.ok ? r.json() : null))
      .then((raw) => {
        const list = (raw?.data ?? raw)?.items;
        if (Array.isArray(list)) {
          setCatalogSounds(
            list.map((s: any) => ({
              id: s.id,
              title: s.title || 'Xhare Sound',
              artist: s.artist || s.creator?.displayName || s.creator?.username || 'Xhare Creator',
              creatorUsername: s.creator?.username,
              isOriginal: Boolean(s.isOriginal),
              useCount: Number(s.useCount ?? 0),
              audioUrl: s.audioKey ? `${apiBase}/media/view?key=${encodeURIComponent(s.audioKey)}` : null,
            })),
          );
        }
      })
      .catch(() => {});

    if (preSound) {
      void fetch(`${apiBase}/sounds/${encodeURIComponent(preSound)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((raw) => {
          const s = raw?.data ?? raw;
          if (s?.id) {
            setCatalogSounds((prev) =>
              prev.some((x) => x.id === s.id)
                ? prev
                : [
                    {
                      id: s.id,
                      title: s.title || 'Selected Sound',
                      artist: s.artist || s.creator?.displayName || 'Xhare Creator',
                      creatorUsername: s.creator?.username,
                      isOriginal: Boolean(s.isOriginal),
                      useCount: Number(s.useCount ?? 0),
                      audioUrl: s.audioKey ? `${apiBase}/media/view?key=${encodeURIComponent(s.audioKey)}` : null,
                    },
                    ...prev,
                  ],
            );
          }
        })
        .catch(() => {});
    }
  }, []);

  // Publish form states
  const [caption, setCaption] = useState('');
  const [category, setCategory] = useState('entertainment');
  const [visibility, setVisibility] = useState<Visibility>('PUBLIC');
  const [location, setLocation] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [seoTitle, setSeoTitle] = useState('');
  const [seoDescription, setSeoDescription] = useState('');
  const [seoTagsInput, setSeoTagsInput] = useState('');
  const [seoAutoMode, setSeoAutoMode] = useState(true);
  const [toggles, setToggles] = useState<Record<ToggleKey, boolean>>({
    allowComments: true,
    allowDuet: true,
    allowStitch: true,
    allowDownload: true,
  });
  const [aiGenerated, setAiGenerated] = useState(false);
  const [brandedContent, setBrandedContent] = useState(false);
  const [ageRestricted, setAgeRestricted] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [isPublishing, setIsPublishing] = useState(false);

  const currentFilter = FILTER_PRESETS.find((f) => f.id === filterId)?.filter ?? 'none';

  useEffect(() => {
    if (!seoAutoMode) return;
    const generated = buildAutoSeo({
      caption,
      fileName,
      category,
      location,
      creatorUsername: me?.username,
    });
    setSeoTitle(generated.title);
    setSeoDescription(generated.description);
    setSeoTagsInput(generated.keywords.join(', '));
  }, [caption, fileName, category, location, me?.username, seoAutoMode]);

  const regenerateSeo = () => {
    const generated = buildAutoSeo({
      caption,
      fileName,
      category,
      location,
      creatorUsername: me?.username,
    });
    setSeoTitle(generated.title);
    setSeoDescription(generated.description);
    setSeoTagsInput(generated.keywords.join(', '));
    setSeoAutoMode(true);
    toast.success('SEO title, description & keywords regenerated!');
  };

  const captureFrameFromElement = useCallback(
    async (el: HTMLVideoElement | null, mode: 'auto' | 'frame' = 'frame'): Promise<File | null> => {
      if (!el || !el.videoWidth || !el.videoHeight) return null;
      const maxDim = 720;
      const ratio = el.videoWidth / el.videoHeight;
      const w = el.videoWidth >= el.videoHeight ? Math.min(maxDim, el.videoWidth) : Math.round(Math.min(maxDim, el.videoHeight) * ratio);
      const h = el.videoHeight > el.videoWidth ? Math.min(maxDim, el.videoHeight) : Math.round(w / ratio);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(2, w);
      canvas.height = Math.max(2, h);
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88));
      if (!blob) return null;
      const captured = new File([blob], `thumb-${Date.now()}.jpg`, { type: 'image/jpeg' });
      setThumbFile(captured);
      setThumbPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(blob);
      });
      setThumbSource(mode);
      return captured;
    },
    [],
  );

  const handlePickThumb = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0];
    if (!picked) return;
    if (picked.size > 8 * 1024 * 1024) {
      toast.error('Thumbnail image must be 8 MB or smaller.');
      return;
    }
    setThumbFile(picked);
    setThumbPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(picked);
    });
    setThumbSource('custom');
    toast.success('Custom cover thumbnail selected!');
  };

  const acceptFile = useCallback((picked: File | undefined | null) => {
    if (!picked) return;
    setFile(picked);
    setFileName(picked.name);
    const objectUrl = URL.createObjectURL(picked);
    setVideoUrl(objectUrl);
    setRealDurationMs(0);
    setThumbFile(null);
    setThumbPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setThumbSource('auto');

    // Measure exact duration & auto-extract cover frame once metadata loads
    try {
      const probe = document.createElement('video');
      probe.preload = 'metadata';
      probe.muted = true;
      probe.playsInline = true;
      probe.src = objectUrl;
      probe.onloadedmetadata = () => {
        if (Number.isFinite(probe.duration) && probe.duration > 0) {
          setRealDurationMs(Math.round(probe.duration * 1000));
          probe.currentTime = Math.min(1.0, Math.max(0.1, probe.duration * 0.2));
        }
      };
      probe.onseeked = () => {
        void captureFrameFromElement(probe, 'auto');
        probe.src = '';
      };
    } catch {
      // Fallback on <video onLoadedMetadata>
    }

    setProgress(100);
    setError(undefined);
    setPhase('editor');
  }, [captureFrameFromElement]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = speed;
    }
  }, [speed]);

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    const item = event.dataTransfer.files[0];
    acceptFile(item);
  };

  const handlePick = (event: ChangeEvent<HTMLInputElement>) => {
    const item = event.target.files?.[0];
    acceptFile(item);
  };

  const autocompleteMatches = () => {
    const hashtagMatch = caption.match(/#([\w]*)$/);
    if (hashtagMatch && hashtagMatch[1] !== undefined) {
      const q = hashtagMatch[1].toLowerCase();
      return allHashtags
        .filter((h) => h.name.toLowerCase().startsWith(q))
        .slice(0, 5)
        .map((h) => ({ kind: 'hashtag' as const, value: h.name }));
    }
    const mentionMatch = caption.match(/@([\w]*)$/);
    if (mentionMatch && mentionMatch[1] !== undefined) {
      const q = mentionMatch[1].toLowerCase();
      return allUsers
        .filter((u) => u.username.toLowerCase().startsWith(q))
        .slice(0, 5)
        .map((u) => ({ kind: 'mention' as const, value: u.username }));
    }
    return [];
  };

  const applyAutocomplete = (value: string, kind: 'hashtag' | 'mention') => {
    const next = caption.replace(/([@#])([\w]*)$/, kind === 'hashtag' ? `#${value} ` : `@${value} `);
    setCaption(next);
    captionRef.current?.focus();
  };

  const uploadDirectlyToBunnyTus = async (
    tusInfo: {
      endpoint: string;
      libraryId: string;
      videoId: string;
      expire: number;
      signature: string;
    },
    payload: File,
  ): Promise<void> => {
    const totalBytes = payload.size;
    const totalMb = (totalBytes / (1024 * 1024)).toFixed(2);
    const toB64 = (str: string) =>
      typeof window !== 'undefined'
        ? window.btoa(unescape(encodeURIComponent(str)))
        : Buffer.from(str).toString('base64');

    const metadata = `filename ${toB64(payload.name || 'video.mp4')},filetype ${toB64(payload.type || 'video/mp4')}`;

    const createRes = await fetch(tusInfo.endpoint, {
      method: 'POST',
      headers: {
        'Tus-Resumable': '1.0.0',
        'Upload-Length': String(totalBytes),
        'Upload-Metadata': metadata,
        AuthorizationSignature: tusInfo.signature,
        AuthorizationExpire: String(tusInfo.expire),
        VideoId: tusInfo.videoId,
        LibraryId: tusInfo.libraryId,
      },
    });
    if (!createRes.ok) {
      throw new Error(`Upload initialization failed (HTTP ${createRes.status})`);
    }
    const rawLocation = createRes.headers.get('Location') || createRes.headers.get('location');
    if (!rawLocation) {
      throw new Error('Upload endpoint did not return a session URL.');
    }
    const patchUrl = rawLocation.startsWith('http')
      ? rawLocation
      : new URL(rawLocation, tusInfo.endpoint).toString();

    const chunkSize = 4 * 1024 * 1024; // 4 MB chunks for smooth real-time progress & speed
    let offset = 0;
    const startedAt = performance.now();

    while (offset < totalBytes) {
      const end = Math.min(offset + chunkSize, totalBytes);
      const chunk = payload.slice(offset, end);

      offset = await new Promise<number>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.upload.onprogress = (ev) => {
          if (!ev.lengthComputable) return;
          const uploadedNow = offset + ev.loaded;
          const elapsedSec = Math.max((performance.now() - startedAt) / 1000, 0.25);
          const pct = Math.min(99, Math.round((uploadedNow / totalBytes) * 100));
          const loadedMb = (uploadedNow / (1024 * 1024)).toFixed(2);
          const speedMbps = (uploadedNow / (1024 * 1024) / elapsedSec).toFixed(2);
          setProgress(pct);
          setUploadStats({
            percent: pct,
            loadedMb,
            totalMb,
            speedMbps,
            stage: `Uploading video to Xhare Media Cloud...`,
          });
        };
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            const nextOffsetHdr = xhr.getResponseHeader('Upload-Offset');
            resolve(nextOffsetHdr ? parseInt(nextOffsetHdr, 10) : end);
          } else {
            reject(new Error(`Chunk upload failed (HTTP ${xhr.status})`));
          }
        };
        xhr.onerror = () => reject(new Error('Network error during video upload.'));
        xhr.open('PATCH', patchUrl, true);
        xhr.setRequestHeader('Tus-Resumable', '1.0.0');
        xhr.setRequestHeader('Upload-Offset', String(offset));
        xhr.setRequestHeader('Content-Type', 'application/offset+octet-stream');
        xhr.setRequestHeader('AuthorizationSignature', tusInfo.signature);
        xhr.setRequestHeader('AuthorizationExpire', String(tusInfo.expire));
        xhr.setRequestHeader('VideoId', tusInfo.videoId);
        xhr.setRequestHeader('LibraryId', tusInfo.libraryId);
        xhr.send(chunk);
      });
    }

    const totalSec = Math.max((performance.now() - startedAt) / 1000, 0.25);
    setProgress(100);
    setUploadStats({
      percent: 100,
      loadedMb: totalMb,
      totalMb,
      speedMbps: (totalBytes / (1024 * 1024) / totalSec).toFixed(2),
      stage: `Upload complete! Preparing HD video processing...`,
    });
  };

  const uploadWithProgress = (
    url: string,
    method: 'POST' | 'PUT',
    payload: File,
    headers: Record<string, string>,
    folderLabel: string,
  ): Promise<{ viewUrl?: string; key?: string }> =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const startedAt = performance.now();
      const totalMb = (payload.size / (1024 * 1024)).toFixed(2);

      xhr.upload.onprogress = (ev) => {
        if (!ev.lengthComputable) return;
        const elapsedSec = Math.max((performance.now() - startedAt) / 1000, 0.1);
        const pct = Math.min(99, Math.round((ev.loaded / ev.total) * 100));
        const loadedMb = (ev.loaded / (1024 * 1024)).toFixed(2);
        const speedMbps = ((ev.loaded / (1024 * 1024)) / elapsedSec).toFixed(2);
        setProgress(pct);
        setUploadStats({
          percent: pct,
          loadedMb,
          totalMb,
          speedMbps,
          stage: folderLabel || 'Uploading directly to Xhare Cloud...',
        });
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          setProgress(100);
          setUploadStats({
            percent: 100,
            loadedMb: totalMb,
            totalMb,
            speedMbps: 'Done',
            stage: 'Uploaded cleanly! Finalizing...',
          });
          try {
            const raw = JSON.parse(xhr.responseText);
            resolve(raw.data || raw);
          } catch {
            resolve({});
          }
        } else {
          reject(new Error(`Upload failed (HTTP ${xhr.status}): ${xhr.responseText.slice(0, 180)}`));
        }
      };

      xhr.onerror = () => reject(new Error('Network error during upload to Xhare Cloud.'));
      xhr.timeout = 0;
      xhr.open(method, url, true);
      if (method === 'POST') xhr.withCredentials = true;
      for (const [k, v] of Object.entries(headers)) {
        xhr.setRequestHeader(k, v);
      }
      xhr.send(payload);
    });

  const handlePickAudio = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0];
    if (!picked) return;
    if (picked.size > 50 * 1024 * 1024) {
      toast.error('Audio file must be 50 MB or smaller.');
      return;
    }
    const url = URL.createObjectURL(picked);
    setCustomAudioFile(picked);
    setCustomAudioUrl(url);
    const defaultTitle = picked.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
    setCustomAudioTitle(defaultTitle || 'Custom Track');
    setBgMusic('custom');
    setMuteOriginalAudio(true);
    toast.success(`Custom soundtrack loaded: ${picked.name}`);
  };

  const activeCatalogSound = catalogSounds.find((s) => s.id === bgMusic) ?? null;
  const activePreviewAudioUrl =
    bgMusic === 'custom' ? customAudioUrl : activeCatalogSound?.audioUrl ?? null;

  const toggleSoundPreview = (id: string, audioUrl: string | null) => {
    if (!audioUrl) {
      toast.info('Audio preview will play with the video after publish.');
      return;
    }
    if (previewPlayingId === id) {
      bgAudioRef.current?.pause();
      setPreviewPlayingId(null);
      return;
    }
    setPreviewPlayingId(id);
    if (bgAudioRef.current) {
      bgAudioRef.current.src = audioUrl;
      bgAudioRef.current.currentTime = 0;
      void bgAudioRef.current.play().catch(() => {});
    }
  };

  const publish = async (asDraft: boolean) => {
    if (!file) {
      setError('Please select a video file first.');
      setPhase('select');
      return;
    }
    const token = accessToken || (await ensureAccessToken());
    if (!me || (!token && !isLoggedIn)) {
      setError('Please sign in first to upload and publish your video on Xhare.');
      toast.error('Please sign in before uploading');
      return;
    }

    if (!asDraft && visibility === 'SCHEDULED') {
      if (!scheduledAt) {
        setError('Please pick a future date and time in the Schedule picker.');
        return;
      }
      const schedDate = new Date(scheduledAt);
      if (Number.isNaN(schedDate.getTime()) || schedDate.getTime() <= Date.now() + 60_000) {
        setError('Scheduled publish time must be at least 1 minute in the future.');
        return;
      }
    }

    const hashtags = Array.from(caption.matchAll(/#([\w]+)/g), (match) => match[1] ?? '').filter(Boolean);
    const mentions = Array.from(caption.matchAll(/@([\w]+)/g), (match) => match[1] ?? '').filter(Boolean);

    const parsed = publishVideoSchema.safeParse({
      caption: caption.trim() || (asDraft ? 'Untitled Draft' : ''),
      visibility: asDraft ? 'PRIVATE' : visibility,
      allowComments: toggles.allowComments,
      allowDuet: toggles.allowDuet,
      allowStitch: toggles.allowStitch,
      allowDownload: toggles.allowDownload,
      aiGenerated,
      brandedContent,
      ageRestricted,
      hashtags,
      mentions,
      location: location.trim() || undefined,
      scheduledAt: !asDraft && visibility === 'SCHEDULED' && scheduledAt ? new Date(scheduledAt).toISOString() : undefined,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please review the form.');
      return;
    }

    setError(undefined);
    setIsPublishing(true);
    setProgress(2);
    setUploadStats({
      percent: 2,
      loadedMb: '0.00',
      totalMb: (file.size / (1024 * 1024)).toFixed(2),
      speedMbps: '0.00',
      stage: 'Preparing Xhare Cloud upload...',
    });

    try {
      const apiBase = getApiBase();
      const authHeaders: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      };

      // Optional: upload custom audio track first cleanly to Xhare Sound Storage
      let finalSoundId: string | undefined =
        bgMusic !== 'none' && bgMusic !== 'custom' ? bgMusic : undefined;

      if (bgMusic === 'custom' && customAudioFile) {
        setUploadStats({
          percent: 4,
          loadedMb: '0.00',
          totalMb: (customAudioFile.size / (1024 * 1024)).toFixed(2),
          speedMbps: '0.00',
          stage: `Uploading soundtrack "${customAudioTitle || customAudioFile.name}"...`,
        });
        const sndSessionRes = await fetch(`${apiBase}/sounds/upload-session`, {
          method: 'POST',
          credentials: 'include',
          headers: authHeaders,
          body: JSON.stringify({
            title: customAudioTitle.trim() || customAudioFile.name.replace(/\.[^.]+$/, ''),
            filename: customAudioFile.name || 'sound.mp3',
            contentType: customAudioFile.type || 'audio/mpeg',
          }),
        });
        if (!sndSessionRes.ok) {
          const errText = await sndSessionRes.text();
          throw new Error(`Sound upload init failed (HTTP ${sndSessionRes.status}): ${errText.slice(0, 140)}`);
        }
        const sndJson = await sndSessionRes.json();
        const sndSession = sndJson?.data ?? sndJson;
        finalSoundId = sndSession.soundId;

        await uploadWithProgress(
          `${apiBase}/sounds/${encodeURIComponent(finalSoundId!)}/upload-binary`,
          'POST',
          customAudioFile,
          {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            'Content-Type': customAudioFile.type || 'audio/mpeg',
            'X-Filename': customAudioFile.name || 'sound.mp3',
          },
          `Uploading soundtrack "${customAudioTitle || customAudioFile.name}"...`,
        );
      }

      const sessionRes = await fetch(`${apiBase}/videos/upload-session`, {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders,
        body: JSON.stringify({
          filename: file.name || 'video.mp4',
          contentType: file.type || 'video/mp4',
        }),
      });

      if (!sessionRes.ok) {
        const errBody = await sessionRes.text();
        throw new Error(`Could not initialize upload session (HTTP ${sessionRes.status}): ${errBody.slice(0, 160)}`);
      }

      const rawJson = await sessionRes.json();
      const sessionData = rawJson.data || rawJson;
      const finalVideoId: string = sessionData.videoId;
      let mediaKey: string = sessionData.key;

      let directUploadOk = false;
      if (sessionData?.tus?.endpoint && sessionData?.tus?.signature) {
        try {
          await uploadDirectlyToBunnyTus(sessionData.tus, file);
          directUploadOk = true;
        } catch {
          directUploadOk = false;
        }
      }

      // Direct Browser -> Cloudflare R2 Presigned PUT (0 bytes touch VPS RAM or disk!)
      if (!directUploadOk && sessionData?.upload?.uploadUrl && String(sessionData.upload.uploadUrl).includes('r2.cloudflarestorage.com')) {
        try {
          await uploadWithProgress(
            sessionData.upload.uploadUrl,
            'PUT',
            file,
            { 'Content-Type': file.type || 'video/mp4' },
            'Uploading video directly to Cloudflare R2...',
          );
          const confirmRes = await fetch(
            `${apiBase}/videos/${encodeURIComponent(finalVideoId)}/confirm-upload`,
            {
              method: 'POST',
              credentials: 'include',
              headers: authHeaders,
              body: JSON.stringify({ key: mediaKey, sizeBytes: file.size }),
            },
          );
          if (confirmRes.ok) {
            directUploadOk = true;
          }
        } catch {
          directUploadOk = false;
        }
      }

      if (!directUploadOk) {
        if (file.size <= 512 * 1024 * 1024) {
          const uploaded = await uploadWithProgress(
            `${apiBase}/videos/${encodeURIComponent(finalVideoId)}/upload-binary`,
            'POST',
            file,
            {
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
              'Content-Type': file.type || 'video/mp4',
              'X-Filename': file.name || 'video.mp4',
            },
            `Uploading video to Xhare Media Cloud...`,
          );
          if (uploaded.key) mediaKey = uploaded.key;
        } else if (sessionData?.upload?.uploadUrl) {
          await uploadWithProgress(
            sessionData.upload.uploadUrl,
            'PUT',
            file,
            { 'Content-Type': file.type || 'video/mp4' },
            'Uploading video to Xhare Media Cloud...',
          );
        }
      }

      // Upload custom or video-captured cover thumbnail to Xhare Cloud
      let activeThumbFile = thumbFile;
      if (!activeThumbFile) {
        activeThumbFile = await captureFrameFromElement(thumbVideoRef.current || videoRef.current, 'auto');
      }
      let uploadedThumbKey: string | undefined;
      if (activeThumbFile) {
        try {
          setUploadStats({
            percent: 96,
            loadedMb: (file.size / (1024 * 1024)).toFixed(2),
            totalMb: (file.size / (1024 * 1024)).toFixed(2),
            speedMbps: 'Done',
            stage: 'Uploading cover thumbnail...',
          });
          const thumbRes = await fetch(
            `${apiBase}/videos/${encodeURIComponent(finalVideoId)}/thumbnail-binary`,
            {
              method: 'POST',
              credentials: 'include',
              headers: {
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
                'Content-Type': activeThumbFile.type || 'image/jpeg',
                'X-Filename': activeThumbFile.name || 'thumbnail.jpg',
              },
              body: activeThumbFile,
            },
          );
          if (thumbRes.ok) {
            const thumbJson = await thumbRes.json().catch(() => ({}));
            const thumbData = thumbJson?.data ?? thumbJson;
            const resolvedThumbKey = thumbData?.thumbKey || thumbData?.key;
            if (resolvedThumbKey) uploadedThumbKey = resolvedThumbKey;
          }
        } catch {
          // Non-blocking thumbnail fallback
        }
      }

      const measuredDurationMs =
        realDurationMs > 0
          ? realDurationMs
          : videoRef.current?.duration && Number.isFinite(videoRef.current.duration)
            ? Math.round(videoRef.current.duration * 1000)
            : thumbVideoRef.current?.duration && Number.isFinite(thumbVideoRef.current.duration)
              ? Math.round(thumbVideoRef.current.duration * 1000)
              : 0;

      const parsedSeoKeywords = seoTagsInput
        .split(/[,#\n]+/)
        .map((t) => t.trim().toLowerCase().replace(/\s+/g, ''))
        .filter((t) => t.length >= 2)
        .slice(0, 15);

      const publishRes = await fetch(`${apiBase}/videos/${encodeURIComponent(finalVideoId)}/publish`, {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders,
        body: JSON.stringify({
          caption: caption.trim() || 'Untitled Video',
          visibility: asDraft ? 'PRIVATE' : visibility,
          allowComments: toggles.allowComments,
          allowDuet: toggles.allowDuet,
          allowStitch: toggles.allowStitch,
          allowDownload: toggles.allowDownload,
          aiGenerated,
          brandedContent,
          ageRestricted,
          hashtags,
          mentions,
          location: location.trim() || undefined,
          category: CATEGORY_OPTIONS.find((c) => c.value === category)?.label || category || undefined,
          soundId: finalSoundId,
          durationMs: measuredDurationMs > 0 ? measuredDurationMs : undefined,
          thumbKey: uploadedThumbKey,
          seoTitle: seoTitle.trim() || undefined,
          seoDescription: seoDescription.trim() || undefined,
          seoKeywords: parsedSeoKeywords.length > 0 ? parsedSeoKeywords : undefined,
          scheduledAt:
            !asDraft && visibility === 'SCHEDULED' && scheduledAt
              ? new Date(scheduledAt).toISOString()
              : undefined,
        }),
      });

      if (!publishRes.ok) {
        const errText = await publishRes.text();
        throw new Error(`Publish step failed (HTTP ${publishRes.status}): ${errText.slice(0, 160)}`);
      }

      const publishedRaw = await publishRes.json().catch(() => ({}));
      const publishedVideo = publishedRaw?.data ?? publishedRaw;

      // Check media processing status briefly so short clips publish immediately
      const bunnyGuid: string | null = sessionData.bunnyGuid || publishedVideo?.hlsKey?.match(/\/([0-9a-f-]{36})\//i)?.[1] || null;
      let encReady = false;
      let encHlsUrl: string | null = bunnyGuid
        ? `https://vz-06af7a96-1ff.b-cdn.net/${bunnyGuid}/playlist.m3u8`
        : null;
      let encThumbUrl: string | null = bunnyGuid
        ? `https://vz-06af7a96-1ff.b-cdn.net/${bunnyGuid}/thumbnail.jpg`
        : null;
      let encResolutions: string[] = [];

      if (bunnyGuid) {
        for (let attempt = 0; attempt < 6; attempt += 1) {
          setUploadStats({
            percent: 98,
            loadedMb: (file.size / (1024 * 1024)).toFixed(2),
            totalMb: (file.size / (1024 * 1024)).toFixed(2),
            speedMbps: 'Optimizing',
            stage:
              attempt === 0
                ? 'Starting adaptive HD video processing...'
                : `Optimizing adaptive HD quality (${attempt * 2}s)...`,
          });
          try {
            const encRes = await fetch(`${apiBase}/videos/${encodeURIComponent(finalVideoId)}/encoding-status`);
            if (encRes.ok) {
              const encJson = await encRes.json();
              const encData = encJson?.data ?? encJson;
              if (encData?.hlsUrl) encHlsUrl = encData.hlsUrl;
              if (encData?.thumbUrl) encThumbUrl = encData.thumbUrl;
              if (Array.isArray(encData?.availableResolutions) && encData.availableResolutions.length > 0) {
                encResolutions = encData.availableResolutions;
              }
              if (encData?.isReady) {
                encReady = true;
                break;
              }
            }
          } catch {}
          await new Promise((r) => setTimeout(r, 1500));
        }
      }

      const remoteStreamUrl =
        encReady && encHlsUrl
          ? encHlsUrl
          : `${apiBase}/media/view?key=${encodeURIComponent(mediaKey)}`;
      const remoteThumbUrl = uploadedThumbKey
        ? `${apiBase}/media/view?key=${encodeURIComponent(uploadedThumbKey)}`
        : encThumbUrl || '/images/og-image.jpg';
      const activeResList = encResolutions.length > 0 ? encResolutions : ['1080p', '720p', '480p', '360p', '240p'];
      const finalDurationMs = measuredDurationMs || publishedVideo?.durationMs || 0;
      const newVideo: VideoView = {
        id: finalVideoId,
        authorId: me.id,
        kind: finalDurationMs >= 60_000 ? ('LONG' as any) : ('SHORT' as any),
        title: (seoTitle || caption).slice(0, 70) || file.name,
        caption: caption.trim(),
        description: seoDescription.trim() || caption.trim(),
        durationMs: finalDurationMs,
        thumbUrl: remoteThumbUrl,
        videoUrl: remoteStreamUrl,
        bunnyGuid,
        previewUrl: bunnyGuid ? `https://vz-06af7a96-1ff.b-cdn.net/${bunnyGuid}/preview.webp` : null,
        availableResolutions: bunnyGuid ? activeResList : [],
        qualities:
          encReady && bunnyGuid && encHlsUrl
            ? [
                { label: 'Auto', src: encHlsUrl },
                ...activeResList.map((r) => ({
                  label: r,
                  src: `https://vz-06af7a96-1ff.b-cdn.net/${bunnyGuid}/${r}/video.m3u8`,
                })),
              ]
            : undefined,
        viewCount: 0,
        likeCount: 0,
        commentCount: 0,
        shareCount: 0,
        saveCount: 0,
        hashtags: Array.from(new Set([...hashtags, ...parsedSeoKeywords])).slice(0, 10) || ['xhare'],
        soundId: publishedVideo?.soundId ?? finalSoundId ?? null,
        allowDownload: toggles.allowDownload,
        seoTitle: seoTitle.trim() || undefined,
        seoDescription: seoDescription.trim() || undefined,
        seoKeywords: parsedSeoKeywords,
        publishedAt: new Date().toISOString(),
        isPinned: false,
      };

      if (!asDraft && visibility !== 'SCHEDULED' && encReady) {
        addUploadedVideo(newVideo);
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['feed'] }),
        queryClient.invalidateQueries({ queryKey: ['videos'] }),
        queryClient.invalidateQueries({ queryKey: ['studio'] }),
      ]);

      toast.success(
        asDraft
          ? 'Draft saved privately in Creator Studio!'
          : visibility === 'SCHEDULED'
            ? `Video scheduled for ${new Date(scheduledAt).toLocaleString()}! HD processing continues in the background.`
            : encReady
              ? 'Video uploaded & published live on Xhare!'
              : 'Upload complete! Optimizing HD streams — your video will go live automatically once processing finishes.',
      );
      router.push('/studio');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed.';
      setError(msg);
      setUploadStats(null);
      toast.error(msg);
    } finally {
      setIsPublishing(false);
    }
  };

  return (
    <PageShell className="max-w-[1020px] pb-16">
      <audio
        ref={bgAudioRef}
        loop
        onEnded={() => setPreviewPlayingId(null)}
        className="hidden"
      />
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 md:pr-56">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold text-fg">Upload Video</h1>
            <Link
              href="/help/upload-video"
              className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2.5 py-0.5 text-xs font-semibold text-accent hover:border-accent"
            >
              <Icon name="help" size="sm" />
              Guide
            </Link>
          </div>
          <p className="text-sm text-muted">
            Create, add creator sounds or your own music, and publish or schedule on Xhare.
          </p>
        </div>
        {phase !== 'select' && (
          <div className="flex items-center gap-2">
            <span
              className={cn(
                'rounded-full px-3 py-1 text-xs font-semibold',
                phase === 'editor' ? 'bg-primary/20 text-primary' : 'bg-surface-2 text-muted',
              )}
            >
              1. Edit
            </span>
            <span
              className={cn(
                'rounded-full px-3 py-1 text-xs font-semibold',
                phase === 'publish' ? 'bg-primary/20 text-primary' : 'bg-surface-2 text-muted',
              )}
            >
              2. Details & Publish
            </span>
          </div>
        )}
      </div>

      {/* PHASE 1: FILE SELECTION */}
      {phase === 'select' && (
        <>
          {bgMusic !== 'none' && activeCatalogSound && (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/40 bg-primary/10 px-4 py-3 text-sm">
              <div className="flex items-center gap-2.5 min-w-0">
                <Icon name="music" size="md" className="text-primary shrink-0" />
                <div className="min-w-0">
                  <p className="font-semibold text-fg truncate">
                    Soundtrack attached: {activeCatalogSound.title}
                  </p>
                  <p className="text-xs text-muted truncate">
                    By {activeCatalogSound.artist} · Choose your video below to edit &amp; sync
                  </p>
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setBgMusic('none');
                  setMuteOriginalAudio(false);
                }}
              >
                Clear
              </Button>
            </div>
          )}
        <div
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={cn(
            'mt-6 flex flex-col items-center justify-center rounded-3xl border-2 border-dashed p-12 text-center transition-all',
            dragging ? 'border-primary bg-primary/5 scale-[1.01]' : 'border-line/80 bg-surface-1 hover:border-line',
          )}
        >
          <span className="flex h-20 w-20 items-center justify-center rounded-2xl bg-surface-2 text-muted shadow-inner">
            <Icon name="upload" size="xl" className="text-primary" />
          </span>
          <p className="mt-4 text-lg font-bold text-fg">Drag and drop your video here</p>
          <p className="mt-1 text-sm text-muted">MP4, MOV, or WebM · Up to 4 GB · 720p or higher recommended</p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".mp4,.mov,.webm,video/mp4,video/quicktime,video/webm"
            className="sr-only"
            onChange={handlePick}
            aria-label="Select video file"
          />
          <Button className="mt-6 rounded-2xl px-6 py-2.5" size="md" onClick={() => fileInputRef.current?.click()}>
            Select video file
          </Button>

          {fileName && (
            <div className="mt-8 w-full max-w-sm rounded-2xl border border-line bg-surface-2 p-4 text-left">
              <div className="flex items-center justify-between gap-2 mb-2">
                <p className="truncate text-sm font-semibold text-fg">{fileName}</p>
                <span className="text-xs font-bold text-primary">{Math.min(progress, 100)}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-surface-3">
                <div
                  className="h-full rounded-full bg-primary transition-all duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <p className="mt-2 text-xs text-muted">Processing video frames for editor...</p>
            </div>
          )}
        </div>
        </>
      )}

      {/* PHASE 2: VIDEO EDITOR */}
      {phase === 'editor' && (
        <div className="mt-6 rounded-3xl border border-line/80 bg-surface-1 p-5 md:p-6 shadow-xl">
          <div className="flex flex-col lg:flex-row gap-6">
            {/* Live Video Preview Column */}
            <div className="w-full lg:w-7/12 flex flex-col">
              <div
                style={detectedAspect ? { aspectRatio: `${detectedAspect}`, maxHeight: detectedAspect < 1 ? '65vh' : '52vh' } : undefined}
                className={cn(
                  'relative w-full overflow-hidden rounded-2xl bg-black border border-white/5 flex items-center justify-center shadow-lg mx-auto',
                  !detectedAspect && 'aspect-video',
                  detectedAspect && detectedAspect < 1 && 'max-w-xs sm:max-w-sm'
                )}
              >
                {videoUrl ? (
                  <video
                    ref={videoRef}
                    src={videoUrl}
                    controls
                    playsInline
                    loop
                    controlsList="nodownload noplaybackrate"
                    disablePictureInPicture
                    onContextMenu={(e) => e.preventDefault()}
                    muted={bgMusic !== 'none' && muteOriginalAudio}
                    onLoadedMetadata={(e) => {
                      const d = e.currentTarget.duration;
                      if (Number.isFinite(d) && d > 0) {
                        setRealDurationMs(Math.round(d * 1000));
                      }
                      const w = e.currentTarget.videoWidth;
                      const h = e.currentTarget.videoHeight;
                      if (w > 0 && h > 0) {
                        setDetectedAspect(w / h);
                      }
                    }}
                    onPlay={() => {
                      if (bgMusic !== 'none' && activePreviewAudioUrl && bgAudioRef.current) {
                        if (bgAudioRef.current.src !== activePreviewAudioUrl) {
                          bgAudioRef.current.src = activePreviewAudioUrl;
                        }
                        bgAudioRef.current.currentTime = videoRef.current?.currentTime ?? 0;
                        void bgAudioRef.current.play().catch(() => {});
                        setPreviewPlayingId(bgMusic);
                      }
                    }}
                    onPause={() => {
                      bgAudioRef.current?.pause();
                      setPreviewPlayingId(null);
                    }}
                    className="h-full w-full object-contain"
                    style={{ filter: currentFilter }}
                  />
                ) : (
                  <div className="text-center p-6">
                    <Icon name="play" size="xl" className="mx-auto text-primary" />
                    <p className="mt-3 text-sm font-medium text-fg">{fileName ?? 'Your Video'}</p>
                  </div>
                )}

                {/* Live Text Overlay */}
                {overlayText && (
                  <div
                    className="pointer-events-none absolute inset-x-4 top-1/3 text-center text-lg sm:text-2xl font-black drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]"
                    style={{ color: overlayColor }}
                  >
                    {overlayText}
                  </div>
                )}

                {/* Live Flaticon UIcon Sticker Overlay */}
                {selectedSticker && (
                  <div
                    className={cn(
                      'pointer-events-none absolute z-20 flex items-center justify-center transition-all duration-200',
                      stickerPosition === 'br' && 'bottom-10 right-6',
                      stickerPosition === 'tr' && 'top-6 right-6',
                      stickerPosition === 'bl' && 'bottom-10 left-6',
                      stickerPosition === 'center' && 'top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2',
                    )}
                  >
                    <div
                      className="flex items-center justify-center rounded-2xl p-2.5 backdrop-blur-md border border-white/25 shadow-[0_8px_32px_rgba(0,0,0,0.65)]"
                      style={{
                        backgroundColor: 'rgba(0, 0, 0, 0.45)',
                        color: stickerColor,
                      }}
                    >
                      <Icon
                        name={selectedSticker.icon}
                        size={stickerSize === 'xl' ? 56 : stickerSize === 'lg' ? 40 : stickerSize === 'md' ? 28 : 20}
                        className="filter drop-shadow-[0_4px_10px_rgba(0,0,0,0.9)]"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted px-1">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="truncate max-w-[180px] sm:max-w-[240px] font-medium text-fg">{fileName}</span>
                  {realDurationMs > 0 && (
                    <span className="shrink-0 rounded-md bg-surface-2 px-2 py-0.5 font-mono text-[11px] font-semibold text-accent">
                      {formatMsClock(realDurationMs)}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={async () => {
                      const captured = await captureFrameFromElement(videoRef.current, 'frame');
                      if (captured) {
                        toast.success('Captured current video frame as thumbnail!');
                      } else {
                        toast.error('Play or wait for video frame to load before capturing.');
                      }
                    }}
                    className="inline-flex items-center gap-1 text-accent hover:underline font-semibold"
                  >
                    <Icon name="camera" size="sm" />
                    Capture frame
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="text-primary hover:underline font-semibold"
                  >
                    Change file
                  </button>
                </div>
              </div>
            </div>

            {/* Editing Tools Column */}
            <div className="w-full lg:w-5/12 flex flex-col justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-muted mb-2">Edit tools</p>

                {/* Curved Tool Selector Pills */}
                <div className="flex flex-wrap gap-1.5 rounded-2xl bg-surface-2 p-1.5 border border-line">
                  {EDITOR_TABS.map((tab) => {
                    const active = tab.id === editorTab;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setEditorTab(tab.id)}
                        className={cn(
                          'flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-all',
                          active
                            ? 'bg-primary text-white shadow-sm'
                            : 'text-muted hover:text-fg hover:bg-surface-3',
                        )}
                      >
                        <Icon name={tab.icon} size="sm" />
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                {/* Tool Detail Panels */}
                <div className="mt-4 rounded-2xl border border-line bg-surface-2 p-4 text-sm">
                  {editorTab === 'trim' && (
                    <div className="space-y-4">
                      <div>
                        <div className="flex justify-between text-xs font-semibold text-fg mb-1">
                          <span>Trim start</span>
                          <span className="text-primary">{trimStart}%</span>
                        </div>
                        <input
                          type="range"
                          min="0"
                          max="50"
                          value={trimStart}
                          onChange={(e) => setTrimStart(Number(e.target.value))}
                          className="w-full accent-primary"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-xs font-semibold text-fg mb-1">
                          <span>Trim end</span>
                          <span className="text-primary">{trimEnd}%</span>
                        </div>
                        <input
                          type="range"
                          min="50"
                          max="100"
                          value={trimEnd}
                          onChange={(e) => setTrimEnd(Number(e.target.value))}
                          className="w-full accent-primary"
                        />
                      </div>
                      <p className="text-xs text-muted">
                        Adjust clip duration to capture the best moments.
                      </p>
                    </div>
                  )}

                  {editorTab === 'split' && (
                    <div className="space-y-3">
                      <p className="text-xs text-muted">Divide your video into distinct chapters or highlight clips.</p>
                      <Button
                        size="sm"
                        variant="secondary"
                        leftIcon="grid"
                        onClick={() => toast.success('Split marker placed at current timecode')}
                      >
                        Add split marker
                      </Button>
                    </div>
                  )}

                  {editorTab === 'speed' && (
                    <div className="space-y-3">
                      <p className="text-xs text-muted">Playback velocity multiplier:</p>
                      <div className="flex flex-wrap gap-2">
                        {SPEED_OPTIONS.map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => {
                              setSpeed(s);
                              toast.info(`Playback speed set to ${s}x`);
                            }}
                            className={cn(
                              'rounded-xl px-3 py-1.5 text-xs font-bold transition-all border',
                              speed === s
                                ? 'bg-primary text-white border-primary shadow'
                                : 'bg-surface-1 border-line text-muted hover:text-fg hover:bg-surface-3',
                            )}
                          >
                            {s}x
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {editorTab === 'filters' && (
                    <div className="space-y-3">
                      <p className="text-xs text-muted">Color grading presets:</p>
                      <div className="grid grid-cols-2 gap-2">
                        {FILTER_PRESETS.map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setFilterId(f.id)}
                            className={cn(
                              'rounded-xl p-2.5 text-left text-xs font-semibold transition-all border',
                              filterId === f.id
                                ? 'bg-primary/15 border-primary text-primary font-bold'
                                : 'bg-surface-1 border-line text-muted hover:text-fg hover:bg-surface-3',
                            )}
                          >
                            {f.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {editorTab === 'music' && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-fg">Sound &amp; Music Studio</p>
                        {bgMusic !== 'none' && (
                          <button
                            type="button"
                            onClick={() => setMuteOriginalAudio((m) => !m)}
                            className={cn(
                              'rounded-full px-2.5 py-0.5 text-[11px] font-semibold border transition-colors',
                              muteOriginalAudio
                                ? 'bg-primary/15 border-primary text-primary'
                                : 'bg-surface-1 border-line text-muted hover:text-fg',
                            )}
                          >
                            {muteOriginalAudio ? 'Video audio muted' : 'Mix with video audio'}
                          </button>
                        )}
                      </div>

                      {/* 1. Original Video Audio */}
                      <button
                        type="button"
                        onClick={() => {
                          setBgMusic('none');
                          setMuteOriginalAudio(false);
                          bgAudioRef.current?.pause();
                          setPreviewPlayingId(null);
                        }}
                        className={cn(
                          'w-full rounded-xl p-2.5 text-left text-xs font-medium transition-all border flex items-center justify-between',
                          bgMusic === 'none'
                            ? 'bg-primary/15 border-primary text-primary font-bold'
                            : 'bg-surface-1 border-line text-fg hover:bg-surface-3',
                        )}
                      >
                        <span className="flex items-center gap-2">
                          <Icon name="volume" size="sm" />
                          <span>Original video audio (creates shareable Xhare sound)</span>
                        </span>
                        {bgMusic === 'none' && <Icon name="check" size="sm" />}
                      </button>

                      {/* 2. Upload Your Own Audio File */}
                      <div
                        className={cn(
                          'rounded-xl border p-3 transition-all space-y-2',
                          bgMusic === 'custom'
                            ? 'border-primary bg-primary/10'
                            : 'border-dashed border-line bg-surface-1',
                        )}
                      >
                        <input
                          ref={audioInputRef}
                          type="file"
                          accept=".mp3,.wav,.m4a,.ogg,.aac,audio/*"
                          className="sr-only"
                          onChange={handlePickAudio}
                          aria-label="Upload custom music file"
                        />
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-fg">
                              {customAudioFile ? customAudioFile.name : 'Upload your own music or voiceover'}
                            </p>
                            <p className="text-[11px] text-muted">MP3, WAV, M4A, OGG up to 50 MB · Saved securely on Xhare</p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {customAudioUrl && (
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                onClick={() => toggleSoundPreview('custom', customAudioUrl)}
                              >
                                {previewPlayingId === 'custom' ? 'Pause' : 'Preview'}
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="sm"
                              variant={customAudioFile ? 'secondary' : 'primary'}
                              onClick={() => audioInputRef.current?.click()}
                            >
                              {customAudioFile ? 'Replace' : 'Choose audio'}
                            </Button>
                          </div>
                        </div>
                        {customAudioFile && (
                          <input
                            type="text"
                            value={customAudioTitle}
                            onChange={(e) => setCustomAudioTitle(e.target.value)}
                            placeholder="Soundtrack title shown on video..."
                            className={cn(controlClass, 'h-8 text-xs')}
                          />
                        )}
                      </div>

                      {/* 3. Creator Sounds & Xhare Music Library */}
                      <div className="space-y-2">
                        <input
                          type="search"
                          value={soundQuery}
                          onChange={(e) => setSoundQuery(e.target.value)}
                          placeholder="Search creator sounds or Xhare music..."
                          className={cn(controlClass, 'h-8 text-xs')}
                        />
                        <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
                          {catalogSounds
                            .filter((snd) => {
                              const q = soundQuery.trim().toLowerCase();
                              if (!q) return true;
                              return (
                                snd.title.toLowerCase().includes(q) ||
                                snd.artist.toLowerCase().includes(q) ||
                                (snd.creatorUsername?.toLowerCase().includes(q) ?? false)
                              );
                            })
                            .map((snd) => (
                              <div
                                key={snd.id}
                                className={cn(
                                  'flex items-center justify-between gap-2 rounded-xl border p-2 text-xs transition-all',
                                  bgMusic === snd.id
                                    ? 'bg-primary/15 border-primary'
                                    : 'bg-surface-1 border-line hover:bg-surface-3',
                                )}
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    setBgMusic(snd.id);
                                    setMuteOriginalAudio(true);
                                    toast.info(`Attached sound: ${snd.title}`);
                                  }}
                                  className="min-w-0 flex-1 text-left"
                                >
                                  <div className="flex items-center gap-1.5">
                                    <span className="truncate font-semibold text-fg">{snd.title}</span>
                                    <Badge variant={snd.isOriginal ? 'creator' : 'default'}>
                                      {snd.isOriginal ? 'Creator' : 'Music'}
                                    </Badge>
                                  </div>
                                  <p className="truncate text-[11px] text-muted">
                                    {snd.artist}
                                    {snd.useCount > 0 ? ` · ${snd.useCount} videos` : ''}
                                  </p>
                                </button>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  {snd.audioUrl && (
                                    <button
                                      type="button"
                                      onClick={() => toggleSoundPreview(snd.id, snd.audioUrl)}
                                      aria-label={previewPlayingId === snd.id ? 'Pause sound' : 'Preview sound'}
                                      className="flex h-7 w-7 items-center justify-center rounded-full border border-line bg-surface-2 text-fg hover:border-primary hover:text-primary"
                                    >
                                      <Icon name={previewPlayingId === snd.id ? 'pause' : 'play'} size="sm" />
                                    </button>
                                  )}
                                  {bgMusic === snd.id && <Icon name="check" size="sm" className="text-primary" />}
                                </div>
                              </div>
                            ))}
                          {catalogSounds.length === 0 && (
                            <p className="rounded-xl border border-line bg-surface-1 p-3 text-center text-[11px] text-muted">
                              Upload your own audio or publish a video to start building Xhare&apos;s creator sound library!
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {editorTab === 'text' && (
                    <div className="space-y-3">
                      <p className="text-xs text-muted">Add on-screen text caption overlay:</p>
                      <input
                        type="text"
                        value={overlayText}
                        onChange={(e) => setOverlayText(e.target.value)}
                        placeholder="Type text overlay..."
                        className={controlClass}
                      />
                      <div className="flex items-center gap-2 pt-1">
                        <span className="text-xs text-muted">Text color:</span>
                        {['#ffffff', '#ff0055', '#00f2fe', '#ffd700', '#22c55e'].map((color) => (
                          <button
                            key={color}
                            type="button"
                            onClick={() => setOverlayColor(color)}
                            style={{ backgroundColor: color }}
                            className={cn(
                              'h-6 w-6 rounded-full border-2 transition-transform',
                              overlayColor === color ? 'scale-110 border-white' : 'border-transparent',
                            )}
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {editorTab === 'stickers' && (
                    <div className="space-y-3.5">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-xs font-bold text-fg">Studio Stickers</p>
                          <p className="text-[11px] text-muted">Tap to place vector creative & reaction stickers</p>
                        </div>
                        <div className="flex gap-1 bg-surface-1 p-1 rounded-xl border border-line">
                          {[
                            { id: 'all' as const, label: 'All' },
                            { id: 'creative' as const, label: 'Creative' },
                            { id: 'reactions' as const, label: 'Vibes' },
                          ].map((t) => (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => setStickerTab(t.id)}
                              className={cn(
                                'rounded-lg px-2 py-0.5 text-[11px] font-semibold transition-all',
                                stickerTab === t.id
                                  ? 'bg-primary text-white shadow-sm'
                                  : 'text-muted hover:text-fg hover:bg-surface-2',
                              )}
                            >
                              {t.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-4 gap-2 max-h-[175px] overflow-y-auto pr-0.5">
                        {STUDIO_STICKERS.filter((s) => stickerTab === 'all' || s.category === stickerTab).map((stk) => {
                          const isSelected = selectedSticker?.id === stk.id;
                          return (
                            <button
                              key={stk.id}
                              type="button"
                              onClick={() => {
                                if (isSelected) {
                                  setSelectedSticker(null);
                                } else {
                                  setSelectedSticker(stk);
                                  setStickerColor(stk.color);
                                }
                              }}
                              className={cn(
                                'group flex flex-col items-center justify-center gap-1.5 rounded-2xl p-2.5 border transition-all text-center',
                                isSelected
                                  ? 'border-primary bg-primary/15 shadow-[0_0_12px_rgba(255,0,85,0.25)] scale-[1.02]'
                                  : 'border-line bg-surface-1 hover:bg-surface-3 hover:border-line/90',
                              )}
                            >
                              <div
                                className="flex h-9 w-9 items-center justify-center rounded-xl transition-transform group-hover:scale-110"
                                style={{
                                  backgroundColor: isSelected ? 'rgba(255, 0, 85, 0.15)' : 'rgba(255, 255, 255, 0.04)',
                                  color: isSelected ? stickerColor : stk.color,
                                }}
                              >
                                <Icon name={stk.icon} size="md" />
                              </div>
                              <span className="text-[10px] font-semibold text-muted truncate w-full group-hover:text-fg">
                                {stk.name}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {selectedSticker && (
                        <div className="space-y-2.5 rounded-2xl border border-line bg-surface-1 p-3">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-fg flex items-center gap-1.5">
                              <span className="inline-block h-2 w-2 rounded-full bg-primary" />
                              Active: {selectedSticker.name}
                            </span>
                            <button
                              type="button"
                              onClick={() => setSelectedSticker(null)}
                              className="text-xs text-danger hover:underline font-semibold"
                            >
                              Remove sticker
                            </button>
                          </div>

                          {/* Size & Position controls */}
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1 border-t border-line/60">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[11px] text-muted">Size:</span>
                              <div className="flex gap-1">
                                {(['sm', 'md', 'lg', 'xl'] as const).map((sz) => (
                                  <button
                                    key={sz}
                                    type="button"
                                    onClick={() => setStickerSize(sz)}
                                    className={cn(
                                      'rounded-lg px-2 py-0.5 text-[10px] font-bold uppercase transition-all',
                                      stickerSize === sz
                                        ? 'bg-primary text-white shadow-sm'
                                        : 'bg-surface-2 text-muted hover:text-fg',
                                    )}
                                  >
                                    {sz}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <span className="text-[11px] text-muted">Position:</span>
                              <div className="flex gap-1">
                                {[
                                  { id: 'br' as const, label: '↘' },
                                  { id: 'bl' as const, label: '↙' },
                                  { id: 'tr' as const, label: '↗' },
                                  { id: 'center' as const, label: '•' },
                                ].map((pos) => (
                                  <button
                                    key={pos.id}
                                    type="button"
                                    title={`Position ${pos.id}`}
                                    onClick={() => setStickerPosition(pos.id)}
                                    className={cn(
                                      'h-5 w-5 rounded-lg text-xs font-bold transition-all flex items-center justify-center',
                                      stickerPosition === pos.id
                                        ? 'bg-primary text-white shadow-sm'
                                        : 'bg-surface-2 text-muted hover:text-fg',
                                    )}
                                  >
                                    {pos.label}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>

                          {/* Color Palette */}
                          <div className="flex items-center gap-2 pt-1 border-t border-line/60">
                            <span className="text-[11px] text-muted">Color:</span>
                            <div className="flex flex-wrap gap-1.5">
                              {['#ff0055', '#00f2fe', '#ffffff', '#fbbf24', '#ff8800', '#22c55e', '#a855f7'].map(
                                (c) => (
                                  <button
                                    key={c}
                                    type="button"
                                    onClick={() => setStickerColor(c)}
                                    style={{ backgroundColor: c }}
                                    className={cn(
                                      'h-4 w-4 rounded-full border-2 transition-transform',
                                      stickerColor === c ? 'scale-125 border-white shadow' : 'border-transparent',
                                    )}
                                  />
                                ),
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Bottom Step Actions */}
              <div className="mt-6 flex items-center justify-between border-t border-line/60 pt-4">
                <Button variant="secondary" onClick={() => setPhase('select')}>
                  Back
                </Button>
                <Button size="md" onClick={() => setPhase('publish')}>
                  Next: Details
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PHASE 3: DETAILS & PUBLISH */}
      {phase === 'publish' && (
        <div className="mt-6 space-y-6">
          <div className="rounded-3xl border border-line/80 bg-surface-1 p-5 md:p-6 shadow-sm">
            <div className="flex justify-between items-center mb-2">
              <label htmlFor="upload-caption" className="text-sm font-semibold text-fg">
                Caption
              </label>
              <span className="text-xs tabular-nums text-muted">
                {caption.length}/{MAX_CAPTION}
              </span>
            </div>
            <textarea
              id="upload-caption"
              ref={captionRef}
              value={caption}
              onChange={(event) => setCaption(event.target.value)}
              maxLength={MAX_CAPTION}
              rows={4}
              placeholder="Describe your video. Add #hashtags and @mentions to reach more viewers..."
              className={cn(controlClass, 'resize-none')}
            />
            {autocompleteMatches().length > 0 && (
              <div className="mt-2 rounded-2xl border border-line bg-surface-2 p-2 shadow-lg">
                {autocompleteMatches().map((item) => (
                  <button
                    key={`${item.kind}-${item.value}`}
                    type="button"
                    onClick={() => applyAutocomplete(item.value, item.kind)}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm text-fg hover:bg-surface-1 transition-colors"
                  >
                    <span className="font-bold text-primary">{item.kind === 'hashtag' ? '#' : '@'}</span>
                    {item.value}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* COVER THUMBNAIL (AUTO-FRAME SCRUBBER OR CUSTOM UPLOAD) */}
          <div className="rounded-3xl border border-line/80 bg-surface-1 p-4 sm:p-5 md:p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-base font-semibold text-fg flex items-center gap-2">
                  <Icon name="image" size="sm" className="text-primary" />
                  Cover Thumbnail
                  {realDurationMs > 0 && (
                    <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-[11px] font-mono text-accent">
                      Duration: {formatMsClock(realDurationMs)}
                    </span>
                  )}
                </h2>
                <p className="text-xs text-muted mt-0.5">
                  Pick a frame directly from your video or upload a custom cover image.
                </p>
              </div>
              <input
                ref={thumbInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={handlePickThumb}
                aria-label="Upload custom cover thumbnail"
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => thumbInputRef.current?.click()}
              >
                <Icon name="upload" size="sm" className="mr-1.5" />
                Upload custom image
              </Button>
            </div>

            <div className="flex flex-col gap-5">
              {/* Full-width, viewport-fitted video frame extractor player (great on both desktop & mobile) */}
              <div className="rounded-2xl border border-line/60 bg-surface-2 p-3.5 sm:p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-semibold text-fg">
                    Extract frame from uploaded video
                  </span>
                  {videoUrl && (
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      onClick={async () => {
                        const cap = await captureFrameFromElement(thumbVideoRef.current, 'frame');
                        if (cap) {
                          toast.success('Thumbnail updated from selected video frame!');
                        } else {
                          toast.error('Wait for the video preview frame to load.');
                        }
                      }}
                    >
                      <Icon name="camera" size="sm" className="mr-1.5" />
                      Use this frame
                    </Button>
                  )}
                </div>

                {videoUrl && (
                  <>
                    <div className="relative flex w-full items-center justify-center overflow-hidden rounded-xl border border-line/50 bg-black min-h-[240px] sm:min-h-[340px] max-h-[58vh] sm:max-h-[480px]">
                      <video
                        ref={thumbVideoRef}
                        src={videoUrl}
                        controls
                        muted
                        playsInline
                        controlsList="nodownload noplaybackrate"
                        disablePictureInPicture
                        onContextMenu={(e) => e.preventDefault()}
                        onLoadedMetadata={(e) => {
                          const d = e.currentTarget.duration;
                          if (Number.isFinite(d) && d > 0 && realDurationMs <= 0) {
                            setRealDurationMs(Math.round(d * 1000));
                          }
                        }}
                        className="max-h-[56vh] sm:max-h-[460px] w-full object-contain"
                        style={{ filter: currentFilter }}
                      />
                    </div>
                    <p className="text-[11px] text-muted">
                      Scrub or pause the video on any moment you want as your cover photo, then click{' '}
                      <strong className="text-fg">Use this frame</strong>.
                    </p>
                  </>
                )}
              </div>

              {/* Selected Cover Preview Row */}
              <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-line/60 bg-surface-2/60 p-3.5">
                <div className="relative h-28 w-44 sm:h-32 sm:w-52 shrink-0 overflow-hidden rounded-xl border border-line bg-black flex items-center justify-center">
                  {thumbPreviewUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={thumbPreviewUrl}
                      alt="Selected video thumbnail cover"
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <div className="p-3 text-center text-xs text-muted">
                      <Icon name="camera" size="md" className="mx-auto mb-1 text-primary/80" />
                      No frame selected
                    </div>
                  )}
                  <span className="absolute top-2 left-2 rounded-md bg-black/80 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
                    {thumbSource === 'custom'
                      ? 'Custom Image'
                      : thumbSource === 'frame'
                        ? 'Video Frame'
                        : 'Auto Frame'}
                  </span>
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-sm font-semibold text-fg">Active Cover Thumbnail</p>
                  <p className="text-xs text-muted">
                    Shown across feeds, profile grids, search results, and link previews. You can extract any frame above or upload a custom JPG/PNG/WebP image.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* AUTO-GENERATED SEO & META TAGS */}
          <div className="rounded-3xl border border-line/80 bg-surface-1 p-4 sm:p-5 md:p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-fg flex items-center gap-2">
                  <Icon name="sparkles" size="sm" className="text-primary" />
                  SEO & Meta Tags
                </h2>
                <p className="text-xs text-muted mt-0.5">
                  Automatically generated from your caption & category for search engines and link previews.
                </p>
              </div>
              <Button type="button" variant="secondary" size="sm" onClick={regenerateSeo}>
                <Icon name="wand" size="sm" className="mr-1.5" />
                Auto-generate
              </Button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="SEO Meta Title" htmlFor="upload-seo-title">
                <input
                  id="upload-seo-title"
                  type="text"
                  maxLength={120}
                  value={seoTitle}
                  onChange={(e) => {
                    setSeoAutoMode(false);
                    setSeoTitle(e.target.value);
                  }}
                  placeholder="Engaging video title for Google & social cards"
                  className={controlClass}
                />
              </FormField>

              <FormField label="Meta Keywords / Tags (comma-separated)" htmlFor="upload-seo-tags">
                <input
                  id="upload-seo-tags"
                  type="text"
                  maxLength={240}
                  value={seoTagsInput}
                  onChange={(e) => {
                    setSeoAutoMode(false);
                    setSeoTagsInput(e.target.value);
                  }}
                  placeholder="music, vlog, creator, xhare"
                  className={controlClass}
                />
              </FormField>
            </div>

            <FormField label="SEO Meta Description" htmlFor="upload-seo-desc">
              <textarea
                id="upload-seo-desc"
                rows={2}
                maxLength={320}
                value={seoDescription}
                onChange={(e) => {
                  setSeoAutoMode(false);
                  setSeoDescription(e.target.value);
                }}
                placeholder="Concise summary for search results and embedded link previews..."
                className={cn(controlClass, 'resize-none')}
              />
            </FormField>

            <div className="rounded-2xl border border-line/70 bg-surface-2 p-3.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted mb-1">
                Search & Social Card Preview
              </p>
              <p className="text-sm font-semibold text-accent truncate">
                {seoTitle || 'Untitled Video | Xhare'}
              </p>
              <p className="text-[11px] text-success font-mono truncate">
                https://xhare.cc/video/...
              </p>
              <p className="mt-1 text-xs text-fg/80 line-clamp-2">
                {seoDescription || caption || 'Watch short-form creator videos on Xhare.'}
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Category" htmlFor="upload-category">
              <Select
                id="upload-category"
                value={category}
                options={CATEGORY_OPTIONS}
                onChange={setCategory}
                aria-label="Video category"
              />
            </FormField>

            <FormField label="Visibility" htmlFor="upload-visibility">
              <Select
                id="upload-visibility"
                value={visibility}
                options={VISIBILITY_OPTIONS}
                onChange={(val) => setVisibility(val as Visibility)}
                aria-label="Video visibility"
              />
            </FormField>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Location" htmlFor="upload-location">
              <input
                id="upload-location"
                type="text"
                value={location}
                onChange={(event) => setLocation(event.target.value)}
                placeholder="Add a location (optional)"
                className={controlClass}
              />
            </FormField>

            {visibility === 'SCHEDULED' && (
              <FormField label="Schedule date & time" htmlFor="upload-schedule" required className="sm:col-span-2">
                <SchedulePicker
                  id="upload-schedule"
                  value={scheduledAt}
                  onChange={setScheduledAt}
                />
              </FormField>
            )}
          </div>

          {uploadStats && (
            <div className="rounded-2xl border border-primary/40 bg-surface-1 p-4 shadow-lg">
              <div className="flex items-center justify-between text-xs font-bold text-fg">
                <span className="flex items-center gap-2">
                  <Icon name="upload" size="sm" className="text-primary animate-pulse" />
                  {uploadStats.stage}
                </span>
                <span className="tabular-nums text-primary">{uploadStats.percent}%</span>
              </div>
              <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-surface-2">
                <div
                  className="h-full rounded-full bg-primary transition-all duration-150"
                  style={{ width: `${uploadStats.percent}%` }}
                />
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
                <span>
                  {uploadStats.loadedMb} MB / {uploadStats.totalMb} MB · Speed: {uploadStats.speedMbps} MB/s
                </span>
                <span>Xhare Cloud Encrypted Transfer</span>
              </div>
            </div>
          )}

          <div className="rounded-3xl border border-line/80 bg-surface-1 p-5 md:p-6 shadow-sm">
            <h2 className="text-base font-semibold text-fg">Engagement & Permissions</h2>
            <div className="mt-3 divide-y divide-line/60">
              {TOGGLE_FIELDS.map((field) => (
                <div key={field.key} className="flex items-center justify-between py-3">
                  <span className="text-sm text-fg font-medium">{field.label}</span>
                  <Toggle
                    checked={toggles[field.key]}
                    onChange={(checked) => setToggles((prev) => ({ ...prev, [field.key]: checked }))}
                    label={field.label}
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-3xl border border-line/80 bg-surface-1 p-5 md:p-6 shadow-sm">
            <h2 className="text-base font-semibold text-fg">Content Disclosures</h2>
            <div className="mt-3 divide-y divide-line/60">
              <div className="flex items-center justify-between py-3">
                <div>
                  <p className="text-sm font-medium text-fg">AI-generated content</p>
                  <p className="text-xs text-muted">Required when visuals or voices are synthetically generated.</p>
                </div>
                <Toggle checked={aiGenerated} onChange={setAiGenerated} label="AI-generated content" />
              </div>
              <div className="flex items-center justify-between py-3">
                <div>
                  <p className="text-sm font-medium text-fg">Branded content / sponsorship</p>
                  <p className="text-xs text-muted">Disclose paid partnerships or promotional sponsorships.</p>
                </div>
                <Toggle checked={brandedContent} onChange={setBrandedContent} label="Branded content" />
              </div>
              <div className="flex items-center justify-between py-3">
                <div>
                  <p className="text-sm font-medium text-fg">Age restriction (18+)</p>
                  <p className="text-xs text-muted">Restrict this video to adult viewers only.</p>
                </div>
                <Toggle checked={ageRestricted} onChange={setAgeRestricted} label="Age restriction" />
              </div>
            </div>
          </div>

          {error && (
            <div className="rounded-2xl border border-danger/40 bg-danger/10 p-4 text-sm text-danger font-medium">
              {error}
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 pt-2">
            <Button variant="secondary" className="w-full sm:w-auto" onClick={() => setPhase('editor')}>
              Back to editor
            </Button>
            <div className="flex flex-wrap items-center justify-end gap-3">
              <Button variant="secondary" className="flex-1 sm:flex-none" onClick={() => publish(true)}>
                Save draft
              </Button>
              <Button
                size="md"
                className="flex-1 sm:flex-none"
                disabled={isPublishing}
                onClick={() => publish(false)}
              >
                {isPublishing ? 'Publishing...' : 'Publish video'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </PageShell>
  );
}
