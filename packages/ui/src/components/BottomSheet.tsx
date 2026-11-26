'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { cn } from '../cn';
import { useBodyScrollLock, useEscapeKey, useFocusTrap } from '../hooks';

export interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  children?: ReactNode;
  title?: ReactNode;
  /** Drag to expand to this fraction of the viewport (default 0.9). */
  expandedHeight?: number;
  /** Drag down past this offset (px) to dismiss. */
  dismissThreshold?: number;
  showHandle?: boolean;
  className?: string;
}

/**
 * Centered desktop / bottom mobile modal sheet with solid opaque contrast,
 * drag-to-dismiss support on touch devices, and clean spacing.
 */
export function BottomSheet({
  open,
  onClose,
  children,
  title,
  expandedHeight = 0.9,
  dismissThreshold = 120,
  showHandle = true,
  className,
}: BottomSheetProps) {
  const [mounted, setMounted] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    setMounted(true);
  }, []);

  useEscapeKey(onClose, open);
  useFocusTrap(sheetRef, open);
  useBodyScrollLock(open);

  const handleDragEnd = useCallback(
    (_event: unknown, info: { offset: { y: number }; velocity: { y: number } }) => {
      if (info.offset.y > dismissThreshold || info.velocity.y > 600) {
        onClose();
      }
    },
    [dismissThreshold, onClose],
  );

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[320]">
          <motion.div
            className="absolute inset-0 bg-black/75 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.2 }}
            onClick={onClose}
          />
          <div className="pointer-events-none fixed inset-0 z-10 flex items-end justify-center md:items-center md:p-4">
            <motion.div
              ref={sheetRef}
              role="dialog"
              aria-modal="true"
              className={cn(
                'pointer-events-auto flex w-full max-w-[540px] flex-col overflow-hidden rounded-t-[36px] border-t border-white/20 bg-bg shadow-[0_-25px_70px_rgba(0,0,0,0.85)] md:rounded-[32px] md:border md:border-line/80',
                'pb-safe',
                className,
              )}
              style={{ maxHeight: `${expandedHeight * 100}dvh` }}
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 40, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, y: 40, scale: 0.98 }}
              transition={{ type: reduced ? undefined : 'spring', damping: 32, stiffness: 320 }}
              drag={reduced ? false : 'y'}
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0.04, bottom: 0.5 }}
              onDragEnd={handleDragEnd}
            >
              {showHandle && (
                <div className="flex justify-center pt-3 pb-1 md:hidden">
                  <div className="h-1.5 w-14 rounded-full bg-white/35" />
                </div>
              )}
              {title && (
                <div className="flex items-center justify-between border-b border-line/80 px-5 py-3.5 text-base font-semibold text-fg">
                  <span>{title}</span>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close"
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-2/80 text-muted transition-colors hover:bg-surface-3 hover:text-fg"
                  >
                    <i className="fi fi-rr-cross text-xs" />
                  </button>
                </div>
              )}
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
                {children}
              </div>
            </motion.div>
          </div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
