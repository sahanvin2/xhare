'use client';

import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, TouchEvent as ReactTouchEvent } from 'react';
import { Button, IconButton } from '@xhare/ui';
import { PostCommentsSection } from './PostCommentsSection';
import { cn } from '@/lib/utils';

interface PostCommentsDrawerProps {
  open: boolean;
  onClose: () => void;
  postId: string;
  postTitle?: string;
  postAuthorId?: string;
  commentCount?: number;
  commentsDisabled?: boolean;
  isAuthor?: boolean;
  onEditPost?: () => void;
  onCountChange?: (delta: number) => void;
}

/**
 * Home-Video-Player-style responsive Comments Drawer for Articles & Posts:
 * - Closed by default; opens smoothly ONLY when the user clicks the Comment action button.
 * - Desktop (`md:`): Sleek 420px right-side slide-over drawer matching `CommentsPanel`.
 * - Mobile (`< md`): Curved bottom sheet with drag handle pill.
 */
export function PostCommentsDrawer({
  open,
  onClose,
  postId,
  postTitle,
  postAuthorId,
  commentCount = 0,
  commentsDisabled = false,
  isAuthor = false,
  onEditPost,
  onCountChange,
}: PostCommentsDrawerProps) {
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ y: number; ts: number } | null>(null);

  useEffect(() => {
    setDragY(0);
    setDragging(false);
    dragStartRef.current = null;
  }, [open, postId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const finishDrag = (clientY: number) => {
    if (!dragStartRef.current) return;
    const delta = Math.max(0, clientY - dragStartRef.current.y);
    const dt = Math.max(1, Date.now() - dragStartRef.current.ts);
    const velocity = delta / dt;
    dragStartRef.current = null;
    setDragging(false);
    setDragY(0);
    if (delta > 95 || velocity > 0.45) {
      onClose();
    }
  };

  const onHeaderPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (typeof window !== 'undefined' && window.innerWidth >= 768) return;
    if ((e.target as HTMLElement)?.closest('button')) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    dragStartRef.current = { y: e.clientY, ts: Date.now() };
    setDragging(true);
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
    if (dragging) finishDrag(endY);
    else dragStartRef.current = null;
  };

  if (!open) return null;

  return (
    <>
      {/* Backdrop (above floating desktop nav pill z-[110]) */}
      <div
        className="fixed inset-0 z-[120] bg-black/55 backdrop-blur-[2px] transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Slide-over drawer (right side on desktop, curved draggable bottom sheet on mobile) */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Post comments"
        style={dragY > 0 ? { transform: `translateY(${dragY}px)` } : undefined}
        className={cn(
          'fixed inset-x-0 bottom-0 z-[130] flex h-[78dvh] flex-col rounded-t-3xl border-t border-line bg-bg/98 shadow-2xl backdrop-blur-xl md:inset-y-0 md:left-auto md:right-0 md:h-dvh md:w-[420px] md:rounded-none md:border-l md:border-t-0',
          dragging ? 'transition-none' : 'transition-transform duration-200',
        )}
      >
        {/* Mobile curved drag handle & swipe header */}
        <div
          onPointerDown={onHeaderPointerDown}
          onPointerMove={(e) => dragging && dragStartRef.current && setDragY(Math.max(0, e.clientY - dragStartRef.current.y))}
          onPointerUp={(e) => dragging && finishDrag(e.clientY)}
          onPointerCancel={(e) => dragging && finishDrag(e.clientY)}
          className="touch-none select-none cursor-grab active:cursor-grabbing md:cursor-default"
        >
          <div className="flex justify-center pt-3 pb-1 md:hidden">
            <div className="h-1.5 w-12 rounded-full bg-white/30" />
          </div>

          {/* Drawer Header matching Home Video CommentsPanel */}
          <div className="flex items-center justify-between gap-2 border-b border-line/80 px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-fg">
              Comments{' '}
              <span className="ml-1 rounded-full bg-surface-2 px-2 py-0.5 text-xs tabular-nums text-muted">
                {commentCount}
              </span>
            </h2>
            {postTitle && (
              <p className="truncate text-[11px] text-muted">{postTitle}</p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <IconButton icon="close" label="Close comments" size="sm" onClick={onClose} />
          </div>
          </div>
        </div>

        {/* Scrollable threaded comments body */}
        <div
          onTouchStart={onBodyTouchStart}
          onTouchMove={onBodyTouchMove}
          onTouchEnd={onBodyTouchEnd}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4"
        >
          <PostCommentsSection
            postId={postId}
            postAuthorId={postAuthorId}
            initialCount={commentCount}
            commentsDisabled={commentsDisabled}
            hideTitle
            onCountChange={onCountChange}
            className="border-0 bg-transparent p-0"
          />
        </div>
      </aside>
    </>
  );
}
