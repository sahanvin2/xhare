import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { z } from "zod";
import { MAX_COMMENT } from "@xhare/config";
import { PrismaService } from "../prisma/prisma.service";
import { NotificationsService } from "../notifications/notifications.service";

const createCommentSchema = z.object({
  videoId: z.string().min(1),
  parentId: z.string().optional(),
  body: z.string().min(1).max(MAX_COMMENT),
});

const authorSelect = {
  id: true,
  username: true,
  displayName: true,
  avatarKey: true,
  isVerified: true,
} as const;

type FlatCommentRow = {
  id: string;
  videoId: string;
  authorId: string;
  parentId: string | null;
  body: string;
  likeCount: number;
  replyCount: number;
  isPinned: boolean;
  createdAt: Date;
  updatedAt: Date;
  author: {
    id: string;
    username: string;
    displayName: string;
    avatarKey: string | null;
    isVerified: boolean;
  };
  commentLikes?: Array<{ id: string }>;
};

export type CommentTreeNode = Omit<FlatCommentRow, "commentLikes"> & {
  liked: boolean;
  mentionTo?: string;
  replies: CommentTreeNode[];
  _count: { replies: number };
};

@Injectable()
export class CommentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  private toTreeNode(r: FlatCommentRow): CommentTreeNode {
    const { commentLikes, ...rest } = r;
    return {
      ...rest,
      liked: Boolean(commentLikes && commentLikes.length > 0),
      replies: [],
      _count: { replies: 0 },
    };
  }

  private buildCommentTree(rows: FlatCommentRow[]): CommentTreeNode[] {
    const byId = new Map<string, CommentTreeNode>();
    for (const r of rows) {
      byId.set(r.id, this.toTreeNode(r));
    }
    const roots: CommentTreeNode[] = [];
    for (const r of rows) {
      const node = byId.get(r.id)!;
      if (r.parentId && byId.has(r.parentId)) {
        const parent = byId.get(r.parentId)!;
        // Tag nested replies cleanly with @parentUsername (depth >= 2 shows @replyTo clearly)
        if (parent.parentId) {
          node.mentionTo = parent.author.username;
        }
        parent.replies.push(node);
        parent._count.replies += 1;
      } else if (!r.parentId) {
        roots.push(node);
      }
    }
    return roots;
  }

  async list(
    videoId: string,
    opts: { parentId?: string; cursor?: string; sort?: string; limit?: number; viewerId?: string },
  ) {
    const limit = Math.min(opts.limit ?? 50, 100);

    // Fetch all active comments for the video once cleanly so deep multi-level nested replies
    // ("one under one under one") assemble in O(N) without N+1 queries.
    const rows = await this.prisma.client.comment.findMany({
      where: { videoId, deletedAt: null },
      orderBy: [{ isPinned: "desc" }, { createdAt: "asc" }],
      include: {
        author: { select: authorSelect },
        ...(opts.viewerId ? { commentLikes: { where: { userId: opts.viewerId }, select: { id: true } } } : {}),
      },
    });

    const roots = opts.parentId
      ? this.collectSubtreeRoots(rows as FlatCommentRow[], opts.parentId)
      : this.buildCommentTree(rows as FlatCommentRow[]);

    if (!opts.parentId) {
      roots.sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        if (opts.sort === "top") {
          if (b.likeCount !== a.likeCount) return b.likeCount - a.likeCount;
        }
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
    }

    const startIdx = opts.cursor ? Math.max(0, roots.findIndex((r) => r.id === opts.cursor) + 1) : 0;
    const sliced = roots.slice(startIdx, startIdx + limit + 1);
    return cursorResult(sliced, limit);
  }

  private collectSubtreeRoots(rows: FlatCommentRow[], parentId: string): CommentTreeNode[] {
    const byId = new Map<string, CommentTreeNode>();
    for (const r of rows) {
      byId.set(r.id, this.toTreeNode(r));
    }
    const directChildren: CommentTreeNode[] = [];
    for (const r of rows) {
      const node = byId.get(r.id)!;
      if (r.parentId === parentId) {
        directChildren.push(node);
      } else if (r.parentId && byId.has(r.parentId)) {
        const p = byId.get(r.parentId)!;
        if (p.parentId) node.mentionTo = p.author.username;
        p.replies.push(node);
        p._count.replies += 1;
      }
    }
    return directChildren;
  }

  async create(userId: string, raw: unknown) {
    const input = createCommentSchema.parse(raw);
    const video = await this.prisma.client.video.findUnique({ where: { id: input.videoId } });
    if (!video || video.deletedAt) throw new NotFoundException("Video not found.");
    if (!video.allowComments) throw new ForbiddenException("Comments are disabled on this video.");

    let parentAuthorId: string | null = null;
    if (input.parentId) {
      const parent = await this.prisma.client.comment.findUnique({
        where: { id: input.parentId },
        select: { id: true, videoId: true, authorId: true, deletedAt: true },
      });
      if (!parent || parent.deletedAt || parent.videoId !== input.videoId) {
        throw new NotFoundException("Parent comment not found.");
      }
      parentAuthorId = parent.authorId;
    }

    const comment = await this.prisma.client.comment.create({
      data: {
        videoId: input.videoId,
        authorId: userId,
        body: input.body,
        parentId: input.parentId ?? null,
      },
      include: { author: { select: authorSelect } },
    });

    await this.prisma.client.videoStats.upsert({
      where: { videoId: input.videoId },
      create: { videoId: input.videoId, commentCount: 1 },
      update: { commentCount: { increment: 1 } },
    });
    if (input.parentId) {
      await this.prisma.client.comment.update({
        where: { id: input.parentId },
        data: { replyCount: { increment: 1 } },
      });
    }

    if (video.authorId !== userId) {
      await this.notifications.dispatch({
        userId: video.authorId,
        type: "COMMENT",
        actorId: userId,
        title: "New comment on Xhare",
        body: "Someone commented on your video.",
        data: { videoId: video.id, commentId: comment.id },
      });
    }
    if (parentAuthorId && parentAuthorId !== userId && parentAuthorId !== video.authorId) {
      await this.notifications.dispatch({
        userId: parentAuthorId,
        type: "COMMENT",
        actorId: userId,
        title: "New reply on Xhare",
        body: "Someone replied to your comment.",
        data: { videoId: video.id, commentId: comment.id, parentId: input.parentId },
      });
    }

    return comment;
  }

  async pin(userId: string, commentId: string) {
    const comment = await this.prisma.client.comment.findUnique({
      where: { id: commentId },
      include: { video: { select: { authorId: true } } },
    });
    if (!comment || comment.deletedAt) throw new NotFoundException("Comment not found.");
    if (comment.video.authorId !== userId) throw new ForbiddenException("Only the video owner can pin.");

    await this.prisma.client.comment.updateMany({
      where: { videoId: comment.videoId },
      data: { isPinned: false },
    });
    return this.prisma.client.comment.update({
      where: { id: commentId },
      data: { isPinned: true },
    });
  }

  async like(userId: string, commentId: string) {
    const comment = await this.prisma.client.comment.findUnique({ where: { id: commentId } });
    if (!comment || comment.deletedAt) throw new NotFoundException("Comment not found.");

    const existing = await this.prisma.client.commentLike.findUnique({
      where: { userId_commentId: { userId, commentId } },
    });
    if (existing) {
      await this.prisma.client.commentLike.delete({ where: { id: existing.id } });
      const updated = await this.prisma.client.comment.update({
        where: { id: commentId },
        data: { likeCount: { decrement: 1 } },
        select: { likeCount: true },
      });
      return { liked: false, likeCount: Math.max(0, updated.likeCount) };
    }
    await this.prisma.client.commentLike.create({ data: { userId, commentId } });
    const updated = await this.prisma.client.comment.update({
      where: { id: commentId },
      data: { likeCount: { increment: 1 } },
      select: { likeCount: true },
    });
    return { liked: true, likeCount: updated.likeCount };
  }

  async delete(userId: string, commentId: string, allowModerate: boolean) {
    const comment = await this.prisma.client.comment.findUnique({
      where: { id: commentId },
      include: { video: { select: { authorId: true } } },
    });
    if (!comment || comment.deletedAt) throw new NotFoundException("Comment not found.");
    const isVideoOwner = comment.video?.authorId === userId;
    if (comment.authorId !== userId && !isVideoOwner && !allowModerate) {
      throw new ForbiddenException("You cannot delete this comment.");
    }
    await this.prisma.client.comment.update({
      where: { id: commentId },
      data: { deletedAt: new Date() },
    });
    return { ok: true };
  }

  async replies(commentId: string, opts: { cursor?: string; limit?: number; viewerId?: string }) {
    const parent = await this.prisma.client.comment.findUnique({
      where: { id: commentId },
      select: { videoId: true, deletedAt: true },
    });
    if (!parent || parent.deletedAt) throw new NotFoundException("Comment not found.");
    return this.list(parent.videoId, { parentId: commentId, ...opts });
  }
}

function cursorResult<T extends { id: string }>(items: T[], limit: number) {
  const hasMore = items.length > limit;
  const slice = hasMore ? items.slice(0, limit) : items;
  return { items: slice, nextCursor: hasMore ? slice[slice.length - 1]?.id ?? null : null, hasMore };
}
