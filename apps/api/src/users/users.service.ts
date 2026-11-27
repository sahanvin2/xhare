import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { z } from "zod";
import { RESERVED_USERNAMES, USERNAME_REGEX } from "@xhare/config";
import { AgeGroup } from "@xhare/db";
import { optimizeDataUriToWebp } from "../common/image-optimizer";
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
    if (userFields.avatarKey && userFields.avatarKey.startsWith("data:image/")) {
      userFields.avatarKey = await optimizeDataUriToWebp(userFields.avatarKey, 512, 84);
    }
    if (userFields.bannerKey && userFields.bannerKey.startsWith("data:image/")) {
      userFields.bannerKey = await optimizeDataUriToWebp(userFields.bannerKey, 1280, 84);
    }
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

    let computedAgeGroup: AgeGroup | undefined;
    if (parsedBirthday instanceof Date) {
      const now = new Date();
      let age = now.getUTCFullYear() - parsedBirthday.getUTCFullYear();
      const monthDiff = now.getUTCMonth() - parsedBirthday.getUTCMonth();
      if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < parsedBirthday.getUTCDate())) {
        age -= 1;
      }
      if (age < 13) {
        throw new BadRequestException("You must be at least 13 years old to use XHARE.");
      }
      computedAgeGroup = age <= 17 ? AgeGroup.TEEN : AgeGroup.ADULT;
    }

    const updatedUser = await this.prisma.client.user.update({
      where: { id: userId },
      data: {
        ...userFields,
        ...(parsedBirthday !== undefined ? { dateOfBirth: parsedBirthday } : {}),
        ...(computedAgeGroup !== undefined ? { ageGroup: computedAgeGroup } : {}),
      },
      select: {
        id: true,
        username: true,
        displayName: true,
        bio: true,
        phone: true,
        dateOfBirth: true,
        ageGroup: true,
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

  async recordWatchHistory(
    userId: string,
    body: { videoId: string; watchDurationMs?: number; progress?: number; completed?: boolean },
  ) {
    const videoId = (body?.videoId || "").trim();
    if (!videoId) throw new BadRequestException("videoId is required.");
    const exists = await this.prisma.client.video.findUnique({ where: { id: videoId }, select: { id: true } });
    if (!exists) return { ok: false, skipped: true };
    const watchDurationMs = Math.max(0, Math.round(Number(body.watchDurationMs) || 0));
    const progress = Math.min(1, Math.max(0, Number(body.progress) || 0));
    const completed = Boolean(body.completed || progress >= 0.85);
    await this.prisma.client.watchHistory.upsert({
      where: { userId_videoId: { userId, videoId } },
      create: {
        userId,
        videoId,
        watchedAt: new Date(),
        watchDurationMs,
        progress,
        completed,
      },
      update: {
        watchedAt: new Date(),
        watchDurationMs: watchDurationMs > 0 ? watchDurationMs : undefined,
        progress: progress > 0 ? progress : undefined,
        completed: completed ? true : undefined,
      },
    });
    return { ok: true };
  }

  async removeWatchHistoryItem(userId: string, videoId: string) {
    await this.prisma.client.watchHistory.deleteMany({
      where: { userId, videoId },
    });
    return { ok: true };
  }

  async clearWatchHistory(userId: string) {
    await this.prisma.client.watchHistory.deleteMany({
      where: { userId },
    });
    return { ok: true };
  }

  async getMyActivity(userId: string) {
    const user = await this.prisma.client.user.findUnique({
      where: { id: userId },
      select: { id: true, username: true, displayName: true, email: true, createdAt: true },
    });
    if (!user) throw new NotFoundException("User not found.");

    const [
      watchHistoryRows,
      reportRows,
      likedVideoRows,
      savedVideoRows,
      commentRows,
      blockRows,
      sessionRows,
      likedPostsRows,
      savedPostsRows,
      postCommentRows,
      likedMusicRows,
      gameScoreRows,
    ] = await Promise.all([
      this.prisma.client.watchHistory.findMany({
        where: { userId },
        orderBy: { watchedAt: "desc" },
        take: 60,
        include: {
          video: {
            select: {
              id: true,
              title: true,
              caption: true,
              thumbKey: true,
              hlsKey: true,
              durationMs: true,
              kind: true,
              createdAt: true,
              author: { select: { id: true, username: true, displayName: true, avatarKey: true, isVerified: true } },
              stats: { select: { viewCount: true, likeCount: true, commentCount: true } },
            },
          },
        },
      }),
      this.prisma.client.report.findMany({
        where: { reportedById: userId },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
      this.prisma.client.like.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        take: 40,
        include: {
          video: {
            select: {
              id: true,
              title: true,
              caption: true,
              thumbKey: true,
              hlsKey: true,
              durationMs: true,
              kind: true,
              createdAt: true,
              author: { select: { id: true, username: true, displayName: true, avatarKey: true, isVerified: true } },
              stats: { select: { viewCount: true, likeCount: true, commentCount: true } },
            },
          },
        },
      }),
      this.prisma.client.save.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        take: 40,
        include: {
          video: {
            select: {
              id: true,
              title: true,
              caption: true,
              thumbKey: true,
              hlsKey: true,
              durationMs: true,
              kind: true,
              createdAt: true,
              author: { select: { id: true, username: true, displayName: true, avatarKey: true, isVerified: true } },
              stats: { select: { viewCount: true, likeCount: true, commentCount: true } },
            },
          },
        },
      }),
      this.prisma.client.comment.findMany({
        where: { authorId: userId, deletedAt: null },
        orderBy: { createdAt: "desc" },
        take: 40,
        include: {
          video: { select: { id: true, title: true, caption: true, thumbKey: true } },
        },
      }),
      this.prisma.client.block.findMany({
        where: { blockerId: userId },
        orderBy: { createdAt: "desc" },
        take: 50,
        include: {
          blocked: { select: { id: true, username: true, displayName: true, avatarKey: true } },
        },
      }),
      this.sessions(userId),
      this.prisma.client
        .$queryRawUnsafe<
          Array<{ id: string; title: string; category: string; cover_url: string | null; author_username: string; liked_at: Date }>
        >(
          `SELECT p.id, p.title, p.category, p.cover_url, p.author_username, l.created_at AS liked_at
           FROM xhare_post_likes l
           JOIN xhare_posts p ON p.id = l.post_id
           WHERE l.user_id = $1 AND p.deleted_at IS NULL
           ORDER BY l.created_at DESC LIMIT 40`,
          userId,
        )
        .catch(() => []),
      this.prisma.client
        .$queryRawUnsafe<
          Array<{ id: string; title: string; category: string; cover_url: string | null; author_username: string; saved_at: Date }>
        >(
          `SELECT p.id, p.title, p.category, p.cover_url, p.author_username, s.created_at AS saved_at
           FROM xhare_post_saves s
           JOIN xhare_posts p ON p.id = s.post_id
           WHERE s.user_id = $1 AND p.deleted_at IS NULL
           ORDER BY s.created_at DESC LIMIT 40`,
          userId,
        )
        .catch(() => []),
      this.prisma.client
        .$queryRawUnsafe<
          Array<{ id: string; post_id: string; post_title: string; body: string; created_at: Date }>
        >(
          `SELECT c.id, c.post_id, COALESCE(p.title, 'Post') AS post_title, c.body, c.created_at
           FROM xhare_post_comments c
           LEFT JOIN xhare_posts p ON p.id = c.post_id
           WHERE c.author_id = $1
           ORDER BY c.created_at DESC LIMIT 40`,
          userId,
        )
        .catch(() => []),
      this.prisma.client
        .$queryRawUnsafe<
          Array<{ id: string; title: string; artist_name: string; cover_url: string | null; genre: string; liked_at: Date }>
        >(
          `SELECT t.id, t.title, t.artist_name, t.cover_url, t.genre, l.created_at AS liked_at
           FROM xhare_music_likes l
           JOIN xhare_music_tracks t ON t.id = l.track_id
           WHERE l.user_id = $1
           ORDER BY l.created_at DESC LIMIT 40`,
          userId,
        )
        .catch(() => []),
      this.prisma.client
        .$queryRawUnsafe<
          Array<{ id: string; game_id: string; score: number; won: boolean; mode: string; team: string | null; created_at: Date }>
        >(
          `SELECT id, game_id, score, won, mode, team, created_at
           FROM xhare_game_scores
           WHERE user_id = $1 OR LOWER(username) = LOWER($2)
           ORDER BY created_at DESC LIMIT 50`,
          userId,
          user.username,
        )
        .catch(() => []),
    ]);

    const formatVideo = (v: any) => ({
      id: v.id,
      title: v.title || v.caption || "Untitled Video",
      thumbUrl: v.thumbKey || "",
      hlsUrl: v.hlsKey || "",
      durationMs: Number(v.durationMs) || 0,
      kind: v.kind || "SHORT",
      viewCount: Number(v.stats?.viewCount) || 0,
      likeCount: Number(v.stats?.likeCount) || 0,
      commentCount: Number(v.stats?.commentCount) || 0,
      author: v.author
        ? {
            id: v.author.id,
            username: v.author.username,
            displayName: v.author.displayName,
            avatarUrl: v.author.avatarKey || "",
            verified: Boolean(v.author.isVerified),
          }
        : null,
      createdAt: v.createdAt,
    });

    const watchHistory = watchHistoryRows
      .filter((r) => Boolean(r.video))
      .map((r) => ({
        id: r.id,
        videoId: r.videoId,
        watchedAt: r.watchedAt,
        watchDurationMs: r.watchDurationMs,
        progress: r.progress,
        completed: r.completed,
        video: formatVideo(r.video),
      }));

    const reports = reportRows.map((r) => ({
      id: r.id,
      targetType: r.targetType,
      targetId: r.targetId,
      category: r.category,
      reason: r.reason,
      details: r.details,
      status: r.status,
      priority: r.priority,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));

    const likedVideos = likedVideoRows
      .filter((r) => Boolean(r.video))
      .map((r) => ({ likedAt: r.createdAt, video: formatVideo(r.video) }));

    const savedVideos = savedVideoRows
      .filter((r) => Boolean(r.video))
      .map((r) => ({ savedAt: r.createdAt, video: formatVideo(r.video) }));

    const comments = [
      ...commentRows.map((c) => ({
        id: c.id,
        kind: "VIDEO" as const,
        targetId: c.videoId,
        targetTitle: c.video?.title || c.video?.caption || "Video",
        body: c.body,
        createdAt: c.createdAt,
      })),
      ...postCommentRows.map((c) => ({
        id: c.id,
        kind: "POST" as const,
        targetId: c.post_id,
        targetTitle: c.post_title,
        body: c.body,
        createdAt: c.created_at,
      })),
    ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const blockedUsers = blockRows.map((b) => ({
      id: b.blocked.id,
      username: b.blocked.username,
      displayName: b.blocked.displayName,
      avatarUrl: b.blocked.avatarKey || "",
      reason: b.reason,
      blockedAt: b.createdAt,
    }));

    return {
      user,
      watchHistory,
      reports,
      likedVideos,
      likedPosts: likedPostsRows.map((p) => ({
        id: p.id,
        title: p.title,
        category: p.category,
        coverUrl: p.cover_url || "",
        authorUsername: p.author_username,
        likedAt: p.liked_at,
      })),
      likedSongs: likedMusicRows.map((m) => ({
        id: m.id,
        title: m.title,
        artistName: m.artist_name,
        coverUrl: m.cover_url || "",
        genre: m.genre,
        likedAt: m.liked_at,
      })),
      savedVideos,
      savedPosts: savedPostsRows.map((p) => ({
        id: p.id,
        title: p.title,
        category: p.category,
        coverUrl: p.cover_url || "",
        authorUsername: p.author_username,
        savedAt: p.saved_at,
      })),
      comments,
      gameRecords: gameScoreRows.map((g) => ({
        id: g.id,
        gameId: g.game_id,
        score: Number(g.score) || 0,
        won: Boolean(g.won),
        mode: g.mode,
        team: g.team,
        playedAt: g.created_at,
      })),
      blockedUsers,
      sessions: sessionRows,
      stats: {
        totalWatched: watchHistory.length,
        totalReports: reports.length,
        totalLiked: likedVideos.length + likedPostsRows.length + likedMusicRows.length,
        totalSaved: savedVideos.length + savedPostsRows.length,
        totalComments: comments.length,
        totalGames: gameScoreRows.length,
        totalBlocked: blockedUsers.length,
        totalSessions: sessionRows.length,
      },
    };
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