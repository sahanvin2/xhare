import type { ReactNode } from 'react';
import { cn } from '../cn';
import { Avatar } from './Avatar';
import { FollowButton } from './FollowButton';

export interface UserRowProps {
  name: string;
  username?: string;
  avatar?: string;
  verified?: boolean;
  subtitle?: string;
  following?: boolean;
  onFollow?: (following: boolean) => void;
  onClick?: () => void;
  /** Optional custom action replacing the follow button. */
  action?: ReactNode;
  className?: string;
}

/**
 * Horizontal user row: avatar, name/username with optional subtitle, and a
 * follow button (or a custom action). Clicking the row (when `onClick` is set)
 * is keyboard-accessible.
 */
export function UserRow({
  name,
  username,
  avatar,
  verified,
  subtitle,
  following = false,
  onFollow,
  onClick,
  action,
  className,
}: UserRowProps) {
  const content = (
    <>
      <Avatar src={avatar} name={name} verified={verified} size="md" className="shrink-0" />
      <div className="min-w-0 flex-1 leading-tight">
        <p className="truncate text-sm font-semibold text-fg">{name}</p>
        {username && <p className="truncate text-xs text-muted">@{username}</p>}
        {subtitle && <p className="truncate text-[11px] text-muted">{subtitle}</p>}
      </div>
    </>
  );

  return (
    <div
      className={cn('flex items-center gap-3 py-2', className)}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={
        onClick
          ? (event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                onClick();
              }
            }
          : undefined
      }
    >
      {content}
      {action ?? (
        <FollowButton
          following={following}
          onToggle={onFollow}
          size="sm"
          className="shrink-0"
        />
      )}
    </div>
  );
}