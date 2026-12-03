'use client';

import { forwardRef, useEffect, useState } from 'react';
import type { ImgHTMLAttributes } from 'react';
import { cn } from '../cn';
import { Icon } from '../icons';

export type AvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

export interface AvatarProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'onClick'> {
  /** Image source; when omitted, initials from `name` are shown. */
  src?: string;
  /** Fallback name used to derive initials and as alt text. */
  name?: string;
  size?: AvatarSize;
  /** Shows a pulsing cyan LIVE ring around the avatar. */
  live?: boolean;
  /** Shows a verified badge overlay. */
  verified?: boolean;
  /** Makes the avatar an interactive button (e.g. profile links). */
  onClick?: () => void;
}

const sizeClasses: Record<AvatarSize, string> = {
  xs: 'h-6 w-6 text-[10px]',
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-12 w-12 text-base',
  xl: 'h-16 w-16 text-xl',
};

const badgeSize: Record<AvatarSize, string> = {
  xs: 'h-3 w-3 text-[10px]',
  sm: 'h-3.5 w-3.5 text-[11px]',
  md: 'h-4 w-4 text-xs',
  lg: 'h-5 w-5 text-sm',
  xl: 'h-6 w-6 text-base',
};

function initials(name?: string): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0] ?? '';
  const last = parts[parts.length - 1] ?? '';
  if (parts.length === 1) return first.slice(0, 1).toUpperCase();
  return (first[0] ?? '') + (last[0] ?? '').toUpperCase();
}

/**
 * Circular user avatar with image fallback, an optional pulsing LIVE ring,
 * and an optional verified badge. Renders a button when `onClick` is set.
 */
export const Avatar = forwardRef<HTMLImageElement, AvatarProps>(function Avatar(
  { src, name, size = 'md', live = false, verified = false, onClick, className, alt, ...rest },
  ref,
) {
  const [hasError, setHasError] = useState(false);
  const [useProxy, setUseProxy] = useState(false);

  useEffect(() => {
    setHasError(false);
    setUseProxy(false);
  }, [src]);

  const fallback = initials(name);
  const altText = alt ?? name ?? 'Avatar';

  // Google / Backblaze avatars sometimes fail to hotlink (rate limits, blockers).
  // Retry once through the same-origin WebP image proxy before showing initials.
  const canProxy = !!src && /^https?:\/\//i.test(src) && !src.includes('/media/image?');
  const effectiveSrc =
    useProxy && canProxy ? `/api/v1/media/image?url=${encodeURIComponent(src as string)}&w=256` : src;

  // Placeholder single-letter values from legacy data are not real images.
  const showFallback = !src || src.length < 2 || hasError;

  const image = (
    <span
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface-2 text-fg',
        sizeClasses[size],
        live && 'xhare-pulse-ring ring-2 ring-accent',
        className,
      )}
    >
      {!showFallback ? (
        <img
          ref={ref}
          src={effectiveSrc}
          alt={altText}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => {
            if (!useProxy && canProxy) setUseProxy(true);
            else setHasError(true);
          }}
          className="h-full w-full object-cover"
          {...rest}
        />
      ) : (
        <span aria-hidden="true" className="font-semibold select-none flex items-center justify-center w-full h-full bg-gradient-to-tr from-primary/30 to-accent/30 text-fg text-center leading-none uppercase">
          {fallback}
        </span>
      )}
      {verified && (
        <span
          className={cn(
            'absolute bottom-0 right-0 flex items-center justify-center rounded-full bg-bg text-accent',
            badgeSize[size],
          )}
          aria-label="Verified"
        >
          <Icon name="verified" size="sm" />
        </span>
      )}
    </span>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={altText}
        className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
      >
        {image}
      </button>
    );
  }

  return image;
});