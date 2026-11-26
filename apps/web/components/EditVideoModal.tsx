'use client';

import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import {
  Button,
  FormField,
  Icon,
  Modal,
  Select,
  controlClass,
  useToast,
  type SelectOption,
} from '@xhare/ui';

import { SchedulePicker } from '@/components/SchedulePicker';
import { Toggle } from '@/components/Toggle';
import { getApiBase } from '@/lib/api-base';
import { useAuth } from '@/lib/store';

export interface EditableVideoTarget {
  id: string;
  title?: string;
  caption?: string;
  hashtags?: string[];
  visibility?: string;
  status?: string;
  scheduledAt?: string | null;
  thumbUrl?: string;
  videoUrl?: string;
  soundId?: string | null;
  allowComments?: boolean;
  allowDuet?: boolean;
  allowStitch?: boolean;
  allowDownload?: boolean;
  isPinned?: boolean;
  durationMs?: number;
  seoTitle?: string | null;
  seoDescription?: string | null;
  seoKeywords?: string[];
}

interface EditVideoModalProps {
  open: boolean;
  onClose: () => void;
  video: EditableVideoTarget | null;
  onSaved?: (updated?: unknown) => void | Promise<void>;
  onDeleted?: (videoId: string) => void | Promise<void>;
}

interface SoundItem {
  id: string;
  title: string;
  artist: string;
}

const SUGGESTED_TAGS = ['xhare', 'creative', 'trending', 'music', 'tech', 'vlog'];

export function EditVideoModal({
  open,
  onClose,
  video,
  onSaved,
  onDeleted,
}: EditVideoModalProps) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const accessToken = useAuth((s) => s.accessToken);
  const ensureAccessToken = useAuth((s) => s.ensureAccessToken);

  const thumbInputRef = useRef<HTMLInputElement>(null);
  const previewVideoRef = useRef<HTMLVideoElement>(null);

  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [hashtags, setHashtags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState('');
  const [visibility, setVisibility] = useState<'PUBLIC' | 'PRIVATE' | 'UNLISTED' | 'FOLLOWERS'>('PUBLIC');
  const [status, setStatus] = useState<'PUBLISHED' | 'DRAFT' | 'SCHEDULED'>('PUBLISHED');
  const [scheduledAt, setScheduledAt] = useState('');
  const [soundId, setSoundId] = useState<string>('');
  const [sounds, setSounds] = useState<SoundItem[]>([]);

  const [allowComments, setAllowComments] = useState(true);
  const [allowDuet, setAllowDuet] = useState(true);
  const [allowStitch, setAllowStitch] = useState(true);
  const [allowDownload, setAllowDownload] = useState(true);
  const [isPinned, setIsPinned] = useState(false);

  const [videoSrc, setVideoSrc] = useState<string>('');
  const [thumbPreview, setThumbPreview] = useState<string>('');
  const [pendingThumbFile, setPendingThumbFile] = useState<File | null>(null);

  const [loadingDetails, setLoadingDetails] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!open || !video) return;

    setConfirmDelete(false);
    setPendingThumbFile(null);
    setTagDraft('');
    setTitle(video.title || '');
    setCaption(video.caption || '');
    setHashtags(Array.isArray(video.hashtags) ? video.hashtags : []);
    setVisibility(
      (['PUBLIC', 'PRIVATE', 'UNLISTED', 'FOLLOWERS'].includes(video.visibility || '')
        ? video.visibility
        : 'PUBLIC') as 'PUBLIC' | 'PRIVATE' | 'UNLISTED' | 'FOLLOWERS',
    );
    setStatus(
      (['PUBLISHED', 'DRAFT', 'SCHEDULED'].includes(video.status || '')
        ? video.status
        : 'PUBLISHED') as 'PUBLISHED' | 'DRAFT' | 'SCHEDULED',
    );
    setScheduledAt(video.scheduledAt || '');
    setSoundId(video.soundId || '');
    setAllowComments(video.allowComments ?? true);
    setAllowDuet(video.allowDuet ?? true);
    setAllowStitch(video.allowStitch ?? true);
    setAllowDownload(video.allowDownload ?? true);
    setIsPinned(Boolean(video.isPinned));
    setVideoSrc(video.videoUrl || '');
    setThumbPreview(video.thumbUrl && video.thumbUrl !== '/images/og-image.jpg' ? video.thumbUrl : '');

    let cancelled = false;
    void (async () => {
      setLoadingDetails(true);
      const apiBase = getApiBase();
      const token = accessToken || (await ensureAccessToken());
      const hdrs = token ? { Authorization: `Bearer ${token}` } : undefined;
      try {
        const [vidRes, soundRes] = await Promise.all([
          fetch(`${apiBase}/videos/${encodeURIComponent(video.id)}`, { credentials: 'include', headers: hdrs }),
          fetch(`${apiBase}/sounds?limit=40`, { credentials: 'include' }),
        ]);

        if (soundRes.ok && !cancelled) {
          const sj = await soundRes.json();
          const list = Array.isArray(sj?.data?.items) ? sj.data.items : Array.isArray(sj?.data) ? sj.data : [];
          setSounds(
            list.map((s: any) => ({
              id: s.id,
              title: s.title || 'Untitled sound',
              artist: s.artist || 'Creator',
            })),
          );
        }

        if (vidRes.ok && !cancelled) {
          const vj = await vidRes.json();
          const d = vj?.data ?? vj;
          if (d?.id) {
            setTitle(d.title || d.seoTitle || d.caption?.slice(0, 80) || '');
            setCaption(d.caption || '');
            const serverTags = Array.isArray(d.hashtags)
              ? d.hashtags
                  .map((h: any) => (typeof h === 'string' ? h : h?.hashtag?.name || h?.name))
                  .filter(Boolean)
              : [];
            // Extract inline #tags if hashtag table was empty on older/recovered videos
            const inlineTags =
              serverTags.length > 0
                ? serverTags
                : Array.from(
                    new Set(
                      (String(d.caption || '').match(/#[a-zA-Z0-9_]+/g) || []).map((t) =>
                        t.replace(/^#/, '').toLowerCase(),
                      ),
                    ),
                  );
            setHashtags(inlineTags);
            setVisibility(
              (['PUBLIC', 'PRIVATE', 'UNLISTED', 'FOLLOWERS'].includes(d.visibility || '')
                ? d.visibility
                : 'PUBLIC') as 'PUBLIC' | 'PRIVATE' | 'UNLISTED' | 'FOLLOWERS',
            );
            setStatus(
              (['PUBLISHED', 'DRAFT', 'SCHEDULED'].includes(d.status || '')
                ? d.status
                : 'PUBLISHED') as 'PUBLISHED' | 'DRAFT' | 'SCHEDULED',
            );
            setScheduledAt(d.scheduledAt || '');
            setSoundId(d.soundId || '');
            setAllowComments(d.allowComments ?? true);
            setAllowDuet(d.allowDuet ?? true);
            setAllowStitch(d.allowStitch ?? true);
            setAllowDownload(d.allowSave ?? true);
            setIsPinned(Boolean(d.isPinned));

            const rawAsset = Array.isArray(d.assets)
              ? d.assets.find((a: any) => a.type === 'raw' || a.type === 'mp4')
              : null;
            if (rawAsset?.key) {
              setVideoSrc(
                rawAsset.key.startsWith('/')
                  ? rawAsset.key
                  : `${apiBase}/media/view?key=${encodeURIComponent(rawAsset.key)}`,
              );
            }
            if (d.thumbKey) {
              setThumbPreview(
                d.thumbKey.startsWith('/')
                  ? d.thumbKey
                  : `${apiBase}/media/view?key=${encodeURIComponent(d.thumbKey)}`,
              );
            }
          }
        }
      } catch {
      } finally {
        if (!cancelled) setLoadingDetails(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, video, accessToken, ensureAccessToken]);

  const addHashtags = (rawInput: string) => {
    const incoming = rawInput
      .split(/[\s,]+/)
      .map((t) => t.replace(/^#+/, '').trim().toLowerCase())
      .filter(Boolean);
    if (incoming.length === 0) return;
    setHashtags((prev) => Array.from(new Set([...prev, ...incoming])).slice(0, 25));
    setTagDraft('');
  };

  const removeHashtag = (tag: string) => {
    setHashtags((prev) => prev.filter((t) => t !== tag));
  };

  const handleThumbPick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      toast.error('Thumbnail must be 8 MB or smaller.');
      return;
    }
    setPendingThumbFile(file);
    setThumbPreview(URL.createObjectURL(file));
    e.target.value = '';
  };

  const handleCaptureFrame = async () => {
    const el = previewVideoRef.current;
    if (!el || el.videoWidth === 0 || el.videoHeight === 0) {
      toast.info('Play or load the preview video first to capture a frame.');
      return;
    }
    try {
      const canvas = document.createElement('canvas');
      canvas.width = el.videoWidth;
      canvas.height = el.videoHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
      if (!blob) return;
      const file = new File([blob], `thumb-${Date.now()}.jpg`, { type: 'image/jpeg' });
      setPendingThumbFile(file);
      setThumbPreview(URL.createObjectURL(file));
      toast.success('Captured frame as cover thumbnail!');
    } catch {
      toast.error('Could not capture frame from cross-origin stream; upload an image file instead.');
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!video) return;
    const token = accessToken || (await ensureAccessToken());
    if (!token) {
      toast.error('Please log in to edit your video.');
      return;
    }

    if (status === 'SCHEDULED' && !scheduledAt) {
      toast.error('Please pick a future release date & time for scheduled publishing.');
      return;
    }

    setSaving(true);
    try {
      const apiBase = getApiBase();
      if (pendingThumbFile) {
        const upRes = await fetch(`${apiBase}/videos/${encodeURIComponent(video.id)}/thumbnail-binary`, {
          method: 'POST',
          credentials: 'include',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': pendingThumbFile.type || 'image/jpeg',
            'x-filename': pendingThumbFile.name,
          },
          body: pendingThumbFile,
        });
        if (!upRes.ok) {
          toast.error('Could not upload new cover thumbnail.');
          setSaving(false);
          return;
        }
      }

      // Include any pending typed tag before saving
      const finalTags = tagDraft.trim()
        ? Array.from(
            new Set([
              ...hashtags,
              ...tagDraft
                .split(/[\s,]+/)
                .map((t) => t.replace(/^#+/, '').trim().toLowerCase())
                .filter(Boolean),
            ]),
          ).slice(0, 25)
        : hashtags;

      const payload = {
        title: title.trim() || caption.trim().slice(0, 80) || 'Untitled Video',
        caption: caption.trim(),
        hashtags: finalTags,
        visibility,
        status,
        scheduledAt: status === 'SCHEDULED' && scheduledAt ? new Date(scheduledAt).toISOString() : null,
        soundId: soundId || null,
        allowComments,
        allowDuet,
        allowStitch,
        allowDownload,
        isPinned,
      };

      const res = await fetch(`${apiBase}/videos/${encodeURIComponent(video.id)}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        toast.error('Failed to update video details.');
        setSaving(false);
        return;
      }

      const json = await res.json();
      const updated = json?.data ?? json;

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['feed'] }),
        queryClient.invalidateQueries({ queryKey: ['videos'] }),
        queryClient.invalidateQueries({ queryKey: ['video', video.id] }),
        queryClient.invalidateQueries({ queryKey: ['userVideos'] }),
      ]);

      await onSaved?.(updated);
      toast.success('Video changes saved!');
      onClose();
    } catch {
      toast.error('Error saving video details.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!video) return;
    const token = accessToken || (await ensureAccessToken());
    if (!token) return;
    setDeleting(true);
    try {
      const res = await fetch(`${getApiBase()}/videos/${encodeURIComponent(video.id)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        toast.error('Could not delete video.');
        return;
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['feed'] }),
        queryClient.invalidateQueries({ queryKey: ['videos'] }),
        queryClient.invalidateQueries({ queryKey: ['userVideos'] }),
      ]);
      await onDeleted?.(video.id);
      toast.success('Video deleted from Xhare.');
      onClose();
    } finally {
      setDeleting(false);
    }
  };

  const soundOptions: SelectOption[] = [
    { value: '', label: 'Original audio / Keep current track' },
    ...sounds.map((s) => ({
      value: s.id,
      label: `${s.title} — ${s.artist}`,
    })),
  ];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Edit video"
      description="Update title, description, #hashtags, cover thumbnail, soundtrack, visibility, and permissions."
      size="lg"
    >
      <form onSubmit={handleSave} className="max-h-[75dvh] space-y-5 overflow-y-auto pr-1 pt-2">
        {loadingDetails && (
          <p className="text-xs font-medium text-accent">Loading latest video metadata...</p>
        )}

        {/* Title & Caption */}
        <FormField label="Video title" htmlFor="edit-video-title" required>
          <input
            id="edit-video-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            className={controlClass}
            required
          />
        </FormField>

        <FormField label="Caption / description" htmlFor="edit-video-caption">
          <textarea
            id="edit-video-caption"
            rows={3}
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            maxLength={2200}
            placeholder="Write a compelling caption..."
            className={controlClass}
          />
        </FormField>

        {/* Hashtags Add & Remove Editor */}
        <div className="space-y-2 rounded-2xl border border-line bg-surface-1 p-3.5">
          <div className="flex items-center justify-between">
            <label htmlFor="edit-video-tag-input" className="text-xs font-bold uppercase tracking-wide text-fg">
              Hashtags ({hashtags.length}/25)
            </label>
            <span className="text-[11px] text-muted">Click × to remove or add tags below</span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {hashtags.length === 0 ? (
              <span className="text-xs text-muted">No hashtags yet — add one below.</span>
            ) : (
              hashtags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 rounded-full border border-accent/40 bg-accent/10 px-2.5 py-1 text-xs font-semibold text-accent"
                >
                  #{tag}
                  <button
                    type="button"
                    aria-label={`Remove #${tag}`}
                    onClick={() => removeHashtag(tag)}
                    className="ml-0.5 rounded-full p-0.5 text-muted hover:bg-black/20 hover:text-fg"
                  >
                    <Icon name="close" size={11} />
                  </button>
                </span>
              ))
            )}
          </div>

          <div className="flex gap-2 pt-1">
            <input
              id="edit-video-tag-input"
              type="text"
              value={tagDraft}
              onChange={(e) => setTagDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addHashtags(tagDraft);
                }
              }}
              placeholder="Add hashtag (e.g. tutorial, fashion)"
              className={`${controlClass} flex-1 text-xs`}
            />
            <Button type="button" size="sm" variant="secondary" onClick={() => addHashtags(tagDraft)}>
              Add tag
            </Button>
          </div>

          <div className="flex flex-wrap gap-1.5 pt-1">
            {SUGGESTED_TAGS.filter((t) => !hashtags.includes(t)).map((sTag) => (
              <button
                key={sTag}
                type="button"
                onClick={() => addHashtags(sTag)}
                className="rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-muted hover:border-primary/40 hover:text-fg"
              >
                + #{sTag}
              </button>
            ))}
          </div>
        </div>

        {/* Cover Thumbnail & Preview */}
        <div className="grid gap-4 rounded-2xl border border-line bg-surface-1 p-3.5 sm:grid-cols-[120px_1fr]">
          <div className="relative aspect-[3/4] w-[120px] overflow-hidden rounded-xl border border-line bg-black">
            {thumbPreview ? (
              <img src={thumbPreview} alt="Cover preview" className="h-full w-full object-cover" />
            ) : videoSrc ? (
              <video
                ref={previewVideoRef}
                src={`${videoSrc}#t=0.5`}
                muted
                playsInline
                preload="metadata"
                crossOrigin="anonymous"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-muted">No cover</div>
            )}
          </div>

          <div className="flex flex-col justify-between gap-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-fg">Cover Thumbnail</p>
              <p className="mt-0.5 text-xs text-muted">
                Upload a custom poster image (JPG, PNG, WebP up to 8 MB) or capture a frame. Saved straight to B2 Cloud.
              </p>
            </div>
            <input
              ref={thumbInputRef}
              type="file"
              accept="image/*"
              onChange={handleThumbPick}
              className="hidden"
            />
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                leftIcon="upload"
                onClick={() => thumbInputRef.current?.click()}
              >
                Upload cover
              </Button>
              {videoSrc && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  leftIcon="camera"
                  onClick={() => void handleCaptureFrame()}
                >
                  Capture frame
                </Button>
              )}
              {pendingThumbFile && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setPendingThumbFile(null);
                    setThumbPreview('');
                  }}
                >
                  Reset
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* Visibility, Status & Soundtrack */}
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="Visibility" htmlFor="edit-video-visibility">
            <Select
              id="edit-video-visibility"
              value={visibility}
              options={[
                { value: 'PUBLIC', label: 'Public — Everyone' },
                { value: 'FOLLOWERS', label: 'Followers / Friends only' },
                { value: 'UNLISTED', label: 'Unlisted (link only)' },
                { value: 'PRIVATE', label: 'Private (only me)' },
              ]}
              onChange={(v) => setVisibility(v as 'PUBLIC' | 'PRIVATE' | 'UNLISTED' | 'FOLLOWERS')}
            />
          </FormField>

          <FormField label="Publish Status" htmlFor="edit-video-status">
            <Select
              id="edit-video-status"
              value={status}
              options={[
                { value: 'PUBLISHED', label: 'Published (Live)' },
                { value: 'DRAFT', label: 'Draft (Hidden)' },
                { value: 'SCHEDULED', label: 'Scheduled Release' },
              ]}
              onChange={(v) => setStatus(v as 'PUBLISHED' | 'DRAFT' | 'SCHEDULED')}
            />
          </FormField>
        </div>

        {status === 'SCHEDULED' && (
          <FormField label="Scheduled publish date & time" htmlFor="edit-video-schedule">
            <SchedulePicker
              id="edit-video-schedule"
              value={scheduledAt}
              onChange={setScheduledAt}
            />
          </FormField>
        )}

        <FormField label="Sound / Background Music" htmlFor="edit-video-sound">
          <Select
            id="edit-video-sound"
            value={soundId}
            options={soundOptions}
            onChange={setSoundId}
          />
        </FormField>

        {/* Permissions & Pin */}
        <div className="divide-y divide-line rounded-2xl border border-line bg-surface-1 px-4">
          <div className="flex items-center justify-between py-2.5">
            <span className="text-xs font-semibold text-fg">Allow comments</span>
            <Toggle checked={allowComments} onChange={setAllowComments} label="Allow comments" />
          </div>
          <div className="flex items-center justify-between py-2.5">
            <span className="text-xs font-semibold text-fg">Allow Duet</span>
            <Toggle checked={allowDuet} onChange={setAllowDuet} label="Allow Duet" />
          </div>
          <div className="flex items-center justify-between py-2.5">
            <span className="text-xs font-semibold text-fg">Allow Stitch</span>
            <Toggle checked={allowStitch} onChange={setAllowStitch} label="Allow Stitch" />
          </div>
          <div className="flex items-center justify-between py-2.5">
            <span className="text-xs font-semibold text-fg">Allow viewer Download / Save</span>
            <Toggle checked={allowDownload} onChange={setAllowDownload} label="Allow download" />
          </div>
          <div className="flex items-center justify-between py-2.5">
            <span className="text-xs font-semibold text-fg">Pin to top of Profile</span>
            <Toggle checked={isPinned} onChange={setIsPinned} label="Pin video" />
          </div>
        </div>

        {/* Footer Actions: Remove & Save */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          {confirmDelete ? (
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="danger"
                size="sm"
                disabled={deleting}
                onClick={() => void handleDelete()}
              >
                {deleting ? 'Deleting...' : 'Confirm delete'}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setConfirmDelete(false)}
              >
                Keep video
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              leftIcon="trash"
              className="text-red-400 hover:text-red-300"
              onClick={() => setConfirmDelete(true)}
            >
              Remove video
            </Button>
          )}

          <div className="flex items-center gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={saving} className="rounded-full px-6">
              {saving ? 'Saving...' : 'Save changes'}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
