'use client';

import { useCallback, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent } from 'react';
import { cn } from '../cn';

export interface ProgressBarChapter {
  /** Marker position as a fraction of the bar (0..1). */
  fraction: number;
  label?: string;
}

export interface ProgressBarProps {
  /** Current value between 0 and 1. */
  value: number;
  /** Buffered amount between 0 and 1. */
  buffer?: number;
  /** Fired continuously while dragging. */
  onChange?: (value: number) => void;
  /** Fired once when the drag (or click) commits. */
  onSeek?: (value: number) => void;
  chapters?: ProgressBarChapter[];
  /** Set true when rendered inside a 90deg clockwise rotated container. */
  rotated90?: boolean;
  disabled?: boolean;
  className?: string;
  /** Accessible label for the seek control. */
  label?: string;
}

/**
 * Draggable seek/progress bar used by the players. Supports a buffered
 * indicator, optional chapter markers, and 90deg rotated mobile theater containers.
 * Pointer-based, so it works with mouse, touch, and pen.
 */
export function ProgressBar({
  value,
  buffer = 0,
  onChange,
  onSeek,
  chapters,
  rotated90 = false,
  disabled = false,
  className,
  label = 'Seek',
}: ProgressBarProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const pointerRef = useRef<number | null>(null);
  const [preview, setPreview] = useState<number | null>(null);
  const safeValue = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
  const displayedValue = preview ?? safeValue;

  const ratioFromEvent = useCallback(
    (clientX: number, clientY: number) => {
      const el = trackRef.current;
      if (!el) return 0;
      const rect = el.getBoundingClientRect();
      if (rotated90) {
        if (rect.height <= 0) return 0;
        return Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
      }
      if (rect.width <= 0) return 0;
      return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    },
    [rotated90],
  );

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.stopPropagation();
    if (disabled || !event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    draggingRef.current = true;
    pointerRef.current = event.pointerId;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {}
    const ratio = ratioFromEvent(event.clientX, event.clientY);
    setPreview(ratio);
    onChange?.(ratio);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || disabled || pointerRef.current !== event.pointerId) return;
    event.stopPropagation();
    const ratio = ratioFromEvent(event.clientX, event.clientY);
    setPreview(ratio);
    onChange?.(ratio);
  };

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || pointerRef.current !== event.pointerId) return;
    event.stopPropagation();
    draggingRef.current = false;
    pointerRef.current = null;
    setPreview(null);
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {}
    onSeek?.(ratioFromEvent(event.clientX, event.clientY));
  };

  const cancelDrag = () => {
    draggingRef.current = false;
    pointerRef.current = null;
    setPreview(null);
  };

  const trackStyle: CSSProperties = { width: `${displayedValue * 100}%` };
  const bufferStyle: CSSProperties = { width: `${Math.min(100, Math.max(0, buffer * 100))}%` };
  const thumbLeft: CSSProperties = { left: `${displayedValue * 100}%` };

  return (
    <div
      ref={trackRef}
      role="slider"
      data-player-control="true"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(displayedValue * 100)}
      aria-disabled={disabled}
      tabIndex={disabled ? -1 : 0}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={cancelDrag}
      onLostPointerCapture={cancelDrag}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (disabled) return;
        const step = 0.05;
        if (['ArrowRight', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
          event.preventDefault();
          event.stopPropagation();
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? 1 :
            event.key === 'ArrowRight' || event.key === 'ArrowUp' ? Math.min(1, safeValue + step) : Math.max(0, safeValue - step);
          onSeek?.(next);
        }
      }}
      className={cn(
        'group relative flex h-3 cursor-pointer touch-none items-center rounded-full',
        "before:absolute before:inset-x-0 before:-inset-y-4 before:content-['']",
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
        disabled && 'cursor-not-allowed opacity-60',
        className,
      )}
    >
      <div className="relative h-1 w-full overflow-hidden rounded-full bg-white/25 transition-all group-hover:h-1.5">
        <div className="absolute inset-y-0 left-0 bg-white/30" style={bufferStyle} />
        <div className="absolute inset-y-0 left-0 bg-primary" style={trackStyle} />
        {chapters?.map((chapter, index) => (
          <span
            key={index}
            title={chapter.label}
            className="absolute top-1/2 h-2 w-0.5 -translate-y-1/2 bg-white/70"
            style={{ left: `${Math.min(100, Math.max(0, chapter.fraction * 100))}%` }}
          />
        ))}
      </div>
      <div
        className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary opacity-0 transition-opacity group-hover:opacity-100"
        style={thumbLeft}
      />
    </div>
  );
}
