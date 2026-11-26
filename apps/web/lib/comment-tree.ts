import type { CommentAuthor, CommentData } from '@xhare/ui';
import { getApiBase } from './api-base';

/** Recursively inserts a newly created reply under its exact `parentId` at any depth. */
export function insertReplyInTree(
  list: CommentData[],
  parentId: string,
  reply: CommentData,
): [CommentData[], boolean] {
  let inserted = false;
  const next = list.map((item) => {
    if (item.id === parentId) {
      inserted = true;
      const existing = item.replies ?? [];
      return {
        ...item,
        replyCount: (item.replyCount ?? existing.length) + 1,
        replies: [
          ...existing,
          {
            ...reply,
            mentionTo: reply.mentionTo ?? item.author.username ?? item.author.name,
          },
        ],
      };
    }
    if (item.replies && item.replies.length > 0) {
      const [childNext, childFound] = insertReplyInTree(item.replies, parentId, reply);
      if (childFound) {
        inserted = true;
        return { ...item, replies: childNext };
      }
    }
    return item;
  });
  return [next, inserted];
}

/** Recursively toggles or applies exact like status on any nested comment. */
export function updateCommentLikeInTree(
  list: CommentData[],
  commentId: string,
  override?: { liked: boolean; likeCount: number },
): CommentData[] {
  return list.map((item) => {
    if (item.id === commentId) {
      const nextLiked = override ? override.liked : !item.liked;
      const nextCount = override
        ? override.likeCount
        : Math.max(0, item.likeCount + (nextLiked ? 1 : -1));
      return { ...item, liked: nextLiked, likeCount: nextCount };
    }
    if (item.replies && item.replies.length > 0) {
      return {
        ...item,
        replies: updateCommentLikeInTree(item.replies, commentId, override),
      };
    }
    return item;
  });
}

/** Merges server-loaded nested replies under a parent comment node. */
export function setRepliesInTree(
  list: CommentData[],
  parentId: string,
  replies: CommentData[],
): CommentData[] {
  return list.map((item) => {
    if (item.id === parentId) {
      return { ...item, replies, replyCount: replies.length };
    }
    if (item.replies && item.replies.length > 0) {
      return { ...item, replies: setRepliesInTree(item.replies, parentId, replies) };
    }
    return item;
  });
}

export async function postCommentToApi(params: {
  videoId: string;
  body: string;
  parentId?: string;
  accessToken: string | null;
  ensureAccessToken: () => Promise<string | null>;
}): Promise<{ id: string } | null> {
  const token = params.accessToken || (await params.ensureAccessToken());
  if (!token) return null;
  const res = await fetch(`${getApiBase()}/comments`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      videoId: params.videoId,
      body: params.body,
      ...(params.parentId ? { parentId: params.parentId } : {}),
    }),
  });
  if (!res.ok) return null;
  const raw = await res.json().catch(() => ({}));
  return raw?.data ?? raw ?? null;
}

export async function toggleCommentLikeApi(params: {
  commentId: string;
  accessToken: string | null;
  ensureAccessToken: () => Promise<string | null>;
}): Promise<{ liked: boolean; likeCount: number } | null> {
  const token = params.accessToken || (await params.ensureAccessToken());
  if (!token) return null;
  const res = await fetch(`${getApiBase()}/comments/${encodeURIComponent(params.commentId)}/like`, {
    method: 'POST',
    credentials: 'include',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  const raw = await res.json().catch(() => ({}));
  return raw?.data ?? raw ?? null;
}

export function buildOptimisticComment(params: {
  id: string;
  text: string;
  me: { displayName?: string | null; username?: string | null; avatarUrl?: string | null; verified?: boolean } | null;
  replyToAuthor?: CommentAuthor;
}): CommentData {
  return {
    id: params.id,
    author: {
      name: params.me?.displayName || params.me?.username || 'Xhare Viewer',
      username: params.me?.username || undefined,
      avatar: params.me?.avatarUrl || undefined,
      verified: Boolean(params.me?.verified),
    },
    text: params.text,
    timeAgo: 'Just now',
    likeCount: 0,
    liked: false,
    pinned: false,
    creatorLiked: false,
    mentionTo: params.replyToAuthor?.username || params.replyToAuthor?.name,
    replyCount: 0,
    replies: [],
  };
}
