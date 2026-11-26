'use client';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { cn } from '../cn';
import { Icon } from '../icons';

export interface FollowButtonProps {
  /** Current follow state. */
  following?: boolean;
  onToggle?: (following: boolean) => void;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const sizeClasses = {
  sm: 'h-8 px-3 text-xs',
  md: 'h-10 px-4 text-sm',
  lg: 'h-12 px-6 text-base',
};

/**
 * Follow button that morphs between a primary "Follow" state and a secondary
 * "Following" state with a check, animating the label transition.
 */
export function FollowButton({ following = false, onToggle, size = 'md', className }: FollowButtonProps) {
  const reduced = useReducedMotion();

  return (
    <button
      type="button"
      aria-pressed={following}
      onClick={() => onToggle?.(!following)}
      className={cn(
        'inline-flex select-none items-center justify-center rounded-full font-semibold transition-colors duration-150',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg',
        sizeClasses[size],
        following
          ? 'border border-line bg-surface-2 text-fg hover:brightness-110'
          : 'bg-primary text-white hover:brightness-110',
        className,
      )}
    >
      <AnimatePresence mode="wait" initial={false}>
        {following ? (
          <motion.span
            key="following"
            className="flex items-center gap-1"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: reduced ? 0 : 0.15 }}
          >
            <Icon name="check" size="sm" />
            Following
          </motion.span>
        ) : (
          <motion.span
            key="follow"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: reduced ? 0 : 0.15 }}
          >
            Follow
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );
}