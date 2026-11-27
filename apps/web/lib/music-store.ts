'use client';

import { create } from 'zustand';
import { getApiBase } from './api-base';

export interface MusicTrack {
  id: string;
  uploaderId: string;
  uploaderUsername: string;
  uploaderDisplayName: string;
  uploaderAvatarUrl: string;
  uploaderVerified: boolean;
  title: string;
  artistName: string;
  albumName: string;
  genre: string;
  coverUrl: string;
  audioUrl: string;
  durationSec: number;
  lyrics: string;
  playCount: number;
  likeCount: number;
  shareCount: number;
  totalListenSec: number;
  liked: boolean;
  createdAt: string;
}

export interface MusicPlaylist {
  id: string;
  ownerId: string;
  ownerUsername: string;
  ownerDisplayName: string;
  title: string;
  description: string;
  coverUrl: string;
  isPublic: boolean;
  trackCount: number;
  createdAt: string;
}

interface MusicState {
  queue: MusicTrack[];
  currentIndex: number;
  currentTrack: MusicTrack | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  shuffle: boolean;
  repeatMode: 'off' | 'all' | 'one';
  queueOpen: boolean;
  lyricsOpen: boolean;
  playTrack: (track: MusicTrack, queue?: MusicTrack[]) => void;
  togglePlay: () => void;
  setPlaying: (playing: boolean) => void;
  nextTrack: () => void;
  prevTrack: () => void;
  setProgress: (currentTime: number, duration: number) => void;
  setVolume: (vol: number) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setQueueOpen: (open: boolean) => void;
  setLyricsOpen: (open: boolean) => void;
  patchTrack: (trackId: string, patch: Partial<MusicTrack>) => void;
  closePlayer: () => void;
}

export function resolveMusicUrl(raw: string): string {
  if (!raw) return '';
  if (raw.startsWith('http://') || raw.startsWith('https://') || raw.startsWith('data:')) {
    return raw;
  }
  const apiBase = getApiBase().replace(/\/api\/v1\/?$/, '');
  return raw.startsWith('/') ? `${apiBase}${raw}` : `${apiBase}/${raw}`;
}

export const useMusicStore = create<MusicState>((set, get) => ({
  queue: [],
  currentIndex: -1,
  currentTrack: null,
  isPlaying: false,
  currentTime: 0,
  duration: 0,
  volume: 0.9,
  shuffle: false,
  repeatMode: 'all',
  queueOpen: false,
  lyricsOpen: false,

  playTrack: (track, nextQueue) => {
    const q = nextQueue && nextQueue.length > 0 ? nextQueue : get().queue.length > 0 ? get().queue : [track];
    let idx = q.findIndex((t) => t.id === track.id);
    const finalQueue = idx >= 0 ? q : [track, ...q];
    if (idx < 0) idx = 0;
    set({
      queue: finalQueue,
      currentIndex: idx,
      currentTrack: track,
      isPlaying: true,
      currentTime: 0,
      duration: track.durationSec || 0,
    });
  },

  togglePlay: () => set((s) => ({ isPlaying: !s.isPlaying })),
  setPlaying: (isPlaying) => set({ isPlaying }),

  nextTrack: () => {
    const { queue, currentIndex, shuffle, repeatMode } = get();
    if (queue.length === 0) return;
    if (repeatMode === 'one') {
      set({ currentTime: 0, isPlaying: true });
      return;
    }
    let nextIdx = currentIndex + 1;
    if (shuffle && queue.length > 1) {
      do {
        nextIdx = Math.floor(Math.random() * queue.length);
      } while (nextIdx === currentIndex);
    } else if (nextIdx >= queue.length) {
      if (repeatMode === 'all') nextIdx = 0;
      else {
        set({ isPlaying: false });
        return;
      }
    }
    const next = queue[nextIdx]!;
    set({
      currentIndex: nextIdx,
      currentTrack: next,
      isPlaying: true,
      currentTime: 0,
      duration: next.durationSec || 0,
    });
  },

  prevTrack: () => {
    const { queue, currentIndex, currentTime } = get();
    if (queue.length === 0) return;
    if (currentTime > 4) {
      set({ currentTime: 0 });
      return;
    }
    const prevIdx = (currentIndex - 1 + queue.length) % queue.length;
    const prev = queue[prevIdx]!;
    set({
      currentIndex: prevIdx,
      currentTrack: prev,
      isPlaying: true,
      currentTime: 0,
      duration: prev.durationSec || 0,
    });
  },

  setProgress: (currentTime, duration) => set({ currentTime, duration }),
  setVolume: (volume) => set({ volume: Math.max(0, Math.min(1, volume)) }),
  toggleShuffle: () => set((s) => ({ shuffle: !s.shuffle })),
  cycleRepeat: () =>
    set((s) => ({
      repeatMode: s.repeatMode === 'off' ? 'all' : s.repeatMode === 'all' ? 'one' : 'off',
    })),
  setQueueOpen: (queueOpen) => set({ queueOpen }),
  setLyricsOpen: (lyricsOpen) => set({ lyricsOpen }),
  patchTrack: (trackId, patch) =>
    set((s) => ({
      queue: s.queue.map((t) => (t.id === trackId ? { ...t, ...patch } : t)),
      currentTrack: s.currentTrack?.id === trackId ? { ...s.currentTrack, ...patch } : s.currentTrack,
    })),
  closePlayer: () => set({ currentTrack: null, isPlaying: false, currentTime: 0 }),
}));
