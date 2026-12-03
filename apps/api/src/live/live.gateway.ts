import { Inject, Logger } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from "@nestjs/websockets";
import type Redis from "ioredis";
import type { Server, Socket } from "socket.io";
import { LiveStreamStatus } from "@xhare/config";
import { PrismaService } from "../prisma/prisma.service";
import { REDIS_CLIENT } from "../redis/redis.constants";

const BANNED_WORDS = ["spamword", "scamlink", "bannedphrase"];
const SLOW_MODE_MS = 2000;

interface LiveSocket extends Socket {
  userId?: string;
  joinedStreamId?: string;
}

/**
 * Socket.IO gateway for live streams:
 * 1) Enforces JWT-authenticated slow-mode & moderation for chat
 * 2) Coordinates multi-peer WebRTC live video & audio streaming between Host & Viewers
 * 3) Tracks real-time connected room viewers cleanly
 */
interface LivePollState {
  optionA: string;
  optionB: string;
  votesA: number;
  votesB: number;
  votedBy: Map<string, "a" | "b">;
}

@WebSocketGateway({ namespace: "/live", cors: { origin: "*", credentials: true } })
export class LiveGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(LiveGateway.name);
  private readonly broadcasterByStream = new Map<string, string>();
  private readonly pollByStream = new Map<string, LivePollState>();

  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  async handleConnection(client: LiveSocket): Promise<void> {
    try {
      const token = extractToken(client);
      if (token) {
        const payload = await this.jwt.verifyAsync<{ sub: string }>(token);
        client.userId = payload.sub;
      }
    } catch {
      // Allow read-only spectator/WebRTC viewing even when token expired or guest
      this.logger.debug("Live socket connected as read-only viewer.");
    }
  }

  handleDisconnect(client: LiveSocket): void {
    const streamId = client.joinedStreamId;
    if (!streamId) return;
    if (this.broadcasterByStream.get(streamId) === client.id) {
      this.broadcasterByStream.delete(streamId);
      this.server.to(`stream:${streamId}`).emit("rtc:broadcaster-offline", { liveStreamId: streamId });
    }
    this.broadcastRoomViewerCount(streamId);
  }

  @SubscribeMessage("join:stream")
  async joinStream(
    @ConnectedSocket() client: LiveSocket,
    @MessageBody() body: { liveStreamId: string },
  ): Promise<void> {
    if (!body?.liveStreamId) return;
    const stream = await this.prisma.client.liveStream.findUnique({ where: { id: body.liveStreamId } });
    if (!stream || stream.status === LiveStreamStatus.ENDED) return;

    client.joinedStreamId = body.liveStreamId;
    client.join(`stream:${body.liveStreamId}`);

    const roomCount = this.broadcastRoomViewerCount(body.liveStreamId);
    const updatedCount = Math.max(stream.viewerCount, roomCount);
    const nextPeak = Math.max(stream.peakViewerCount, updatedCount);
    await this.prisma.client.liveStream
      .update({
        where: { id: body.liveStreamId },
        data: {
          viewerCount: updatedCount,
          peakViewerCount: nextPeak,
        },
      })
      .catch(() => {});

    client.emit("joined:stream", {
      liveStreamId: body.liveStreamId,
      viewerCount: updatedCount,
      peakViewerCount: nextPeak,
      broadcasterSocketId: this.broadcasterByStream.get(body.liveStreamId) ?? null,
    });
    const poll = this.getOrInitPoll(body.liveStreamId);
    client.emit("poll:state", {
      liveStreamId: body.liveStreamId,
      optionA: poll.optionA,
      optionB: poll.optionB,
      votesA: poll.votesA,
      votesB: poll.votesB,
    });
  }

  private getOrInitPoll(streamId: string): LivePollState {
    let poll = this.pollByStream.get(streamId);
    if (!poll) {
      poll = {
        optionA: "Drop more behind-the-scenes clips!",
        optionB: "Do a live Q&A session next!",
        votesA: 0,
        votesB: 0,
        votedBy: new Map(),
      };
      this.pollByStream.set(streamId, poll);
    }
    return poll;
  }

  @SubscribeMessage("poll:update")
  async pollUpdate(
    @ConnectedSocket() client: LiveSocket,
    @MessageBody() body: { liveStreamId: string; optionA?: string; optionB?: string; resetVotes?: boolean },
  ): Promise<void> {
    if (!body?.liveStreamId || !client.userId) return;
    const stream = await this.prisma.client.liveStream.findUnique({ where: { id: body.liveStreamId } });
    if (!stream || stream.userId !== client.userId) return;
    const poll = this.getOrInitPoll(body.liveStreamId);
    if (body.optionA && body.optionA.trim()) poll.optionA = body.optionA.trim().slice(0, 80);
    if (body.optionB && body.optionB.trim()) poll.optionB = body.optionB.trim().slice(0, 80);
    if (body.resetVotes) {
      poll.votesA = 0;
      poll.votesB = 0;
      poll.votedBy.clear();
    }
    this.server.to(`stream:${body.liveStreamId}`).emit("poll:state", {
      liveStreamId: body.liveStreamId,
      optionA: poll.optionA,
      optionB: poll.optionB,
      votesA: poll.votesA,
      votesB: poll.votesB,
    });
  }

  @SubscribeMessage("poll:vote")
  pollVote(
    @ConnectedSocket() client: LiveSocket,
    @MessageBody() body: { liveStreamId: string; option: "a" | "b" },
  ): void {
    if (!body?.liveStreamId || (body.option !== "a" && body.option !== "b")) return;
    const voterKey = client.userId || client.id;
    const poll = this.getOrInitPoll(body.liveStreamId);
    const prev = poll.votedBy.get(voterKey);
    if (prev === body.option) return;
    if (prev === "a") poll.votesA = Math.max(0, poll.votesA - 1);
    if (prev === "b") poll.votesB = Math.max(0, poll.votesB - 1);
    poll.votedBy.set(voterKey, body.option);
    if (body.option === "a") poll.votesA += 1;
    else poll.votesB += 1;
    this.server.to(`stream:${body.liveStreamId}`).emit("poll:state", {
      liveStreamId: body.liveStreamId,
      optionA: poll.optionA,
      optionB: poll.optionB,
      votesA: poll.votesA,
      votesB: poll.votesB,
    });
  }

  @SubscribeMessage("stream:cheer")
  streamCheer(
    @ConnectedSocket() client: LiveSocket,
    @MessageBody() body: { liveStreamId: string; likeCount?: number },
  ): void {
    if (!body?.liveStreamId) return;
    this.server.to(`stream:${body.liveStreamId}`).emit("like:update", {
      liveStreamId: body.liveStreamId,
      ...(typeof body.likeCount === "number" ? { likeCount: body.likeCount } : {}),
      fromSocketId: client.id,
    });
  }

  // ---------------------------------------------------------------------------
  // WebRTC Broadcast Signaling (Host Camera / Screen -> All Live Room Viewers)
  // ---------------------------------------------------------------------------

  @SubscribeMessage("rtc:broadcaster-ready")
  async broadcasterReady(
    @ConnectedSocket() client: LiveSocket,
    @MessageBody() body: { liveStreamId: string },
  ): Promise<void> {
    if (!body?.liveStreamId || !client.userId) return;
    const stream = await this.prisma.client.liveStream.findUnique({ where: { id: body.liveStreamId } });
    if (!stream || stream.userId !== client.userId) return;

    this.broadcasterByStream.set(body.liveStreamId, client.id);
    client.joinedStreamId = body.liveStreamId;
    client.join(`stream:${body.liveStreamId}`);

    this.server.to(`stream:${body.liveStreamId}`).emit("rtc:broadcaster-online", {
      liveStreamId: body.liveStreamId,
      broadcasterSocketId: client.id,
    });
  }

  @SubscribeMessage("rtc:broadcaster-stop")
  async broadcasterStop(
    @ConnectedSocket() client: LiveSocket,
    @MessageBody() body: { liveStreamId: string; ended?: boolean },
  ): Promise<void> {
    if (!body?.liveStreamId) return;
    if (this.broadcasterByStream.get(body.liveStreamId) === client.id) {
      this.broadcasterByStream.delete(body.liveStreamId);
      this.server.to(`stream:${body.liveStreamId}`).emit("rtc:broadcaster-offline", {
        liveStreamId: body.liveStreamId,
        ended: Boolean(body.ended),
      });
    }
    if (body.ended) {
      this.server.to(`stream:${body.liveStreamId}`).emit("stream:ended", {
        liveStreamId: body.liveStreamId,
      });
    }
  }

  @SubscribeMessage("rtc:watcher")
  watcher(
    @ConnectedSocket() client: LiveSocket,
    @MessageBody() body: { liveStreamId: string },
  ): void {
    if (!body?.liveStreamId) return;
    const hostSocketId = this.broadcasterByStream.get(body.liveStreamId);
    if (!hostSocketId || hostSocketId === client.id) return;
    this.server.to(hostSocketId).emit("rtc:watcher", {
      liveStreamId: body.liveStreamId,
      watcherId: client.id,
      watcherSocketId: client.id,
    });
  }

  @SubscribeMessage("rtc:offer")
  rtcOffer(
    @ConnectedSocket() client: LiveSocket,
    @MessageBody() body: { toSocketId: string; liveStreamId: string; sdp: unknown },
  ): void {
    if (!body?.toSocketId || !body.sdp) return;
    this.server.to(body.toSocketId).emit("rtc:offer", {
      fromSocketId: client.id,
      liveStreamId: body.liveStreamId,
      sdp: body.sdp,
    });
  }

  @SubscribeMessage("rtc:answer")
  rtcAnswer(
    @ConnectedSocket() client: LiveSocket,
    @MessageBody() body: { toSocketId: string; sdp: unknown },
  ): void {
    if (!body?.toSocketId || !body.sdp) return;
    this.server.to(body.toSocketId).emit("rtc:answer", {
      fromSocketId: client.id,
      sdp: body.sdp,
    });
  }

  @SubscribeMessage("rtc:ice")
  rtcIce(
    @ConnectedSocket() client: LiveSocket,
    @MessageBody() body: { toSocketId: string; candidate: unknown },
  ): void {
    if (!body?.toSocketId || !body.candidate) return;
    this.server.to(body.toSocketId).emit("rtc:ice", {
      fromSocketId: client.id,
      candidate: body.candidate,
    });
  }

  @SubscribeMessage("chat:send")
  async chat(
    @ConnectedSocket() client: LiveSocket,
    @MessageBody() body: { liveStreamId: string; message: string },
  ): Promise<void> {
    const userId = client.userId;
    if (!userId) return;

    const clean = body.message.trim();
    if (!clean || BANNED_WORDS.some((w) => clean.toLowerCase().includes(w))) return;

    const slowKey = `live:slow:${body.liveStreamId}:${userId}`;
    const lastSend = await this.redis.get(slowKey);
    if (lastSend && Date.now() - Number(lastSend) < SLOW_MODE_MS) return;

    const followerOnly = (await this.redis.get(`live:follower-only:${body.liveStreamId}`)) === "1";
    if (followerOnly) {
      const stream = await this.prisma.client.liveStream.findUnique({ where: { id: body.liveStreamId } });
      if (stream && stream.userId !== userId) {
        const follows = await this.prisma.client.follow.findUnique({
          where: { followerId_targetUserId: { followerId: userId, targetUserId: stream.userId } },
        });
        if (!follows) return;
      }
    }

    await this.redis.set(slowKey, String(Date.now()), "EX", Math.ceil(SLOW_MODE_MS / 1000));

    const message = await this.prisma.client.liveChatMessage.create({
      data: { liveStreamId: body.liveStreamId, userId, body: clean },
      include: { user: { select: { id: true, username: true, displayName: true, avatarKey: true } } },
    });
    this.server.to(`stream:${body.liveStreamId}`).emit("chat:new", message);
  }

  @SubscribeMessage("mod:action")
  async modAction(
    @ConnectedSocket() client: LiveSocket,
    @MessageBody() body: { liveStreamId: string; action: string; targetUserId: string },
  ): Promise<void> {
    const userId = client.userId;
    if (!userId) return;

    const stream = await this.prisma.client.liveStream.findUnique({ where: { id: body.liveStreamId } });
    if (!stream) return;
    const isModerator = await this.isLiveModerator(userId, stream.userId);
    if (userId !== stream.userId && !isModerator) return;

    if (body.action === "delete") {
      await this.prisma.client.liveChatMessage.deleteMany({
        where: { liveStreamId: body.liveStreamId, userId: body.targetUserId },
      });
    }
    this.server.to(`stream:${body.liveStreamId}`).emit("mod:event", {
      liveStreamId: body.liveStreamId,
      action: body.action,
      targetUserId: body.targetUserId,
      byUserId: userId,
    });
  }

  private broadcastRoomViewerCount(liveStreamId: string): number {
    try {
      const adapter = this.server?.sockets?.adapter as unknown as {
        rooms?: Map<string, Set<string>>;
      };
      const count = adapter?.rooms?.get(`stream:${liveStreamId}`)?.size ?? 1;
      this.server.to(`stream:${liveStreamId}`).emit("stream:viewers", {
        liveStreamId,
        viewerCount: Math.max(1, count),
      });
      void this.prisma.client.liveStream
        .updateMany({ where: { id: liveStreamId }, data: { viewerCount: Math.max(1, count) } })
        .catch(() => {});
      return count;
    } catch {
      return 1;
    }
  }

  private async isLiveModerator(userId: string, streamOwnerId: string): Promise<boolean> {
    const userRole = await this.prisma.client.userRole.findFirst({
      where: { userId, role: { key: "LIVE_MODERATOR" } },
    });
    return Boolean(userRole) && userId !== streamOwnerId;
  }
}

function extractToken(client: Socket): string {
  const auth = client.handshake.auth?.token as string | undefined;
  if (auth) return auth;
  const cookies = (client.handshake.headers.cookie ?? "").split(";").map((c) => c.trim());
  const access = cookies.find((c) => c.startsWith("access_token="));
  return access ? access.slice("access_token=".length) : "";
}
