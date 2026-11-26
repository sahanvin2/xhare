import { cn } from '../cn';
import { Icon } from '../icons';
import type { IconName } from '../icons';
import { Avatar } from './Avatar';
import { IconButton } from './IconButton';
import { LikeButton } from './LikeButton';

export interface ActionRailProps {
  avatar?: string;
  name?: string;
  verified?: boolean;
  following?: boolean;
  onFollow?: (following: boolean) => void;
  liked?: boolean;
  likeCount?: number;
  onLike?: () => void;
  commentCount?: number;
  onComment?: () => void;
  saved?: boolean;
  saveCount?: number;
  onSave?: () => void;
  shareCount?: number;
  onShare?: () => void;
  className?: string;
}

function CountedAction({
  icon,
  activeIcon,
  label,
  count,
  active,
  onClick,
}: {
  icon: IconName;
  activeIcon?: IconName;
  label: string;
  count?: number;
  active?: boolean;
  onClick?: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-1">
      <IconButton
        icon={active && activeIcon ? activeIcon : icon}
        label={label}
        size="lg"
        active={active}
        onClick={onClick}
      />
      {typeof count === 'number' && (
        <span className="text-xs font-semibold tabular-nums text-fg">{count}</span>
      )}
    </div>
  );
}

/**
 * Vertical action rail for the feed: creator avatar with follow button, then
 * like, comment, save, and share actions with counts.
 */
export function ActionRail({
  avatar,
  name,
  verified,
  following = false,
  onFollow,
  liked = false,
  likeCount,
  onLike,
  commentCount,
  onComment,
  saved = false,
  saveCount,
  onSave,
  shareCount,
  onShare,
  className,
}: ActionRailProps) {
  return (
    <div className={cn('flex flex-col items-center gap-5', className)}>
      <div className="flex flex-col items-center gap-1">
        <Avatar src={avatar} name={name} verified={verified} size="lg" />
        {!following && onFollow && (
          <button
            type="button"
            aria-label="Follow"
            onClick={() => onFollow(true)}
            className="flex h-5 w-5 -mt-3 items-center justify-center rounded-full bg-primary text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Icon name="plus" size="sm" />
          </button>
        )}
      </div>

      <LikeButton active={liked} count={likeCount} onToggle={() => onLike?.()} size="lg" />

      <CountedAction icon="comment" label="Comments" count={commentCount} onClick={onComment} />
      <CountedAction icon="save" activeIcon="saved" label="Save" count={saveCount} active={saved} onClick={onSave} />
      <CountedAction icon="share" label="Share" count={shareCount} onClick={onShare} />
    </div>
  );
}