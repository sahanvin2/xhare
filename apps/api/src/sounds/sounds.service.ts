import * as path from "node:path";
import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { STORAGE_PROVIDER, StorageProvider } from "../common/providers/storage.provider";
import { PrismaService } from "../prisma/prisma.service";

@Injectable()
export class SoundsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  async list(q?: string, limit = 40) {
    const take = Math.min(Math.max(limit, 1), 100);
    const trimmed = q?.trim();
    const items = await this.prisma.client.sound.findMany({
      where: {
        deletedAt: null,
        ...(trimmed
          ? {
              OR: [
                { title: { contains: trimmed, mode: "insensitive" } },
                { artist: { contains: trimmed, mode: "insensitive" } },
                { creator: { username: { contains: trimmed, mode: "insensitive" } } },
              ],
            }
          : {}),
      },
      orderBy: [{ videos: { _count: "desc" } }, { createdAt: "desc" }],
      take,
      include: {
        creator: { select: { id: true, username: true, displayName: true, avatarKey: true } },
        _count: { select: { videos: true } },
      },
    });
    return {
      items: items.map((s) => ({
        ...s,
        useCount: s._count.videos,
      })),
    };
  }

  async get(id: string) {
    const sound = await this.prisma.client.sound.findUnique({
      where: { id },
      include: {
        creator: { select: { id: true, username: true, displayName: true, avatarKey: true } },
        _count: { select: { videos: true } },
      },
    });
    if (!sound || sound.deletedAt) throw new NotFoundException("Sound not found.");
    return {
      ...sound,
      useCount: sound._count.videos,
    };
  }

  async videos(id: string, cursor?: string, limit = 20) {
    const take = Math.min(limit, 100);
    const items = await this.prisma.client.video.findMany({
      where: { soundId: id, status: "PUBLISHED", visibility: "PUBLIC", deletedAt: null },
      orderBy: { publishedAt: "desc" },
      take: take + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: {
        author: { select: { id: true, username: true, displayName: true, avatarKey: true, isVerified: true } },
        stats: true,
        sound: true,
        assets: { select: { type: true, key: true, url: true } },
        hashtags: { include: { hashtag: true } },
      },
    });
    const hasMore = items.length > take;
    const slice = hasMore ? items.slice(0, take) : items;
    return { items: slice, nextCursor: hasMore ? slice[slice.length - 1]?.id ?? null : null, hasMore };
  }

  async initUploadSession(
    userId: string,
    input: { title?: string; artist?: string; filename: string; contentType?: string; durationMs?: number },
  ) {
    const cleanUserId = userId.replace(/[^a-zA-Z0-9_-]/g, "");
    const rawName = input.filename || "audio.mp3";
    const ext = path.extname(rawName).toLowerCase() || ".mp3";
    const baseName = path.basename(rawName, ext).replace(/[^a-zA-Z0-9_-]/g, "_") || "sound";
    const safeFilename = `${Date.now()}-${baseName}${ext}`;

    const creator = await this.prisma.client.user.findUnique({
      where: { id: userId },
      select: { displayName: true, username: true },
    });
    const cleanTitle = (input.title || baseName.replace(/_/g, " ")).trim().slice(0, 100) || "Custom Audio";

    const sound = await this.prisma.client.sound.create({
      data: {
        creatorId: userId,
        title: cleanTitle,
        artist: input.artist?.trim() || creator?.displayName || creator?.username || "Xhare Creator",
        durationMs: typeof input.durationMs === "number" ? input.durationMs : undefined,
        licenseType: "CREATOR_UPLOAD",
        isOriginal: true,
      },
    });

    const folder = `users/${cleanUserId}/sounds/${sound.id}`;
    const key = `${folder}/${safeFilename}`;
    const contentType = input.contentType || "audio/mpeg";

    await this.storage.ensureUserFolder(cleanUserId);
    await this.storage.createFolderMarker(folder, {
      soundId: sound.id,
      userId: cleanUserId,
      title: cleanTitle,
      filename: safeFilename,
      contentType,
      status: "uploading",
    });

    await this.prisma.client.sound.update({
      where: { id: sound.id },
      data: { audioKey: key },
    });

    const upload = await this.storage.presignPut(key, contentType);
    return {
      soundId: sound.id,
      sound: { ...sound, audioKey: key },
      key,
      folder: `${folder}/`,
      upload,
    };
  }

  async uploadBinary(
    userId: string,
    soundId: string,
    buffer: Buffer,
    contentType: string,
    filename?: string,
  ) {
    const sound = await this.prisma.client.sound.findUnique({ where: { id: soundId } });
    if (!sound || sound.deletedAt) throw new NotFoundException("Sound not found.");
    if (sound.creatorId !== userId) throw new ForbiddenException("Access denied.");
    if (!buffer || buffer.length === 0) throw new BadRequestException("Empty audio payload received.");

    const cleanUserId = userId.replace(/[^a-zA-Z0-9_-]/g, "");
    const rawName = filename || "audio.mp3";
    const ext = path.extname(rawName).toLowerCase() || ".mp3";
    const base = path.basename(rawName, ext).replace(/[^a-zA-Z0-9_-]/g, "_") || "sound";
    const folder = `users/${cleanUserId}/sounds/${soundId}`;
    const key = sound.audioKey ?? `${folder}/${Date.now()}-${base}${ext}`;

    await this.storage.uploadBuffer(key, buffer, contentType || "audio/mpeg");
    await this.storage.createFolderMarker(folder, {
      soundId,
      userId: cleanUserId,
      key,
      sizeBytes: buffer.length,
      contentType,
      status: "uploaded",
    });

    const updated = await this.prisma.client.sound.update({
      where: { id: soundId },
      data: { audioKey: key },
      include: {
        creator: { select: { id: true, username: true, displayName: true, avatarKey: true } },
      },
    });

    return {
      sound: updated,
      key,
      sizeBytes: buffer.length,
    };
  }
}
