import type { ReactNode } from 'react';
import { cn } from '../cn';
import { IconButton } from './IconButton';

export interface VideoCardProps {
  /** Player or poster content filling the card. */
  children?: ReactNode;
  /** Muted state of the underlying player. */
  muted?: boolean;
  /** Toggle mute from the corner pill. */
  onToggleMute?: () => void;
  /** Playback progress from 0 to 1 (unused when player owns its scrubber). */
  progress?: number;
  /** Video natural aspect ratio classification ('portrait' | 'landscape'). */
  orientation?: 'portrait' | 'landscape';
  /** Right-hand action rail slot (like/comment/save/gift/share). */
  actionRail?: ReactNode;
  /** Bottom-left caption block slot (@username, caption, sound). */
  caption?: ReactNode;
  showMute?: boolean;
  className?: string;
}

/**
 * Adaptive full-viewport cinema video frame:
 * - Portrait (9:16): fills vertical cinema height (`94dvh`) cleanly centered.
 * - Landscape (16:9): expands cleanly into wide theater framing (`max-w-[min(86vw,1120px)] aspect-video`).
 */
export function VideoCard({
  children,
  muted = false,
  onToggleMute,
  orientation = 'portrait',
  actionRail,
  caption,
  showMute = true,
  className,
}: VideoCardProps) {
  const isLandscape = orientation === 'landscape';

  return (
    <div
      onContextMenu={(event) => event.preventDefault()}
      className={cn(
        'group relative overflow-hidden bg-black shadow-2xl transition-[width,height] duration-300',
        isLandscape
          ? 'h-full w-full rounded-none md:aspect-video md:h-auto md:w-[min(calc(100vw-360px),1140px)] md:max-h-[86dvh] md:rounded-2xl'
          : 'h-full w-full rounded-none md:aspect-[9/16] md:h-[min(90dvh,860px)] md:max-h-[90dvh] md:w-auto md:max-w-[90vw] md:rounded-2xl',
        className,
      )}
    >
      <div className="absolute inset-0">{children}</div>

      <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/55 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />

      {showMute && onToggleMute && (
        <div className="absolute right-3 top-3 z-20">
          <IconButton
            icon={muted ? 'mute' : 'volume'}
            label={muted ? 'Unmute' : 'Mute'}
            size="sm"
            onClick={onToggleMute}
            className="bg-black/45 text-white backdrop-blur-sm hover:bg-black/65"
          />
        </div>
      )}

      {caption && (
        <div
          data-player-control="true"
          className="pointer-events-auto absolute bottom-[84px] left-3.5 right-[72px] z-20 md:bottom-16 md:right-20"
        >
          {caption}
        </div>
      )}

      {actionRail && (
        <div
          data-player-control="true"
          className={cn(
            'pointer-events-auto absolute right-2.5 z-20 flex flex-col items-center gap-2.5',
            'bottom-[94px] md:bottom-16',
            !isLandscape && 'md:bottom-auto md:top-1/2 md:-translate-y-1/2',
          )}
        >
          {actionRail}
        </div>
      )}
    </div>
  );
}
