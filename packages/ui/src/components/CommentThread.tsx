'use client';

import { useState } from 'react';
import type { ReactNode } from 'react';
import { cn } from '../cn';
import { Icon } from '../icons';
import { Avatar } from './Avatar';

function renderCommentContent(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const regex = /(@[a-zA-Z0-9_]+)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      parts.push(text.slice(lastIdx, match.index));
    }
    const token = match[0];
    parts.push(
      <span key={`${match.index}-${token}`} className="font-semibold text-primary">
        {token}
      </span>,
    );
    lastIdx = match.index + token.length;
  }
  if (lastIdx < text.length) {
    parts.push(text.slice(lastIdx));
  }
  return parts;
}

export interface CommentAuthor {
  name: string;
  username?: string;
  avatar?: string;
  verified?: boolean;
}

export interface CommentData {
  id: string;
  author: CommentAuthor;
  text: string;
  timeAgo: string;
  likeCount: number;
  liked?: boolean;
  pinned?: boolean;
  /** Creator liked this comment (shows a filled heart badge). */
  creatorLiked?: boolean;
  /** Number of collapsed replies to offer. */
  replyCount?: number;
  replies?: CommentData[];
  /** Username this comment is directed at (renders as a mention prefix). */
  mentionTo?: string;
}

export interface CommentThreadProps {
  comments: CommentData[];
  onLike?: (id: string) => void;
  onReply?: (parentId: string, text: string, replyToAuthor?: CommentAuthor) => void | Promise<void>;
  onLoadReplies?: (id: string) => void;
  currentUserAvatar?: string;
  className?: string;
}

interface CommentItemProps {
  comment: CommentData;
  onLike?: (id: string) => void;
  onReply?: (parentId: string, text: string, replyToAuthor?: CommentAuthor) => void | Promise<void>;
  onLoadReplies?: (id: string) => void;
  currentUserAvatar?: string;
  depth: number;
}

function countAllDescendants(c: CommentData): number {
  if (!c.replies || c.replies.length === 0) return c.replyCount ?? 0;
  return c.replies.reduce((acc, r) => acc + 1 + countAllDescendants(r), 0);
}

function CommentItem({
  comment,
  onLike,
  onReply,
  onLoadReplies,
  currentUserAvatar,
  depth,
}: CommentItemProps) {
  // Auto-expand nested child replies cleanly so threaded replies show one under one
  const [expanded, setExpanded] = useState(depth > 0);
  const [replying, setReplying] = useState(false);
  const [draft, setDraft] = useState('');

  const hasReplies = Boolean(comment.replies && comment.replies.length > 0);
  const totalReplies = countAllDescendants(comment);
  const canExpand = Boolean(totalReplies > 0);

  const submitReply = async () => {
    const text = draft.trim();
    if (!text) return;
    setDraft('');
    setReplying(false);
    setExpanded(true);
    await onReply?.(comment.id, text, comment.author);
  };

  return (
    <div className={cn('flex gap-2.5', depth > 0 && 'mt-2.5')}>
      <Avatar
        src={comment.author.avatar}
        name={comment.author.name}
        verified={comment.author.verified}
        size={depth > 0 ? 'xs' : 'sm'}
      />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={cn('font-semibold text-fg', depth > 0 ? 'text-xs' : 'text-sm')}>
            {comment.author.name}
          </span>
          {comment.pinned && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-surface-2 px-1.5 py-0.5 text-[10px] font-semibold text-accent">
              <Icon name="pin" size="sm" /> Pinned
            </span>
          )}
        </div>

        <p className={cn('mt-0.5 break-words text-fg leading-snug', depth > 0 ? 'text-[13px]' : 'text-sm')}>
          {comment.mentionTo && (
            <span className="mr-1 font-semibold text-accent">@{comment.mentionTo}</span>
          )}
          {renderCommentContent(comment.text)}
        </p>

        <div className="mt-1 flex items-center gap-4 text-xs text-muted">
          <span>{comment.timeAgo}</span>
          <button
            type="button"
            onClick={() => {
              setReplying((prev) => {
                const next = !prev;
                if (next && !draft) {
                  const targetUser = comment.author.username || comment.author.name;
                  setDraft(`@${targetUser} `);
                }
                return next;
              });
            }}
            className="font-semibold transition-colors hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded"
          >
            Reply
          </button>
          {comment.creatorLiked && (
            <span className="inline-flex items-center gap-0.5 text-primary" title="Liked by creator">
              <Icon name="heart" solid size="sm" />
            </span>
          )}
        </div>

        {replying && (
          <div className="mt-2 flex items-center gap-2">
            <Avatar src={currentUserAvatar} name="You" size="xs" />
            <input
              autoFocus
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void submitReply();
                }
              }}
              placeholder={`Reply to ${comment.author.name}...`}
              aria-label={`Reply to ${comment.author.name}`}
              className="min-w-0 flex-1 rounded-full border border-line bg-surface-2 px-3 py-1.5 text-xs text-fg placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent"
            />
            <button
              type="button"
              onClick={() => void submitReply()}
              aria-label="Send reply"
              disabled={!draft.trim()}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-white disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <Icon name="send" size="sm" />
            </button>
          </div>
        )}

        {canExpand && !hasReplies && (
          <button
            type="button"
            onClick={() => {
              setExpanded(true);
              onLoadReplies?.(comment.id);
            }}
            className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-muted transition-colors hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded"
          >
            <span className="h-px w-4 bg-line" />
            View {totalReplies} {totalReplies === 1 ? 'reply' : 'replies'}
          </button>
        )}

        {hasReplies && (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-muted transition-colors hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded"
          >
            <span className="h-px w-4 bg-line" />
            {expanded
              ? 'Hide replies'
              : `View ${totalReplies} ${totalReplies === 1 ? 'reply' : 'replies'}`}
          </button>
        )}

        {expanded && hasReplies && (
          <div className={cn('mt-2 border-l-2 border-line/70', depth < 4 ? 'pl-3' : 'pl-2')}>
            {comment.replies?.map((reply) => (
              <CommentItem
                key={reply.id}
                comment={reply}
                onLike={onLike}
                onReply={onReply}
                onLoadReplies={onLoadReplies}
                currentUserAvatar={currentUserAvatar}
                depth={depth + 1}
              />
            ))}
          </div>
        )}
      </div>

      {/* Like */}
      <button
        type="button"
        aria-label={comment.liked ? 'Unlike comment' : 'Like comment'}
        aria-pressed={comment.liked}
        onClick={() => onLike?.(comment.id)}
        className="flex shrink-0 flex-col items-center gap-0.5 self-start pt-0.5 text-muted transition-colors hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded"
      >
        <Icon name={comment.liked ? 'liked' : 'like'} size="sm" className={comment.liked ? 'text-primary' : undefined} />
        {comment.likeCount > 0 && <span className="text-[10px] tabular-nums">{comment.likeCount}</span>}
      </button>
    </div>
  );
}

/**
 * Recursive hierarchical comment list with multi-level "one under one" nested
 * replies (TikTok/YouTube style), pinned and creator-heart badges, and inline
 * reply composers.
 */
export function CommentThread({
  comments,
  onLike,
  onReply,
  onLoadReplies,
  currentUserAvatar,
  className,
}: CommentThreadProps) {
  return (
    <div className={cn('flex flex-col gap-4', className)}>
      {comments.map((comment) => (
        <CommentItem
          key={comment.id}
          comment={comment}
          onLike={onLike}
          onReply={onReply}
          onLoadReplies={onLoadReplies}
          currentUserAvatar={currentUserAvatar}
          depth={0}
        />
      ))}
    </div>
  );
}
