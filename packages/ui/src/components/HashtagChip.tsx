import { cn } from '../cn';

export interface HashtagChipProps {
  /** Hashtag text without the leading `#`. */
  tag: string;
  /** Optional usage count. */
  count?: number;
  onClick?: () => void;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const sizeClasses = {
  sm: 'px-2.5 py-1 text-xs',
  md: 'px-3 py-1.5 text-sm',
  lg: 'px-4 py-2 text-base',
};

/**
 * Rounded hashtag chip (with optional usage count). Renders a button when
 * `onClick` is provided.
 */
export function HashtagChip({ tag, count, onClick, size = 'md', className }: HashtagChipProps) {
  const classes = cn(
    'inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 font-medium text-fg transition-colors hover:bg-surface-1',
    sizeClasses[size],
    className,
  );

  const content = (
    <>
      <span className="font-semibold text-primary">#</span>
      {tag}
      {typeof count === 'number' && <span className="text-muted">{count}</span>}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={cn(classes, 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent')}
      >
        {content}
      </button>
    );
  }

  return <span className={classes}>{content}</span>;
}