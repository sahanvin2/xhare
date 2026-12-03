'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { LiveStreamStatus } from '@xhare/config';
import { Avatar, Badge, Button, EmptyState, Icon, Modal, Select, controlClass, useToast } from '@xhare/ui';

import { MobileTopTabs } from '@/components/MobileTopTabs';
import { SchedulePicker } from '@/components/SchedulePicker';
import { getApiBase } from '@/lib/api-base';
import { getUserById } from '@/lib/mock/db';
import { useAuth } from '@/lib/store';
import { cn, formatCount } from '@/lib/utils';

export interface LiveCardItem {
  id: string;
  userId: string;
  title: string;
  description?: string | null;
  thumbKey?: string | null;
  thumbUrl?: string | null;
  tags?: string[];
  category?: { id: string; name: string; slug: string } | null;
  status: string;
  viewerCount: number;
  peakViewerCount?: number;
  totalViews?: number;
  likeCount: number;
  durationSeconds?: number;
  scheduledFor?: string | null;
  startedAt?: string | null;
  endedAt?: string | null;
  user?: {
    id: string;
    username: string;
    displayName: string;
    avatarKey?: string | null;
    isVerified?: boolean;
  };
}

interface LiveCategoryOption {
  id: string;
  name: string;
  slug: string;
}

function formatCountdown(targetIso?: string | null): string | null {
  if (!targetIso) return null;
  const diff = new Date(targetIso).getTime() - Date.now();
  if (Number.isNaN(diff)) return null;
  if (diff <= 0) return 'Starting soon';
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  if (days > 0) return `In ${days}d ${hours}h`;
  if (hours > 0) return `In ${hours}h ${mins}m`;
  return `In ${Math.max(1, mins)}m`;
}

function formatDurationClock(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function LiveDiscoveryClient() {
  const router = useRouter();
  const toast = useToast();
  const me = useAuth((s) => s.me);
  const accessToken = useAuth((s) => s.accessToken);
  const isLoggedIn = useAuth((s) => s.isLoggedIn);
  const ensureAccessToken = useAuth((s) => s.ensureAccessToken);

  const [tab, setTab] = useState<'active' | 'live' | 'scheduled' | 'ended'>('active');
  const [streams, setStreams] = useState<LiveCardItem[]>([]);
  const [categories, setCategories] = useState<LiveCategoryOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [nowTick, setNowTick] = useState(() => Date.now());

  const [modalOpen, setModalOpen] = useState(false);
  const [mode, setMode] = useState<'now' | 'schedule'>('now');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState<string | null>(null);
  const [scheduledAt, setScheduledAt] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [reminded, setReminded] = useState<Record<string, boolean>>({});
  const coverInputRef = useRef<HTMLInputElement>(null);

  const apiOrigin = useMemo(() => getApiBase().replace(/\/api\/v1$/, ''), []);

  const loadStreams = useCallback(async () => {
    try {
      const [liveRes, catRes] = await Promise.all([
        fetch(`${getApiBase()}/live?limit=40`, { cache: 'no-store' }),
        fetch(`${getApiBase()}/live/categories`, { cache: 'no-store' }),
      ]);
      if (liveRes.ok) {
        const raw = await liveRes.json();
        const items = (raw?.data ?? raw)?.items;
        if (Array.isArray(items)) {
          setStreams(items);
        }
      }
      if (catRes.ok) {
        const rawCat = await catRes.json();
        const catItems = (rawCat?.data ?? rawCat)?.items;
        if (Array.isArray(catItems)) {
          setCategories(catItems);
        }
      }
    } catch {}
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadStreams();
  }, [loadStreams]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    return () => {
      if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
    };
  }, [coverPreviewUrl]);

  const openModal = (targetMode: 'now' | 'schedule') => {
    setMode(targetMode);
    if (!scheduledAt) {
      const inOneHour = new Date(Date.now() + 60 * 60 * 1000);
      const local = new Date(inOneHour.getTime() - inOneHour.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16);
      setScheduledAt(local);
    }
    setModalOpen(true);
  };

  const handleCoverPick = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    if (!picked) return;
    if (!picked.type.startsWith('image/')) {
      toast.error('Please choose a JPG, PNG, or WebP cover image.');
      return;
    }
    if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
    setCoverFile(picked);
    setCoverPreviewUrl(URL.createObjectURL(picked));
  };

  const handleCreateStream = async () => {
    if (!title.trim()) {
      toast.error('Please enter a stream title.');
      return;
    }
    const token = accessToken || (await ensureAccessToken());
    if (!token && !isLoggedIn) {
      toast.info('Please sign in first to start or schedule a LIVE stream.');
      router.push('/login');
      return;
    }
    if (mode === 'schedule') {
      const dt = new Date(scheduledAt);
      if (Number.isNaN(dt.getTime()) || dt.getTime() <= Date.now() + 60_000) {
        toast.error('Scheduled LIVE time must be at least 1 minute in the future.');
        return;
      }
    }

    const parsedTags = tagsInput
      .split(/[\s,#]+/)
      .map((t) => t.trim().toLowerCase())
      .filter((t) => t.length >= 2)
      .slice(0, 10);

    setSubmitting(true);
    try {
      const endpoint = mode === 'schedule' ? '/live/schedule' : '/live';
      const res = await fetch(`${getApiBase()}${endpoint}`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim() || undefined,
          categoryId: categoryId || undefined,
          tags: parsedTags,
          ...(mode === 'schedule' ? { scheduledFor: new Date(scheduledAt).toISOString() } : {}),
        }),
      });
      const raw = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(raw?.error?.detail || raw?.message || `Could not create LIVE stream (${res.status})`);
        return;
      }
      const created = raw?.data ?? raw;

      // Upload optional cover thumbnail directly to Backblaze B2
      if (created?.id && coverFile) {
        await fetch(`${getApiBase()}/live/${encodeURIComponent(created.id)}/thumbnail-binary`, {
          method: 'POST',
          credentials: 'include',
          headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            'Content-Type': coverFile.type || 'image/jpeg',
            'X-Filename': coverFile.name || 'cover.jpg',
          },
          body: coverFile,
        }).catch(() => {});
      }

      setModalOpen(false);
      setTitle('');
      setDescription('');
      setTagsInput('');
      setCategoryId('');
      setCoverFile(null);
      if (coverPreviewUrl) {
        URL.revokeObjectURL(coverPreviewUrl);
        setCoverPreviewUrl(null);
      }

      await loadStreams();
      if (mode === 'now' && created?.id) {
        toast.success('You are LIVE on Xhare!');
        router.push(`/live/${created.id}`);
      } else {
        toast.success('Upcoming LIVE broadcast scheduled!');
        setTab('scheduled');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Network error creating stream');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteStream = async (streamId: string) => {
    const token = accessToken || (await ensureAccessToken());
    if (!token) return;
    setDeletingId(streamId);
    try {
      const res = await fetch(`${getApiBase()}/live/${encodeURIComponent(streamId)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setStreams((prev) => prev.filter((s) => s.id !== streamId));
        toast.success('Broadcast deleted cleanly.');
      } else {
        const raw = await res.json().catch(() => ({}));
        toast.error(raw?.error?.detail || 'Could not delete stream.');
      }
    } finally {
      setDeletingId(null);
    }
  };

  const liveList = streams.filter((s) => s.status === LiveStreamStatus.LIVE);
  const scheduledList = streams.filter((s) => s.status === LiveStreamStatus.SCHEDULED);
  const endedList = streams.filter((s) => s.status === LiveStreamStatus.ENDED);
  const activeList = [...liveList, ...scheduledList];

  const visible =
    tab === 'live'
      ? liveList
      : tab === 'scheduled'
        ? scheduledList
        : tab === 'ended'
          ? endedList
          : activeList;

  const categoryOptions = [
    { value: '', label: 'Select category (optional)' },
    ...categories.map((c) => ({ value: c.id, label: c.name })),
  ];

  return (
    <>
      <MobileTopTabs variant="bar" />
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2.5 text-xl sm:text-2xl font-bold text-fg">
            <img
              src="/logos/hub_live.webp"
              alt="Xhare LIVE"
              width={36}
              height={36}
              className="h-9 w-9 shrink-0 rounded-xl object-cover shadow-md"
            />
            Xhare LIVE
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-muted">
            {liveList.length} live now · {scheduledList.length} upcoming · Stream via webcam, screen share, or OBS
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" leftIcon="calendar" className="rounded-full flex-1 sm:flex-initial" onClick={() => openModal('schedule')}>
            Schedule LIVE
          </Button>
          <Button size="sm" variant="primary" leftIcon="live" className="rounded-full flex-1 sm:flex-initial" onClick={() => openModal('now')}>
            Go Live Now
          </Button>
        </div>
      </div>

      {/* Filter Pills */}
      <div className="mt-4 flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {[
          { id: 'active' as const, label: `Live & Scheduled (${activeList.length})` },
          { id: 'live' as const, label: `Live Now (${liveList.length})` },
          { id: 'scheduled' as const, label: `Upcoming Schedule (${scheduledList.length})` },
          { id: 'ended' as const, label: `Past Broadcasts (${endedList.length})` },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={cn(
              'shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-bold transition-all border',
              tab === item.id
                ? 'bg-primary text-white border-primary shadow-sm'
                : 'bg-surface-1 text-muted border-line hover:text-fg hover:bg-surface-2',
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-64 animate-pulse rounded-2xl border border-line bg-surface-1" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <div className="mt-8">
          <EmptyState
            icon="live"
            title={
              tab === 'scheduled'
                ? 'No upcoming LIVE broadcasts scheduled'
                : tab === 'ended'
                  ? 'No past LIVE broadcasts recorded'
                  : 'No active LIVE broadcasts right now'
            }
            description="Go LIVE with your camera, screen share, cover thumbnail, category, and hashtags in seconds."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button variant="primary" onClick={() => openModal('now')}>
                  Go Live Now
                </Button>
                <Button variant="secondary" onClick={() => openModal('schedule')}>
                  Schedule Event
                </Button>
              </div>
            }
          />
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((stream) => {
            const fallbackUser = getUserById(stream.userId);
            const hostName = stream.user?.displayName || fallbackUser?.displayName || 'Creator';
            const hostUsername = stream.user?.username || fallbackUser?.username || 'creator';
            const avatar = fallbackUser?.avatarUrl || '/icon.png';
            const isLive = stream.status === LiveStreamStatus.LIVE;
            const isScheduled = stream.status === LiveStreamStatus.SCHEDULED;
            const isEnded = stream.status === LiveStreamStatus.ENDED;
            const countdown = formatCountdown(stream.scheduledFor);
            const isMine = Boolean(me && me.id === stream.userId);
            const coverSrc = stream.thumbUrl
              ? stream.thumbUrl.startsWith('http')
                ? stream.thumbUrl
                : `${apiOrigin}${stream.thumbUrl}`
              : null;

            const elapsedSec = stream.startedAt
              ? isLive
                ? Math.max(0, Math.floor((nowTick - new Date(stream.startedAt).getTime()) / 1000))
                : stream.endedAt
                  ? Math.max(0, Math.floor((new Date(stream.endedAt).getTime() - new Date(stream.startedAt).getTime()) / 1000))
                  : stream.durationSeconds ?? 0
              : stream.durationSeconds ?? 0;

            return (
              <div
                key={stream.id}
                className="group overflow-hidden rounded-2xl border border-line bg-surface-1 transition-all hover:border-primary/40 hover:shadow-lg flex flex-col"
              >
                <Link
                  href={`/live/${stream.id}`}
                  className="relative aspect-video w-full bg-gradient-to-br from-surface-2 to-bg block overflow-hidden"
                >
                  {coverSrc ? (
                    <img
                      src={coverSrc}
                      alt={stream.title}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <>
                      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(254,44,85,0.22),transparent_55%),radial-gradient(circle_at_bottom_left,rgba(37,244,238,0.18),transparent_55%)]" />
                      <div className="absolute inset-0 flex items-center justify-center">
                        <Avatar src={avatar} name={hostName} size="xl" live={isLive} />
                      </div>
                    </>
                  )}
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/30" />

                  <div className="absolute left-3 top-3 flex flex-wrap items-center gap-1.5">
                    <Badge variant={isLive ? 'live' : isScheduled ? 'creator' : 'default'}>
                      {isLive ? 'LIVE' : isScheduled ? 'Scheduled' : 'Ended'}
                    </Badge>
                    {(isLive || isEnded) && elapsedSec > 0 && (
                      <span className="rounded-full bg-black/75 px-2.5 py-0.5 font-mono text-[11px] font-bold text-white backdrop-blur-sm">
                        {formatDurationClock(elapsedSec)}
                      </span>
                    )}
                    {isScheduled && countdown && (
                      <span className="rounded-full bg-black/75 px-2.5 py-0.5 text-[11px] font-bold text-white backdrop-blur-sm">
                        {countdown}
                      </span>
                    )}
                  </div>

                  {stream.category?.name && (
                    <span className="absolute right-3 top-3 rounded-full bg-black/75 px-2.5 py-0.5 text-[11px] font-semibold text-white backdrop-blur-sm">
                      {stream.category.name}
                    </span>
                  )}

                  <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-xs font-semibold text-white">
                    <span className="flex items-center gap-2 rounded-full bg-black/70 px-2.5 py-0.5 backdrop-blur-sm">
                      <span className="flex items-center gap-1">
                        <Icon name="eye" size="sm" />
                        {isLive
                          ? `${formatCount(stream.viewerCount)} watching`
                          : `${formatCount(stream.totalViews ?? stream.viewerCount)} views`}
                      </span>
                      <span className="opacity-50">·</span>
                      <span className="text-rose-400">♥ {formatCount(stream.likeCount)}</span>
                    </span>
                  </div>
                </Link>

                <div className="flex flex-1 flex-col justify-between p-4 gap-3">
                  <div>
                    <Link href={`/live/${stream.id}`} className="block">
                      <p className="line-clamp-1 text-base font-bold text-fg group-hover:text-primary transition-colors">
                        {stream.title}
                      </p>
                      <p className="mt-0.5 text-xs text-muted">
                        {hostName} · @{hostUsername}
                      </p>
                      {isScheduled && stream.scheduledFor && (
                        <p className="mt-1.5 text-[11px] font-medium text-accent">
                          Starts {new Date(stream.scheduledFor).toLocaleString()}
                        </p>
                      )}
                    </Link>

                    {Array.isArray(stream.tags) && stream.tags.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {stream.tags.slice(0, 4).map((t) => (
                          <span
                            key={t}
                            className="rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[10px] font-semibold text-muted"
                          >
                            #{t}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-line/60">
                    {isScheduled ? (
                      <>
                        {isMine ? (
                          <Link href={`/live/${stream.id}`} className="flex-1">
                            <Button size="sm" variant="primary" className="w-full">
                              Open Host Stage
                            </Button>
                          </Link>
                        ) : (
                          <Button
                            size="sm"
                            variant={reminded[stream.id] ? 'secondary' : 'primary'}
                            onClick={() => {
                              setReminded((prev) => ({ ...prev, [stream.id]: !prev[stream.id] }));
                              toast.success(
                                reminded[stream.id]
                                  ? 'Reminder removed'
                                  : `We will notify you before @${hostUsername} goes live!`,
                              );
                            }}
                          >
                            {reminded[stream.id] ? 'Reminded' : 'Remind me'}
                          </Button>
                        )}
                        <Link href={`/live/${stream.id}`} className="text-xs font-semibold text-muted hover:text-fg">
                          Waiting Room →
                        </Link>
                      </>
                    ) : (
                      <Link href={`/live/${stream.id}`} className="flex-1">
                        <Button size="sm" variant={isLive ? 'primary' : 'secondary'} className="w-full">
                          {isMine && isLive ? 'Manage Broadcast' : isLive ? 'Join Live Stream' : 'View Session'}
                        </Button>
                      </Link>
                    )}

                    {isMine && (
                      <button
                        type="button"
                        disabled={deletingId === stream.id}
                        onClick={() => void handleDeleteStream(stream.id)}
                        aria-label="Delete broadcast"
                        title="Delete broadcast"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line text-muted hover:border-danger hover:text-danger disabled:opacity-50"
                      >
                        <Icon name="trash" size="sm" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Go Live / Schedule LIVE Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={mode === 'now' ? 'Go Live on Xhare' : 'Schedule Upcoming LIVE'}
        description="Broadcast directly with your camera & microphone, screen share, or streaming software (OBS)."
        size="full"
        className="max-w-2xl border border-line bg-bg shadow-2xl"
      >
        <div className="space-y-4">
          <div className="flex rounded-xl border border-line bg-surface-2 p-1">
            <button
              type="button"
              onClick={() => setMode('now')}
              className={cn(
                'flex-1 rounded-lg py-2 text-xs font-bold transition-all',
                mode === 'now' ? 'bg-primary text-white shadow' : 'text-muted hover:text-fg',
              )}
            >
              Go Live Now
            </button>
            <button
              type="button"
              onClick={() => setMode('schedule')}
              className={cn(
                'flex-1 rounded-lg py-2 text-xs font-bold transition-all',
                mode === 'schedule' ? 'bg-primary text-white shadow' : 'text-muted hover:text-fg',
              )}
            >
              Schedule Date &amp; Time
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <label className="text-xs font-semibold text-fg" htmlFor="live-title-input">
                Broadcast Title *
              </label>
              <input
                id="live-title-input"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={120}
                placeholder="e.g. Behind the scenes + live Q&A with fans!"
                className={controlClass}
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold text-fg" htmlFor="live-category-select">
                Category
              </label>
              <Select
                id="live-category-select"
                value={categoryId}
                options={categoryOptions}
                onChange={setCategoryId}
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold text-fg" htmlFor="live-tags-input">
                Tags / Hashtags
              </label>
              <input
                id="live-tags-input"
                type="text"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="e.g. #music, #qna, #gaming"
                className={controlClass}
              />
            </div>
          </div>

          {/* Cover Thumbnail Upload */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-fg">Cover Thumbnail (optional)</p>
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface-1 p-3">
              {coverPreviewUrl ? (
                <img
                  src={coverPreviewUrl}
                  alt="Cover preview"
                  className="h-16 w-28 rounded-lg border border-line object-cover"
                />
              ) : (
                <div className="flex h-16 w-28 items-center justify-center rounded-lg border border-dashed border-line bg-surface-2 text-[11px] text-muted">
                  No cover yet
                </div>
              )}
              <div className="flex flex-col gap-1.5">
                <input
                  ref={coverInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleCoverPick}
                  className="sr-only"
                  aria-label="Upload LIVE cover thumbnail"
                />
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    leftIcon="image"
                    onClick={() => coverInputRef.current?.click()}
                  >
                    {coverFile ? 'Change Cover' : 'Choose Cover Image'}
                  </Button>
                  {coverFile && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setCoverFile(null);
                        if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
                        setCoverPreviewUrl(null);
                      }}
                    >
                      Remove
                    </Button>
                  )}
                </div>
                <p className="text-[11px] text-muted">
                  Optional — if left blank, Xhare captures a live frame snapshot automatically when you turn on your camera or screen.
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-semibold text-fg" htmlFor="live-desc-input">
              Topic / Welcome Note (optional)
            </label>
            <textarea
              id="live-desc-input"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={500}
              placeholder="Tell viewers what to expect..."
              className={cn(controlClass, 'resize-none')}
            />
          </div>

          {mode === 'schedule' && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-fg">Select Launch Date &amp; Time</p>
              <SchedulePicker value={scheduledAt} onChange={setScheduledAt} compact />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-line">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" loading={submitting} onClick={handleCreateStream}>
              {mode === 'now' ? 'Start LIVE Broadcast' : 'Schedule LIVE'}
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
