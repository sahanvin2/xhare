'use client';

import { useEffect, useState } from 'react';
import { Button, Icon, Modal, Select, useToast } from '@xhare/ui';
import { RichTextEditorField } from './RichTextEditorField';
import { getApiBase } from '@/lib/api-base';
import type {
  DiscoveryTopicItem,
  PickerVideoItem,
  PostAttachmentItem,
  XharePostItem,
} from '@/lib/post-types';
import { useAuth } from '@/lib/store';
import { cn, formatDuration } from '@/lib/utils';

interface PostEditorModalProps {
  open: boolean;
  onClose: () => void;
  /** Pass `null` to create a brand-new post, or an existing `XharePostItem` to edit. */
  post?: XharePostItem | null;
  defaultKind?: 'ARTICLE' | 'VIDEO_POST' | 'RESOURCE';
  communityId?: string | null;
  communitySlug?: string | null;
  communityCategory?: string | null;
  requirePostApproval?: boolean;
  initialIsCollab?: boolean;
  onSaved: (saved: XharePostItem) => void;
}

const RESOURCE_KINDS = ['Preset', 'Software', '3D Model', 'Course', 'Document', 'Audio', 'Other'];

/**
 * Unified Industrial Studio Post Composer & Editor Modal (`size="xl"`).
 * Used across `/posts`, `/posts/[id]`, `For You`, and `/communities` for both creating
 * and editing Articles, Video Posts, and Resource Packs with rich typography, font styles,
 * inline images, hyperlinks, video attachments, and external download vaults.
 */
export function PostEditorModal({
  open,
  onClose,
  post = null,
  defaultKind = 'ARTICLE',
  communityId = null,
  communitySlug = null,
  communityCategory = null,
  requirePostApproval = false,
  initialIsCollab = false,
  onSaved,
}: PostEditorModalProps) {
  const isEditing = Boolean(post?.id);
  const toast = useToast();
  const me = useAuth((s) => s.me);
  const accessToken = useAuth((s) => s.accessToken);
  const ensureAccessToken = useAuth((s) => s.ensureAccessToken);

  const [kind, setKind] = useState<'ARTICLE' | 'VIDEO_POST' | 'RESOURCE'>(defaultKind);
  const [isCollabMode, setIsCollabMode] = useState(initialIsCollab);
  const [collabType, setCollabType] = useState<'VIDEO_COLLAB' | 'CO_ARTICLE'>('VIDEO_COLLAB');
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState(communityCategory || 'Technology');
  const [tagsText, setTagsText] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [uploadingCover, setUploadingCover] = useState(false);
  const [mediaPosition, setMediaPosition] = useState<'TOP' | 'BOTTOM'>('TOP');
  const [commentsDisabled, setCommentsDisabled] = useState(false);

  const [selectedVideo, setSelectedVideo] = useState<{
    id: string;
    url: string;
    title: string;
    posterUrl?: string;
  } | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerScope, setPickerScope] = useState<'all' | 'mine' | 'saved'>('all');
  const [pickerQuery, setPickerQuery] = useState('');
  const [pickerVideos, setPickerVideos] = useState<PickerVideoItem[]>([]);
  const [loadingVideos, setLoadingVideos] = useState(false);

  const [topicOptions, setTopicOptions] = useState<Array<{ slug: string; name: string }>>([]);

  const [attachments, setAttachments] = useState<PostAttachmentItem[]>([]);
  const [newAttLabel, setNewAttLabel] = useState('');
  const [newAttUrl, setNewAttUrl] = useState('');
  const [newAttSize, setNewAttSize] = useState('');
  const [newAttType, setNewAttType] = useState('Preset');

  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (post) {
      setKind(
        post.kind === 'VIDEO_POST' ? 'VIDEO_POST' : post.kind === 'RESOURCE' ? 'RESOURCE' : 'ARTICLE',
      );
      setTitle(post.title || '');
      setSubtitle(post.subtitle || '');
      setBody(post.body || '');
      setCategory(post.category || 'General');
      setTagsText((post.tags || []).join(', '));
      setCoverUrl(post.coverUrl || '');
      setMediaPosition(post.mediaPosition === 'BOTTOM' ? 'BOTTOM' : 'TOP');
      setCommentsDisabled(Boolean(post.commentsDisabled));
      setSelectedVideo(
        post.videoUrl || post.videoId
          ? {
              id: post.videoId || '',
              url: post.videoUrl || '',
              title: post.videoTitle || 'Attached XHARE Video',
              posterUrl: post.videoPosterUrl || undefined,
            }
          : null,
      );
      setAttachments(Array.isArray(post.attachments) ? post.attachments : []);
      setIsCollabMode(Boolean((post as any).isCollab));
      setCollabType((post as any).collabType === 'CO_ARTICLE' ? 'CO_ARTICLE' : 'VIDEO_COLLAB');
      setPickerOpen(false);
    } else {
      setKind(defaultKind);
      setIsCollabMode(Boolean(communityId && initialIsCollab));
      setCollabType('VIDEO_COLLAB');
      setTitle('');
      setSubtitle('');
      setBody('');
      setCategory(communityCategory || 'Technology');
      setTagsText('');
      setCoverUrl('');
      setMediaPosition('TOP');
      setCommentsDisabled(false);
      setSelectedVideo(null);
      setAttachments([]);
      setPickerOpen(Boolean(communityId || defaultKind === 'VIDEO_POST'));
    }
    setPickerScope('all');
    setPickerQuery('');
    setNewAttLabel('');
    setNewAttUrl('');
    setNewAttSize('');
  }, [open, post, defaultKind, communityId, communityCategory, initialIsCollab]);

  useEffect(() => {
    if (!open) return;
    fetch(`${getApiBase()}/topics?lang=en`, { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((raw) => {
        const data = raw?.data ?? raw;
        const domains = (data?.domains || []) as DiscoveryTopicItem[];
        const opts: Array<{ slug: string; name: string }> = [];
        for (const d of domains) {
          opts.push({ slug: d.slug, name: d.name });
          for (const c of d.children || []) {
            opts.push({ slug: c.slug, name: `${d.name} · ${c.name}` });
          }
        }
        setTopicOptions(opts);
      })
      .catch(() => {});
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setLoadingVideos(true);
    const qs = new URLSearchParams({ scope: pickerScope });
    if (pickerQuery.trim()) qs.set('q', pickerQuery.trim());
    const loadPicker = async () => {
      const token = accessToken || (me ? await ensureAccessToken() : null);
      fetch(`${getApiBase()}/posts/video-picker?${qs.toString()}`, {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((raw) => {
          if (!alive || !raw) return;
          const data = raw?.data ?? raw;
          setPickerVideos(Array.isArray(data?.items) ? data.items : []);
        })
        .catch(() => {})
        .finally(() => {
          if (alive) setLoadingVideos(false);
        });
    };
    void loadPicker();
    return () => {
      alive = false;
    };
  }, [open, pickerScope, pickerQuery, me, accessToken, ensureAccessToken]);

  const handleUploadCover = async (file: File | null) => {
    if (!file) return;
    setUploadingCover(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const token = accessToken || (await ensureAccessToken());
      const res = await fetch(`${getApiBase()}/media/upload`, {
        method: 'POST',
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: fd,
      });
      if (!res.ok) {
        const errRaw = await res.json().catch(() => ({}));
        throw new Error(errRaw?.error?.detail || errRaw?.message || 'Could not upload cover image');
      }
      const raw = await res.json();
      const data = raw?.data ?? raw;
      const url =
        data?.url || (data?.key ? `${getApiBase()}/media/view?key=${encodeURIComponent(data.key)}` : '');
      if (url) {
        setCoverUrl(url);
        toast.success('Cover image uploaded');
      } else {
        throw new Error('Missing image URL in response');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not upload cover image');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleAddAttachment = () => {
    const url = newAttUrl.trim();
    if (!/^https?:\/\//i.test(url)) {
      toast.error('Please enter a valid https:// download link.');
      return;
    }
    const label = newAttLabel.trim() || 'External Resource';
    setAttachments((prev) => [
      ...prev,
      {
        id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        label,
        url,
        provider: 'DIRECT',
        fileSize: newAttSize.trim() || undefined,
        fileType: newAttType,
        downloads: 0,
      },
    ]);
    setNewAttLabel('');
    setNewAttUrl('');
    setNewAttSize('');
  };

  const handleSave = async () => {
    if (!me) {
      toast.info('Please log in to publish or edit posts.');
      return;
    }
    if (!title.trim()) {
      toast.error('Headline is required.');
      return;
    }
    if (!body.trim() && !selectedVideo && attachments.length === 0) {
      toast.error('Please write content, attach a video, or add a resource link.');
      return;
    }

    setSaving(true);
    try {
      const pendingAtt: PostAttachmentItem | null = /^https?:\/\//i.test(newAttUrl.trim())
        ? {
            id: `att_${Date.now()}`,
            label: newAttLabel.trim() || 'External Resource',
            url: newAttUrl.trim(),
            provider: 'DIRECT',
            fileSize: newAttSize.trim() || undefined,
            fileType: newAttType,
            downloads: 0,
          }
        : null;
      const finalAttachments = pendingAtt ? [...attachments, pendingAtt] : attachments;
      const tags = tagsText
        .split(',')
        .map((t) => t.replace(/^#/, '').trim())
        .filter(Boolean);

      const token = accessToken || (await ensureAccessToken());
      const resolvedKind =
        communityId && isCollabMode
          ? 'COLLAB'
          : selectedVideo && kind === 'ARTICLE'
            ? 'VIDEO_POST'
            : kind;

      if (isEditing && post) {
        const res = await fetch(`${getApiBase()}/posts/${encodeURIComponent(post.id)}`, {
          method: 'PATCH',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            kind: resolvedKind,
            title: title.trim(),
            subtitle: subtitle.trim(),
            body: body.trim(),
            category: category.trim() || 'General',
            tags,
            coverUrl: coverUrl.trim(),
            mediaPosition,
            videoId: selectedVideo?.id || null,
            videoUrl: selectedVideo?.url || null,
            videoTitle: selectedVideo?.title || null,
            videoPosterUrl: selectedVideo?.posterUrl || null,
            attachments: finalAttachments,
            commentsDisabled,
          }),
        });
        if (!res.ok) {
          const errRaw = await res.json().catch(() => ({}));
          toast.error(errRaw?.error?.detail || errRaw?.message || 'Could not save changes.');
          return;
        }
        const raw = await res.json();
        onSaved((raw?.data ?? raw) as XharePostItem);
        toast.success('Post updated');
        onClose();
      } else {
        const endpoint = communityId
          ? `${getApiBase()}/communities/${encodeURIComponent(communityId)}/posts`
          : `${getApiBase()}/posts`;
        const res = await fetch(endpoint, {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            authorId: me.id,
            userId: me.id,
            kind: resolvedKind,
            title: title.trim(),
            subtitle: subtitle.trim(),
            body: body.trim(),
            category:
              communityId && isCollabMode
                ? 'Collab Project'
                : category.trim() || communityCategory || 'General',
            tags,
            isCollab: Boolean(communityId && isCollabMode),
            collabType: communityId && isCollabMode ? collabType : undefined,
            coverUrl: coverUrl.trim() || selectedVideo?.posterUrl || undefined,
            mediaPosition,
            videoId: selectedVideo?.id || undefined,
            videoUrl: selectedVideo?.url || undefined,
            videoTitle: selectedVideo?.title || undefined,
            videoPosterUrl: selectedVideo?.posterUrl || undefined,
            attachments: finalAttachments,
            commentsDisabled,
          }),
        });
        if (!res.ok) {
          const errRaw = await res.json().catch(() => ({}));
          toast.error(errRaw?.error?.detail || errRaw?.message || 'Could not publish post.');
          return;
        }
        const raw = await res.json();
        const saved = (raw?.data ?? raw) as XharePostItem;
        onSaved(saved);
        toast.success(
          (saved as any)?.moderationStatus === 'PENDING'
            ? 'Submitted to Community Moderators for approval!'
            : isCollabMode
              ? 'Open Collaboration published!'
              : communityId
                ? `Published in r/${communitySlug || 'community'}!`
                : 'Post published',
        );
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        isEditing
          ? 'Edit Post & Media'
          : communityId
            ? isCollabMode
              ? `Start Collaboration in r/${communitySlug || 'community'}`
              : `Create Post in r/${communitySlug || 'community'}`
            : 'Create Post & Article'
      }
      description="Format with multiple font styles, headings, bold/underline, inline images, tracked links, XHARE videos, and downloadable resources."
      size="xl"
    >
      <div className="flex max-h-[80vh] flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto pr-1">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.28fr_0.72fr]">
            {/* LEFT COLUMN: Post Type, Headline, Summary, Topic, Tags & Industrial Rich Editor */}
            <div className="space-y-4">
              {communityId && !isEditing && (
                <div className="space-y-2.5 rounded-2xl border border-line bg-surface-2/50 p-3">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setIsCollabMode(false)}
                      className={cn(
                        'h-10 rounded-xl border text-xs font-bold transition-all',
                        !isCollabMode
                          ? 'border-primary bg-primary text-white shadow-sm'
                          : 'border-line bg-surface-1 text-muted hover:text-fg',
                      )}
                    >
                      Community Post / Article / Video
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsCollabMode(true)}
                      className={cn(
                        'h-10 rounded-xl border text-xs font-bold transition-all',
                        isCollabMode
                          ? 'border-primary bg-primary text-white shadow-sm'
                          : 'border-line bg-surface-1 text-muted hover:text-fg',
                      )}
                    >
                      Open Collaboration
                    </button>
                  </div>
                  {isCollabMode && (
                    <Select
                      value={collabType}
                      onChange={(v) => setCollabType(v as 'VIDEO_COLLAB' | 'CO_ARTICLE')}
                      options={[
                        { value: 'VIDEO_COLLAB', label: 'Video Production Collaboration' },
                        { value: 'CO_ARTICLE', label: 'Co-Authored Article / Subtitle Project' },
                      ]}
                    />
                  )}
                  {requirePostApproval && (
                    <p className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] font-semibold text-amber-300">
                      This community requires Moderator/Admin approval before new posts go public.
                    </p>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex rounded-full border border-line bg-surface-2 p-1">
                  {(
                    [
                      { id: 'ARTICLE', label: 'Article', icon: 'article' },
                      { id: 'VIDEO_POST', label: 'Video Post', icon: 'play' },
                      { id: 'RESOURCE', label: 'Resource Pack', icon: 'download' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setKind(opt.id)}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors',
                        kind === opt.id ? 'bg-primary text-white shadow-sm' : 'text-muted hover:text-fg',
                      )}
                    >
                      <Icon name={opt.icon} size={13} />
                      {opt.label}
                    </button>
                  ))}
                </div>

                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-muted">
                  <input
                    type="checkbox"
                    checked={!commentsDisabled}
                    onChange={(e) => setCommentsDisabled(!e.target.checked)}
                    className="h-4 w-4 accent-primary"
                  />
                  Allow comments
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-bold text-fg">Headline *</label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Write a compelling headline..."
                    className="h-11 w-full rounded-xl border border-line bg-surface-2 px-3.5 text-sm font-semibold text-fg focus:border-accent focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-bold text-fg">Short Summary / Subtitle</label>
                  <input
                    type="text"
                    value={subtitle}
                    onChange={(e) => setSubtitle(e.target.value)}
                    placeholder="Optional one-line summary..."
                    className="h-10 w-full rounded-xl border border-line bg-surface-2 px-3.5 text-sm text-fg focus:border-accent focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-fg">Topic / Category</label>
                  <Select
                    options={[
                      ...(category && !topicOptions.some((t) => t.slug === category || t.name === category)
                        ? [{ value: category, label: category }]
                        : []),
                      ...topicOptions.map((t) => ({ value: t.name || t.slug, label: t.name || t.slug })),
                    ]}
                    value={category}
                    onChange={(val) => setCategory(val)}
                    placeholder="Select category..."
                    className="w-full"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-fg">Tags (comma separated)</label>
                  <input
                    type="text"
                    value={tagsText}
                    onChange={(e) => setTagsText(e.target.value)}
                    placeholder="cinema, tutorial, coding, srilanka"
                    className="h-10 w-full rounded-xl border border-line bg-surface-2 px-3.5 text-xs text-fg focus:border-accent focus:outline-none"
                  />
                </div>
              </div>

              {/* Industrial Moodle-Style Rich Text Editor */}
              <RichTextEditorField value={body} onChange={setBody} rows={10} />
            </div>

            {/* RIGHT COLUMN: Attached Video, Cover Artwork & External Download Vault */}
            <div className="space-y-4">
              <div className="space-y-2.5 rounded-2xl border border-line bg-surface-2/40 p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-fg">Attached XHARE Video</span>
                  <button
                    type="button"
                    onClick={() => setPickerOpen((o) => !o)}
                    className="text-xs font-bold text-primary hover:underline"
                  >
                    {pickerOpen
                      ? 'Hide Picker'
                      : selectedVideo
                        ? 'Change Video'
                        : `+ Browse Site Videos (${pickerVideos.length})`}
                  </button>
                </div>

                {selectedVideo ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2.5 rounded-xl border border-line bg-surface-1 p-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        {selectedVideo.posterUrl ? (
                          <img
                            src={selectedVideo.posterUrl}
                            alt={selectedVideo.title}
                            className="h-11 w-16 shrink-0 rounded-lg object-cover bg-black"
                          />
                        ) : (
                          <span className="flex h-11 w-16 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-primary">
                            <Icon name="play" size="sm" />
                          </span>
                        )}
                        <p className="truncate text-xs font-bold text-fg">{selectedVideo.title}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedVideo(null)}
                        className="shrink-0 rounded-lg px-2 py-1 text-[11px] font-bold text-red-400 hover:bg-red-500/10"
                      >
                        Remove
                      </button>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-muted">
                      <span>Video placement:</span>
                      <div className="inline-flex rounded-lg border border-line bg-surface-1 p-0.5 font-bold">
                        {(['TOP', 'BOTTOM'] as const).map((pos) => (
                          <button
                            key={pos}
                            type="button"
                            onClick={() => setMediaPosition(pos)}
                            className={cn(
                              'rounded-md px-2 py-0.5 text-[10px]',
                              mediaPosition === pos ? 'bg-primary text-white' : 'text-muted hover:text-fg',
                            )}
                          >
                            {pos === 'TOP' ? 'Top' : 'Bottom'}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="rounded-xl border border-dashed border-line px-3 py-3 text-xs text-muted">
                    Attach any playable video from the site or your uploads.
                  </p>
                )}

                {pickerOpen && (
                  <div className="space-y-2 border-t border-line pt-3">
                    <div className="inline-flex rounded-xl border border-line bg-surface-1 p-0.5 text-[11px] font-bold">
                      {(
                        [
                          { id: 'all', label: 'All Site' },
                          { id: 'mine', label: 'Mine' },
                          { id: 'saved', label: 'Saved' },
                        ] as const
                      ).map((sc) => (
                        <button
                          key={sc.id}
                          type="button"
                          onClick={() => setPickerScope(sc.id)}
                          className={cn(
                            'rounded-lg px-2.5 py-1 transition-colors',
                            pickerScope === sc.id ? 'bg-primary text-white' : 'text-muted hover:text-fg',
                          )}
                        >
                          {sc.label}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={pickerQuery}
                      onChange={(e) => setPickerQuery(e.target.value)}
                      placeholder="Search XHARE videos by title or @creator..."
                      className="h-9 w-full rounded-xl border border-line bg-surface-1 px-3 text-xs text-fg focus:border-fg/40 focus:outline-none"
                    />
                    {loadingVideos ? (
                      <p className="text-xs text-muted">Loading site videos...</p>
                    ) : pickerVideos.length === 0 ? (
                      <p className="py-3 text-center text-xs text-muted">No matching videos found.</p>
                    ) : (
                      <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                        {pickerVideos.map((v) => {
                          const isPicked = selectedVideo?.id === v.id;
                          return (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => {
                                setSelectedVideo({
                                  id: v.id,
                                  url: v.videoUrl || '',
                                  title: v.title,
                                  posterUrl: v.thumbUrl || undefined,
                                });
                                if (!coverUrl.trim() && v.thumbUrl) {
                                  setCoverUrl(v.thumbUrl);
                                }
                                setPickerOpen(false);
                              }}
                              className={cn(
                                'flex w-full items-center gap-2.5 rounded-xl border p-2 text-left transition-colors',
                                isPicked
                                  ? 'border-primary bg-primary/10'
                                  : 'border-line bg-surface-1 hover:border-fg/40',
                              )}
                            >
                              <img
                                src={v.thumbUrl || '/images/og-image.jpg'}
                                alt={v.title}
                                className="h-10 w-16 shrink-0 rounded-lg object-cover bg-black"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-xs font-bold text-fg">{v.title}</p>
                                <p className="text-[10px] text-muted">
                                  @{v.author.username} · {formatDuration(v.durationMs)}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Cover Artwork */}
              <div className="space-y-2.5 rounded-2xl border border-line bg-surface-2/40 p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-fg">Hero Cover Image</span>
                  {coverUrl && (
                    <button
                      type="button"
                      onClick={() => setCoverUrl('')}
                      className="text-[11px] font-bold text-red-400 hover:underline"
                    >
                      Clear cover
                    </button>
                  )}
                </div>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={coverUrl}
                    onChange={(e) => setCoverUrl(e.target.value)}
                    placeholder="https://... or upload"
                    className="h-9 min-w-0 flex-1 rounded-xl border border-line bg-surface-1 px-3 text-xs text-fg focus:border-accent focus:outline-none"
                  />
                  <label className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-line bg-surface-1 px-3 text-xs font-bold text-fg hover:border-accent">
                    <Icon name="upload" size={12} />
                    {uploadingCover ? '...' : 'Upload'}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => void handleUploadCover(e.target.files?.[0] ?? null)}
                    />
                  </label>
                </div>
                {coverUrl ? (
                  <img
                    src={coverUrl}
                    alt="Cover preview"
                    className="h-24 w-full rounded-xl border border-line object-cover"
                  />
                ) : (
                  <p className="text-[11px] text-muted">
                    Displayed cleanly at the top of your article (auto-deduplicated if a video is attached).
                  </p>
                )}
              </div>

              {/* External Resource Vault */}
              <div className="space-y-2.5 rounded-2xl border border-line bg-surface-2/40 p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-fg">
                    Attached Files &amp; Links ({attachments.length})
                  </span>
                  <span className="text-[10px] text-muted">Tracked in Studio CTR</span>
                </div>

                {attachments.length > 0 && (
                  <div className="space-y-1.5">
                    {attachments.map((att) => (
                      <div
                        key={att.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-1 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-bold text-fg">{att.label}</p>
                          <p className="truncate text-[10px] text-muted">
                            {att.fileType || 'File'} {att.fileSize ? `· ${att.fileSize}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== att.id))}
                          className="shrink-0 text-xs font-bold text-red-400 hover:underline"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    value={newAttLabel}
                    onChange={(e) => setNewAttLabel(e.target.value)}
                    placeholder="Title (e.g. Project Files)"
                    className="h-9 rounded-xl border border-line bg-surface-1 px-3 text-xs text-fg focus:border-accent focus:outline-none"
                  />
                  <input
                    type="url"
                    value={newAttUrl}
                    onChange={(e) => setNewAttUrl(e.target.value)}
                    placeholder="https://drive.google.com/..."
                    className="h-9 rounded-xl border border-line bg-surface-1 px-3 text-xs text-fg focus:border-accent focus:outline-none"
                  />
                  <input
                    type="text"
                    value={newAttSize}
                    onChange={(e) => setNewAttSize(e.target.value)}
                    placeholder="Size (e.g. 42 MB)"
                    className="h-9 rounded-xl border border-line bg-surface-1 px-3 text-xs text-fg focus:border-accent focus:outline-none"
                  />
                  <div className="w-32 shrink-0">
                    <Select
                      options={RESOURCE_KINDS.map((k) => ({ value: k, label: k }))}
                      value={newAttType}
                      onChange={(val) => setNewAttType(val)}
                      className="w-full"
                    />
                  </div>
                </div>
                <Button size="sm" variant="secondary" onClick={handleAddAttachment} className="rounded-full">
                  + Add Attached Link
                </Button>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-4 flex shrink-0 items-center justify-end gap-2.5 border-t border-line pt-4">
          <Button variant="ghost" onClick={onClose} className="rounded-full">
            Cancel
          </Button>
          <Button
            variant="primary"
            loading={saving}
            onClick={() => void handleSave()}
            className="rounded-full px-6"
          >
            {isEditing
              ? 'Save All Changes'
              : communityId && isCollabMode
                ? 'Launch Collaboration'
                : communityId
                  ? 'Publish to Community'
                  : 'Publish Post'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
