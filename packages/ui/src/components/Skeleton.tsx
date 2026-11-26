import type { CSSProperties } from 'react';
import { cn } from '../cn';

export type SkeletonVariant = 'text' | 'avatar' | 'card' | 'video';

export interface SkeletonProps {
  variant?: SkeletonVariant;
  /** Override width (number => px). */
  width?: number | string;
  /** Override height (number => px). */
  height?: number | string;
  /** For `text`, renders this many stacked lines. */
  lines?: number;
  className?: string;
}

const variantClasses: Record<SkeletonVariant, string> = {
  text: 'h-4 w-full rounded',
  avatar: 'aspect-square w-10 rounded-full',
  card: 'aspect-video w-full rounded-lg',
  video: 'aspect-[9/16] w-full rounded-lg',
};

/**
 * Shimmering placeholder block. Renders a base surface with an animated
 * highlight overlay; supports text, avatar, card, and vertical-video shapes.
 */
export function Skeleton({ variant = 'text', width, height, lines = 1, className }: SkeletonProps) {
  const style: CSSProperties = {
    width: width ?? undefined,
    height: height ?? undefined,
  };

  if (variant === 'text' && lines > 1) {
    return (
      <div className={cn('flex flex-col gap-2', className)}>
        {Array.from({ length: lines }).map((_, index) => (
          <SkeletonBlock key={index} style={style} className={index === lines - 1 ? 'w-2/3' : 'w-full'} />
        ))}
      </div>
    );
  }

  return <SkeletonBlock style={style} className={cn(variantClasses[variant], className)} />;
}

function SkeletonBlock({ style, className }: { style?: CSSProperties; className?: string }) {
  return (
    <div
      aria-hidden="true"
      style={style}
      className={cn('relative overflow-hidden bg-surface-2', className)}
    >
      <div className="xhare-shimmer" />
    </div>
  );
}