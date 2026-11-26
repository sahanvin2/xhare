'use client';

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { cn } from '../cn';
import { Icon } from '../icons';

export interface LikeButtonProps {
  active?: boolean;
  count?: number;
  onToggle?: (active: boolean) => void;
  size?: 'sm' | 'md' | 'lg';
  label?: string;
  className?: string;
}

const sizeClasses = {
  sm: 'h-9 w-9',
  md: 'h-11 w-11',
  lg: 'h-14 w-14',
};

const iconSizes = { sm: 'md', md: 'lg', lg: 'xl' } as const;

const PARTICLES = [
  { x: -22, y: -26 },
  { x: 18, y: -28 },
  { x: -26, y: 0 },
  { x: 26, y: -2 },
  { x: 0, y: -34 },
  { x: -12, y: 14 },
  { x: 14, y: 14 },
];

/**
 * Heart like button with a particle burst when toggling into the active state.
 * Shows a count and tints primary when active.
 */
export function LikeButton({ active = false, count, onToggle, size = 'md', label = 'Like', className }: LikeButtonProps) {
  const reduced = useReducedMotion();
  const [burstKey, setBurstKey] = useState(0);
  const prevActive = useRef(active);

  useEffect(() => {
    if (active && !prevActive.current) {
      setBurstKey((key) => key + 1);
    }
    prevActive.current = active;
  }, [active]);

  const handleToggle = () => {
    onToggle?.(!active);
  };

  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      onClick={handleToggle}
      className={cn(
        'relative flex flex-col items-center gap-1 rounded-full transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg',
        className,
      )}
    >
      <span className={cn('relative flex items-center justify-center', sizeClasses[size])}>
        <motion.span
          className={cn('inline-flex', active ? 'text-primary' : 'text-fg')}
          animate={reduced ? undefined : { scale: active ? 1.12 : 1 }}
          transition={{ type: 'spring', stiffness: 500, damping: 15 }}
        >
          <Icon name={active ? 'liked' : 'like'} size={iconSizes[size]} />
        </motion.span>

        <AnimatePresence>
          {burstKey > 0 && !reduced && (
            <span className="pointer-events-none absolute inset-0 flex items-center justify-center" key={burstKey}>
              {PARTICLES.map((particle, index) => (
                <motion.span
                  key={index}
                  className="absolute text-primary"
                  initial={{ x: 0, y: 0, scale: 0.5, opacity: 0 }}
                  animate={{ x: particle.x, y: particle.y, scale: [0.5, 1, 0.7], opacity: [0, 1, 0] }}
                  transition={{ duration: 0.6, ease: 'easeOut' }}
                >
                  <Icon name="heart" solid size="sm" />
                </motion.span>
              ))}
            </span>
          )}
        </AnimatePresence>
      </span>

      {typeof count === 'number' && (
        <span className={cn('text-xs font-semibold tabular-nums', active ? 'text-primary' : 'text-fg')}>
          {count}
        </span>
      )}
    </button>
  );
}