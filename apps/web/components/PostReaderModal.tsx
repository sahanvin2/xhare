'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Avatar, Button, Icon, Modal, useToast } from '@xhare/ui';
import { getApiBase } from '@/lib/api-base';
import { useAuth } from '@/lib/store';
import type { PostAttachmentItem, XharePostItem } from '@/lib/post-types';
import { PostAuthGate } from '@/components/PostAuthGate';
import { EmbeddedPostVideoPlayer } from './EmbeddedPostVideoPlayer';
import { ContentOverflowMenu } from './discovery/ContentOverflowMenu';
import { cn, formatCount, timeAgo } from '@/lib/utils';

interface PostCommentNode {
  id: string;
  author: {
    name: string;
    username: string;
    avatar?: string;
    verified?: boolean;
  };
  text: string;
  createdAt: string;
  likeCount: number;
  replies: PostCommentNode[];
}

interface PostReaderModalProps {
  post: XharePostItem | null;
  open: boolean;
  onClose: () => void;
  onLike: (post: XharePostItem) => void;
  onSave: (post: XharePostItem) => void;
  onShare: (post: XharePostItem) => void;
  onCommentCountChange?: (postId: string, delta: number) => void;
  onAttachmentsChange?: (postId: string, attachments: PostAttachmentItem[]) => void;
  onEdit?: (post: XharePostItem) => void;
  onDelete?: (post: XharePostItem) => void;
  isOwner?: boolean;
  initialCommentsOpen?: boolean;
}

const PROVIDER_COLORS: Record<string, string> = {
  GDRIVE: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/35',
  MEGA: 'bg-red-500/20 text-red-300 border-red-500/35',
  DROPBOX: 'bg-sky-500/20 text-sky-300 border-sky-500/35',
  MEDIAFIRE: 'bg-blue-500/20 text-blue-300 border-blue-500/35',
  GITHUB: 'bg-zinc-500/25 text-zinc-200 border-zinc-400/35',
  ONEDRIVE: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/35',
  TELEGRAM: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/35',
  DIRECT: 'bg-primary/20 text-primary border-primary/35',
};

/**
 * Video-player-style Post & Article Reader stage.
 * Renders cover imagery, inline playable video (author-placed Top or Bottom),
 * outsourced external resource download vault cards, and a toggleable threaded
 * comments sidebar right inside the stage.
 */
export function PostReaderModal({
  post,
  open,
  onClose,
  onLike,
  onSave,
  onShare,
  onCommentCountChange,
  onAttachmentsChange,
  onEdit,
  onDelete,
  isOwner = false,
  initialCommentsOpen = false,
}: PostReaderModalProps) {
  const me = useAuth((s) => s.me);
  const accessToken = useAuth((s) => s.accessToken);
  const ensureAccessToken = useAuth((s) => s.ensureAccessToken);
  const toast = useToast();

  const [commentsOpen, setCommentsOpen] = useState(initialCommentsOpen);
  const [comments, setComments] = useState<PostCommentNode[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [replyTo, setReplyTo] = useState<{ id: string; username: string } | null>(null);
  const [postingComment, setPostingComment] = useState(false);

  const loadComments = useCallback(async (postId: string) => {
    setLoadingComments(true);
    try {
      const res = await fetch(`${getApiBase()}/posts/${encodeURIComponent(postId)}/comments`, {
        credentials: 'include',
      });
      if (res.ok) {
        const raw = await res.json();
        setComments(raw?.data?.items || raw?.items || []);
      }
    } finally {
      setLoadingComments(false);
    }
  }, []);

  useEffect(() => {
    if (!open || !post) return;
    setCommentsOpen(initialCommentsOpen);
    setReplyTo(null);
    setCommentText('');
    void loadComments(post.id);
  }, [open, post?.id, initialCommentsOpen, loadComments]);

  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!post || !commentText.trim() || postingComment) return;
    setPostingComment(true);
    try {
      const res = await fetch(`${getApiBase()}/posts/${encodeURIComponent(post.id)}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: me?.id ?? 'usr_sahan',
          body: commentText.trim(),
          parentId: replyTo?.id ?? null,
        }),
      });
      if (res.ok) {
        setCommentText('');
        setReplyTo(null);
        await loadComments(post.id);
        onCommentCountChange?.(post.id, 1);
      }
    } finally {
      setPostingComment(false);
    }
  };

  const handleDownloadResource = async (att: PostAttachmentItem) => {
    if (!post) return;
    const token = accessToken || (await ensureAccessToken());
    window.open(att.url, '_blank', 'noopener,noreferrer');
    try {
      const res = await fetch(
        `${getApiBase()}/posts/${encodeURIComponent(post.id)}/attachments/${encodeURIComponent(att.id)}/download`,
        {
          method: 'POST',
          credentials: 'include',
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        },
      );
      if (res.ok) {
        const raw = await res.json();
        const nextList = raw?.data?.attachments || raw?.attachments;
        if (Array.isArray(nextList)) {
          onAttachmentsChange?.(post.id, nextList);
        }
      }
    } catch {}
  };

  if (!post) return null;

  const hasVideo = Boolean(post.videoUrl || post.videoId);
  const mediaTop = post.mediaPosition === 'TOP';
  const attachments = post.attachments ?? [];

  const renderVideoBlock = () =>
    hasVideo ? (
      <EmbeddedPostVideoPlayer
        videoUrl={post.videoUrl}
        videoId={post.videoId}
        posterUrl={post.videoPosterUrl || post.coverUrl}
        title={post.videoTitle || post.title}
      />
    ) : null;

  const renderCoverBlock = () =>
    post.coverUrl && (!hasVideo || !mediaTop) ? (
      <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-line bg-black">
        <img
          src={post.coverUrl}
          alt={post.title}
          onError={(e) => {
            if (!e.currentTarget.src.endsWith('/images/og-image.jpg')) {
              e.currentTarget.src = '/images/og-image.jpg';
            }
          }}
          className="h-full w-full object-cover"
        />
      </div>
    ) : null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      className={cn(commentsOpen ? 'max-w-[1160px]' : 'max-w-[820px]', 'transition-all duration-200')}
      title={
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2.5 py-0.5 text-[11px] font-bold text-primary">
            <Icon
              name={
                post.kind === 'VIDEO_POST'
                  ? 'play'
                  : post.kind === 'RESOURCE'
                    ? 'download'
                    : 'article'
              }
              size={11}
            />
            {post.category}
          </span>
          <span className="text-xs font-medium text-muted">
            {post.author.displayName} · {formatCount(post.viewCount)} views
          </span>
        </div>
      }
    >
      <div
        className={cn(
          'grid gap-6',
          commentsOpen ? 'lg:grid-cols-[minmax(0,1fr)_360px]' : 'grid-cols-1',
        )}
      >
        {/* Main Editorial & Media Stage */}
        <div className="min-w-0 space-y-5">
          {/* Media Placed at TOP (when author chose Top placement) */}
          {mediaTop && (hasVideo ? renderVideoBlock() : renderCoverBlock())}

          {/* Headline & Subtitle */}
          <div>
            <h2 className="text-2xl font-extrabold leading-tight text-fg sm:text-3xl">
              {post.title}
            </h2>
            {post.subtitle && (
              <p className="mt-2 text-sm leading-relaxed text-muted">{post.subtitle}</p>
            )}
          </div>

          {/* Author Strip + Right-Aligned Three-Dot Actions */}
          <div className="flex flex-nowrap items-start justify-between gap-2.5 border-y border-line/70 py-3">
            <Link
              href={`/@${post.author.username}`}
              onClick={onClose}
              className="flex min-w-0 flex-1 items-center gap-2.5 group"
            >
              <Avatar
                src={post.author.avatarUrl}
                name={post.author.displayName}
                verified={post.author.verified}
                size="md"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-fg group-hover:text-primary transition-colors">
                  {post.author.displayName}
                </p>
                <p className="truncate text-xs text-muted">
                  @{post.author.username} · {timeAgo(post.createdAt)}
                </p>
              </div>
            </Link>

            <div className="flex shrink-0 items-center gap-1.5">
              <ContentOverflowMenu
                contentKey={`post:${post.id}`}
                sourceId={post.id}
                creatorId={post.authorId}
                creatorUsername={post.author.username}
                topicSlug={post.category}
                shareUrl={`/posts/${post.id}`}
                isAuthorOrAdmin={Boolean(isOwner)}
                onEdit={isOwner && onEdit ? () => onEdit(post) : undefined}
                onDelete={isOwner && onDelete ? () => onDelete(post) : undefined}
              />
            </div>
          </div>

          {/* Cover Image (when mediaPosition is BOTTOM and cover exists) */}
          {!mediaTop && post.coverUrl && !hasVideo && renderCoverBlock()}
          {!mediaTop && post.coverUrl && hasVideo && post.coverUrl !== post.videoPosterUrl && renderCoverBlock()}

          {/* Formatted Article Body (or sign-in gate for long-form) */}
          {post.requiresAuth ? (
            <PostAuthGate postId={post.id} teaser={post.teaser} />
          ) : (
            <div className="space-y-4 text-[15px] leading-7 text-fg/95 whitespace-pre-line">
              {post.body}
            </div>
          )}

          {/* Tags */}
          {post.tags && post.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {post.tags.map((t) => (
                <span
                  key={t}
                  className="rounded-full border border-line bg-surface-2 px-2.5 py-0.5 text-xs font-medium text-accent"
                >
                  #{t}
                </span>
              ))}
            </div>
          )}

          {/* Media Placed at BOTTOM (default — playable inline video right below article!) */}
          {!mediaTop && hasVideo && renderVideoBlock()}

          {/* External Outsourced Resource Vault Downloads */}
          {!post.requiresAuth && attachments.length > 0 && (
            <div className="space-y-2.5 rounded-2xl border border-line bg-surface-1/90 p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent/15 text-accent">
                    <Icon name="download" size="sm" />
                  </span>
                  <div>
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-fg">
                      External Resource Downloads ({attachments.length})
                    </h3>
                    <p className="text-[11px] text-muted">
                      Outsourced verified creator links — hosted externally with direct access.
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                {attachments.map((att) => {
                  const providerStyle =
                    PROVIDER_COLORS[att.provider?.toUpperCase()] || PROVIDER_COLORS.DIRECT;
                  return (
                    <div
                      key={att.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line/80 bg-surface-2/60 p-3 transition-colors hover:border-fg/25"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={cn(
                              'rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide',
                              providerStyle,
                            )}
                          >
                            {att.provider || 'DIRECT'}
                          </span>
                          {att.fileSize && (
                            <span className="rounded-md bg-black/50 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-fg">
                              {att.fileSize}
                            </span>
                          )}
                          {att.fileType && (
                            <span className="text-[10px] font-semibold text-muted">
                              · {att.fileType}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 truncate text-sm font-bold text-fg">{att.label}</p>
                        <p className="truncate text-[11px] text-muted">
                          {formatCount(att.downloads || 0)} downloads · {att.url}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(att.url);
                            toast.success('Download link copied!');
                          }}
                          title="Copy link"
                          className="flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-surface-1 text-muted hover:text-fg"
                        >
                          <Icon name="copy" size="sm" />
                        </button>
                        <Button
                          size="sm"
                          variant="primary"
                          leftIcon="download"
                          className="rounded-xl"
                          onClick={() => void handleDownloadResource(att)}
                        >
                          Download
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Video-Player-Style Interactive Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface-1 px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onLike(post)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-all',
                  post.liked
                    ? 'border-primary/50 bg-primary/15 text-primary'
                    : 'border-line bg-surface-2 text-fg hover:border-primary/40 hover:text-primary',
                )}
              >
                <Icon name={post.liked ? 'liked' : 'like'} size="sm" />
                <span className="tabular-nums">{formatCount(post.likeCount)}</span>
              </button>

              <button
                type="button"
                onClick={() => setCommentsOpen((v) => !v)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-all',
                  commentsOpen
                    ? 'border-accent/50 bg-accent/15 text-accent'
                    : 'border-line bg-surface-2 text-fg hover:border-accent/40 hover:text-accent',
                )}
              >
                <Icon name="comment" size="sm" />
                <span>Comments</span>
                <span className="tabular-nums">({formatCount(post.commentCount)})</span>
              </button>

              <button
                type="button"
                onClick={() => onSave(post)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-all',
                  post.saved
                    ? 'border-amber-400/50 bg-amber-500/15 text-amber-300'
                    : 'border-line bg-surface-2 text-fg hover:border-amber-400/40 hover:text-amber-300',
                )}
              >
                <Icon name={post.saved ? 'saved' : 'save'} size="sm" />
                <span>{post.saved ? 'Saved' : 'Save'}</span>
                <span className="tabular-nums">({formatCount(post.saveCount)})</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => onShare(post)}
              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-3.5 py-1.5 text-xs font-bold text-fg transition-colors hover:border-primary/50 hover:text-primary"
            >
              <Icon name="share" size="sm" />
              <span>Share</span>
              {post.shareCount > 0 && (
                <span className="tabular-nums text-muted">({formatCount(post.shareCount)})</span>
              )}
            </button>
          </div>
        </div>

        {/* Slide-Out Threaded Comments Panel (Like Main Video Player!) */}
        {commentsOpen && (
          <aside className="flex flex-col rounded-2xl border border-line bg-surface-1 p-4 lg:max-h-[72dvh]">
            <div className="mb-3 flex items-center justify-between border-b border-line pb-2.5">
              <div className="flex items-center gap-2">
                <Icon name="comment" size="sm" className="text-accent" />
                <h3 className="text-sm font-extrabold text-fg">
                  Comments ({formatCount(post.commentCount)})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCommentsOpen(false)}
                className="text-xs font-semibold text-muted hover:text-fg"
              >
                Hide
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto pr-1 min-h-[220px]">
              {loadingComments ? (
                <p className="py-8 text-center text-xs text-muted">Loading comments...</p>
              ) : comments.length === 0 ? (
                <div className="py-10 text-center">
                  <Icon name="comment" size="md" className="mx-auto mb-2 text-muted/60" />
                  <p className="text-xs font-semibold text-fg">No comments yet</p>
                  <p className="mt-0.5 text-[11px] text-muted">
                    Start the conversation below!
                  </p>
                </div>
              ) : (
                comments.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-line/70 bg-surface-2/50 p-3 space-y-2"
                  >
                    <div className="flex items-start gap-2">
                      <Avatar
                        src={c.author.avatar}
                        name={c.author.name}
                        verified={c.author.verified}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate text-xs font-bold text-fg">
                            {c.author.name}
                          </span>
                          <span className="text-[10px] text-muted">
                            {timeAgo(c.createdAt)}
                          </span>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-fg/90">{c.text}</p>
                        <button
                          type="button"
                          onClick={() => setReplyTo({ id: c.id, username: c.author.username })}
                          className="mt-1 text-[11px] font-bold text-accent hover:underline"
                        >
                          Reply
                        </button>
                      </div>
                    </div>

                    {c.replies && c.replies.length > 0 && (
                      <div className="ml-6 space-y-2 border-l-2 border-line pl-3">
                        {c.replies.map((rep) => (
                          <div key={rep.id} className="space-y-0.5">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[11px] font-bold text-fg">
                                {rep.author.name}
                              </span>
                              <span className="text-[10px] text-muted">
                                @{rep.author.username} · {timeAgo(rep.createdAt)}
                              </span>
                            </div>
                            <p className="text-xs leading-relaxed text-fg/90">{rep.text}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={handleSubmitComment}
              className="mt-3 space-y-2 border-t border-line pt-3"
            >
              {replyTo && (
                <div className="flex items-center justify-between rounded-lg bg-accent/10 px-2.5 py-1 text-[11px] text-accent">
                  <span>Replying to @{replyTo.username}</span>
                  <button
                    type="button"
                    onClick={() => setReplyTo(null)}
                    className="font-bold hover:underline"
                  >
                    Cancel
                  </button>
                </div>
              )}
              <div className="flex gap-2">
                <input
                  type="text"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder={replyTo ? `Reply to @${replyTo.username}...` : 'Write a comment...'}
                  className="flex-1 rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-fg placeholder:text-muted focus:border-accent focus:outline-none"
                />
                <Button
                  type="submit"
                  size="sm"
                  variant="primary"
                  disabled={postingComment || !commentText.trim()}
                >
                  Send
                </Button>
              </div>
            </form>
          </aside>
        )}
      </div>
    </Modal>
  );
}
