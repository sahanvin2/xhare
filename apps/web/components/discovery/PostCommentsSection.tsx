'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import Link from 'next/link';
import {
  Avatar,
  Button,
  Composer,
  Icon,
  Skeleton,
  useToast,
  type MentionSuggestion,
} from '@xhare/ui';
import { getApiBase } from '@/lib/api-base';
import { trackDiscoveryEvent } from '@/lib/discovery-tracker';
import { users } from '@/lib/mock/data';
import { useAuth } from '@/lib/store';
import { cn, timeAgo } from '@/lib/utils';

function renderCommentBodyWithMentions(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const regex = /(@[a-zA-Z0-9_]+)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      parts.push(text.slice(lastIdx, match.index));
    }
    const token = match[0];
    const username = token.slice(1);
    parts.push(
      <Link
        key={`${match.index}-${token}`}
        href={`/@${username}`}
        className="font-semibold text-primary hover:underline"
      >
        {token}
      </Link>,
    );
    lastIdx = match.index + token.length;
  }
  if (lastIdx < text.length) {
    parts.push(text.slice(lastIdx));
  }
  return parts;
}

export interface PostCommentNode {
  id: string;
  authorId?: string;
  isCreator?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  author: {
    name: string;
    username?: string;
    avatar?: string;
    verified?: boolean;
  };
  text: string;
  createdAt: string;
  edited?: boolean;
  likeCount: number;
  liked?: boolean;
  replyCount: number;
  replies: PostCommentNode[];
}

interface PostCommentsSectionProps {
  postId: string;
  postAuthorId?: string;
  initialCount?: number;
  commentsDisabled?: boolean;
  hideTitle?: boolean;
  onCountChange?: (delta: number) => void;
  className?: string;
}

/**
 * Redesigned, comfortably spaced conversation section for Articles, Posts, and Community discussions.
 * Features cursor pagination, Newest/Top sorting, comment likes, bounded 2-level nested replies,
 * creator badges, and author/self edit & delete actions.
 */
export function PostCommentsSection({
  postId,
  postAuthorId,
  initialCount = 0,
  commentsDisabled = false,
  hideTitle = false,
  onCountChange,
  className,
}: PostCommentsSectionProps) {
  const toast = useToast();
  const me = useAuth((s) => s.me);
  const isLoggedIn = useAuth((s) => s.isLoggedIn);
  const accessToken = useAuth((s) => s.accessToken);
  const ensureAccessToken = useAuth((s) => s.ensureAccessToken);

  const [items, setItems] = useState<PostCommentNode[]>([]);
  const [totalCount, setTotalCount] = useState(initialCount);
  const [disabled, setDisabled] = useState(commentsDisabled);
  const [sort, setSort] = useState<'newest' | 'top'>('newest');
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [draft, setDraft] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [replyingTo, setReplyingTo] = useState<{ id: string; name: string } | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [expandedReplies, setExpandedReplies] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setDisabled(commentsDisabled);
  }, [commentsDisabled]);

  const loadComments = useCallback(
    async (cursor?: string | null, append = false) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);
      try {
        const token = accessToken || (me ? await ensureAccessToken() : null);
        const qs = new URLSearchParams({ sort, limit: '15' });
        if (cursor) qs.set('cursor', cursor);
        const res = await fetch(`${getApiBase()}/posts/${encodeURIComponent(postId)}/comments?${qs.toString()}`, {
          credentials: 'include',
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });
        if (!res.ok) throw new Error('Could not load comments.');
        const raw = await res.json();
        const data = raw?.data ?? raw;
        const list = (data?.items || []) as PostCommentNode[];
        setItems((prev) => (append ? [...prev, ...list] : list));
        if (typeof data?.totalCount === 'number') setTotalCount(data.totalCount);
        if (typeof data?.commentsDisabled === 'boolean') setDisabled(data.commentsDisabled);
        setNextCursor(data?.nextCursor ?? null);
        setHasMore(Boolean(data?.hasMore));
      } catch {
        setError('Unable to load comments right now.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [postId, sort, me?.id, accessToken],
  );

  useEffect(() => {
    void loadComments(null, false);
  }, [loadComments]);

  const mentionSuggestions = useMemo<MentionSuggestion[]>(
    () =>
      users.map((u) => ({
        id: u.id,
        username: u.username,
        displayName: u.displayName,
        avatarUrl: u.avatarUrl,
        verified: u.verified,
      })),
    [],
  );

  const handleSubmitTopLevel = async (textOverride?: string | FormEvent) => {
    if (textOverride && typeof textOverride === 'object' && 'preventDefault' in textOverride) {
      textOverride.preventDefault();
    }
    const text = (typeof textOverride === 'string' ? textOverride : draft).trim();
    if (!text) return;
    if (!isLoggedIn || !me) {
      toast.info('Log in to join the conversation.');
      return;
    }
    setSubmitting(true);
    try {
      const token = accessToken || (await ensureAccessToken());
      const res = await fetch(`${getApiBase()}/posts/${encodeURIComponent(postId)}/comments`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ body: text }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err?.error?.detail || err?.message || 'Could not post comment');
        return;
      }
      const raw = await res.json();
      const created = (raw?.data ?? raw) as PostCommentNode;
      setItems((prev) => [created, ...prev]);
      setTotalCount((c) => c + 1);
      setDraft('');
      onCountChange?.(1);
      trackDiscoveryEvent({
        eventType: 'COMMENT_SUBMITTED',
        contentKey: `post:${postId}`,
        sourceId: postId,
        creatorId: postAuthorId,
      });
      toast.success('Comment posted');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitReply = async (parentId: string) => {
    const text = replyDraft.trim();
    if (!text) return;
    if (!isLoggedIn || !me) {
      toast.info('Log in to reply.');
      return;
    }
    const token = accessToken || (await ensureAccessToken());
    const res = await fetch(`${getApiBase()}/posts/${encodeURIComponent(postId)}/comments`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ body: text, parentId }),
    });
    if (res.ok) {
      const raw = await res.json();
      const created = (raw?.data ?? raw) as PostCommentNode;
      setItems((prev) =>
        prev.map((c) =>
          c.id === parentId
            ? { ...c, replyCount: c.replyCount + 1, replies: [...(c.replies || []), created] }
            : c,
        ),
      );
      setExpandedReplies((prev) => ({ ...prev, [parentId]: true }));
      setTotalCount((c) => c + 1);
      setReplyDraft('');
      setReplyingTo(null);
      onCountChange?.(1);
      trackDiscoveryEvent({
        eventType: 'REPLY_SUBMITTED',
        contentKey: `post:${postId}`,
        sourceId: postId,
        creatorId: postAuthorId,
      });
    }
  };

  const handleToggleLike = async (commentId: string, parentId?: string) => {
    if (!isLoggedIn || !me) {
      toast.info('Log in to like comments.');
      return;
    }
    const updateNode = (node: PostCommentNode): PostCommentNode => {
      if (node.id !== commentId) return node;
      const nextLiked = !node.liked;
      return {
        ...node,
        liked: nextLiked,
        likeCount: Math.max(0, node.likeCount + (nextLiked ? 1 : -1)),
      };
    };
    setItems((prev) =>
      prev.map((c) =>
        parentId
          ? c.id === parentId
            ? { ...c, replies: c.replies.map(updateNode) }
            : c
          : updateNode(c),
      ),
    );
    const token = accessToken || (await ensureAccessToken());
    await fetch(`${getApiBase()}/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}/like`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({}),
    }).catch(() => {});
  };

  const handleSaveEdit = async (commentId: string, parentId?: string) => {
    const text = editDraft.trim();
    if (!text || !me) return;
    const token = accessToken || (await ensureAccessToken());
    const res = await fetch(
      `${getApiBase()}/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}`,
      {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ body: text }),
      },
    );
    if (res.ok) {
      const patch = (n: PostCommentNode) => (n.id === commentId ? { ...n, text, edited: true } : n);
      setItems((prev) =>
        prev.map((c) =>
          parentId
            ? c.id === parentId
              ? { ...c, replies: c.replies.map(patch) }
              : c
            : patch(c),
        ),
      );
      setEditingId(null);
      toast.success('Comment updated');
    }
  };

  const handleDelete = async (commentId: string, parentId?: string) => {
    if (!me) return;
    const token = accessToken || (await ensureAccessToken());
    const res = await fetch(
      `${getApiBase()}/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}`,
      {
        method: 'DELETE',
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      },
    );
    if (res.ok) {
      setItems((prev) =>
        parentId
          ? prev.map((c) =>
              c.id === parentId
                ? {
                    ...c,
                    replyCount: Math.max(0, c.replyCount - 1),
                    replies: c.replies.filter((r) => r.id !== commentId),
                  }
                : c,
            )
          : prev.filter((c) => c.id !== commentId),
      );
      setTotalCount((c) => Math.max(0, c - 1));
      onCountChange?.(-1);
      toast.success('Comment removed');
    }
  };

  const renderComment = (c: PostCommentNode, parentId?: string) => {
    const isEditing = editingId === c.id;
    const resolvedAvatar =
      c.author.avatar ||
      (me && (c.authorId === me.id || c.author.username?.toLowerCase() === me.username?.toLowerCase())
        ? me.avatarUrl
        : undefined);
    return (
      <div key={c.id} className={cn('flex gap-3', parentId ? 'pt-2.5' : 'py-3.5 border-b border-line/30 last:border-b-0')}>
        <Link href={c.author.username ? `/@${c.author.username}` : '#'} className="shrink-0 pt-0.5">
          <Avatar src={resolvedAvatar} name={c.author.name} size={parentId ? 'xs' : 'sm'} />
        </Link>
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={c.author.username ? `/@${c.author.username}` : '#'}
              className="text-sm font-bold text-fg hover:text-primary"
            >
              {c.author.name}
            </Link>
            {c.isCreator && (
              <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-bold text-primary">
                Creator
              </span>
            )}
            <span className="text-xs text-muted">
              {timeAgo(c.createdAt)}
              {c.edited ? ' · edited' : ''}
            </span>
          </div>

          {isEditing ? (
            <div className="space-y-2 pt-1">
              <textarea
                rows={2}
                value={editDraft}
                onChange={(e) => setEditDraft(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
              />
              <div className="flex gap-2">
                <Button size="sm" variant="primary" onClick={() => void handleSaveEdit(c.id, parentId)}>
                  Save
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-fg/90">
              {renderCommentBodyWithMentions(c.text)}
            </p>
          )}

          {/* Comfortable Action Row */}
          <div className="flex flex-wrap items-center gap-4 pt-1 text-xs font-semibold text-muted">
            <button
              type="button"
              onClick={() => void handleToggleLike(c.id, parentId)}
              className={cn(
                'inline-flex items-center gap-1.5 py-1 transition-colors hover:text-primary',
                c.liked && 'text-primary',
              )}
            >
              <Icon name={c.liked ? 'liked' : 'like'} size={13} />
              <span className="tabular-nums">{c.likeCount}</span>
            </button>

            {!parentId && !disabled && (
              <button
                type="button"
                onClick={() => {
                  const targetUser = c.author.username || c.author.name;
                  setReplyingTo(replyingTo?.id === c.id ? null : { id: c.id, name: c.author.name });
                  setReplyDraft(`@${targetUser} `);
                }}
                className="py-1 transition-colors hover:text-fg"
              >
                Reply
              </button>
            )}

            {c.canEdit && !isEditing && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(c.id);
                  setEditDraft(c.text);
                }}
                className="py-1 transition-colors hover:text-fg"
              >
                Edit
              </button>
            )}

            {c.canDelete && (
              <button
                type="button"
                onClick={() => void handleDelete(c.id, parentId)}
                className="py-1 transition-colors hover:text-danger"
              >
                Delete
              </button>
            )}
          </div>

          {/* Inline Reply Composer */}
          {replyingTo?.id === c.id && (
            <div className="mt-2 flex gap-2">
              <input
                type="text"
                value={replyDraft}
                onChange={(e) => setReplyDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSubmitReply(c.id);
                  }
                }}
                placeholder={`Reply to ${replyingTo.name}...`}
                className="h-10 flex-1 rounded-xl border border-line bg-surface-2 px-3.5 text-sm text-fg placeholder:text-muted focus:border-accent focus:outline-none"
              />
              <Button size="sm" variant="primary" onClick={() => void handleSubmitReply(c.id)}>
                Reply
              </Button>
            </div>
          )}

          {/* Bounded 2-Level Nested Replies */}
          {!parentId && c.replies && c.replies.length > 0 && (
            <div className="pt-1">
              {!expandedReplies[c.id] && c.replies.length > 2 ? (
                <button
                  type="button"
                  onClick={() => setExpandedReplies((p) => ({ ...p, [c.id]: true }))}
                  className="text-xs font-bold text-accent hover:underline"
                >
                  View {c.replies.length} replies
                </button>
              ) : (
                <div className="ml-1 border-l-2 border-line/70 pl-4">
                  {c.replies.map((reply) => renderComment(reply, c.id))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <section id="comments" className={cn('rounded-2xl border border-line bg-surface-1 p-5 sm:p-6', className)}>
      <div className={cn('mb-4 flex flex-wrap items-center gap-3', hideTitle ? 'justify-end' : 'justify-between')}>
        {!hideTitle && (
          <div className="flex items-center gap-2.5">
            <h2 className="text-lg font-extrabold text-fg">Comments</h2>
            <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-bold tabular-nums text-muted">
              {totalCount}
            </span>
          </div>
        )}
        <div className="flex items-center gap-1 rounded-full border border-line bg-surface-2 p-1">
          {(['newest', 'top'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setSort(mode)}
              className={cn(
                'rounded-full px-3 py-1 text-xs font-bold capitalize transition-colors',
                sort === mode ? 'bg-surface-1 text-fg shadow-sm' : 'text-muted hover:text-fg',
              )}
            >
              {mode}
            </button>
          ))}
        </div>
      </div>

      {/* Composer */}
      {disabled ? (
        <div className="mb-5 rounded-2xl border border-line bg-surface-2/50 p-4 text-center text-sm text-muted">
          The creator has turned off comments for this post.
        </div>
      ) : (
        <div className="mb-6 flex items-start gap-3">
          <Avatar src={me?.avatarUrl} name={me?.displayName || 'Guest'} size="sm" className="mt-1 shrink-0" />
          <div className="flex-1 space-y-2">
            <Composer
              value={draft}
              onChange={setDraft}
              onSubmit={(val) => {
                if (val.trim() && !submitting) {
                  void handleSubmitTopLevel(val.trim());
                }
              }}
              placeholder={isLoggedIn ? 'Add a thoughtful comment... (Type @ to mention friends & creators)' : 'Log in to share your thoughts...'}
              mentionSuggestions={mentionSuggestions}
              disabled={submitting || !isLoggedIn}
            />
            <div className="flex justify-end">
              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={submitting}
                disabled={!draft.trim() || submitting || !isLoggedIn}
                onClick={() => {
                  if (draft.trim() && !submitting) {
                    void handleSubmitTopLevel(draft.trim());
                  }
                }}
              >
                Post Comment
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* List States */}
      {loading ? (
        <div className="space-y-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex gap-3">
              <Skeleton className="h-9 w-9 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-32 rounded" />
                <Skeleton className="h-4 w-full rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-danger/30 bg-danger/10 p-4 text-center">
          <p className="text-sm text-danger">{error}</p>
          <Button size="sm" variant="secondary" className="mt-2" onClick={() => void loadComments(null, false)}>
            Retry
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="py-8 text-center">
          <p className="text-sm font-semibold text-fg">No comments yet</p>
          <p className="mt-1 text-xs text-muted">Start the conversation with your perspective or question.</p>
        </div>
      ) : (
        <div>
          {items.map((c) => renderComment(c))}
          {hasMore && (
            <div className="pt-4 text-center">
              <Button
                variant="secondary"
                size="sm"
                loading={loadingMore}
                onClick={() => void loadComments(nextCursor, true)}
              >
                Load more comments
              </Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
