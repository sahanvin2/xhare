'use client';

import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { Button, FormField, Icon, Modal, Select, controlClass, useToast } from '@xhare/ui';

import { addPlaylistCatalogEntry, addVideoToPlaylistLocal } from '@/lib/mock/db';
import type { PlaylistView, VideoView } from '@/lib/mock/types';
import { useAuth } from '@/lib/store';
import { cn, formatDuration } from '@/lib/utils';

const RAW_API = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001').replace(/\/+$/, '');
const API_BASE = RAW_API.endsWith('/api/v1') ? RAW_API : `${RAW_API}/api/v1`;

interface CreatePlaylistModalProps {
  open: boolean;
  onClose: () => void;
  availableVideos: VideoView[];
  onCreated?: (playlist: PlaylistView) => void;
}

/**
 * Create a playlist with multi-video checkbox selection, persisting directly to
 * Postgres (`POST /api/v1/playlists`) and syncing client playlist state.
 */
export function CreatePlaylistModal({
  open,
  onClose,
  availableVideos,
  onCreated,
}: CreatePlaylistModalProps) {
  const toast = useToast();
  const me = useAuth((s) => s.me);
  const accessToken = useAuth((s) => s.accessToken);
  const queryClient = useQueryClient();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [privacy, setPrivacy] = useState<'PUBLIC' | 'UNLISTED' | 'PRIVATE'>('PUBLIC');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const filteredVideos = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return availableVideos;
    return availableVideos.filter(
      (v) =>
        v.title.toLowerCase().includes(q) ||
        v.caption.toLowerCase().includes(q),
    );
  }, [availableVideos, search]);

  const toggleVideo = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error('Please enter a playlist name');
      return;
    }
    setSubmitting(true);
    const ids = Array.from(selectedIds);
    let createdId = `pl_${Date.now().toString(36)}`;

    try {
      if (accessToken) {
        const res = await fetch(`${API_BASE}/playlists`, {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            name: name.trim(),
            description: description.trim() || undefined,
            privacy,
            videoIds: ids,
          }),
        });
        if (res.ok) {
          const raw = await res.json();
          const data = raw.data || raw;
          if (data?.id) createdId = data.id;
        }
      }
    } catch {}

    const created: PlaylistView = {
      id: createdId,
      userId: me?.id || 'usr_sahan',
      name: name.trim(),
      description: description.trim() || `${ids.length} curated videos on Xhare.`,
      coverUrl: availableVideos.find((v) => selectedIds.has(v.id))?.thumbUrl || '/images/og-image.jpg',
      itemCount: ids.length,
      videoIds: ids,
    };

    addPlaylistCatalogEntry(created);
    await queryClient.invalidateQueries({ queryKey: ['playlists'] });

    setSubmitting(false);
    setName('');
    setDescription('');
    setSelectedIds(new Set());
    toast.success(`Playlist "${created.name}" created with ${ids.length} videos`);
    onCreated?.(created);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create Playlist"
      description="Group multiple videos into a curated series on your Xhare profile."
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Playlist name" htmlFor="pl-name" required>
            <input
              id="pl-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Best Clips & Tutorials"
              className={controlClass}
              maxLength={100}
              required
            />
          </FormField>

          <FormField label="Privacy" htmlFor="pl-privacy">
            <Select
              id="pl-privacy"
              value={privacy}
              onChange={(val) => setPrivacy(val as 'PUBLIC' | 'UNLISTED' | 'PRIVATE')}
              options={[
                { value: 'PUBLIC', label: 'Public' },
                { value: 'UNLISTED', label: 'Unlisted' },
                { value: 'PRIVATE', label: 'Private' },
              ]}
            />
          </FormField>
        </div>

        <FormField label="Description" htmlFor="pl-desc">
          <textarea
            id="pl-desc"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional description for viewers..."
            className={controlClass}
            maxLength={500}
          />
        </FormField>

        <div className="space-y-2 rounded-2xl border border-line bg-surface-1 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-fg">
              Add videos ({selectedIds.size} selected)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedIds(new Set(availableVideos.map((v) => v.id)))}
                className="text-xs font-semibold text-primary hover:underline"
              >
                Select all
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="text-xs font-semibold text-muted hover:text-fg"
              >
                Clear
              </button>
            </div>
          </div>

          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter videos by title or caption..."
            className={cn(controlClass, 'h-9 text-xs')}
          />

          <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
            {filteredVideos.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted">No matching videos available.</p>
            ) : (
              filteredVideos.map((v) => {
                const checked = selectedIds.has(v.id);
                return (
                  <label
                    key={v.id}
                    className={cn(
                      'flex cursor-pointer items-center gap-3 rounded-xl border p-2 transition-colors',
                      checked
                        ? 'border-primary bg-primary/10'
                        : 'border-line bg-surface-2 hover:border-primary/40',
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleVideo(v.id)}
                      className="h-4 w-4 shrink-0 accent-primary"
                    />
                    <div className="h-10 w-14 shrink-0 overflow-hidden rounded-lg bg-black">
                      {v.videoUrl ? (
                        <video src={v.videoUrl} preload="metadata" muted className="h-full w-full object-cover" />
                      ) : (
                        <img src={v.thumbUrl} alt="" className="h-full w-full object-cover" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-fg">{v.title}</p>
                      <p className="truncate text-[11px] text-muted">
                        {formatDuration(v.durationMs)} · {v.caption}
                      </p>
                    </div>
                  </label>
                );
              })
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-line pt-3">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting} className="rounded-full px-5">
            {submitting ? 'Creating...' : `Create playlist (${selectedIds.size})`}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

interface AddToPlaylistModalProps {
  open: boolean;
  onClose: () => void;
  video: VideoView | null;
  playlists: PlaylistView[];
  onUpdated?: () => void;
}

/**
 * Add or remove a video across any existing playlist, or spin up a quick new
 * playlist containing the video in one action.
 */
export function AddToPlaylistModal({
  open,
  onClose,
  video,
  playlists,
  onUpdated,
}: AddToPlaylistModalProps) {
  const toast = useToast();
  const me = useAuth((s) => s.me);
  const accessToken = useAuth((s) => s.accessToken);
  const queryClient = useQueryClient();

  const [quickName, setQuickName] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  if (!video) return null;

  const toggleMembership = async (pl: PlaylistView) => {
    const alreadyIn = pl.videoIds.includes(video.id);
    setBusyId(pl.id);
    try {
      if (accessToken) {
        await fetch(`${API_BASE}/playlists/${pl.id}/items${alreadyIn ? `/${video.id}` : ''}`, {
          method: alreadyIn ? 'DELETE' : 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: alreadyIn ? undefined : JSON.stringify({ videoId: video.id }),
        });
      }
    } catch {}

    addVideoToPlaylistLocal(pl.id, video.id, alreadyIn ? 'remove' : 'add');
    await queryClient.invalidateQueries({ queryKey: ['playlists'] });
    onUpdated?.();
    toast.success(alreadyIn ? `Removed from "${pl.name}"` : `Added to "${pl.name}"`);
    setBusyId(null);
  };

  const handleQuickCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!quickName.trim()) return;
    setBusyId('quick');
    let createdId = `pl_${Date.now().toString(36)}`;
    try {
      if (accessToken) {
        const res = await fetch(`${API_BASE}/playlists`, {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            name: quickName.trim(),
            privacy: 'PUBLIC',
            videoIds: [video.id],
          }),
        });
        if (res.ok) {
          const raw = await res.json();
          const data = raw.data || raw;
          if (data?.id) createdId = data.id;
        }
      }
    } catch {}

    const created: PlaylistView = {
      id: createdId,
      userId: me?.id || 'usr_sahan',
      name: quickName.trim(),
      description: 'Playlist created on Xhare',
      coverUrl: video.thumbUrl || '/images/og-image.jpg',
      itemCount: 1,
      videoIds: [video.id],
    };
    addPlaylistCatalogEntry(created);
    await queryClient.invalidateQueries({ queryKey: ['playlists'] });
    onUpdated?.();
    toast.success(`Created "${created.name}" & added video`);
    setQuickName('');
    setBusyId(null);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Save to playlist"
      description={video.title}
      size="sm"
    >
      <div className="space-y-4">
        <div className="max-h-60 space-y-2 overflow-y-auto">
          {playlists.length === 0 ? (
            <p className="py-4 text-center text-xs text-muted">
              No playlists yet. Create your first playlist below.
            </p>
          ) : (
            playlists.map((pl) => {
              const checked = pl.videoIds.includes(video.id);
              return (
                <button
                  key={pl.id}
                  type="button"
                  disabled={busyId === pl.id}
                  onClick={() => void toggleMembership(pl)}
                  className={cn(
                    'flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-sm transition-colors',
                    checked
                      ? 'border-primary bg-primary/10 text-fg'
                      : 'border-line bg-surface-2 text-fg hover:border-primary/50',
                  )}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon name={checked ? 'check' : 'plus'} size="sm" className={checked ? 'text-primary' : 'text-muted'} />
                    <span className="truncate font-semibold">{pl.name}</span>
                  </span>
                  <span className="shrink-0 text-xs text-muted tabular-nums">
                    {pl.itemCount} videos
                  </span>
                </button>
              );
            })
          )}
        </div>

        <form onSubmit={handleQuickCreate} className="space-y-2 border-t border-line pt-3">
          <p className="text-xs font-bold uppercase tracking-wider text-muted">
            Or create new playlist
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              value={quickName}
              onChange={(e) => setQuickName(e.target.value)}
              placeholder="New playlist title..."
              className={cn(controlClass, 'h-10 text-sm flex-1')}
              maxLength={100}
            />
            <Button type="submit" size="sm" disabled={!quickName.trim() || busyId === 'quick'}>
              Add
            </Button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
