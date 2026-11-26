'use client';

import { useState } from 'react';
import type { FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';

import {
  Button,
  EmptyState,
  FormField,
  Icon,
  IconButton,
  Modal,
  Select,
  Skeleton,
  controlClass,
  useToast,
} from '@xhare/ui';

import { PageShell } from '@/components/PageShell';
import { VideoGridCard } from '@/components/VideoGridCard';
import { usePlaylist, useUserVideos } from '@/lib/hooks';
import { getUserById, removePlaylistLocal, updatePlaylistLocal } from '@/lib/mock/db';
import { useAuth, useUI } from '@/lib/store';
import { cn, formatDuration } from '@/lib/utils';

const RAW_API = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001').replace(/\/+$/, '');
const API_BASE = RAW_API.endsWith('/api/v1') ? RAW_API : `${RAW_API}/api/v1`;

interface PlaylistDetailViewProps {
  playlistId: string;
}

/**
 * Full interactive Playlist manager & viewer: supports Play All, Add Multiple Videos,
 * Reorder Up/Down, Remove items, Edit Title/Privacy, Share Link, and Delete.
 */
export function PlaylistDetailView({ playlistId }: PlaylistDetailViewProps) {
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const me = useAuth((s) => s.me);
  const accessToken = useAuth((s) => s.accessToken);
  const openShareSheet = useUI((s) => s.openShareSheet);

  const { data, isLoading } = usePlaylist(playlistId);
  const { data: myVideos = [] } = useUserVideos(me?.id ?? 'usr_sahan');

  const [addOpen, setAddOpen] = useState(false);
  const [selectedAdd, setSelectedAdd] = useState<Set<string>>(new Set());
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editPrivacy, setEditPrivacy] = useState<'PUBLIC' | 'UNLISTED' | 'PRIVATE'>('PUBLIC');

  if (isLoading) {
    return (
      <PageShell>
        <div className="flex flex-col gap-4 sm:flex-row">
          <Skeleton className="aspect-video w-full sm:w-72 rounded-2xl" />
          <div className="flex-1 space-y-3">
            <Skeleton className="h-8 w-56" />
            <Skeleton className="h-4 w-80" />
            <Skeleton className="h-10 w-36" />
          </div>
        </div>
      </PageShell>
    );
  }

  if (!data) {
    return (
      <PageShell>
        <EmptyState
          icon="playCircle"
          title="Playlist not found"
          description="This playlist may have been deleted or set to private."
          action={<Button onClick={() => router.back()}>Go back</Button>}
        />
      </PageShell>
    );
  }

  const { playlist, videos } = data;
  const isOwner = Boolean(
    me &&
      (me.id === playlist.userId ||
        me.username.toLowerCase() === playlist.userId.toLowerCase().replace(/^usr_/, '')),
  );
  const first = videos[0];
  const existingSet = new Set(videos.map((v) => v.id));
  const candidateVideos = myVideos.filter((v) => !existingSet.has(v.id));

  const openEdit = () => {
    setEditName(playlist.name);
    setEditDesc(playlist.description || '');
    setEditPrivacy('PUBLIC');
    setEditOpen(true);
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editName.trim()) return;
    if (accessToken) {
      await fetch(`${API_BASE}/playlists/${encodeURIComponent(playlist.id)}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          name: editName.trim(),
          description: editDesc.trim(),
          privacy: editPrivacy,
        }),
      }).catch(() => {});
    }
    updatePlaylistLocal(playlist.id, {
      name: editName.trim(),
      description: editDesc.trim(),
    });
    await queryClient.invalidateQueries({ queryKey: ['playlist', playlist.id] });
    await queryClient.invalidateQueries({ queryKey: ['playlists'] });
    setEditOpen(false);
    toast.success('Playlist details updated');
  };

  const handleAddBatch = async () => {
    const ids = Array.from(selectedAdd);
    if (ids.length === 0) return;
    if (accessToken) {
      await fetch(`${API_BASE}/playlists/${encodeURIComponent(playlist.id)}/items/batch`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ videoIds: ids }),
      }).catch(() => {});
    }
    updatePlaylistLocal(playlist.id, {
      videoIds: Array.from(new Set([...playlist.videoIds, ...ids])),
    });
    await queryClient.invalidateQueries({ queryKey: ['playlist', playlist.id] });
    await queryClient.invalidateQueries({ queryKey: ['playlists'] });
    setSelectedAdd(new Set());
    setAddOpen(false);
    toast.success(`Added ${ids.length} ${ids.length === 1 ? 'video' : 'videos'} to playlist`);
  };

  const handleRemoveItem = async (videoId: string) => {
    if (accessToken) {
      await fetch(`${API_BASE}/playlists/${encodeURIComponent(playlist.id)}/items/${encodeURIComponent(videoId)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: { Authorization: `Bearer ${accessToken}` },
      }).catch(() => {});
    }
    updatePlaylistLocal(playlist.id, {
      videoIds: playlist.videoIds.filter((id) => id !== videoId),
    });
    await queryClient.invalidateQueries({ queryKey: ['playlist', playlist.id] });
    await queryClient.invalidateQueries({ queryKey: ['playlists'] });
    toast.success('Removed video from playlist');
  };

  const handleMove = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= videos.length) return;
    const ids = videos.map((v) => v.id);
    const tmp = ids[index]!;
    ids[index] = ids[target]!;
    ids[target] = tmp;

    if (accessToken) {
      await fetch(`${API_BASE}/playlists/${encodeURIComponent(playlist.id)}/reorder`, {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ videoIds: ids }),
      }).catch(() => {});
    }
    updatePlaylistLocal(playlist.id, { videoIds: ids });
    await queryClient.invalidateQueries({ queryKey: ['playlist', playlist.id] });
    toast.success('Playlist order updated');
  };

  const handleDeletePlaylist = async () => {
    if (accessToken) {
      await fetch(`${API_BASE}/playlists/${encodeURIComponent(playlist.id)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: { Authorization: `Bearer ${accessToken}` },
      }).catch(() => {});
    }
    removePlaylistLocal(playlist.id);
    await queryClient.invalidateQueries({ queryKey: ['playlists'] });
    toast.success('Playlist deleted');
    router.push(me ? `/@${me.username}` : '/');
  };

  return (
    <PageShell>
      <div className="mb-4">
        <Link
          href={me ? `/@${me.username}` : '/explore'}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted hover:text-fg"
        >
          <Icon name="back" size="sm" />
          Back to profile
        </Link>
      </div>

      <div className="flex flex-col gap-6 rounded-3xl border border-line bg-surface-1 p-5 sm:flex-row sm:p-6">
        <div className="relative aspect-video w-full shrink-0 overflow-hidden rounded-2xl bg-black sm:w-72">
          {first?.videoUrl ? (
            <video src={`${first.videoUrl}#t=0.5`} muted preload="metadata" className="h-full w-full object-cover" />
          ) : (
            <img src={playlist.coverUrl || '/images/og-image.jpg'} alt="" className="h-full w-full object-cover" />
          )}
          <span className="absolute bottom-2 right-2 rounded-full bg-black/80 px-2.5 py-0.5 text-xs font-bold text-white">
            {videos.length} videos
          </span>
        </div>

        <div className="flex min-w-0 flex-1 flex-col justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-fg">{playlist.name}</h1>
            <p className="mt-1 text-sm text-muted">{playlist.description || 'Curated video playlist on Xhare.'}</p>
            <p className="mt-2 text-xs font-semibold text-muted">{videos.length} videos in playlist</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {first && (
              <Link href={first.kind === 'LONG' ? `/watch/${first.id}` : `/video/${first.id}`}>
                <Button leftIcon="play" className="rounded-full">
                  Play all
                </Button>
              </Link>
            )}
            {isOwner && (
              <>
                <Button variant="secondary" leftIcon="plus" className="rounded-full" onClick={() => setAddOpen(true)}>
                  Add videos
                </Button>
                <Button variant="secondary" leftIcon="edit" className="rounded-full" onClick={openEdit}>
                  Edit
                </Button>
                <Button variant="ghost" leftIcon="trash" className="rounded-full text-danger" onClick={() => void handleDeletePlaylist()}>
                  Delete
                </Button>
              </>
            )}
            <Button
              variant="secondary"
              leftIcon="share"
              className="rounded-full"
              onClick={() =>
                openShareSheet({
                  kind: 'playlist',
                  id: playlist.id,
                  url: typeof window !== 'undefined' ? window.location.href : `/playlists/${playlist.id}`,
                  title: playlist.name,
                })
              }
            >
              Share
            </Button>
          </div>
        </div>
      </div>

      {videos.length === 0 ? (
        <div className="mt-10">
          <EmptyState
            icon="playCircle"
            title="This playlist is empty"
            description="Add your videos to build a binge-worthy series."
            action={
              isOwner ? (
                <Button leftIcon="plus" onClick={() => setAddOpen(true)}>
                  Add videos to playlist
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {videos.map((video, idx) => (
            <div key={video.id} className="group relative flex flex-col">
              <VideoGridCard video={video} authorName={getUserById(video.authorId)?.username} />
              {isOwner && (
                <div className="mt-1.5 flex items-center justify-between gap-1 px-1">
                  <div className="flex items-center gap-1">
                    <IconButton
                      icon="arrowUp"
                      label="Move up"
                      size="sm"
                      disabled={idx === 0}
                      onClick={() => void handleMove(idx, -1)}
                    />
                    <IconButton
                      icon="arrowDown"
                      label="Move down"
                      size="sm"
                      disabled={idx === videos.length - 1}
                      onClick={() => void handleMove(idx, 1)}
                    />
                  </div>
                  <IconButton
                    icon="trash"
                    label="Remove from playlist"
                    size="sm"
                    onClick={() => void handleRemoveItem(video.id)}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Multi-Video Add Modal */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add videos to playlist"
        description="Select one or more of your videos to append to this playlist."
        size="lg"
      >
        <div className="space-y-4">
          {candidateVideos.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">
              All your uploaded videos are already in this playlist, or upload a new video first.
            </p>
          ) : (
            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {candidateVideos.map((v) => {
                const checked = selectedAdd.has(v.id);
                return (
                  <label
                    key={v.id}
                    className={cn(
                      'flex cursor-pointer items-center gap-3 rounded-xl border p-2.5 transition-colors',
                      checked ? 'border-primary bg-primary/10' : 'border-line bg-surface-2',
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedAdd((prev) => {
                          const next = new Set(prev);
                          if (next.has(v.id)) next.delete(v.id);
                          else next.add(v.id);
                          return next;
                        })
                      }
                      className="h-4 w-4 accent-primary"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-fg">{v.title}</p>
                      <p className="truncate text-xs text-muted">
                        {formatDuration(v.durationMs)} · {v.caption}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-line pt-3">
            <Button variant="ghost" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button disabled={selectedAdd.size === 0} onClick={() => void handleAddBatch()}>
              Add selected ({selectedAdd.size})
            </Button>
          </div>
        </div>
      </Modal>

      {/* Edit Playlist Modal */}
      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit playlist details" size="md">
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <FormField label="Playlist name" htmlFor="edit-pl-name" required>
            <input
              id="edit-pl-name"
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className={controlClass}
              required
            />
          </FormField>
          <FormField label="Description" htmlFor="edit-pl-desc">
            <textarea
              id="edit-pl-desc"
              rows={2}
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              className={controlClass}
            />
          </FormField>
          <FormField label="Privacy" htmlFor="edit-pl-priv">
            <Select
              id="edit-pl-priv"
              value={editPrivacy}
              onChange={(val) => setEditPrivacy(val as 'PUBLIC' | 'UNLISTED' | 'PRIVATE')}
              options={[
                { value: 'PUBLIC', label: 'Public' },
                { value: 'UNLISTED', label: 'Unlisted' },
                { value: 'PRIVATE', label: 'Private' },
              ]}
            />
          </FormField>
          <div className="flex justify-end gap-2 border-t border-line pt-3">
            <Button type="button" variant="ghost" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save changes</Button>
          </div>
        </form>
      </Modal>
    </PageShell>
  );
}
