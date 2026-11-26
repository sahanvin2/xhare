import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { z } from "zod";
import { PlaylistPrivacy } from "@xhare/db";
import { PrismaService } from "../prisma/prisma.service";

const playlistSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
  privacy: z.enum(["PUBLIC", "PRIVATE", "UNLISTED"]).optional(),
  videoIds: z.array(z.string()).optional(),
});

@Injectable()
export class PlaylistsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(ownerId: string, raw: unknown) {
    const input = playlistSchema.parse(raw);
    const uniqueIds = Array.from(new Set(input.videoIds ?? []));
    const playlist = await this.prisma.client.playlist.create({
      data: {
        ownerId,
        name: input.name,
        description: input.description,
        privacy: (input.privacy as PlaylistPrivacy) ?? PlaylistPrivacy.PUBLIC,
        videoCount: uniqueIds.length,
        ...(uniqueIds.length > 0
          ? {
              items: {
                create: uniqueIds.map((videoId, idx) => ({
                  videoId,
                  position: idx,
                })),
              },
            }
          : {}),
      },
      include: { items: true },
    });
    return playlist;
  }

  async list(ownerId: string) {
    return this.prisma.client.playlist.findMany({
      where: { ownerId, deletedAt: null },
      orderBy: { createdAt: "desc" },
      include: { items: { select: { videoId: true, position: true }, orderBy: { position: "asc" } } },
    });
  }

  async listByUser(userId: string, viewerId?: string) {
    const isOwner = Boolean(viewerId && viewerId === userId);
    return this.prisma.client.playlist.findMany({
      where: {
        ownerId: userId,
        deletedAt: null,
        ...(isOwner ? {} : { privacy: PlaylistPrivacy.PUBLIC }),
      },
      orderBy: { createdAt: "desc" },
      include: {
        items: {
          orderBy: { position: "asc" },
          include: {
            video: {
              select: { id: true, title: true, thumbKey: true, hlsKey: true, status: true, visibility: true },
            },
          },
        },
      },
    });
  }

  async get(id: string, viewerId?: string) {
    const playlist = await this.prisma.client.playlist.findUnique({
      where: { id },
      include: {
        owner: { select: { id: true, username: true, displayName: true, avatarKey: true } },
        items: {
          include: {
            video: {
              include: {
                author: { select: { id: true, username: true, displayName: true, avatarKey: true, isVerified: true } },
                stats: true,
                assets: { select: { type: true, key: true, url: true } },
              },
            },
          },
          orderBy: { position: "asc" },
        },
      },
    });
    if (!playlist || playlist.deletedAt) throw new NotFoundException("Playlist not found.");
    if (playlist.privacy === PlaylistPrivacy.PRIVATE && playlist.ownerId !== viewerId) {
      throw new ForbiddenException("Playlist is private.");
    }
    return playlist;
  }

  async update(ownerId: string, id: string, raw: unknown) {
    const input = playlistSchema.parse(raw);
    await this.ownedPlaylist(ownerId, id);
    return this.prisma.client.playlist.update({
      where: { id },
      data: {
        name: input.name,
        description: input.description,
        privacy: input.privacy as PlaylistPrivacy | undefined,
      },
    });
  }

  async remove(ownerId: string, id: string) {
    await this.ownedPlaylist(ownerId, id);
    await this.prisma.client.playlist.update({ where: { id }, data: { deletedAt: new Date() } });
    return { ok: true };
  }

  async addItem(ownerId: string, id: string, videoId: string) {
    await this.ownedPlaylist(ownerId, id);
    const count = await this.prisma.client.playlistItem.count({ where: { playlistId: id } });
    await this.prisma.client.playlistItem.upsert({
      where: { playlistId_videoId: { playlistId: id, videoId } },
      create: { playlistId: id, videoId, position: count },
      update: {},
    });
    const exactCount = await this.prisma.client.playlistItem.count({ where: { playlistId: id } });
    await this.prisma.client.playlist.update({
      where: { id },
      data: { videoCount: exactCount },
    });
    return { ok: true, videoCount: exactCount };
  }

  async addItemsBatch(ownerId: string, id: string, videoIds: string[]) {
    await this.ownedPlaylist(ownerId, id);
    let pos = await this.prisma.client.playlistItem.count({ where: { playlistId: id } });
    for (const vid of Array.from(new Set(videoIds))) {
      await this.prisma.client.playlistItem.upsert({
        where: { playlistId_videoId: { playlistId: id, videoId: vid } },
        create: { playlistId: id, videoId: vid, position: pos++ },
        update: {},
      });
    }
    const exactCount = await this.prisma.client.playlistItem.count({ where: { playlistId: id } });
    await this.prisma.client.playlist.update({
      where: { id },
      data: { videoCount: exactCount },
    });
    return { ok: true, videoCount: exactCount };
  }

  async reorder(ownerId: string, id: string, videoIds: string[]) {
    await this.ownedPlaylist(ownerId, id);
    for (let i = 0; i < videoIds.length; i++) {
      await this.prisma.client.playlistItem.updateMany({
        where: { playlistId: id, videoId: videoIds[i] },
        data: { position: i },
      });
    }
    return { ok: true };
  }

  async removeItem(ownerId: string, id: string, videoId: string) {
    await this.ownedPlaylist(ownerId, id);
    await this.prisma.client.playlistItem.deleteMany({
      where: { playlistId: id, videoId },
    });
    const exactCount = await this.prisma.client.playlistItem.count({ where: { playlistId: id } });
    await this.prisma.client.playlist.update({
      where: { id },
      data: { videoCount: exactCount },
    });
    return { ok: true, videoCount: exactCount };
  }

  private async ownedPlaylist(ownerId: string, id: string) {
    const playlist = await this.prisma.client.playlist.findFirst({ where: { id, ownerId } });
    if (!playlist) throw new NotFoundException("Playlist not found.");
  }
}