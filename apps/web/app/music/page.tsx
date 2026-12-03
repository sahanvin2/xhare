'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Badge, Button, Icon, Modal, Select, useToast } from '@xhare/ui';
import { PageShell } from '@/components/PageShell';
import { getApiBase } from '@/lib/api-base';
import {
  resolveMusicUrl,
  useMusicStore,
  type MusicPlaylist,
  type MusicTrack,
} from '@/lib/music-store';
import { useAuth } from '@/lib/store';
import { cn, formatCount } from '@/lib/utils';

const GENRES = ['All', 'Lo-Fi', 'Sinhala', 'Pop', 'Hip-Hop', 'Electronic', 'Cinema OST', 'Acoustic'];

function fmtSec(sec: number): string {
  if (!sec || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export default function MusicPage() {
  const toast = useToast();
  const me = useAuth((s) => s.me);
  const accessToken = useAuth((s) => s.accessToken);
  const { currentTrack, isPlaying, playTrack, togglePlay, patchTrack } = useMusicStore();

  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [playlists, setPlaylists] = useState<MusicPlaylist[]>([]);
  const [selectedPlaylist, setSelectedPlaylist] = useState<{
    id: string;
    title: string;
    description: string;
    coverUrl: string;
    tracks: MusicTrack[];
  } | null>(null);
  const [genre, setGenre] = useState('All');
  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [loading, setLoading] = useState(true);
  const [editingCoverTrackId, setEditingCoverTrackId] = useState<string | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const uploadAudioInputRef = useRef<HTMLInputElement | null>(null);
  const uploadCoverInputRef = useRef<HTMLInputElement | null>(null);
  const [audioDragActive, setAudioDragActive] = useState(false);

  // Upload Song Modal
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [title, setTitle] = useState('');
  const [artistName, setArtistName] = useState('');
  const [albumName, setAlbumName] = useState('Single');
  const [trackGenre, setTrackGenre] = useState('Pop');
  const [lyrics, setLyrics] = useState('');
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioUrlInput, setAudioUrlInput] = useState('');
  const [coverDataUri, setCoverDataUri] = useState('');
  const [detectedDuration, setDetectedDuration] = useState(0);

  // Playlist modals
  const [createPlOpen, setCreatePlOpen] = useState(false);
  const [plTitle, setPlTitle] = useState('');
  const [plDesc, setPlDesc] = useState('');
  const [addToPlTrack, setAddToPlTrack] = useState<MusicTrack | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (genre !== 'All') qs.set('genre', genre);
      if (query.trim()) qs.set('q', query.trim());
      const headers = accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined;
      const [tRes, pRes] = await Promise.all([
        fetch(`${getApiBase()}/music/tracks?${qs.toString()}`, { credentials: 'include', headers }),
        fetch(`${getApiBase()}/music/playlists`, { credentials: 'include', headers }),
      ]);
      const tJson = tRes.ok ? await tRes.json() : [];
      const pJson = pRes.ok ? await pRes.json() : [];
      setTracks(Array.isArray(tJson?.data ?? tJson) ? (tJson?.data ?? tJson) : []);
      setPlaylists(Array.isArray(pJson?.data ?? pJson) ? (pJson?.data ?? pJson) : []);
    } catch {
      toast.error('Failed to load XHARE Music catalog.');
    } finally {
      setLoading(false);
    }
  }, [genre, query, accessToken, toast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openPlaylist = async (plId: string) => {
    try {
      const res = await fetch(`${getApiBase()}/music/playlists/${encodeURIComponent(plId)}`, {
        credentials: 'include',
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
      });
      if (!res.ok) return;
      const json = await res.json();
      setSelectedPlaylist(json?.data ?? json);
    } catch {}
  };

  const handleToggleLike = async (t: MusicTrack) => {
    if (!accessToken) {
      toast.info('Please log in to like songs.');
      return;
    }
    const next = !t.liked;
    const nextCount = Math.max(0, t.likeCount + (next ? 1 : -1));
    setTracks((prev) => prev.map((x) => (x.id === t.id ? { ...x, liked: next, likeCount: nextCount } : x)));
    patchTrack(t.id, { liked: next, likeCount: nextCount });
    try {
      await fetch(`${getApiBase()}/music/tracks/${encodeURIComponent(t.id)}/like`, {
        method: 'POST',
        credentials: 'include',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
    } catch {}
  };

  const handleShare = (t: MusicTrack) => {
    const link = `${window.location.origin}/music?track=${encodeURIComponent(t.id)}`;
    navigator.clipboard?.writeText(link).catch(() => {});
    fetch(`${getApiBase()}/music/tracks/${encodeURIComponent(t.id)}/share`, { method: 'POST' }).catch(() => {});
    toast.success(`Copied link for "${t.title}"`);
  };

  const handleAudioFileChange = (file: File | null) => {
    setAudioFile(file);
    if (!file) return;
    if (!title) {
      setTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
    }
    const objUrl = URL.createObjectURL(file);
    const probe = new Audio(objUrl);
    probe.addEventListener('loadedmetadata', () => {
      if (Number.isFinite(probe.duration)) setDetectedDuration(Math.round(probe.duration));
      URL.revokeObjectURL(objUrl);
    });
  };

  const handleCoverFileChange = (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setCoverDataUri(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const handleUploadTrack = async () => {
    if (!accessToken) {
      toast.error('Log in to upload songs to XHARE Music.');
      return;
    }
    if (!title.trim()) {
      toast.error('Please enter a song title.');
      return;
    }
    if (!audioFile && !audioUrlInput.trim()) {
      toast.error('Upload an MP3/WAV/M4A file or paste a direct audio URL.');
      return;
    }
    setUploading(true);
    try {
      let finalAudioUrl = audioUrlInput.trim();
      if (audioFile) {
        const upRes = await fetch(
          `${getApiBase()}/music/upload-audio?filename=${encodeURIComponent(audioFile.name)}`,
          {
            method: 'POST',
            credentials: 'include',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': audioFile.type || 'audio/mpeg',
            },
            body: audioFile,
          },
        );
        if (!upRes.ok) {
          const e = await upRes.json().catch(() => ({}));
          throw new Error(e?.message || 'Audio upload failed');
        }
        const upJson = await upRes.json();
        finalAudioUrl = (upJson?.data ?? upJson).audioUrl;
      }

      const res = await fetch(`${getApiBase()}/music/tracks`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          title: title.trim(),
          artistName: artistName.trim() || me?.displayName || 'Independent Artist',
          albumName: albumName.trim() || 'Single',
          genre: trackGenre,
          audioUrl: finalAudioUrl,
          coverDataUri: coverDataUri || undefined,
          durationSec: detectedDuration,
          lyrics: lyrics.trim(),
        }),
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error(e?.message || 'Could not publish song');
      }
      const createdJson = await res.json();
      const created: MusicTrack = createdJson?.data ?? createdJson;
      toast.success(`"${created.title}" is now live on XHARE Music!`);
      setUploadOpen(false);
      setTitle('');
      setArtistName('');
      setLyrics('');
      setAudioFile(null);
      setAudioUrlInput('');
      setCoverDataUri('');
      setDetectedDuration(0);
      await loadData();
      playTrack(created, [created, ...tracks]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleCreatePlaylist = async () => {
    if (!accessToken || !plTitle.trim()) return;
    try {
      const res = await fetch(`${getApiBase()}/music/playlists`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ title: plTitle.trim(), description: plDesc.trim(), isPublic: true }),
      });
      if (!res.ok) throw new Error('Could not create playlist');
      toast.success('Playlist created!');
      setCreatePlOpen(false);
      setPlTitle('');
      setPlDesc('');
      await loadData();
    } catch {
      toast.error('Failed to create playlist');
    }
  };

  const handleAddToPlaylist = async (playlistId: string, trackId: string) => {
    if (!accessToken) return;
    try {
      const res = await fetch(`${getApiBase()}/music/playlists/${encodeURIComponent(playlistId)}/tracks`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ trackId }),
      });
      if (!res.ok) throw new Error();
      toast.success('Added song to playlist!');
      setAddToPlTrack(null);
      await loadData();
    } catch {
      toast.error('Only the playlist owner can add songs to that playlist.');
    }
  };

  const handleUpdateCoverImage = async (trackId: string, file: File | null) => {
    if (!file || !accessToken) return;
    try {
      const dataUri = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read image'));
        reader.readAsDataURL(file);
      });
      const res = await fetch(`${getApiBase()}/music/tracks/${encodeURIComponent(trackId)}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ coverDataUri: dataUri }),
      });
      if (!res.ok) throw new Error('Could not update cover');
      const json = await res.json();
      const updated: MusicTrack = json?.data ?? json;
      setTracks((prev) => prev.map((x) => (x.id === trackId ? { ...x, coverUrl: updated.coverUrl } : x)));
      patchTrack(trackId, { coverUrl: updated.coverUrl });
      toast.success('Song cover artwork updated!');
    } catch {
      toast.error('Failed to update cover image.');
    } finally {
      setEditingCoverTrackId(null);
    }
  };

  const displayedTracks = selectedPlaylist ? selectedPlaylist.tracks : tracks;
  const heroTrack = currentTrack ?? tracks[0] ?? null;
  const searchSuggestions = query.trim()
    ? tracks
        .filter(
          (t) =>
            t.title.toLowerCase().includes(query.trim().toLowerCase()) ||
            t.artistName.toLowerCase().includes(query.trim().toLowerCase()) ||
            t.genre.toLowerCase().includes(query.trim().toLowerCase()),
        )
        .slice(0, 5)
    : [];

  return (
    <PageShell className="max-w-[1400px] pb-32 md:pt-16">
      <input
        ref={coverInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0] ?? null;
          if (editingCoverTrackId && f) void handleUpdateCoverImage(editingCoverTrackId, f);
          e.target.value = '';
        }}
      />

      {/* Sleek Modern Spotify-Style Music Hero */}
      <div className="relative rounded-3xl border border-line bg-gradient-to-br from-[#190a1a] via-[#0e0f18] to-[#071c24] p-5 sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <img
              src="/logos/hub_music.webp"
              alt="XHARE Music"
              width={76}
              height={76}
              className="h-[68px] w-[68px] shrink-0 rounded-2xl object-cover shadow-[0_8px_28px_rgba(37,244,238,0.28)] ring-1 ring-white/20 sm:h-[76px] sm:w-[76px]"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-black tracking-tight text-fg sm:text-3xl">XHARE Music</h1>
                <span className="rounded-full border border-accent/40 bg-accent/15 px-2.5 py-0.5 text-[10px] font-black tracking-wider text-accent">
                  100% FREE
                </span>
              </div>
              <p className="mt-1 text-xs text-muted sm:text-sm">
                Stream songs, upload tracks with custom artwork &amp; share playlists.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="primary" leftIcon="upload" className="rounded-full px-4" onClick={() => setUploadOpen(true)}>
              Upload Song
            </Button>
            <Button size="sm" variant="secondary" leftIcon="listMusic" className="rounded-full px-4" onClick={() => setCreatePlOpen(true)}>
              + Playlist
            </Button>
            <Link href="/studio?tab=music">
              <Button size="sm" variant="secondary" leftIcon="analytics" className="rounded-full px-4">
                Studio
              </Button>
            </Link>
          </div>
        </div>

        {/* Clean Interactive Search Bar — Genre & Track Suggestions Open ONLY When Searching! */}
        <div className="relative mt-5 max-w-xl">
          <Icon name="search" size={15} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
          <input
            value={query}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => window.setTimeout(() => setSearchFocused(false), 180)}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search songs, artists, or genres (Lo-Fi, Sinhala, Pop...)"
            className="h-11 w-full rounded-full border border-line bg-black/50 pl-10 pr-24 text-sm text-fg placeholder:text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
          />
          {(genre !== 'All' || query.trim()) && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setGenre('All');
                setSelectedPlaylist(null);
              }}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-surface-2 px-2.5 py-1 text-[11px] font-bold text-accent hover:bg-surface-3"
            >
              {genre !== 'All' ? `${genre} ✕` : 'Clear ✕'}
            </button>
          )}

          {searchFocused && (
            <div className="absolute left-0 right-0 top-[calc(100%+8px)] z-30 rounded-2xl border border-line bg-[#0f1018]/98 p-3 shadow-2xl backdrop-blur-xl">
              <p className="mb-2 text-[10px] font-extrabold uppercase tracking-wider text-muted">Browse by Genre</p>
              <div className="flex flex-wrap gap-1.5">
                {GENRES.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setSelectedPlaylist(null);
                      setGenre(g);
                      setSearchFocused(false);
                    }}
                    className={cn(
                      'rounded-full px-3 py-1 text-xs font-bold transition-all',
                      genre === g ? 'bg-primary text-white' : 'border border-line bg-surface-2 text-fg/80 hover:border-primary hover:text-white',
                    )}
                  >
                    {g}
                  </button>
                ))}
              </div>
              {searchSuggestions.length > 0 && (
                <div className="mt-3 border-t border-line/70 pt-2.5">
                  <p className="mb-1.5 text-[10px] font-extrabold uppercase tracking-wider text-muted">Quick Play Matches</p>
                  {searchSuggestions.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        playTrack(st, displayedTracks);
                        setSearchFocused(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left hover:bg-surface-2"
                    >
                      <img src={resolveMusicUrl(st.coverUrl)} alt={st.title} className="h-8 w-8 rounded-full object-cover" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-fg">{st.title}</p>
                        <p className="truncate text-[11px] text-muted">{st.artistName} · {st.genre}</p>
                      </div>
                      <span className="text-[11px] font-bold text-primary">Play</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Playlists Shelf */}
      <section className="mt-6">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-extrabold text-fg">Song Playlists</h2>
          {selectedPlaylist && (
            <button onClick={() => setSelectedPlaylist(null)} className="text-xs font-bold text-accent hover:underline">
              ← Back to All Songs
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {playlists.map((pl) => (
            <button
              key={pl.id}
              onClick={() => openPlaylist(pl.id)}
              className={cn(
                'group overflow-hidden rounded-2xl border p-3 text-left transition-all',
                selectedPlaylist?.id === pl.id
                  ? 'border-primary bg-primary/10'
                  : 'border-line bg-surface-1 hover:border-fg/30 hover:bg-surface-2',
              )}
            >
              <div className="relative aspect-square overflow-hidden rounded-xl bg-surface-2">
                {pl.coverUrl ? (
                  <img src={resolveMusicUrl(pl.coverUrl)} alt={pl.title} className="h-full w-full object-cover transition-transform group-hover:scale-105" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-primary/30 to-accent/30">
                    <Icon name="listMusic" size={32} />
                  </div>
                )}
              </div>
              <p className="mt-2.5 truncate text-sm font-bold text-fg">{pl.title}</p>
              <p className="truncate text-xs text-muted">
                {pl.trackCount} songs · @{pl.ownerUsername}
              </p>
            </button>
          ))}
        </div>
      </section>

      {/* Main Song List */}
      <section className="mt-7">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-base font-extrabold text-fg">
              {selectedPlaylist ? selectedPlaylist.title : genre === 'All' ? 'Trending & Free Songs' : `${genre} Tracks`}
            </h2>
            {selectedPlaylist?.description && <p className="text-xs text-muted">{selectedPlaylist.description}</p>}
          </div>
          {heroTrack && (
            <Button
              size="sm"
              variant="primary"
              leftIcon="play"
              className="rounded-full"
              onClick={() => playTrack(displayedTracks[0] || heroTrack, displayedTracks)}
            >
              Play All
            </Button>
          )}
        </div>

        <div className="overflow-hidden rounded-2xl border border-line bg-surface-1 divide-y divide-line/60">
          {loading ? (
            <div className="p-8 text-center text-sm text-muted">Loading tracks...</div>
          ) : displayedTracks.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-semibold text-fg">No songs found in this selection yet.</p>
              <p className="mt-1 text-xs text-muted">Upload the first song and start streaming free on XHARE!</p>
            </div>
          ) : (
            displayedTracks.map((t, idx) => {
              const active = currentTrack?.id === t.id;
              return (
                <div
                  key={t.id}
                  className={cn(
                    'flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2/80',
                    active && 'bg-primary/10',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => (active ? togglePlay() : playTrack(t, displayedTracks))}
                    className="group/disc relative h-12 w-12 shrink-0"
                    title={active && isPlaying ? 'Pause' : 'Play'}
                  >
                    <img
                      src={resolveMusicUrl(t.coverUrl)}
                      alt={t.title}
                      style={active ? { animationDuration: '8s', animationPlayState: isPlaying ? 'running' : 'paused' } : undefined}
                      className={cn(
                        'h-12 w-12 rounded-full border-2 object-cover shadow-md transition-all',
                        active ? 'border-primary animate-spin shadow-primary/35' : 'border-line group-hover/disc:border-white/50',
                      )}
                    />
                    <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/40 text-white">
                      <Icon name={active && isPlaying ? 'pause' : 'play'} size={13} />
                    </span>
                  </button>
                  <span className="hidden w-5 text-center text-xs font-bold tabular-nums text-muted sm:block">
                    {idx + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className={cn('truncate text-sm font-bold', active ? 'text-primary' : 'text-fg')}>{t.title}</p>
                    <p className="truncate text-xs text-muted">
                      {t.artistName} · {t.genre} · {formatCount(t.playCount)} plays
                    </p>
                  </div>
                  <span className="hidden text-xs tabular-nums text-muted md:block">{fmtSec(t.durationSec)}</span>
                  <div className="flex items-center gap-1">
                    {me?.id && (me.id === t.uploaderId || me.role === 'ADMIN' || me.role === 'SUPER_ADMIN') && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCoverTrackId(t.id);
                          coverInputRef.current?.click();
                        }}
                        className="rounded-full p-2 text-accent hover:bg-surface-2"
                        title="Change Song Cover Image"
                      >
                        <Icon name="image" size={14} />
                      </button>
                    )}
                    <button
                      onClick={() => handleToggleLike(t)}
                      className={cn('flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-bold hover:bg-surface-2', t.liked ? 'text-primary' : 'text-muted')}
                    >
                      <Icon name={t.liked ? 'liked' : 'like'} size={14} />
                      <span>{t.likeCount}</span>
                    </button>
                    <button
                      onClick={() => setAddToPlTrack(t)}
                      className="rounded-full p-2 text-muted hover:bg-surface-2 hover:text-fg"
                      title="Add to Playlist"
                    >
                      <Icon name="listMusic" size={14} />
                    </button>
                    <button
                      onClick={() => handleShare(t)}
                      className="rounded-full p-2 text-muted hover:bg-surface-2 hover:text-fg"
                      title="Share song"
                    >
                      <Icon name="share" size={14} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Upload Song Modal */}
      <Modal open={uploadOpen} onClose={() => setUploadOpen(false)} title="Upload Song to XHARE Music (Free)" size="md">
        <div className="space-y-2.5 py-0.5">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-muted">Song Title *</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Midnight Rain"
              className="w-full rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-sm text-fg transition-colors focus:border-primary/60 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-muted">Artist Name</label>
              <input
                value={artistName}
                onChange={(e) => setArtistName(e.target.value)}
                placeholder="Artist name"
                className="w-full rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-sm text-fg transition-colors focus:border-primary/60 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-muted">Genre</label>
              <Select
                aria-label="Song genre"
                value={trackGenre}
                onChange={setTrackGenre}
                options={GENRES.filter((g) => g !== 'All').map((g) => ({
                  value: g,
                  label: g,
                  icon: 'music',
                }))}
                triggerClassName="rounded-xl border-line bg-surface-2 px-3.5 py-2.5 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-muted">Album / Release</label>
            <input
              value={albumName}
              onChange={(e) => setAlbumName(e.target.value)}
              placeholder="Album or EP name (optional)"
              className="w-full rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-sm text-fg transition-colors focus:border-primary/60 focus:outline-none"
            />
          </div>

          {/* Custom Xhare Audio Dropzone Card */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setAudioDragActive(true);
            }}
            onDragLeave={() => setAudioDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setAudioDragActive(false);
              const f = e.dataTransfer.files?.[0];
              if (f && (f.type.startsWith('audio/') || /\.(mp3|m4a|wav|ogg|aac|flac)$/i.test(f.name))) {
                handleAudioFileChange(f);
              } else if (f) {
                toast.error('Please drop an audio file (.mp3, .m4a, .wav, .ogg).');
              }
            }}
            className={cn(
              'rounded-2xl border border-dashed p-3.5 transition-colors',
              audioDragActive ? 'border-primary bg-primary/10' : 'border-line bg-surface-2/60',
            )}
          >
            <input
              ref={uploadAudioInputRef}
              type="file"
              accept="audio/*"
              onChange={(e) => {
                handleAudioFileChange(e.target.files?.[0] ?? null);
                e.target.value = '';
              }}
              className="hidden"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
                  <Icon name={audioFile ? 'waveform' : 'headphones'} size="md" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-fg">
                    {audioFile ? audioFile.name : 'Audio File (.mp3, .m4a, .wav, .ogg)'}
                  </p>
                  <p className="text-[11px] text-muted">
                    {audioFile
                      ? `${(audioFile.size / (1024 * 1024)).toFixed(2)} MB${detectedDuration > 0 ? ` · ${fmtSec(detectedDuration)}` : ''}`
                      : 'Drag & drop or choose an audio file up to 25 MB'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {audioFile && (
                  <button
                    type="button"
                    aria-label="Remove audio file"
                    onClick={() => {
                      setAudioFile(null);
                      setDetectedDuration(0);
                    }}
                    className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-surface-2 text-muted transition-colors hover:border-primary/50 hover:text-fg"
                  >
                    <Icon name="close" size="sm" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => uploadAudioInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-1 px-3.5 py-1.5 text-xs font-bold text-fg transition-colors hover:border-primary/60 hover:bg-surface-2"
                >
                  <Icon name={audioFile ? 'edit' : 'plus'} size="sm" />
                  {audioFile ? 'Change' : 'Choose Audio'}
                </button>
              </div>
            </div>

            <div className="my-3 flex items-center gap-2 text-[11px] text-muted">
              <span className="h-px flex-1 bg-line/70" />
              <span>or paste direct MP3 / WAV URL</span>
              <span className="h-px flex-1 bg-line/70" />
            </div>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted">
                <Icon name="link" size="sm" />
              </span>
              <input
                value={audioUrlInput}
                onChange={(e) => setAudioUrlInput(e.target.value)}
                placeholder="https://.../song.mp3"
                className="w-full rounded-xl border border-line bg-bg py-2 pl-9 pr-3 text-xs text-fg transition-colors focus:border-primary/60 focus:outline-none"
              />
            </div>
          </div>

          {/* Custom Xhare Cover Artwork Picker Card */}
          <div className="rounded-2xl border border-line bg-surface-2/60 p-3.5">
            <input
              ref={uploadCoverInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => {
                handleCoverFileChange(e.target.files?.[0] ?? null);
                e.target.value = '';
              }}
              className="hidden"
            />
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                {coverDataUri ? (
                  <img
                    src={coverDataUri}
                    alt="Cover preview"
                    className="h-11 w-11 shrink-0 rounded-xl border border-line object-cover"
                  />
                ) : (
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-dashed border-line bg-surface-1 text-muted">
                    <Icon name="image" size="md" />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-xs font-bold text-fg">Cover Artwork (optional)</p>
                  <p className="truncate text-[11px] text-muted">
                    {coverDataUri ? 'Custom square cover ready' : 'Square JPG, PNG or WebP recommended'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {coverDataUri && (
                  <button
                    type="button"
                    aria-label="Remove cover art"
                    onClick={() => setCoverDataUri('')}
                    className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-surface-2 text-muted transition-colors hover:border-primary/50 hover:text-fg"
                  >
                    <Icon name="close" size="sm" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => uploadCoverInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-1 px-3.5 py-1.5 text-xs font-bold text-fg transition-colors hover:border-primary/60 hover:bg-surface-2"
                >
                  <Icon name="image" size="sm" />
                  {coverDataUri ? 'Replace' : 'Choose Cover'}
                </button>
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-muted">Lyrics or Track Notes (optional)</label>
            <textarea
              rows={3}
              value={lyrics}
              onChange={(e) => setLyrics(e.target.value)}
              placeholder="Write lyrics, credits, or mood notes..."
              className="w-full rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-sm text-fg transition-colors focus:border-primary/60 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button size="sm" variant="ghost" onClick={() => setUploadOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" variant="primary" loading={uploading} onClick={handleUploadTrack} className="rounded-full px-5">
              Publish Free Song
            </Button>
          </div>
        </div>
      </Modal>

      {/* Create Playlist Modal */}
      <Modal open={createPlOpen} onClose={() => setCreatePlOpen(false)} title="Create Music Playlist" size="sm">
        <div className="space-y-3 py-1">
          <input
            value={plTitle}
            onChange={(e) => setPlTitle(e.target.value)}
            placeholder="Playlist name (e.g. Late Night Chill)"
            className="w-full rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-sm text-fg"
          />
          <textarea
            rows={2}
            value={plDesc}
            onChange={(e) => setPlDesc(e.target.value)}
            placeholder="Description (optional)"
            className="w-full rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-sm text-fg"
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setCreatePlOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" variant="primary" onClick={handleCreatePlaylist} className="rounded-full px-5">
              Create
            </Button>
          </div>
        </div>
      </Modal>

      {/* Add Song to Playlist Modal */}
      <Modal
        open={Boolean(addToPlTrack)}
        onClose={() => setAddToPlTrack(null)}
        title={`Add "${addToPlTrack?.title || ''}" to Playlist`}
        size="sm"
      >
        <div className="space-y-2 py-1">
          {playlists.filter((p) => !me || p.ownerId === me.id).length === 0 ? (
            <p className="text-xs text-muted">You don&apos;t have a playlist yet. Create one first!</p>
          ) : (
            playlists
              .filter((p) => !me || p.ownerId === me.id)
              .map((pl) => (
                <button
                  key={pl.id}
                  onClick={() => addToPlTrack && handleAddToPlaylist(pl.id, addToPlTrack.id)}
                  className="flex w-full items-center justify-between rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-left hover:border-primary"
                >
                  <span className="text-sm font-bold text-fg">{pl.title}</span>
                  <span className="text-xs text-muted">{pl.trackCount} songs</span>
                </button>
              ))
          )}
        </div>
      </Modal>
    </PageShell>
  );
}
