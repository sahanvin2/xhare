import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { NotificationsService } from "../notifications/notifications.service";

@Injectable()
export class FollowsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async follow(followerId: string, targetId: string) {
    if (followerId === targetId) throw new BadRequestException("Cannot follow yourself.");
    const target = await this.prisma.client.user.findUnique({ where: { id: targetId } });
    if (!target) throw new NotFoundException("User not found.");

    await this.prisma.client.follow.upsert({
      where: { followerId_targetUserId: { followerId, targetUserId: targetId } },
      create: { followerId, targetUserId: targetId },
      update: {},
    });

    await this.notifications.dispatch({
      userId: targetId,
      type: "NEW_FOLLOWER",
      actorId: followerId,
      title: "New follower on Xhare",
      body: "Someone started following your profile.",
      data: { followerId },
    });
    return { ok: true };
  }

  async unfollow(followerId: string, targetId: string) {
    await this.prisma.client.follow.deleteMany({
      where: { followerId, targetUserId: targetId },
    });
    return { ok: true };
  }

  async followers(userId: string) {
    return this.prisma.client.follow.findMany({
      where: { targetUserId: userId },
      orderBy: { createdAt: "desc" },
      include: { follower: { select: { id: true, username: true, displayName: true, avatarKey: true, isVerified: true } } },
    });
  }

  async following(userId: string) {
    return this.prisma.client.follow.findMany({
      where: { followerId: userId },
      orderBy: { createdAt: "desc" },
      include: { targetUser: { select: { id: true, username: true, displayName: true, avatarKey: true, isVerified: true } } },
    });
  }

  async removeFollower(userId: string, followerId: string) {
    await this.prisma.client.follow.deleteMany({
      where: { followerId, targetUserId: userId },
    });
    return { ok: true };
  }
}