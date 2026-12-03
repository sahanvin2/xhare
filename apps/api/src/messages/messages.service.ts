import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { z } from "zod";
import { MAX_MESSAGE } from "@xhare/config";
import { MessageType } from "@xhare/db";
import { PrismaService } from "../prisma/prisma.service";

const sendMessageSchema = z.object({
  body: z.string().min(1).max(MAX_MESSAGE),
  type: z.string().optional(),
});

/**
 * Direct messaging. Message bodies are stored on the `messages.body` column.
 *
 * At-rest encryption hook: before persisting, bodies SHOULD be passed through
 * a field-level encryption service (AES-256-GCM with a per-user data key). The
 * `encryptBody`/`decryptBody` methods below mark the integration point; the
 * concrete cipher is implemented by the `CryptoService` in a follow-up
 * hardening pass and is intentionally left as a transparent no-op here so the
 * schema contract is unchanged.
 */
function resolveMediaUrl(key?: string | null): string {
  if (!key) return "";
  if (key.startsWith("http://") || key.startsWith("https://") || key.startsWith("/")) return key;
  const apiOrigin = (process.env.API_PUBLIC_URL || "http://localhost:3001").replace(/\/+$/, "");
  return `${apiOrigin}/api/v1/media/view?key=${encodeURIComponent(key)}`;
}

@Injectable()
export class MessagesService {
  constructor(private readonly prisma: PrismaService) {}

  async listContacts(userId: string, q?: string) {
    const clean = q?.trim().replace(/^@+/, "");
    const userSelect = {
      id: true,
      username: true,
      displayName: true,
      avatarKey: true,
      isVerified: true,
    } as const;

    const [blocks, follows, peerMembers] = await Promise.all([
      this.prisma.client.block.findMany({
        where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
        select: { blockerId: true, blockedId: true },
      }),
      this.prisma.client.follow.findMany({
        where: { followerId: userId },
        orderBy: { createdAt: "desc" },
        take: 100,
        select: { targetUserId: true },
      }),
      this.prisma.client.conversationMember.findMany({
        where: {
          userId: { not: userId },
          deletedAt: null,
          conversation: {
            members: { some: { userId, deletedAt: null } },
          },
        },
        orderBy: { conversation: { lastMessageAt: "desc" } },
        take: 40,
        select: { userId: true },
      }),
    ]);

    const blockedIds = new Set<string>();
    for (const b of blocks) {
      blockedIds.add(b.blockerId === userId ? b.blockedId : b.blockerId);
    }

    const followedSet = new Set(follows.map((f) => f.targetUserId));
    const knownIds = Array.from(
      new Set([...follows.map((f) => f.targetUserId), ...peerMembers.map((p) => p.userId)]),
    ).filter((id) => id !== userId && !blockedIds.has(id));

    const mapContact = (u: {
      id: string;
      username: string;
      displayName: string;
      avatarKey: string | null;
      isVerified: boolean;
    }) => ({
      id: u.id,
      username: u.username,
      displayName: u.displayName,
      avatarUrl: resolveMediaUrl(u.avatarKey),
      verified: Boolean(u.isVerified),
    });

    // Without at least 2 search characters, only surface users the viewer follows or has chatted with (privacy-safe, no directory scraping).
    if (!clean || clean.length < 2) {
      if (knownIds.length === 0) return { items: [] };
      const knownUsers = await this.prisma.client.user.findMany({
        where: {
          id: { in: knownIds },
          deletedAt: null,
          isSuspended: false,
        },
        orderBy: [{ isVerified: "desc" }, { displayName: "asc" }],
        take: 20,
        select: userSelect,
      });
      const lc = clean?.toLowerCase();
      const filtered = lc
        ? knownUsers.filter(
            (u) => u.username.toLowerCase().includes(lc) || u.displayName.toLowerCase().includes(lc),
          )
        : knownUsers;
      return { items: filtered.map(mapContact) };
    }

    const matches = await this.prisma.client.user.findMany({
      where: {
        id: { notIn: [userId, ...blockedIds] },
        deletedAt: null,
        isSuspended: false,
        OR: [
          { username: { contains: clean, mode: "insensitive" } },
          { displayName: { contains: clean, mode: "insensitive" } },
        ],
      },
      orderBy: [{ isVerified: "desc" }, { displayName: "asc" }],
      take: 15,
      select: userSelect,
    });

    // Prioritize followed/known people above wider handle matches and cap results cleanly.
    const ranked = matches
      .sort((a, b) => Number(followedSet.has(b.id)) - Number(followedSet.has(a.id)))
      .slice(0, 10);

    return { items: ranked.map(mapContact) };
  }

  async listConversations(userId: string, cursor?: string, limit = 20) {
    const take = Math.min(limit, 100);
    const memberships = await this.prisma.client.conversationMember.findMany({
      where: { userId, deletedAt: null },
      orderBy: { conversation: { lastMessageAt: "desc" } },
      take: take + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: {
        conversation: {
          include: {
            members: {
              include: {
                user: { select: { id: true, username: true, displayName: true, avatarKey: true, isVerified: true } },
              },
            },
            messages: { orderBy: { createdAt: "desc" }, take: 1 },
          },
        },
      },
    });
    const hasMore = memberships.length > take;
    const slice = hasMore ? memberships.slice(0, take) : memberships;
    const items = slice.map((m) => {
      const conv = m.conversation;
      const lastMsg = conv.messages[0];
      const hasUnread =
        Boolean(lastMsg) &&
        lastMsg.senderId !== userId &&
        (!m.lastReadAt || new Date(lastMsg.createdAt).getTime() > new Date(m.lastReadAt).getTime());
      return {
        ...conv,
        unreadCount: hasUnread ? 1 : 0,
        members: conv.members.map((mem) => ({
          ...mem,
          user: mem.user
            ? {
                id: mem.user.id,
                username: mem.user.username,
                displayName: mem.user.displayName,
                avatarKey: mem.user.avatarKey,
                avatarUrl: resolveMediaUrl(mem.user.avatarKey),
                verified: Boolean(mem.user.isVerified),
              }
            : mem.user,
        })),
      };
    });
    return { items, nextCursor: hasMore ? slice[slice.length - 1]?.id ?? null : null, hasMore };
  }

  async getOrCreateDirectConversation(userId: string, otherUserId: string) {
    if (userId === otherUserId) throw new ForbiddenException("Cannot message yourself.");
    const other = await this.prisma.client.user.findUnique({ where: { id: otherUserId } });
    if (!other || other.deletedAt || other.isSuspended) {
      throw new NotFoundException("User not found.");
    }
    const blocked = await this.prisma.client.block.findFirst({
      where: {
        OR: [
          { blockerId: userId, blockedId: otherUserId },
          { blockerId: otherUserId, blockedId: userId },
        ],
      },
      select: { id: true },
    });
    if (blocked) {
      throw new ForbiddenException("Messaging this user is unavailable.");
    }

    const existing = await this.prisma.client.conversation.findFirst({
      where: {
        type: "DIRECT",
        members: { some: { userId } },
        AND: [{ members: { some: { userId: otherUserId } } }],
      },
      include: {
        members: {
          include: {
            user: { select: { id: true, username: true, displayName: true, avatarKey: true, isVerified: true } },
          },
        },
      },
    });
    if (existing) {
      return {
        ...existing,
        members: existing.members.map((mem) => ({
          ...mem,
          user: mem.user
            ? {
                ...mem.user,
                avatarUrl: resolveMediaUrl(mem.user.avatarKey),
                verified: Boolean(mem.user.isVerified),
              }
            : mem.user,
        })),
      };
    }

    const created = await this.prisma.client.conversation.create({
      data: {
        type: "DIRECT",
        members: { create: [{ userId }, { userId: otherUserId }] },
      },
      include: {
        members: {
          include: {
            user: { select: { id: true, username: true, displayName: true, avatarKey: true, isVerified: true } },
          },
        },
      },
    });
    return {
      ...created,
      members: created.members.map((mem) => ({
        ...mem,
        user: mem.user
          ? {
              ...mem.user,
              avatarUrl: resolveMediaUrl(mem.user.avatarKey),
              verified: Boolean(mem.user.isVerified),
            }
          : mem.user,
      })),
    };
  }

  async listMessages(userId: string, conversationId: string, cursor?: string, limit = 20) {
    await this.assertMember(userId, conversationId);
    const take = Math.min(limit, 100);
    const items = await this.prisma.client.message.findMany({
      where: { conversationId, deletedAt: null },
      orderBy: { createdAt: "desc" },
      take: take + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: { sender: { select: { id: true, username: true, displayName: true, avatarKey: true } } },
    });
    const hasMore = items.length > take;
    const slice = hasMore ? items.slice(0, take) : items;
    return { items: slice, nextCursor: hasMore ? slice[slice.length - 1]?.id ?? null : null, hasMore };
  }

  async sendMessage(userId: string, conversationId: string, raw: unknown) {
    await this.assertMember(userId, conversationId);
    const input = sendMessageSchema.parse(raw);

    const message = await this.prisma.client.message.create({
      data: {
        conversationId,
        senderId: userId,
        body: this.encryptBody(input.body),
        type: (input.type as MessageType) ?? MessageType.TEXT,
      },
      include: { sender: { select: { id: true, username: true, displayName: true, avatarKey: true } } },
    });

    await this.prisma.client.conversation.update({
      where: { id: conversationId },
      data: { lastMessageId: message.id, lastMessageAt: message.createdAt },
    });
    await this.prisma.client.conversationMember.updateMany({
      where: { conversationId, userId: { not: userId } },
      data: {},
    });

    return { ...message, body: input.body };
  }

  async markRead(userId: string, conversationId: string) {
    await this.assertMember(userId, conversationId);
    await this.prisma.client.conversationMember.updateMany({
      where: { conversationId, userId },
      data: { lastReadAt: new Date() },
    });
    return { ok: true };
  }

  async getMemberUserIds(conversationId: string): Promise<string[]> {
    const members = await this.prisma.client.conversationMember.findMany({
      where: { conversationId, deletedAt: null },
      select: { userId: true },
    });
    return members.map((m) => m.userId);
  }

  async assertMember(userId: string, conversationId: string): Promise<void> {
    const membership = await this.prisma.client.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId, userId } },
    });
    if (!membership || membership.deletedAt) {
      throw new ForbiddenException("Not a member of this conversation.");
    }
  }

  /** At-rest encryption hook (no-op until CryptoService is wired in). */
  private encryptBody(body: string): string {
    return body;
  }

  /** At-rest decryption hook (no-op until CryptoService is wired in). */
  private decryptBody(body: string): string {
    return body;
  }
}