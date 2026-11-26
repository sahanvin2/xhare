'use client';

import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode, TouchEvent as ReactTouchEvent } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { cn } from '../cn';
import { useBodyScrollLock, useEscapeKey, useFocusTrap } from '../hooks';
import { IconButton } from './IconButton';

export type ModalSize = 'sm' | 'md' | 'lg' | 'full' | 'xl';

export interface ModalProps {
  /** Controls visibility. */
  open: boolean;
  /** Called on overlay click, close button, or Escape. */
  onClose: () => void;
  title?: ReactNode;
  /** Optional accessible description below the title. */
  description?: ReactNode;
  children?: ReactNode;
  /** Optional footer area (actions). */
  footer?: ReactNode;
  size?: ModalSize;
  /** Show the X close button in the header. */
  showClose?: boolean;
  /** Close when the backdrop is clicked. */
  closeOnOverlay?: boolean;
  className?: string;
}

const sizeClasses: Record<ModalSize, string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  full: 'max-w-2xl',
  xl: 'max-w-5xl',
};

/**
 * Accessible dialog rendered in a portal with a dimmed backdrop, focus trap,
 * Escape-to-close, smooth entrance animation, and mobile drag-down-to-dismiss.
 */
export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  showClose = true,
  closeOnOverlay = true,
  className,
}: ModalProps) {
  const [mounted, setMounted] = useState(false);
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const dragStartRef = useRef<{ y: number; ts: number } | null>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setDragY(0);
    setDragging(false);
    dragStartRef.current = null;
  }, [open]);

  useEscapeKey(onClose, open);
  useFocusTrap(panelRef, open);
  useBodyScrollLock(open);

  const finishDrag = (clientY: number) => {
    if (!dragStartRef.current) return;
    const delta = Math.max(0, clientY - dragStartRef.current.y);
    const dt = Math.max(1, Date.now() - dragStartRef.current.ts);
    const velocity = delta / dt;
    dragStartRef.current = null;
    setDragging(false);
    setDragY(0);
    if (delta > 90 || velocity > 0.45) {
      onClose();
    }
  };

  const onHeaderPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (typeof window !== 'undefined' && window.innerWidth >= 640) return;
    if ((e.target as HTMLElement)?.closest('button, input, textarea, select, a')) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    dragStartRef.current = { y: e.clientY, ts: Date.now() };
    setDragging(true);
  };

  const onBodyTouchStart = (e: ReactTouchEvent<HTMLDivElement>) => {
    if (typeof window !== 'undefined' && window.innerWidth >= 640) return;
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

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[250] flex items-end justify-center p-0 sm:items-center sm:p-4">
          <motion.div
            className="absolute inset-0 bg-black/75 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.2 }}
            onClick={closeOnOverlay ? onClose : undefined}
          />
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label={typeof title === 'string' ? title : undefined}
            style={dragY > 0 ? { transform: `translateY(${dragY}px)` } : undefined}
            className={cn(
              'relative z-10 flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[30px] border-t border-white/15 bg-bg shadow-[0_-20px_60px_rgba(0,0,0,0.75)] sm:rounded-3xl sm:border sm:border-line',
              dragging ? 'transition-none' : 'transition-transform duration-200',
              sizeClasses[size],
              className,
            )}
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.96 }}
            transition={{ duration: reduced ? 0 : 0.2, ease: 'easeOut' }}
          >
            <div
              onPointerDown={onHeaderPointerDown}
              onPointerMove={(e) => dragging && dragStartRef.current && setDragY(Math.max(0, e.clientY - dragStartRef.current.y))}
              onPointerUp={(e) => dragging && finishDrag(e.clientY)}
              onPointerCancel={(e) => dragging && finishDrag(e.clientY)}
              className="touch-none select-none cursor-grab active:cursor-grabbing sm:cursor-default"
            >
              <div className="flex justify-center pt-3 pb-0.5 sm:hidden">
                <div className="h-1.5 w-12 rounded-full bg-white/30" />
              </div>
              {(title || showClose) && (
                <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
                  <div className="min-w-0">
                    {title && (
                      <h2 className="text-base font-semibold text-fg">{title}</h2>
                    )}
                    {description && (
                      <p className="mt-1 text-sm text-muted">{description}</p>
                    )}
                  </div>
                  {showClose && (
                    <IconButton icon="close" label="Close" size="sm" onClick={onClose} />
                  )}
                </div>
              )}
            </div>
            <div
              onTouchStart={onBodyTouchStart}
              onTouchMove={onBodyTouchMove}
              onTouchEnd={onBodyTouchEnd}
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4"
            >
              {children}
            </div>
            {footer && (
              <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-4">
                {footer}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}