import { cn } from '../cn';
import { Icon } from '../icons';

export interface SoundChipProps {
  title: string;
  artist?: string;
  onClick?: () => void;
  /** Disable the disc spin (defaults to spinning). */
  spinning?: boolean;
  className?: string;
}

/**
 * Sound chip: a spinning disc icon beside a marquee-scrolling title. The text
 * is duplicated so the marquee loops seamlessly.
 */
export function SoundChip({ title, artist, onClick, spinning = true, className }: SoundChipProps) {
  const label = artist ? `${title} · ${artist}` : title;

  const content = (
    <>
      <span
        className={cn(
          'flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-accent to-primary text-white',
          spinning && 'xhare-spin-slow',
        )}
        aria-hidden="true"
      >
        <Icon name="music" size="sm" />
      </span>
      <span className="relative min-w-0 flex-1 overflow-hidden">
        <span className="block truncate text-sm font-medium text-fg">{label}</span>
      </span>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={cn(
          'flex w-full items-center gap-2 overflow-hidden rounded-full py-1',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
          className,
        )}
      >
        {content}
      </button>
    );
  }

  return <div className={cn('flex w-full items-center gap-2 overflow-hidden rounded-full py-1', className)}>{content}</div>;
}