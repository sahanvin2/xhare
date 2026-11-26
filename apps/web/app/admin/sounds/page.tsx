'use client';

import { useCallback, useEffect, useState } from 'react';
import { Badge, Button, EmptyState, Icon, Modal, Select, useToast } from '@xhare/ui';
import { adminFetch, useAdminToken } from '@/lib/admin-api';
import { getApiBase } from '@/lib/api-base';
import { formatCount, formatDuration } from '@/lib/utils';

interface AdminSoundRow {
  id: string;
  title: string;
  artist: string;
  creatorUsername: string | null;
  isOriginal: boolean;
  isSystem?: boolean;
  licenseType?: string;
  audioUrl?: string | null;
  coverUrl?: string | null;
  durationMs: number | null;
  useCount: number;
  isMuted: boolean;
  createdAt: string;
}

const GENRE_PRESETS = [
  'Cinema & Film Score',
  'Ambient & Lo-Fi',
  'Electronic & EDM',
  'Hip-Hop & Trap',
  'Traditional & Folk',
  'Acoustic & Guitar',
  'Vocal & Pop',
  'Sound Effects & Foley',
];

/**
 * Platform Music & System Sounds Governance.
 * Manage official platform music library, upload royalty-free system tracks,
 * moderate extracted audio, and test audio playback.
 */
export default function AdminSoundsPage() {
  const token = useAdminToken();
  const toast = useToast();
  const [items, setItems] = useState<AdminSoundRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'ALL' | 'SYSTEM' | 'ORIGINAL'>('ALL');
  const [search, setSearch] = useState('');

  // Upload System Sound Modal state
  const [uploadOpen, setUploadOpen] = useState(false);
  const [trackTitle, setTrackTitle] = useState('');
  const [trackArtist, setTrackArtist] = useState('XHARE Studio');
  const [trackGenre, setTrackGenre] = useState<string>(GENRE_PRESETS[0] ?? 'Cinema & Film Score');
  const [trackAudioUrl, setTrackAudioUrl] = useState('');
  const [trackCoverUrl, setTrackCoverUrl] = useState('');
  const [trackDurationSec, setTrackDurationSec] = useState(60);
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [savingTrack, setSavingTrack] = useState(false);

  // Audio Playback state
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [audioEl, setAudioEl] = useState<HTMLAudioElement | null>(null);

  const loadSounds = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await adminFetch<{ items: AdminSoundRow[] }>('/admin/sounds', token);
      setItems(Array.isArray(res?.items) ? res.items : []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load sounds');
    } finally {
      setLoading(false);
    }
  }, [token, toast]);

  useEffect(() => {
    void loadSounds();
  }, [loadSounds]);

  const handlePlayToggle = (sound: AdminSoundRow) => {
    if (!sound.audioUrl) {
      toast.info('No audio stream attached to this track.');
      return;
    }
    if (playingId === sound.id) {
      audioEl?.pause();
      setPlayingId(null);
      return;
    }
    if (audioEl) {
      audioEl.pause();
    }
    const nextAudio = new Audio(sound.audioUrl);
    nextAudio.onended = () => setPlayingId(null);
    nextAudio.onerror = () => {
      toast.error('Unable to play audio stream.');
      setPlayingId(null);
    };
    nextAudio.play().catch(() => {});
    setAudioEl(nextAudio);
    setPlayingId(sound.id);
  };

  const handleUploadAudioFile = async (file: File | null) => {
    if (!file) return;
    setUploadingAudio(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(`${getApiBase()}/media/upload`, {
        method: 'POST',
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: fd,
      });
      if (!res.ok) throw new Error('Audio upload failed');
      const raw = await res.json();
      const data = raw?.data ?? raw;
      const url = data?.url || (data?.key ? `${getApiBase()}/media/view?key=${encodeURIComponent(data.key)}` : '');
      if (url) {
        setTrackAudioUrl(url);
        if (!trackTitle) {
          setTrackTitle(file.name.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' '));
        }
        toast.success('Audio file uploaded');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploadingAudio(false);
    }
  };

  const handleUploadCoverFile = async (file: File | null) => {
    if (!file) return;
    setUploadingCover(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(`${getApiBase()}/media/upload`, {
        method: 'POST',
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: fd,
      });
      if (!res.ok) throw new Error('Cover upload failed');
      const raw = await res.json();
      const data = raw?.data ?? raw;
      const url = data?.url || (data?.key ? `${getApiBase()}/media/view?key=${encodeURIComponent(data.key)}` : '');
      if (url) {
        setTrackCoverUrl(url);
        toast.success('Cover image uploaded');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Cover upload failed');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleSaveSystemTrack = async () => {
    if (!trackTitle.trim() || !trackAudioUrl.trim()) {
      toast.error('Title and audio file or URL are required.');
      return;
    }
    setSavingTrack(true);
    try {
      const created = await adminFetch<AdminSoundRow>('/admin/sounds', token, {
        method: 'POST',
        body: JSON.stringify({
          title: trackTitle.trim(),
          artist: trackArtist.trim() || 'XHARE Music',
          audioUrl: trackAudioUrl.trim(),
          coverUrl: trackCoverUrl.trim() || '/images/logo.png',
          durationMs: (trackDurationSec || 60) * 1000,
          genre: trackGenre,
        }),
      });
      setItems((prev) => [created, ...prev]);
      toast.success(`Official track "${trackTitle}" added to platform music library!`);
      setUploadOpen(false);
      setTrackTitle('');
      setTrackAudioUrl('');
      setTrackCoverUrl('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save track');
    } finally {
      setSavingTrack(false);
    }
  };

  const toggleMute = async (sound: AdminSoundRow) => {
    try {
      await adminFetch(sound.isMuted ? '/admin/blocklists/remove' : '/admin/blocklists', token, {
        method: 'POST',
        body: JSON.stringify({ kind: 'sound', value: sound.id }),
      });
      setItems((prev) => prev.map((s) => (s.id === sound.id ? { ...s, isMuted: !s.isMuted } : s)));
      toast.success(sound.isMuted ? `Unmuted "${sound.title}"` : `Muted "${sound.title}"`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update sound state');
    }
  };

  const removeSound = async (sound: AdminSoundRow) => {
    if (!confirm(`Are you sure you want to remove "${sound.title}" from the sound library?`)) return;
    try {
      await adminFetch(`/admin/sounds/${sound.id}`, token, { method: 'DELETE' });
      setItems((prev) => prev.filter((s) => s.id !== sound.id));
      toast.success(`Removed "${sound.title}" from catalog`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not remove sound');
    }
  };

  const filteredItems = items.filter((s) => {
    if (filter === 'SYSTEM' && !s.isSystem && s.isOriginal) return false;
    if (filter === 'ORIGINAL' && (s.isSystem || !s.isOriginal)) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return s.title.toLowerCase().includes(q) || s.artist.toLowerCase().includes(q);
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Header with Title and System Track Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-fg">Platform Sounds &amp; Music Library</h1>
          <p className="text-sm text-muted">
            Curate official royalty-free system music tracks for creator videos and moderate user-submitted audio.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="primary"
            leftIcon="plus"
            onClick={() => setUploadOpen(true)}
            className="rounded-full"
          >
            + Upload System Track
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void loadSounds()}
            loading={loading}
            className="rounded-full"
          >
            Refresh
          </Button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 rounded-full border border-line bg-surface-1 p-1">
          {(
            [
              { id: 'ALL', label: `All Tracks (${items.length})` },
              { id: 'SYSTEM', label: `Official Music (${items.filter((i) => i.isSystem || !i.isOriginal).length})` },
              { id: 'ORIGINAL', label: `User Extracted (${items.filter((i) => i.isOriginal && !i.isSystem).length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilter(t.id)}
              className={`rounded-full px-3.5 py-1 text-xs font-bold transition-colors ${
                filter === t.id ? 'bg-primary text-white shadow-sm' : 'text-muted hover:text-fg'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search track or artist..."
          className="h-9 w-64 rounded-full border border-line bg-surface-1 px-3.5 text-xs text-fg focus:border-accent focus:outline-none"
        />
      </div>

      {/* Track List */}
      {filteredItems.length === 0 ? (
        <EmptyState
          icon="music"
          title="No tracks found"
          description="Upload an official system track or adjust your search filter."
          action={
            <Button variant="primary" onClick={() => setUploadOpen(true)} className="rounded-full">
              + Upload First System Track
            </Button>
          }
        />
      ) : (
        <div className="divide-y divide-line/60 rounded-2xl border border-line bg-surface-1">
          {filteredItems.map((sound) => {
            const isPlaying = playingId === sound.id;
            return (
              <div key={sound.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="relative shrink-0">
                    <img
                      src={sound.coverUrl || '/images/logo.png'}
                      alt={sound.title}
                      className="h-12 w-12 rounded-xl object-cover border border-line bg-surface-2"
                    />
                    {sound.audioUrl && (
                      <button
                        type="button"
                        onClick={() => handlePlayToggle(sound)}
                        className={`absolute inset-0 m-auto flex h-7 w-7 items-center justify-center rounded-full text-white shadow-md transition-transform hover:scale-110 ${
                          isPlaying ? 'bg-primary' : 'bg-black/60 hover:bg-black/80'
                        }`}
                      >
                        <Icon name={isPlaying ? 'pause' : 'play'} size={14} />
                      </button>
                    )}
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-extrabold text-fg">{sound.title}</p>
                      {sound.isSystem || !sound.isOriginal ? (
                        <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-400">
                          Official Music
                        </span>
                      ) : (
                        <Badge variant="creator">Creator Original</Badge>
                      )}
                      {sound.isMuted && <Badge variant="live">Muted</Badge>}
                    </div>
                    <p className="text-xs text-muted mt-0.5">
                      {sound.artist} {sound.creatorUsername ? `(@${sound.creatorUsername})` : ''} ·{' '}
                      {formatCount(sound.useCount)} video uses ·{' '}
                      {sound.durationMs ? formatDuration(Math.round(sound.durationMs / 1000)) : '0:30'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {sound.audioUrl && (
                    <Button
                      size="sm"
                      variant="secondary"
                      leftIcon={isPlaying ? 'pause' : 'play'}
                      onClick={() => handlePlayToggle(sound)}
                      className="rounded-full"
                    >
                      {isPlaying ? 'Pause' : 'Preview'}
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void toggleMute(sound)}
                    className="rounded-full"
                  >
                    {sound.isMuted ? 'Unmute' : 'Mute'}
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => void removeSound(sound)}
                    className="rounded-full"
                  >
                    Remove
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Upload Official System Track Modal */}
      <Modal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        title="Upload Official System Track"
        size="md"
      >
        <div className="space-y-4 pt-2">
          <p className="text-xs text-muted">
            Add a royalty-free track into the XHARE platform music library. This sound will be directly selectable by creators when editing videos and posts.
          </p>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-fg">Track Title *</label>
            <input
              type="text"
              value={trackTitle}
              onChange={(e) => setTrackTitle(e.target.value)}
              placeholder="e.g. Cinematic Dawn"
              className="h-10 w-full rounded-xl border border-line bg-surface-2 px-3.5 text-sm text-fg focus:border-accent focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-fg">Artist / Composer</label>
              <input
                type="text"
                value={trackArtist}
                onChange={(e) => setTrackArtist(e.target.value)}
                placeholder="e.g. XHARE Studio"
                className="h-10 w-full rounded-xl border border-line bg-surface-2 px-3.5 text-sm text-fg focus:border-accent focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-fg">Genre / Style</label>
              <Select
                options={GENRE_PRESETS.map((g) => ({ value: g, label: g }))}
                value={trackGenre}
                onChange={(val) => setTrackGenre(val)}
                className="w-full text-xs"
              />
            </div>
          </div>

          {/* Audio File Upload or URL */}
          <div className="space-y-2 rounded-2xl border border-line bg-surface-2/60 p-3.5">
            <label className="text-xs font-bold text-fg">Audio File (MP3, WAV, AAC) *</label>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-accent/40 bg-accent/10 px-3.5 text-xs font-bold text-accent hover:bg-accent hover:text-black">
                <Icon name="upload" size={14} />
                {uploadingAudio ? 'Uploading...' : 'Choose Audio File'}
                <input
                  type="file"
                  accept="audio/*"
                  className="hidden"
                  disabled={uploadingAudio}
                  onChange={(e) => void handleUploadAudioFile(e.target.files?.[0] ?? null)}
                />
              </label>
              <input
                type="url"
                value={trackAudioUrl}
                onChange={(e) => setTrackAudioUrl(e.target.value)}
                placeholder="Or paste audio stream URL (https://...)"
                className="h-9 min-w-[200px] flex-1 rounded-xl border border-line bg-surface-1 px-3 text-xs text-fg focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          {/* Cover Art Upload or URL */}
          <div className="space-y-2 rounded-2xl border border-line bg-surface-2/60 p-3.5">
            <label className="text-xs font-bold text-fg">Album Cover Art (Optional)</label>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-line bg-surface-1 px-3.5 text-xs font-bold text-fg hover:border-fg/40">
                <Icon name="upload" size={14} />
                {uploadingCover ? 'Uploading...' : 'Upload Cover'}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  disabled={uploadingCover}
                  onChange={(e) => void handleUploadCoverFile(e.target.files?.[0] ?? null)}
                />
              </label>
              <input
                type="url"
                value={trackCoverUrl}
                onChange={(e) => setTrackCoverUrl(e.target.value)}
                placeholder="https://... album cover image"
                className="h-9 min-w-[200px] flex-1 rounded-xl border border-line bg-surface-1 px-3 text-xs text-fg focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-line">
            <Button variant="ghost" onClick={() => setUploadOpen(false)} className="rounded-full">
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={savingTrack}
              onClick={() => void handleSaveSystemTrack()}
              className="rounded-full px-6"
            >
              Publish to Platform
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
