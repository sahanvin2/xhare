'use client';

import { cloneElement, isValidElement, useId, useRef, useState } from 'react';
import type { CSSProperties, ReactElement, ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { cn } from '../cn';

export type TooltipPosition = 'top' | 'bottom' | 'left' | 'right';

export interface TooltipProps {
  content: ReactNode;
  /** Single element that receives hover/focus events. */
  children: ReactElement;
  position?: TooltipPosition;
  /** Delay before showing, in ms. */
  delay?: number;
  className?: string;
}

const positionClasses: Record<TooltipPosition, string> = {
  top: 'bottom-full left-1/2 mb-2 -translate-x-1/2',
  bottom: 'top-full left-1/2 mt-2 -translate-x-1/2',
  left: 'right-full top-1/2 mr-2 -translate-y-1/2',
  right: 'left-full top-1/2 ml-2 -translate-y-1/2',
};

/**
 * Simple hover/focus tooltip. Wraps a single child, attaches an accessible
 * label, and animates in with a small delay.
 */
export function Tooltip({ content, children, position = 'top', delay = 150, className }: TooltipProps) {
  const [open, setOpen] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const tooltipId = useId();
  const reduced = useReducedMotion();

  const show = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(true), delay);
  };
  const hide = () => {
    window.clearTimeout(timer.current);
    setOpen(false);
  };

  const describedChild = isValidElement(children)
    ? cloneElement(children as ReactElement<{ 'aria-describedby'?: string }>, { 'aria-describedby': open ? tooltipId : undefined })
    : children;

  const style: CSSProperties | undefined = open
    ? { visibility: 'visible' }
    : { visibility: 'hidden' };

  return (
    <span className="relative inline-flex" onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide}>
      {describedChild}
      <AnimatePresence>
        {open && (
          <motion.span
            role="tooltip"
            id={tooltipId}
            style={style}
            className={cn(
              'pointer-events-none absolute z-50 whitespace-nowrap rounded-md bg-surface-2 px-2 py-1 text-xs text-fg shadow-lg',
              positionClasses[position],
              className,
            )}
            initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: reduced ? 0 : 0.12, ease: 'easeOut' }}
          >
            {content}
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
}