'use client';

import { useMemo, useRef, useState } from 'react';
import type { ChangeEvent, KeyboardEvent, ReactNode } from 'react';
import { cn } from '../cn';
import { Icon } from '../icons';
import { Avatar } from './Avatar';

export interface MentionSuggestion {
  id: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  verified?: boolean;
}

export interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit?: (value: string) => void;
  placeholder?: string;
  maxLength?: number;
  autoFocus?: boolean;
  disabled?: boolean;
  /** When provided, shows an emoji button that triggers this callback. */
  onEmojiClick?: () => void;
  /** Friends and creator suggestions for @ mention autocomplete. */
  mentionSuggestions?: MentionSuggestion[];
  className?: string;
}

const TOKEN_REGEX = /([@#][\w\u00C0-\uFFFF]+)/g;

function renderTokens(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  TOKEN_REGEX.lastIndex = 0;
  while ((match = TOKEN_REGEX.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    const isMention = token.startsWith('@');
    parts.push(
      <span key={`${match.index}-${token}`} className={isMention ? 'text-primary' : 'text-accent'}>
        {token}
      </span>,
    );
    lastIndex = match.index + token.length;
  }
  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

/**
 * Text composer with @mention and #hashtag highlighting, @ mention autocomplete dropdown
 * showing friends/creators, an emoji button stub, a character counter, and submit handling.
 * Enter submits; Shift+Enter newlines.
 */
export function Composer({
  value,
  onChange,
  onSubmit,
  placeholder = 'Add a comment...',
  maxLength = 2200,
  autoFocus = false,
  disabled = false,
  onEmojiClick,
  mentionSuggestions = [],
  className,
}: ComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const highlightRef = useRef<HTMLDivElement>(null);

  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [mentionStart, setMentionStart] = useState(-1);

  const matchingMentions = useMemo(() => {
    if (mentionQuery === null || !mentionSuggestions.length) return [];
    const q = mentionQuery.toLowerCase();
    return mentionSuggestions
      .filter(
        (m) =>
          !q ||
          m.username.toLowerCase().includes(q) ||
          m.displayName.toLowerCase().includes(q),
      )
      .slice(0, 6);
  }, [mentionQuery, mentionSuggestions]);

  const insertMention = (user: MentionSuggestion) => {
    const textarea = textareaRef.current;
    const pos = textarea ? textarea.selectionStart : value.length;
    const start = mentionStart >= 0 ? mentionStart : value.lastIndexOf('@');
    const before = value.slice(0, start);
    const after = value.slice(pos);
    const completed = `${before}@${user.username} ${after}`;
    onChange(completed);
    setMentionQuery(null);
    setTimeout(() => {
      if (textareaRef.current) {
        const nextPos = before.length + user.username.length + 2;
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(nextPos, nextPos);
      }
    }, 0);
  };

  const handleChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    const val = event.target.value;
    onChange(val);

    const pos = event.target.selectionStart;
    const textBefore = val.slice(0, pos);
    const match = textBefore.match(/(?:^|\s)@([a-zA-Z0-9_]*)$/);
    if (match && typeof match[1] === 'string') {
      const query = match[1];
      setMentionQuery(query);
      setMentionStart(pos - query.length - 1);
      setMentionIndex(0);
    } else {
      setMentionQuery(null);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (matchingMentions.length > 0 && mentionQuery !== null) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setMentionIndex((i) => (i + 1) % matchingMentions.length);
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setMentionIndex((i) => (i - 1 + matchingMentions.length) % matchingMentions.length);
        return;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        const selected = matchingMentions[mentionIndex] || matchingMentions[0];
        if (selected) insertMention(selected);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        setMentionQuery(null);
        return;
      }
    }

    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (!disabled && value.trim()) onSubmit?.(value);
    }
  };

  const syncScroll = () => {
    if (highlightRef.current && textareaRef.current) {
      highlightRef.current.scrollTop = textareaRef.current.scrollTop;
      highlightRef.current.scrollLeft = textareaRef.current.scrollLeft;
    }
  };

  const handleTriggerMention = () => {
    const nextVal = value + (value && !value.endsWith(' ') ? ' ' : '') + '@';
    onChange(nextVal);
    setMentionQuery('');
    setMentionStart(nextVal.length - 1);
    setMentionIndex(0);
    textareaRef.current?.focus();
  };

  const remaining = maxLength - value.length;

  return (
    <div className={cn('relative rounded-xl border border-line bg-surface-1 p-2', className)}>
      {/* Floating @ Mention Autocomplete Popover */}
      {matchingMentions.length > 0 && mentionQuery !== null && (
        <div
          role="listbox"
          aria-label="Friends and creators suggestions"
          className="absolute bottom-full left-0 mb-2 z-50 w-72 max-h-56 overflow-y-auto rounded-2xl border border-line bg-surface-1 p-1.5 shadow-[0_18px_48px_rgba(0,0,0,0.85)] backdrop-blur-xl"
        >
          <div className="flex items-center justify-between px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-muted border-b border-line/50 mb-1">
            <span>Tag Friends &amp; Creators</span>
            <span className="text-primary font-normal">↑↓ to navigate · Enter</span>
          </div>
          {matchingMentions.map((user, idx) => (
            <button
              key={user.id}
              type="button"
              role="option"
              aria-selected={idx === mentionIndex}
              onClick={() => insertMention(user)}
              className={cn(
                'flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs transition-colors',
                idx === mentionIndex
                  ? 'bg-primary/20 text-primary font-bold'
                  : 'text-fg hover:bg-surface-2',
              )}
            >
              <Avatar src={user.avatarUrl} name={user.displayName} size="xs" />
              <div className="min-w-0 flex-1 truncate">
                <div className="flex items-center gap-1 font-bold text-fg">
                  <span className="truncate">{user.displayName}</span>
                  {user.verified && <Icon name="verified" size={13} className="text-accent shrink-0" />}
                </div>
                <div className="text-[11px] text-muted truncate">@{user.username}</div>
              </div>
            </button>
          ))}
        </div>
      )}

      <div className="relative">
        {/* Highlight layer (behind the transparent textarea) */}
        <div
          ref={highlightRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 whitespace-pre-wrap break-words px-3 py-2 text-sm leading-5 text-fg"
        >
          {renderTokens(value)}
        </div>
        <textarea
          ref={textareaRef}
          value={value}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onScroll={syncScroll}
          autoFocus={autoFocus}
          disabled={disabled}
          maxLength={maxLength}
          placeholder={placeholder}
          rows={2}
          aria-label="Comment"
          className="relative block w-full resize-none whitespace-pre-wrap break-words bg-transparent px-3 py-2 text-sm leading-5 text-transparent caret-fg placeholder:text-muted focus:outline-none disabled:opacity-50"
        />
      </div>

      <div className="mt-1 flex items-center justify-between px-1">
        <div className="flex items-center gap-1">
          {onEmojiClick && (
            <button
              type="button"
              aria-label="Add emoji"
              onClick={onEmojiClick}
              className="flex h-8 w-8 items-center justify-center rounded-full text-muted transition-colors hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <Icon name="emoji" size="md" />
            </button>
          )}
          <button
            type="button"
            aria-label="Mention a friend or creator"
            onClick={handleTriggerMention}
            className="flex h-8 w-8 items-center justify-center rounded-full text-muted transition-colors hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            title="Mention friend (@)"
          >
            <Icon name="following" size="sm" />
          </button>
          <button
            type="button"
            aria-label="Hashtag"
            onClick={() => onChange(value + (value && !value.endsWith(' ') ? ' ' : '') + '#')}
            className="flex h-8 w-8 items-center justify-center rounded-full text-muted transition-colors hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Icon name="link" size="sm" />
          </button>
        </div>

        <div className="flex items-center gap-2">
          {remaining < 50 && (
            <span className="text-xs tabular-nums text-muted">{remaining}</span>
          )}
          <button
            type="button"
            disabled={disabled || !value.trim()}
            onClick={() => onSubmit?.(value)}
            className="flex h-8 items-center gap-1 rounded-full bg-primary px-4 text-sm font-semibold text-white transition-colors hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Icon name="send" size="sm" />
            Post
          </button>
        </div>
      </div>
    </div>
  );
}