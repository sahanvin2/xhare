import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { z } from "zod";
import { RESERVED_USERNAMES, USERNAME_REGEX } from "@xhare/config";
import { PrismaService } from "../prisma/prisma.service";

/** Local zod schema for self-service profile updates. */
const updateProfileSchema = z
  .object({
    displayName: z.string().min(1).max(64).optional(),
    username: z.string().min(3).max(24).optional(),
    bio: z.string().max(220).optional(),
    websiteUrl: z.string().max(200).optional(),
    location: z.string().max(100).optional(),
    occupation: z.string().max(100).optional(),
    pronoun: z.string().max(40).optional(),
    gender: z.string().max(40).optional(),
    birthday: z.string().max(32).optional(),
    avatarKey: z.string().max(10_000_000).optional(),
    bannerKey: z.string().max(10_000_000).optional(),
    isPrivate: z.boolean().optional(),
    phone: z.string().max(32).optional(),
  })
  .strict();

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async me(userId: string) {
    const user = await this.prisma.client.user.findUnique({
      where: { id: userId },
      include: {
        profile: true,
        roles: { where: { deletedAt: null }, include: { role: true } },
        _count: { select: { followers: true, following: true, videos: true, likes: true } },
      },
    });
    if (!user || user.deletedAt) throw new NotFoundException("User not found.");
    const { passwordHash: _omit, ...safe } = user;
    return safe;
  }

  async updateProfile(userId: string, raw: unknown) {
    const input = updateProfileSchema.parse(raw);

    if (input.username) {
      const cleanUser = input.username.trim().toLowerCase();
      if (!USERNAME_REGEX.test(cleanUser)) {
        throw new BadRequestException("Username must be 3-24 lowercase letters, digits, dots, or underscores.");
      }
      if (RESERVED_USERNAMES.includes(cleanUser)) {
        throw new ConflictException("Username is reserved.");
      }
      const existing = await this.prisma.client.user.findUnique({ where: { username: cleanUser } });
      if (existing && existing.id !== userId) {
        throw new ConflictException("Username is already taken.");
      }
      input.username = cleanUser;
    }

    const { websiteUrl, location, occupation, pronoun, gender, birthday, ...userFields } = input;
    const resolvedGender = gender !== undefined ? gender : pronoun;
    const parsedBirthday =
      birthday && birthday.trim()
        ? (() => {
            const d = new Date(birthday);
            return Number.isNaN(d.getTime()) ? null : d;
          })()
        : birthday === ""
          ? null
          : undefined;

    const updatedUser = await this.prisma.client.user.update({
      where: { id: userId },
      data: userFields,
      select: {
        id: true,
        username: true,
        displayName: true,
        bio: true,
        phone: true,
        avatarKey: true,
        bannerKey: true,
        isVerified: true,
        isPrivate: true,
        updatedAt: true,
      },
    });

    if (userFields.avatarKey) {
      void this.prisma.client
        .$executeRawUnsafe(
          `UPDATE xhare_posts SET author_avatar_url = $1 WHERE author_id = $2`,
          userFields.avatarKey,
          userId,
        )
        .catch(() => null);
    }

    if (
      input.bio !== undefined ||
      websiteUrl !== undefined ||
      location !== undefined ||
      occupation !== undefined ||
      resolvedGender !== undefined ||
      parsedBirthday !== undefined
    ) {
      await this.prisma.client.profile.upsert({
        where: { userId },
        create: {
          userId,
          bio: input.bio ?? null,
          websiteUrl: websiteUrl ?? null,
          location: location ?? null,
          occupation: occupation ?? null,
          pronoun: resolvedGender ?? null,
          birthday: parsedBirthday ?? null,
        },
        update: {
          ...(input.bio !== undefined ? { bio: input.bio } : {}),
          ...(websiteUrl !== undefined ? { websiteUrl: websiteUrl || null } : {}),
          ...(location !== undefined ? { location: location || null } : {}),
          ...(occupation !== undefined ? { occupation: occupation || null } : {}),
          ...(resolvedGender !== undefined ? { pronoun: resolvedGender || null } : {}),
          ...(parsedBirthday !== undefined ? { birthday: parsedBirthday } : {}),
        },
      });
    }

    return updatedUser;
  }

  async usernameAvailability(username: string): Promise<{ available: boolean; reason?: string }> {
    if (!USERNAME_REGEX.test(username)) {
      return { available: false, reason: "Username must be 3-24 lowercase letters, digits, dots, or underscores." };
    }
    if (RESERVED_USERNAMES.includes(username)) {
      return { available: false, reason: "Username is reserved." };
    }
    const exists = await this.prisma.client.user.findUnique({ where: { username } });
    return { available: !exists };
  }

  async block(userId: string, targetId: string, reason?: string) {
    if (userId === targetId) throw new BadRequestException("Cannot block yourself.");
    await this.ensureUser(targetId);
    await this.prisma.client.block.upsert({
      where: { blockerId_blockedId: { blockerId: userId, blockedId: targetId } },
      create: { blockerId: userId, blockedId: targetId, reason: reason ?? null },
      update: { reason: reason ?? undefined },
    });
    // Blocking also removes any follow in either direction.
    await this.prisma.client.follow.deleteMany({
      where: {
        OR: [
          { followerId: userId, targetUserId: targetId },
          { followerId: targetId, targetUserId: userId },
        ],
      },
    });
    return { ok: true };
  }

  async unblock(userId: string, targetId: string) {
    await this.prisma.client.block.deleteMany({
      where: { blockerId: userId, blockedId: targetId },
    });
    return { ok: true };
  }

  async mute(userId: string, targetId: string) {
    if (userId === targetId) throw new BadRequestException("Cannot mute yourself.");
    await this.ensureUser(targetId);
    await this.prisma.client.mute.upsert({
      where: { muterId_mutedId: { muterId: userId, mutedId: targetId } },
      create: { muterId: userId, mutedId: targetId },
      update: {},
    });
    return { ok: true };
  }

  async unmute(userId: string, targetId: string) {
    await this.prisma.client.mute.deleteMany({
      where: { muterId: userId, mutedId: targetId },
    });
    return { ok: true };
  }

  async sessions(userId: string) {
    return this.prisma.client.session.findMany({
      where: { userId, revokedAt: null },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        userAgent: true,
        ip: true,
        expiresAt: true,
        lastSeenAt: true,
        createdAt: true,
      },
    });
  }

  async revokeSession(userId: string, sessionId: string) {
    const session = await this.prisma.client.session.findFirst({
      where: { id: sessionId, userId },
    });
    if (!session) throw new NotFoundException("Session not found.");
    await this.prisma.client.session.update({
      where: { id: sessionId },
      data: { revokedAt: new Date() },
    });
    return { ok: true };
  }

  async revokeOtherSessions(userId: string, currentSessionId?: string) {
    await this.prisma.client.session.updateMany({
      where: {
        userId,
        revokedAt: null,
        ...(currentSessionId ? { id: { not: currentSessionId } } : {}),
      },
      data: { revokedAt: new Date() },
    });
    return { ok: true };
  }

  async linkedAccounts(userId: string) {
    const [rows, user] = await Promise.all([
      this.prisma.client.oAuthAccount.findMany({
        where: { userId },
        orderBy: { createdAt: "asc" },
      }),
      this.prisma.client.user.findUnique({
        where: { id: userId },
        select: { email: true },
      }),
    ]);
    const providers = [
      { id: "google", label: "Google", iconLetter: "G" },
      { id: "apple", label: "Apple", iconLetter: "A" },
      { id: "facebook", label: "Facebook", iconLetter: "f" },
      { id: "twitter", label: "X / Twitter", iconLetter: "𝕏" },
      { id: "tiktok", label: "TikTok", iconLetter: "TT" },
    ];
    return providers.map((p) => {
      const match = rows.find((r) => r.provider.toLowerCase() === p.id);
      const isGoogleGmail =
        p.id === "google" &&
        user?.email &&
        (user.email.toLowerCase().endsWith("@gmail.com") || user.email.toLowerCase().endsWith("@googlemail.com"));
      const isConnected = Boolean(match || isGoogleGmail);
      const email = match ? match.scope || match.providerAccountId : isGoogleGmail ? user!.email : null;
      return {
        ...p,
        connected: isConnected,
        email,
        connectedAt: match?.createdAt ?? null,
      };
    });
  }

  async linkAccount(userId: string, provider: string, handleOrEmail: string) {
    const cleanProvider = provider.trim().toLowerCase();
    const cleanAccount = handleOrEmail.trim();
    if (!["google", "apple", "facebook", "twitter", "tiktok"].includes(cleanProvider)) {
      throw new BadRequestException("Unsupported provider.");
    }
    if (!cleanAccount || cleanAccount.length < 3) {
      throw new BadRequestException("Enter the email or handle to link.");
    }
    const existing = await this.prisma.client.oAuthAccount.findFirst({
      where: { userId, provider: cleanProvider },
    });
    if (existing) {
      await this.prisma.client.oAuthAccount.update({
        where: { id: existing.id },
        data: { scope: cleanAccount },
      });
    } else {
      await this.prisma.client.oAuthAccount.create({
        data: {
          userId,
          provider: cleanProvider,
          providerAccountId: `${cleanProvider}_${userId}`,
          scope: cleanAccount,
        },
      });
    }
    return this.linkedAccounts(userId);
  }

  async unlinkAccount(userId: string, provider: string) {
    await this.prisma.client.oAuthAccount.deleteMany({
      where: { userId, provider: provider.trim().toLowerCase() },
    });
    return this.linkedAccounts(userId);
  }

  async deleteAccount(userId: string, reason?: string) {
    await this.prisma.client.$transaction(async (tx) => {
      await tx.dataRequest.create({
        data: {
          userId,
          type: "DELETE",
          status: "PENDING",
        },
      });
      await tx.user.update({
        where: { id: userId },
        data: { deletedAt: new Date(), bio: reason ? `[Scheduled deletion: ${reason}]` : undefined },
      });
      await tx.session.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });
    return { ok: true, graceDays: 30 };
  }

  async publicProfile(identifier: string, viewerId?: string) {
    const cleanId = identifier.replace(/^@/, "").trim();
    const user = await this.prisma.client.user.findFirst({
      where: {
        OR: [
          { id: cleanId },
          { username: { equals: cleanId, mode: "insensitive" } },
        ],
      },
      include: {
        profile: true,
        roles: { where: { deletedAt: null }, include: { role: true } },
        _count: { select: { followers: true, following: true, videos: true, likes: true } },
      },
    });
    if (!user || user.deletedAt) throw new NotFoundException("User not found.");

    const primaryRole =
      user.roles?.[0]?.role?.key ||
      (user.username.toLowerCase() === "sahan"
        ? "SUPER_ADMIN"
        : user.isVerified
          ? "VERIFIED_CREATOR"
          : "CREATOR");

    if (user.isPrivate) {
      const isFollower = viewerId
        ? Boolean(
            await this.prisma.client.follow.findUnique({
              where: { followerId_targetUserId: { followerId: viewerId, targetUserId: user.id } },
            }),
          )
        : false;
      if (!isFollower && viewerId !== user.id) {
        return {
          id: user.id,
          username: user.username,
          displayName: user.displayName,
          avatarKey: user.avatarKey,
          isPrivate: true,
          followerCount: user._count.followers,
          followingCount: user._count.following,
          videoCount: user._count.videos,
          role: primaryRole,
          createdAt: user.createdAt,
        };
      }
    }

    return {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      avatarKey: user.avatarKey,
      bannerKey: user.bannerKey,
      bio: user.profile?.bio ?? user.bio ?? null,
      location: user.profile?.location ?? "Sri Lanka",
      websiteUrl: user.profile?.websiteUrl ?? null,
      occupation: user.profile?.occupation ?? null,
      isVerified: user.isVerified,
      isPrivate: user.isPrivate,
      followerCount: user._count.followers,
      followingCount: user._count.following,
      likeCount: user._count.likes,
      videoCount: user._count.videos,
      role: primaryRole,
      createdAt: user.createdAt,
    };
  }

  private async ensureUser(id: string): Promise<void> {
    const exists = await this.prisma.client.user.findUnique({ where: { id } });
    if (!exists) throw new NotFoundException("User not found.");
  }
}