import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";

@Injectable()
export class DataRequestsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Data-export and account-deletion requests are enqueued for asynchronous
   * fulfilment by the worker (apps/worker). The API records the request and
   * returns immediately; `fulfilledAt` is set once the job completes.
   */
  async request(userId: string, type: "EXPORT" | "DELETE") {
    return this.prisma.client.dataRequest.create({
      data: { userId, type, status: "PENDING" },
    });
  }

  async listMine(userId: string, cursor?: string, limit = 20) {
    const take = Math.min(limit, 100);
    const items = await this.prisma.client.dataRequest.findMany({
      where: { userId },
      orderBy: { requestedAt: "desc" },
      take: take + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const hasMore = items.length > take;
    const slice = hasMore ? items.slice(0, take) : items;
    return { items: slice, nextCursor: hasMore ? slice[slice.length - 1]?.id ?? null : null, hasMore };
  }

  async buildArchive(userId: string) {
    const [user, videos, comments, wallet, oauthAccounts, messageCount, historyCount] = await Promise.all([
      this.prisma.client.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          username: true,
          displayName: true,
          email: true,
          phone: true,
          bio: true,
          isVerified: true,
          isPrivate: true,
          createdAt: true,
          profile: true,
        },
      }),
      this.prisma.client.video.findMany({
        where: { authorId: userId, deletedAt: null },
        orderBy: { createdAt: "desc" },
        select: { id: true, title: true, caption: true, status: true, visibility: true, durationMs: true, createdAt: true },
      }),
      this.prisma.client.comment.findMany({
        where: { authorId: userId, deletedAt: null },
        orderBy: { createdAt: "desc" },
        take: 100,
        select: { id: true, videoId: true, body: true, createdAt: true },
      }),
      this.prisma.client.wallet.findUnique({ where: { userId } }),
      this.prisma.client.oAuthAccount.findMany({
        where: { userId },
        select: { provider: true, scope: true, createdAt: true },
      }),
      this.prisma.client.message.count({ where: { senderId: userId } }),
      this.prisma.client.watchHistory.count({ where: { userId } }),
    ]);

    return {
      platform: "Xhare",
      exportedAt: new Date().toISOString(),
      account: user,
      linkedAccounts: oauthAccounts,
      wallet,
      stats: {
        uploadedVideos: videos.length,
        commentsPosted: comments.length,
        messagesSent: messageCount,
        watchHistoryEntries: historyCount,
      },
      videos,
      comments,
    };
  }
}