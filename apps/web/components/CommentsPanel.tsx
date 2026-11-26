'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, TouchEvent as ReactTouchEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import {
  Button,
  Composer,
  CommentThread,
  IconButton,
  Tabs,
  useToast,
  type CommentAuthor,
  type CommentData,
  type MentionSuggestion,
} from '@xhare/ui';

import { EditVideoModal } from './EditVideoModal';
import { GiftModal } from './GiftModal';
import { AddToPlaylistModal } from './PlaylistModal';
import {
  buildOptimisticComment,
  insertReplyInTree,
  postCommentToApi,
  toggleCommentLikeApi,
  updateCommentLikeInTree,
} from '@/lib/comment-tree';
import { useComments, useUserPlaylists, useVideo } from '@/lib/hooks';
import { users } from '@/lib/mock/data';
import { getUserById, listVideosByUser } from '@/lib/mock/db';
import { useAuth, useUI } from '@/lib/store';
import { cn, formatCount } from '@/lib/utils';
import { VideoGridCard } from './VideoGridCard';

/**
 * Responsive comments drawer:
 * - Mobile (`< md`): slides up cleanly from bottom like ShareSheet (74dvh rounded-t-3xl drawer).
 * - Desktop (`md:`): preserves crisp right-side 420px slide-over drawer.
 * Supports unlimited multi-level threaded replies ("one under one") & comment likes.
 */
export function CommentsPanel() {
  const queryClient = useQueryClient();
  const videoId = useUI((state) => state.activeCommentVideoId);
  const setVideoId = useUI((state) => state.setActiveCommentVideoId);
  const me = useAuth((state) => state.me);
  const accessToken = useAuth((state) => state.accessToken);
  const ensureAccessToken = useAuth((state) => state.ensureAccessToken);
  const toast = useToast();

  const { data: video } = useVideo(videoId ?? '');
  const { data: serverComments } = useComments(videoId);

  const [tab, setTab] = useState('comments');
  const [sort, setSort] = useState<'top' | 'newest'>('top');
  const [draft, setDraft] = useState('');
  const [giftOpen, setGiftOpen] = useState(false);
  const [playlistOpen, setPlaylistOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [treeState, setTreeState] = useState<CommentData[]>([]);
  const { data: myPlaylists = [], refetch: refetchPlaylists } = useUserPlaylists(me?.id ?? 'usr_sahan');

  useEffect(() => {
    setTreeState(serverComments ?? []);
  }, [serverComments, videoId]);

  const open = Boolean(videoId);
  const author = video ? getUserById(video.authorId) : null;

  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ y: number; ts: number } | null>(null);
  const scrollBodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDragY(0);
    setDragging(false);
    dragStartRef.current = null;
  }, [open, videoId]);

  const startMobileDrag = (clientY: number) => {
    if (typeof window !== 'undefined' && window.innerWidth >= 768) return;
    dragStartRef.current = { y: clientY, ts: Date.now() };
    setDragging(true);
  };

  const moveMobileDrag = (clientY: number) => {
    if (!dragStartRef.current) return;
    const delta = Math.max(0, clientY - dragStartRef.current.y);
    setDragY(delta);
  };

  const endMobileDrag = (clientY: number) => {
    if (!dragStartRef.current) return;
    const delta = Math.max(0, clientY - dragStartRef.current.y);
    const dt = Math.max(1, Date.now() - dragStartRef.current.ts);
    const velocity = delta / dt;
    dragStartRef.current = null;
    setDragging(false);
    if (delta > 95 || velocity > 0.45) {
      setDragY(0);
      setVideoId(null);
    } else {
      setDragY(0);
    }
  };

  const onHeaderPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (typeof window !== 'undefined' && window.innerWidth >= 768) return;
    if ((e.target as HTMLElement)?.closest('button')) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    startMobileDrag(e.clientY);
  };

  const onBodyTouchStart = (e: ReactTouchEvent<HTMLDivElement>) => {
    if (typeof window !== 'undefined' && window.innerWidth >= 768) return;
    if ((e.currentTarget?.scrollTop ?? 0) <= 0 && e.touches[0]) {
      dragStartRef.current = { y: e.touches[0].clientY, ts: Date.now() };
    }
  };

  const onBodyTouchMove = (e: ReactTouchEvent<HTMLDivElement>) => {
    if (!dragStartRef.current || !e.touches[0]) return;
    const delta = e.touches[0].clientY - dragStartRef.current.y;
    if (delta > 8 && (e.currentTarget?.scrollTop ?? 0) <= 0) {
      setDragging(true);
      setDragY(delta);
    }
  };

  const onBodyTouchEnd = (e: ReactTouchEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    const endY = e.changedTouches[0]?.clientY ?? dragStartRef.current.y;
    if (dragging) endMobileDrag(endY);
    else dragStartRef.current = null;
  };

  const sorted = useMemo(() => {
    const base = [...treeState];
    if (sort === 'top') {
      base.sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.likeCount - a.likeCount);
    }
    return base;
  }, [treeState, sort]);

  const creatorVideos = useMemo(() => (video ? listVideosByUser(video.authorId) : []), [video]);

  const mentionSuggestions = useMemo<MentionSuggestion[]>(
    () =>
      users.map((u) => ({
        id: u.id,
        username: u.username,
        displayName: u.displayName,
        avatarUrl: u.avatarUrl,
        verified: u.verified,
      })),
    [],
  );

  const submitComment = async () => {
    const text = draft.trim();
    if (!text || !videoId) return;

    let savedId = `cmt_${Date.now()}`;
    try {
      const saved = await postCommentToApi({
        videoId,
        body: text,
        accessToken,
        ensureAccessToken,
      });
      if (saved?.id) savedId = saved.id;
    } catch {}

    const nextComment = buildOptimisticComment({ id: savedId, text, me });
    setTreeState((prev) => [nextComment, ...prev]);
    setDraft('');
    toast.success('Comment posted');
    void queryClient.invalidateQueries({ queryKey: ['comments', videoId] });
  };

  const handleReply = async (parentId: string, text: string, replyToAuthor?: CommentAuthor) => {
    if (!videoId) return;
    let savedId = `rep_${Date.now()}`;
    try {
      const saved = await postCommentToApi({
        videoId,
        parentId,
        body: text,
        accessToken,
        ensureAccessToken,
      });
      if (saved?.id) savedId = saved.id;
    } catch {}

    const newReply = buildOptimisticComment({ id: savedId, text, me, replyToAuthor });
    setTreeState((prev) => insertReplyInTree(prev, parentId, newReply)[0]);
    toast.success('Reply posted');
    void queryClient.invalidateQueries({ queryKey: ['comments', videoId] });
  };

  const handleLike = async (commentId: string) => {
    setTreeState((prev) => updateCommentLikeInTree(prev, commentId));
    try {
      const updated = await toggleCommentLikeApi({ commentId, accessToken, ensureAccessToken });
      if (updated) {
        setTreeState((prev) => updateCommentLikeInTree(prev, commentId, updated));
      }
    } catch {}
  };

  return (
    <>
      <div
        aria-hidden="true"
        className={cn(
          'fixed inset-0 z-[140] bg-black/60 backdrop-blur-[2px] transition-opacity duration-200',
          open ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
        onClick={() => setVideoId(null)}
      />

      <div
        style={dragY > 0 ? { transform: `translateY(${dragY}px)` } : undefined}
        className={cn(
          'fixed z-[150] flex flex-col bg-bg pb-safe',
          dragging ? 'transition-none' : 'transition-transform duration-300 ease-out',
          // Mobile: premium ultra-curved opaque bottom sheet matching ShareSheet & iOS sheet feel
          'inset-x-0 bottom-0 h-[76dvh] rounded-t-[32px] border-t border-white/15 shadow-[0_-20px_60px_rgba(0,0,0,0.85)]',
          // Desktop: crisp right-side drawer preserved intact
          'md:inset-y-0 md:left-auto md:right-0 md:top-0 md:h-auto md:w-[420px] md:rounded-none md:border-t-0 md:border-l md:border-line md:shadow-2xl',
          open
            ? 'translate-y-0 md:translate-x-0'
            : 'translate-y-full md:translate-y-0 md:translate-x-full',
        )}
        aria-hidden={!open}
        role="region"
        aria-label="Comments"
      >
        {/* Mobile drag handle & swipe header */}
        <div
          onPointerDown={onHeaderPointerDown}
          onPointerMove={(e) => dragging && moveMobileDrag(e.clientY)}
          onPointerUp={(e) => dragging && endMobileDrag(e.clientY)}
          onPointerCancel={(e) => dragging && endMobileDrag(e.clientY)}
          className="touch-none select-none cursor-grab active:cursor-grabbing md:cursor-default"
        >
          <div className="flex justify-center pt-3 pb-1.5 md:hidden">
            <div className="h-1.5 w-12 rounded-full bg-white/30" />
          </div>

          <div className="flex items-center justify-between border-b border-line px-3.5 py-2">
          {/* Left: Unified Tabs */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setTab('comments')}
              className={cn(
                'relative px-3 py-1.5 text-sm font-bold transition-colors',
                tab === 'comments'
                  ? 'text-fg'
                  : 'text-muted hover:text-fg'
              )}
            >
              <span>Comments</span>
              <span className="ml-1.5 text-xs font-semibold tabular-nums text-muted">
                {formatCount(Math.max(video?.commentCount ?? 0, treeState.length))}
              </span>
              {tab === 'comments' && (
                <span className="absolute inset-x-2 -bottom-2 h-0.5 rounded-full bg-primary" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setTab('creator')}
              className={cn(
                'relative px-3 py-1.5 text-sm font-bold transition-colors',
                tab === 'creator'
                  ? 'text-fg'
                  : 'text-muted hover:text-fg'
              )}
            >
              <span>Creator videos</span>
              {creatorVideos.length > 0 && (
                <span className="ml-1.5 text-xs font-semibold tabular-nums text-muted">
                  {creatorVideos.length}
                </span>
              )}
              {tab === 'creator' && (
                <span className="absolute inset-x-2 -bottom-2 h-0.5 rounded-full bg-primary" />
              )}
            </button>
          </div>

          {/* Right: Actions (Close, and Edit if author) */}
          <div className="flex items-center gap-1.5">
            {me && video && me.id === video.authorId && (
              <Button size="sm" variant="primary" leftIcon="edit" className="rounded-full h-7 px-2.5 text-xs" onClick={() => setEditOpen(true)}>
                Edit
              </Button>
            )}
            <IconButton icon="close" label="Close comments" size="sm" onClick={() => setVideoId(null)} />
          </div>
          </div>
        </div>

        {tab === 'comments' ? (
          <>
            <div className="flex items-center gap-2 px-4 py-2">
              <span className="text-xs font-semibold text-muted">Sort by</span>
              <Tabs
                variant="segmented"
                tabs={[
                  { id: 'top', label: 'Top' },
                  { id: 'newest', label: 'Newest' },
                ]}
                activeId={sort}
                onChange={(id) => setSort(id as 'top' | 'newest')}
              />
            </div>

            <div
              ref={scrollBodyRef}
              onTouchStart={onBodyTouchStart}
              onTouchMove={onBodyTouchMove}
              onTouchEnd={onBodyTouchEnd}
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3"
            >
              {sorted.length > 0 ? (
                <CommentThread
                  comments={sorted}
                  onLike={handleLike}
                  onReply={handleReply}
                  currentUserAvatar={me?.avatarUrl}
                />
              ) : (
                <p className="py-10 text-center text-sm text-muted">No comments yet. Be the first!</p>
              )}
            </div>

            <div className="border-t border-line bg-bg p-3">
              <div className="mb-2 flex items-center justify-between text-xs text-muted">
                <span>Appreciate {author?.displayName ?? 'creator'}?</span>
                  <button
                    type="button"
                    onClick={() => setGiftOpen(true)}
                    className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                  >
                    Send Gift
                  </button>
              </div>
              <Composer
                value={draft}
                onChange={setDraft}
                onSubmit={submitComment}
                placeholder="Add a comment... (Type @ to mention)"
                mentionSuggestions={mentionSuggestions}
              />
            </div>
          </>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3">
            {creatorVideos.length > 0 ? (
              <div className="grid grid-cols-2 gap-3">
                {creatorVideos.map((item) => (
                  <VideoGridCard key={item.id} video={item} authorName={author?.username} />
                ))}
              </div>
            ) : (
              <p className="py-10 text-center text-sm text-muted">No other videos from this creator.</p>
            )}
          </div>
        )}
      </div>

      {open && (
        <>
          <GiftModal
            open={giftOpen}
            onClose={() => setGiftOpen(false)}
            defaultCreatorId={author?.id}
            defaultCreatorUsername={author?.username}
            defaultCreatorDisplayName={author?.displayName}
            videoId={videoId ?? undefined}
          />
          <AddToPlaylistModal
            open={playlistOpen}
            onClose={() => setPlaylistOpen(false)}
            video={video ?? null}
            playlists={myPlaylists}
            onUpdated={() => void refetchPlaylists()}
          />
          <EditVideoModal
            open={editOpen}
            onClose={() => setEditOpen(false)}
            video={video ?? null}
            onDeleted={() => setVideoId(null)}
          />
        </>
      )}
    </>
  );
}
