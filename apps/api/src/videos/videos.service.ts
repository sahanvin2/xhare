import * as path from "node:path";
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { publishVideoSchema } from "@xhare/config";
import { z } from "zod";
import { Prisma, RoleKey, VideoKind, VideoStatus, Visibility } from "@xhare/db";
import { PrismaService } from "../prisma/prisma.service";
import { QueueService } from "../queue/queue.service";
import { ContentClassificationService } from "../discovery/content-classification.service";
import { probeMediaBuffer, probeMediaFile, probeMediaUrl } from "../common/media-probe";
import { STORAGE_PROVIDER, StorageProvider } from "../common/providers/storage.provider";

const updateVideoSchema = z
  .object({
    title: z.string().max(200).optional(),
    caption: z.string().max(2200).optional(),
    visibility: z.enum(["PUBLIC", "PRIVATE", "UNLISTED", "FOLLOWERS"]).optional(),
    status: z.enum(["PUBLISHED", "DRAFT", "SCHEDULED", "PROCESSING"]).optional(),
    category: z.string().max(100).nullable().optional(),
    hashtags: z.array(z.string().max(100)).max(25).optional(),
    allowComments: z.boolean().optional(),
    allowDuet: z.boolean().optional(),
    allowStitch: z.boolean().optional(),
    allowDownload: z.boolean().optional(),
    allowSave: z.boolean().optional(),
    soundId: z.string().nullable().optional(),
    thumbKey: z.string().nullable().optional(),
    durationMs: z.number().int().min(0).max(86_400_000).optional(),
    seoTitle: z.string().max(200).nullable().optional(),
    seoDescription: z.string().max(500).nullable().optional(),
    seoKeywords: z.array(z.string().max(80)).max(25).optional(),
    isPinned: z.boolean().optional(),
    scheduledAt: z.string().datetime().nullable().optional(),
  })
  .strict();

const VISIBILITY_MAP: Record<string, Visibility> = {
  PUBLIC: Visibility.PUBLIC,
  PRIVATE: Visibility.PRIVATE,
  UNLISTED: Visibility.UNLISTED,
  FOLLOWERS: Visibility.FOLLOWERS,
  FRIENDS: Visibility.FOLLOWERS,
  SCHEDULED: Visibility.PUBLIC,
};

@Injectable()
export class VideosService {
  private readonly logger = new Logger(VideosService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: QueueService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    private readonly classifier: ContentClassificationService,
  ) {}

  async initUploadSession(
    userId: string,
    input: { kind?: string; filename: string; contentType?: string },
  ) {
    // 1. Sanitize userId against directory traversal attacks
    const cleanUserId = userId.replace(/[^a-zA-Z0-9_-]/g, "");

    // 2. Sanitize filename and enforce safe extension
    const rawName = input.filename || "video.mp4";
    const ext = path.extname(rawName).toLowerCase() || ".mp4";
    const base =
      path.basename(rawName, ext).replace(/[^a-zA-Z0-9_-]/g, "_") || "source";
    const safeFilename = `${Date.now()}-${base}${ext}`;

    // 3. Create video entry in Bunny Stream ONLY when B2 S3 storage is not active
    const useB2OriginalOnly = this.storage.isS3Configured();
    const cleanTitle = base.replace(/[_-]+/g, " ").trim() || "Xhare Video";
    let bunnyInfo: {
      guid: string;
      libraryId: string;
      hlsUrl: string;
      thumbUrl: string;
      previewUrl: string;
    } | null = null;
    if (!useB2OriginalOnly) {
      try {
        bunnyInfo = await this.storage.createBunnyVideo(cleanTitle);
      } catch (err) {
        this.logger.warn(`Bunny Stream createVideo fallback during initUploadSession: ${err}`);
      }
    }

    // 4. Create Draft Video row in DB linked to Bunny Stream CDN
    const video = await this.prisma.client.video.create({
      data: {
        authorId: userId,
        kind: input.kind === "LONG" ? VideoKind.LONG : VideoKind.SHORT,
        title: cleanTitle,
        status: VideoStatus.DRAFT,
        hlsKey: bunnyInfo?.hlsUrl ?? null,
        thumbKey: bunnyInfo?.thumbUrl ?? null,
      },
    });

    // 5. Folder isolation structure: users/{userId}/videos/{videoId}/
    const videoFolder = `users/${cleanUserId}/videos/${video.id}`;
    const targetKey = `${videoFolder}/${safeFilename}`;
    const contentType = input.contentType ?? "video/mp4";

    await this.storage.ensureUserFolder(cleanUserId);
    await this.storage.createFolderMarker(videoFolder, {
      videoId: video.id,
      userId: cleanUserId,
      bunnyGuid: bunnyInfo?.guid ?? null,
      filename: safeFilename,
      contentType,
      status: "uploading",
    });

    // 6. Record Bunny HLS Asset + local instant-play Raw Asset
    if (bunnyInfo) {
      await this.prisma.client.videoAsset.createMany({
        data: [
          {
            videoId: video.id,
            type: "hls",
            key: bunnyInfo.guid,
            url: bunnyInfo.hlsUrl,
          },
          {
            videoId: video.id,
            type: "preview",
            key: `${bunnyInfo.guid}/preview.webp`,
            url: bunnyInfo.previewUrl,
          },
        ],
      });
    }

    await this.prisma.client.videoAsset.create({
      data: {
        videoId: video.id,
        type: "raw",
        key: targetKey,
        url: `/api/v1/media/view?key=${encodeURIComponent(targetKey)}`,
      },
    });

    const presigned = await this.storage.presignPut(bunnyInfo?.guid ?? targetKey, contentType);
    const tus = bunnyInfo ? this.storage.createTusUploadSignature(bunnyInfo.guid) : null;

    return {
      videoId: video.id,
      bunnyGuid: bunnyInfo?.guid ?? null,
      tus,
      upload: presigned,
      key: targetKey,
      folder: `${videoFolder}/`,
      publicUrl: bunnyInfo?.hlsUrl ?? `/api/v1/media/view?key=${encodeURIComponent(targetKey)}`,
    };
  }

  async createVideo(userId: string, input: { kind?: string; title?: string; caption?: string; sourceVideoId?: string }) {
    if (input.sourceVideoId) {
      const source = await this.prisma.client.video.findUnique({ where: { id: input.sourceVideoId } });
      if (!source) throw new NotFoundException("Source video not found.");
    }
    return this.prisma.client.video.create({
      data: {
        authorId: userId,
        kind: input.kind === "LONG" ? VideoKind.LONG : VideoKind.SHORT,
        title: input.title,
        caption: input.caption,
        sourceVideoId: input.sourceVideoId,
        status: VideoStatus.DRAFT,
      },
    });
  }

  /**
   * Zero-RAM streaming video ingest: accepts a pre-streamed temp file on disk,
   * atomically promotes it into cache, streams it to S3 / Cloudflare R2, and
   * probes duration/resolution from head+tail slices (< 2 MB RAM).
   */
  async uploadBinaryFile(
    userId: string,
    videoId: string,
    tempFilePath: string,
    sizeBytes: number,
    contentType: string,
    filename?: string,
  ) {
    await this.ownedVideo(userId, videoId);
    const cleanUserId = userId.replace(/[^a-zA-Z0-9_-]/g, "");
    const existingAsset = await this.prisma.client.videoAsset.findFirst({
      where: { videoId, type: "raw" },
    });
    const rawName = filename || "video.mp4";
    const ext = path.extname(rawName).toLowerCase() || ".mp4";
    const base = path.basename(rawName, ext).replace(/[^a-zA-Z0-9_-]/g, "_") || "source";
    const videoFolder = `users/${cleanUserId}/videos/${videoId}`;
    const key = existingAsset?.key ?? `${videoFolder}/${Date.now()}-${base}${ext}`;

    // Probe MP4 duration & resolution from temp file BEFORE streaming to R2 (which deletes tempFilePath)
    const probed = await probeMediaFile(tempFilePath);

    const savedFilePath = await this.storage.uploadFile(
      key,
      tempFilePath,
      contentType || "video/mp4",
      sizeBytes,
    );
    await this.storage.createFolderMarker(videoFolder, {
      videoId,
      userId: cleanUserId,
      key,
      sizeBytes,
      contentType,
      status: "uploaded",
    });

    if (!existingAsset) {
      await this.prisma.client.videoAsset.create({
        data: {
          videoId,
          type: "raw",
          key,
          url: `/api/v1/media/view?key=${encodeURIComponent(key)}`,
          sizeBytes,
        },
      });
    } else {
      await this.prisma.client.videoAsset.update({
        where: { id: existingAsset.id },
        data: { sizeBytes, url: `/api/v1/media/view?key=${encodeURIComponent(key)}` },
      });
    }

    let hlsAsset = await this.prisma.client.videoAsset.findFirst({
      where: { videoId, type: "hls" },
    });
    const useObjectStorageOnly = this.storage.isS3Configured();
    if (!useObjectStorageOnly && !hlsAsset) {
      try {
        const createdBunny = await this.storage.createBunnyVideo(base.replace(/[_-]+/g, " ") || "Xhare Video");
        hlsAsset = await this.prisma.client.videoAsset.create({
          data: {
            videoId,
            type: "hls",
            key: createdBunny.guid,
            url: createdBunny.hlsUrl,
          },
        });
        await this.prisma.client.video.update({
          where: { id: videoId },
          data: {
            hlsKey: createdBunny.hlsUrl,
            thumbKey: createdBunny.thumbUrl,
          },
        });
      } catch (err) {
        this.logger.warn(`Could not create Bunny Stream entry during uploadBinaryFile: ${err}`);
      }
    }

    let bunnyUploadOk = false;
    if (!useObjectStorageOnly && hlsAsset?.key && savedFilePath) {
      const fsPromises = await import("node:fs/promises");
      const fileBuf = await fsPromises.readFile(savedFilePath);
      const upResult = await this.storage.uploadBunnyVideo(hlsAsset.key, fileBuf);
      bunnyUploadOk = upResult.success;
    }

    if (probed.durationMs || probed.width || probed.height || useObjectStorageOnly) {
      await this.prisma.client.video.update({
        where: { id: videoId },
        data: {
          ...(probed.durationMs ? { durationMs: probed.durationMs } : {}),
          ...(probed.durationMs ? { kind: probed.durationMs >= 60_000 ? VideoKind.LONG : VideoKind.SHORT } : {}),
          ...(probed.width ? { width: probed.width } : {}),
          ...(probed.height ? { height: probed.height } : {}),
        },
      });
    }
    if (probed.width || probed.height) {
      await this.prisma.client.videoAsset.updateMany({
        where: { videoId, type: "raw" },
        data: {
          ...(probed.width ? { width: probed.width } : {}),
          ...(probed.height ? { height: probed.height } : {}),
        },
      });
    }

    const directCdnUrl = this.storage.getPublicObjectUrl(key);
    return {
      ok: true,
      videoId,
      bunnyGuid: hlsAsset?.key ?? null,
      bunnyUploaded: bunnyUploadOk,
      key,
      folder: `${videoFolder}/`,
      publicUrl: hlsAsset?.url ?? directCdnUrl ?? `/api/v1/media/view?key=${encodeURIComponent(key)}`,
      viewUrl: `/api/v1/media/view?key=${encodeURIComponent(key)}`,
      sizeBytes,
      ...(probed.durationMs ? { durationMs: probed.durationMs } : {}),
      ...(probed.width ? { width: probed.width, height: probed.height } : {}),
    };
  }

  /**
   * Confirms a direct Browser/Client -> Cloudflare R2 Presigned PUT upload (zero VPS disk & RAM).
   * Verifies the object exists on R2 via HeadObject and probes duration/resolution via HTTP Range.
   */
  async confirmDirectUpload(
    userId: string,
    videoId: string,
    input?: { key?: string; sizeBytes?: number },
  ) {
    await this.ownedVideo(userId, videoId);
    const existingAsset = await this.prisma.client.videoAsset.findFirst({
      where: { videoId, type: "raw" },
    });
    const key = existingAsset?.key || input?.key;
    if (!key) throw new BadRequestException("No upload key found for this video.");

    const head = await this.storage.headObject(key);
    if (!head || head.sizeBytes <= 0) {
      throw new BadRequestException("Uploaded video object was not found in cloud storage.");
    }
    const sizeBytes = head.sizeBytes;
    const directCdnUrl = this.storage.getPublicObjectUrl(key);

    if (existingAsset) {
      await this.prisma.client.videoAsset.update({
        where: { id: existingAsset.id },
        data: {
          sizeBytes,
          url: directCdnUrl ?? `/api/v1/media/view?key=${encodeURIComponent(key)}`,
        },
      });
    } else {
      await this.prisma.client.videoAsset.create({
        data: {
          videoId,
          type: "raw",
          key,
          url: directCdnUrl ?? `/api/v1/media/view?key=${encodeURIComponent(key)}`,
          sizeBytes,
        },
      });
    }

    const probed = directCdnUrl ? await probeMediaUrl(directCdnUrl, sizeBytes) : {};
    if (probed.durationMs || probed.width || probed.height) {
      await this.prisma.client.video.update({
        where: { id: videoId },
        data: {
          ...(probed.durationMs ? { durationMs: probed.durationMs } : {}),
          ...(probed.durationMs ? { kind: probed.durationMs >= 60_000 ? VideoKind.LONG : VideoKind.SHORT } : {}),
          ...(probed.width ? { width: probed.width } : {}),
          ...(probed.height ? { height: probed.height } : {}),
        },
      });
      await this.prisma.client.videoAsset.updateMany({
        where: { videoId, type: "raw" },
        data: {
          ...(probed.width ? { width: probed.width } : {}),
          ...(probed.height ? { height: probed.height } : {}),
        },
      });
    }

    return {
      ok: true,
      videoId,
      key,
      sizeBytes,
      publicUrl: directCdnUrl ?? `/api/v1/media/view?key=${encodeURIComponent(key)}`,
      viewUrl: `/api/v1/media/view?key=${encodeURIComponent(key)}`,
      ...(probed.durationMs ? { durationMs: probed.durationMs } : {}),
      ...(probed.width ? { width: probed.width, height: probed.height } : {}),
    };
  }

  async uploadBinary(
    userId: string,
    videoId: string,
    buffer: Buffer,
    contentType: string,
    filename?: string,
  ) {
    await this.ownedVideo(userId, videoId);
    const cleanUserId = userId.replace(/[^a-zA-Z0-9_-]/g, "");
    const existingAsset = await this.prisma.client.videoAsset.findFirst({
      where: { videoId, type: "raw" },
    });
    const rawName = filename || "video.mp4";
    const ext = path.extname(rawName).toLowerCase() || ".mp4";
    const base = path.basename(rawName, ext).replace(/[^a-zA-Z0-9_-]/g, "_") || "source";
    const videoFolder = `users/${cleanUserId}/videos/${videoId}`;
    const key = existingAsset?.key ?? `${videoFolder}/${Date.now()}-${base}${ext}`;

    await this.storage.uploadBuffer(key, buffer, contentType || "video/mp4");
    await this.storage.createFolderMarker(videoFolder, {
      videoId,
      userId: cleanUserId,
      key,
      sizeBytes: buffer.length,
      contentType,
      status: "uploaded",
    });

    if (!existingAsset) {
      await this.prisma.client.videoAsset.create({
        data: {
          videoId,
          type: "raw",
          key,
          url: `/api/v1/media/view?key=${encodeURIComponent(key)}`,
          sizeBytes: buffer.length,
        },
      });
    } else {
      await this.prisma.client.videoAsset.update({
        where: { id: existingAsset.id },
        data: { sizeBytes: buffer.length, url: `/api/v1/media/view?key=${encodeURIComponent(key)}` },
      });
    }

    // Push binary stream directly to Bunny Stream ONLY if Backblaze B2 S3 is not configured.
    // When Backblaze B2 is active, keep ONLY the uploader's exact original quality (no transcode wait).
    let hlsAsset = await this.prisma.client.videoAsset.findFirst({
      where: { videoId, type: "hls" },
    });
    const useB2OriginalOnly = this.storage.isS3Configured();
    if (!useB2OriginalOnly && !hlsAsset) {
      try {
        const createdBunny = await this.storage.createBunnyVideo(base.replace(/[_-]+/g, " ") || "Xhare Video");
        hlsAsset = await this.prisma.client.videoAsset.create({
          data: {
            videoId,
            type: "hls",
            key: createdBunny.guid,
            url: createdBunny.hlsUrl,
          },
        });
        await this.prisma.client.video.update({
          where: { id: videoId },
          data: {
            hlsKey: createdBunny.hlsUrl,
            thumbKey: createdBunny.thumbUrl,
          },
        });
      } catch (err) {
        this.logger.warn(`Could not create Bunny Stream entry during uploadBinary: ${err}`);
      }
    }

    let bunnyUploadOk = false;
    if (!useB2OriginalOnly && hlsAsset?.key) {
      const upResult = await this.storage.uploadBunnyVideo(hlsAsset.key, buffer);
      bunnyUploadOk = upResult.success;
    }

    // Automatically inspect real MP4 metadata (exact duration & resolution) directly from buffer
    const probed = probeMediaBuffer(buffer);
    if (probed.durationMs || probed.width || probed.height || useB2OriginalOnly) {
      await this.prisma.client.video.update({
        where: { id: videoId },
        data: {
          ...(probed.durationMs ? { durationMs: probed.durationMs } : {}),
          ...(probed.durationMs ? { kind: probed.durationMs >= 60_000 ? VideoKind.LONG : VideoKind.SHORT } : {}),
          ...(probed.width ? { width: probed.width } : {}),
          ...(probed.height ? { height: probed.height } : {}),
        },
      });
    }
    if (probed.width || probed.height) {
      await this.prisma.client.videoAsset.updateMany({
        where: { videoId, type: "raw" },
        data: {
          ...(probed.width ? { width: probed.width } : {}),
          ...(probed.height ? { height: probed.height } : {}),
        },
      });
    }

    return {
      ok: true,
      videoId,
      bunnyGuid: hlsAsset?.key ?? null,
      bunnyUploaded: bunnyUploadOk,
      key,
      folder: `${videoFolder}/`,
      publicUrl: hlsAsset?.url ?? `/api/v1/media/view?key=${encodeURIComponent(key)}`,
      viewUrl: `/api/v1/media/view?key=${encodeURIComponent(key)}`,
      sizeBytes: buffer.length,
      ...(probed.durationMs ? { durationMs: probed.durationMs } : {}),
      ...(probed.width ? { width: probed.width, height: probed.height } : {}),
    };
  }

  async uploadThumbnailBinary(
    userId: string,
    videoId: string,
    buffer: Buffer,
    contentType: string,
    filename?: string,
  ) {
    await this.ownedVideo(userId, videoId);
    const cleanUserId = userId.replace(/[^a-zA-Z0-9_-]/g, "");
    const ext = path.extname(filename || "thumb.jpg").toLowerCase() || ".jpg";
    const key = `users/${cleanUserId}/videos/${videoId}/thumb-${Date.now()}${ext}`;

    await this.storage.uploadBuffer(key, buffer, contentType || "image/jpeg");

    const existingThumb = await this.prisma.client.videoAsset.findFirst({
      where: { videoId, type: "thumb" },
    });
    if (!existingThumb) {
      await this.prisma.client.videoAsset.create({
        data: {
          videoId,
          type: "thumb",
          key,
          url: this.storage.publicUrl(key),
          sizeBytes: buffer.length,
        },
      });
    } else {
      await this.prisma.client.videoAsset.update({
        where: { id: existingThumb.id },
        data: { key, url: this.storage.publicUrl(key), sizeBytes: buffer.length },
      });
    }

    await this.prisma.client.video.update({
      where: { id: videoId },
      data: { thumbKey: key },
    });

    return {
      ok: true,
      videoId,
      thumbKey: key,
      viewUrl: `/api/v1/media/view?key=${encodeURIComponent(key)}`,
    };
  }

  async publish(userId: string, videoId: string, raw: unknown) {
    const input = publishVideoSchema.parse(raw);
    const existingVideo = await this.ownedVideo(userId, videoId);

    const scheduleDate = input.scheduledAt ? new Date(input.scheduledAt) : null;
    if (scheduleDate && (Number.isNaN(scheduleDate.getTime()) || scheduleDate.getTime() <= Date.now())) {
      throw new BadRequestException("Scheduled publish time must be in the future.");
    }

    const isDraft = !scheduleDate && input.visibility === "PRIVATE" && input.caption.trim() === "";
    const visibility = VISIBILITY_MAP[input.visibility] ?? Visibility.PUBLIC;

    // Check whether media encoding is completely finished before marking PUBLISHED
    const [hlsAssetPre, rawAssetPre] = await Promise.all([
      this.prisma.client.videoAsset.findFirst({ where: { videoId, type: "hls" }, select: { key: true } }),
      this.prisma.client.videoAsset.findFirst({ where: { videoId, type: "raw" }, select: { id: true, key: true } }),
    ]);

    let encodingReady = true;
    if (hlsAssetPre?.key) {
      const remoteInfo = await this.storage.getBunnyVideo(hlsAssetPre.key).catch(() => null);
      if (remoteInfo) {
        encodingReady = remoteInfo.status === 4;
      } else {
        const hasRendered = await this.prisma.client.videoAsset.count({
          where: { videoId, type: { startsWith: "hls_" } },
        });
        encodingReady = hasRendered > 0;
      }
    }

    // Strict playback readiness gate: never publish an unencoded video into public feeds
    const status = scheduleDate
      ? VideoStatus.SCHEDULED
      : isDraft
        ? VideoStatus.DRAFT
        : encodingReady
          ? VideoStatus.PUBLISHED
          : VideoStatus.PROCESSING;

    let resolvedSoundId: string | undefined;
    if (input.soundId) {
      const existingSound = await this.prisma.client.sound.findUnique({
        where: { id: input.soundId },
        select: { id: true, deletedAt: true },
      });
      if (existingSound && !existingSound.deletedAt) {
        resolvedSoundId = existingSound.id;
      }
    }

    const resolvedCategoryId = await this.resolveCategoryId(input.category);

    await this.prisma.client.$transaction(async (tx) => {
      if (!resolvedSoundId && (status === VideoStatus.PUBLISHED || status === VideoStatus.PROCESSING) && !existingVideo.soundId) {
        const [author, rawAsset] = await Promise.all([
          tx.user.findUnique({ where: { id: userId }, select: { username: true, displayName: true } }),
          tx.videoAsset.findFirst({ where: { videoId, type: "raw" }, select: { key: true } }),
        ]);
        const createdSound = await tx.sound.create({
          data: {
            creatorId: userId,
            title: `Original sound — @${author?.username ?? "creator"}`,
            artist: author?.displayName || author?.username || "Xhare Creator",
            audioKey: rawAsset?.key ?? null,
            licenseType: "ORIGINAL",
            isOriginal: true,
          },
        });
        resolvedSoundId = createdSound.id;
      }

      const effectiveDuration =
        typeof input.durationMs === "number" && input.durationMs > 0
          ? input.durationMs
          : existingVideo.durationMs ?? 0;

      await tx.video.update({
        where: { id: videoId },
        data: {
          title: input.seoTitle?.trim() || input.caption.slice(0, 80) || undefined,
          caption: input.caption,
          visibility,
          status,
          ...(resolvedCategoryId !== undefined ? { categoryId: resolvedCategoryId } : {}),
          ...(resolvedSoundId ? { soundId: resolvedSoundId } : {}),
          ...(typeof input.durationMs === "number" && input.durationMs > 0
            ? { durationMs: input.durationMs }
            : {}),
          ...(effectiveDuration > 0
            ? { kind: effectiveDuration >= 60_000 ? VideoKind.LONG : VideoKind.SHORT }
            : {}),
          ...(input.thumbKey ? { thumbKey: input.thumbKey } : {}),
          ...(input.seoTitle ? { seoTitle: input.seoTitle.trim() } : {}),
          ...(input.seoDescription ? { seoDescription: input.seoDescription.trim() } : {}),
          ...(Array.isArray(input.seoKeywords) && input.seoKeywords.length > 0
            ? { seoKeywords: input.seoKeywords }
            : {}),
          allowComments: input.allowComments,
          allowDuet: input.allowDuet,
          allowStitch: input.allowStitch,
          allowSave: input.allowDownload,
          scheduledAt: scheduleDate,
          publishedAt: status === VideoStatus.PUBLISHED ? new Date() : null,
        },
      });

      await tx.videoStats.upsert({
        where: { videoId },
        create: { videoId },
        update: {},
      });

      const mergedTags = Array.from(
        new Set([...input.hashtags, ...(input.seoKeywords ?? [])].map((t) => t.replace(/^#/, "").trim()).filter(Boolean)),
      ).slice(0, 25);
      await this.syncHashtags(tx, videoId, mergedTags);
      await this.syncMentions(tx, videoId, input.mentions);
    });

    await this.promoteToCreator(userId);

    // Sync title with media engine & clean up unused raw placeholder when uploaded directly
    const finalTitle = input.seoTitle?.trim() || input.caption.slice(0, 80) || existingVideo.title || "Xhare Video";
    if (hlsAssetPre?.key) {
      await this.storage.updateBunnyVideoTitle(hlsAssetPre.key, finalTitle).catch(() => {});
      if (rawAssetPre?.key) {
        const hasLocal = await this.storage.readLocalBuffer(rawAssetPre.key);
        if (!hasLocal) {
          await this.prisma.client.videoAsset.delete({ where: { id: rawAssetPre.id } }).catch(() => {});
        }
      }
    }
    await this.syncBunnyEncodingStatus(videoId).catch(() => {});
    void this.classifier.indexVideo(videoId).catch(() => {});

    if (status === VideoStatus.PUBLISHED || status === VideoStatus.PROCESSING) {
      await this.queue.enqueueTranscode(videoId);
      await this.queue.enqueueFingerprint(videoId);
      await this.queue.enqueueModeration({ targetType: "video", targetId: videoId });
    }

    return this.getById(videoId, userId);
  }

  async publishNow(userId: string, videoId: string) {
    await this.ownedVideo(userId, videoId);
    const enc = await this.syncBunnyEncodingStatus(videoId).catch(() => ({ isReady: true }));
    const nextStatus = enc.isReady ? VideoStatus.PUBLISHED : VideoStatus.PROCESSING;
    await this.prisma.client.video.update({
      where: { id: videoId },
      data: {
        status: nextStatus,
        visibility: Visibility.PUBLIC,
        scheduledAt: null,
        ...(nextStatus === VideoStatus.PUBLISHED ? { publishedAt: new Date() } : {}),
      },
    });
    await this.queue.enqueueTranscode(videoId);
    await this.queue.enqueueFingerprint(videoId);
    await this.queue.enqueueModeration({ targetType: "video", targetId: videoId });
    void this.classifier.indexVideo(videoId).catch(() => {});
    return this.getById(videoId, userId);
  }

  @Cron("*/5 * * * * *")
  async pollPendingBunnyEncodings(): Promise<void> {
    // Only poll legacy Bunny Stream GUID-based HLS jobs (UUID keys without "/").
    // Cloudflare R2 HLS assets use "<prefix>/hls/master.m3u8" and are transcoded
    // directly by axhare-worker without remote Bunny polling.
    const pending = await this.prisma.client.video.findMany({
      where: {
        deletedAt: null,
        assets: { some: { type: "hls", NOT: { key: { contains: "/" } } } },
        OR: [
          { status: VideoStatus.PROCESSING },
          { assets: { some: { type: "raw" } } },
          { assets: { none: { type: { startsWith: "hls_" } } } },
        ],
      },
      select: { id: true },
      orderBy: { updatedAt: "desc" },
      take: 25,
    });
    if (pending.length === 0) return;

    await Promise.allSettled(pending.map((v) => this.syncBunnyEncodingStatus(v.id)));
  }

  @Cron(CronExpression.EVERY_30_SECONDS)
  async publishDueScheduledVideos(): Promise<void> {
    const due = await this.prisma.client.video.findMany({
      where: {
        status: VideoStatus.SCHEDULED,
        scheduledAt: { lte: new Date() },
        deletedAt: null,
      },
      select: { id: true, authorId: true },
      take: 25,
    });
    if (due.length === 0) return;

    await Promise.allSettled(
      due.map(async (item) => {
        const enc = await this.syncBunnyEncodingStatus(item.id).catch(() => ({ isReady: true }));
        const nextStatus = enc.isReady ? VideoStatus.PUBLISHED : VideoStatus.PROCESSING;
        await this.prisma.client.video.update({
          where: { id: item.id },
          data: {
            status: nextStatus,
            visibility: Visibility.PUBLIC,
            ...(nextStatus === VideoStatus.PUBLISHED ? { publishedAt: new Date() } : {}),
          },
        });
        await this.queue.enqueueTranscode(item.id).catch(() => {});
        await this.queue.enqueueModeration({ targetType: "video", targetId: item.id }).catch(() => {});
        void this.classifier.indexVideo(item.id).catch(() => {});
        this.logger.log(`Auto-transitioned scheduled video ${item.id} -> ${nextStatus}`);
      }),
    );
  }

  async syncBunnyEncodingStatus(videoId: string) {
    const video = await this.prisma.client.video.findUnique({
      where: { id: videoId },
      include: { assets: true },
    });
    if (!video || video.deletedAt) throw new NotFoundException("Video not found.");

    const hlsAsset = video.assets.find((a) => a.type === "hls");
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const guidMatch =
      (hlsAsset?.key && uuidRe.test(hlsAsset.key) ? hlsAsset.key : null) ||
      video.hlsKey?.match(/\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\//i)?.[1];

    if (!guidMatch) {
      if (video.status === VideoStatus.PROCESSING) {
        const futureSchedule = video.scheduledAt && video.scheduledAt.getTime() > Date.now();
        await this.prisma.client.video.update({
          where: { id: videoId },
          data: {
            status: futureSchedule ? VideoStatus.SCHEDULED : VideoStatus.PUBLISHED,
            ...(futureSchedule ? {} : { publishedAt: video.publishedAt ?? new Date() }),
          },
        });
      }
      const existingRes = video.assets
        .filter((a) => a.type.startsWith("hls_"))
        .map((a) => a.type.replace(/^hls_/, ""));
      return {
        videoId,
        bunnyGuid: null,
        status: 4,
        encodeProgress: 100,
        isReady: true,
        availableResolutions: existingRes,
      };
    }

    const bunny = await this.storage.getBunnyVideo(guidMatch);
    if (!bunny) {
      const existingRes = video.assets
        .filter((a) => a.type.startsWith("hls_"))
        .map((a) => a.type.replace("hls_", ""));
      return {
        videoId,
        bunnyGuid: guidMatch,
        status: existingRes.length > 0 ? 4 : 2,
        encodeProgress: existingRes.length > 0 ? 100 : 15,
        isReady: existingRes.length > 0,
        availableResolutions: existingRes,
      };
    }

    const qualityAssets = this.storage.buildQualityAssets(bunny.guid, bunny.availableResolutions);
    const resolutions = (bunny.availableResolutions || "")
      .split(",")
      .map((r) => r.trim())
      .filter(Boolean);

    // Strictly ready ONLY when remote media transcoder reports status === 4 (Finished)
    const isFinished = bunny.status === 4;
    const isFailed = bunny.status === 5 || bunny.status === 6;

    if (resolutions.length > 0) {
      await this.prisma.client.videoAsset.deleteMany({
        where: {
          videoId,
          OR: [{ type: { startsWith: "hls_" } }, { type: "preview" }, { type: "hls" }],
        },
      });
      await this.prisma.client.videoAsset.createMany({
        data: qualityAssets.map((qa) => ({
          videoId,
          type: qa.type,
          key: qa.key,
          url: qa.url,
          width: qa.width,
          height: qa.height,
        })),
      });

      if (isFinished) {
        await this.prisma.client.videoAsset.deleteMany({
          where: { videoId, type: "raw" },
        });
      }
    }

    const durMs = bunny.length > 0 ? Math.round(bunny.length * 1000) : video.durationMs;
    const cdnHost = this.storage.getCdnHostname();

    // Auto-unlock PROCESSING video the exact instant encoding reaches status === 4 (Finished)
    let statusPatch: { status?: VideoStatus; publishedAt?: Date } = {};
    if (isFinished && video.status === VideoStatus.PROCESSING) {
      const hasFutureSchedule = Boolean(video.scheduledAt && video.scheduledAt.getTime() > Date.now());
      statusPatch = hasFutureSchedule
        ? { status: VideoStatus.SCHEDULED }
        : { status: VideoStatus.PUBLISHED, publishedAt: video.publishedAt ?? new Date() };
    }

    await this.prisma.client.video.update({
      where: { id: videoId },
      data: {
        ...statusPatch,
        hlsKey: `https://${cdnHost}/${bunny.guid}/playlist.m3u8`,
        ...(video.thumbKey && !video.thumbKey.includes(cdnHost)
          ? {}
          : { thumbKey: `https://${cdnHost}/${bunny.guid}/${bunny.thumbnailFileName || "thumbnail.jpg"}` }),
        ...(durMs > 0
          ? {
              durationMs: durMs,
              kind: durMs >= 60_000 ? VideoKind.LONG : VideoKind.SHORT,
            }
          : {}),
        ...(bunny.width > 0 ? { width: bunny.width } : {}),
        ...(bunny.height > 0 ? { height: bunny.height } : {}),
      },
    });

    if (isFinished) {
      void this.classifier.indexVideo(videoId).catch(() => {});
    }

    return {
      videoId,
      bunnyGuid: bunny.guid,
      status: bunny.status,
      encodeProgress: isFinished ? 100 : Math.min(99, Math.max(0, Number(bunny.encodeProgress ?? 0))),
      isReady: isFinished,
      isFailed,
      availableResolutions: resolutions,
      hlsUrl: `https://${cdnHost}/${bunny.guid}/playlist.m3u8`,
      thumbUrl: `https://${cdnHost}/${bunny.guid}/${bunny.thumbnailFileName || "thumbnail.jpg"}`,
    };
  }

  async handleBunnyWebhook(body: { VideoLibraryId?: number; VideoGuid?: string; Status?: number }) {
    const guid = body?.VideoGuid?.trim();
    if (!guid) return { ok: false, reason: "Missing VideoGuid" };
    const asset = await this.prisma.client.videoAsset.findFirst({
      where: { key: guid },
      select: { videoId: true },
    });
    if (!asset?.videoId) return { ok: false, reason: "Video not mapped locally" };
    const synced = await this.syncBunnyEncodingStatus(asset.videoId);
    return { ok: true, ...synced };
  }

  async listByUser(
    userId: string,
    opts: { viewerId?: string; status?: string; kind?: string; cursor?: string; limit?: number },
  ) {
    const limit = Math.min(Math.max(opts.limit ?? 20, 1), 100);
    const isOwner = Boolean(opts.viewerId && opts.viewerId === userId);
    const baseWhere: Prisma.VideoWhereInput = {
      authorId: userId,
      deletedAt: null,
      ...(isOwner
        ? opts.status
          ? { status: opts.status as VideoStatus }
          : {}
        : { status: VideoStatus.PUBLISHED, visibility: Visibility.PUBLIC }),
    };
    const kindUpper = opts.kind?.trim().toUpperCase();
    const where: Prisma.VideoWhereInput =
      kindUpper === "LONG"
        ? { AND: [baseWhere, { OR: [{ kind: VideoKind.LONG }, { durationMs: { gte: 60_000 } }] }] }
        : kindUpper === "SHORT"
          ? { AND: [baseWhere, { kind: VideoKind.SHORT, durationMs: { lt: 60_000 } }] }
          : baseWhere;

    const [items, total, longCount] = await Promise.all([
      this.prisma.client.video.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: limit + 1,
        ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
        include: {
          author: { select: { id: true, username: true, displayName: true, avatarKey: true, isVerified: true } },
          category: { select: { id: true, name: true, slug: true, iconKey: true } },
          sound: true,
          stats: true,
          assets: { select: { type: true, key: true, url: true } },
          hashtags: { include: { hashtag: true } },
        },
      }),
      opts.cursor ? Promise.resolve<number | undefined>(undefined) : this.prisma.client.video.count({ where: baseWhere }),
      opts.cursor
        ? Promise.resolve<number | undefined>(undefined)
        : this.prisma.client.video.count({
            where: { AND: [baseWhere, { OR: [{ kind: VideoKind.LONG }, { durationMs: { gte: 60_000 } }] }] },
          }),
    ]);
    return {
      ...cursorResult(items, limit),
      ...(typeof total === "number" ? { total } : {}),
      ...(typeof longCount === "number" ? { longCount } : {}),
    };
  }

  async getById(videoId: string, viewerId?: string) {
    let video = await this.prisma.client.video.findUnique({
      where: { id: videoId },
      include: {
        author: {
          select: {
            id: true,
            username: true,
            displayName: true,
            avatarKey: true,
            isVerified: true,
            _count: { select: { followers: true } },
          },
        },
        category: { select: { id: true, name: true, slug: true, iconKey: true } },
        sound: true,
        stats: true,
        assets: { select: { type: true, key: true, url: true } },
        hashtags: { include: { hashtag: true } },
      },
    });
    if (!video || video.deletedAt || video.status === VideoStatus.REMOVED) {
      throw new NotFoundException("Video not found.");
    }

    const isOwner = Boolean(viewerId && viewerId === video.authorId);

    // Strictly protect PRIVATE and DRAFT videos from non-owners
    if (
      (video.visibility === Visibility.PRIVATE || video.status === VideoStatus.DRAFT) &&
      !isOwner
    ) {
      throw new NotFoundException("Video not found.");
    }

    // Check real encoding status if video is still processing or lacks encoded HLS variants
    const existingRes = video.assets
      .filter((a) => a.type.startsWith("hls_"))
      .map((a) => a.type.replace(/^hls_/, ""));
    const hasHlsJob = video.assets.some((a) => a.type === "hls");

    let encoding = {
      status: existingRes.length > 0 || !hasHlsJob ? 4 : 2,
      encodeProgress: existingRes.length > 0 || !hasHlsJob ? 100 : 10,
      isReady: existingRes.length > 0 || !hasHlsJob,
      isFailed: false,
      availableResolutions: existingRes,
    };

    if (video.status === VideoStatus.PROCESSING || (hasHlsJob && existingRes.length === 0)) {
      const synced = await this.syncBunnyEncodingStatus(videoId).catch(() => null);
      if (synced) {
        encoding = {
          status: synced.status,
          encodeProgress: synced.encodeProgress,
          isReady: synced.isReady,
          isFailed: Boolean((synced as { isFailed?: boolean }).isFailed),
          availableResolutions: synced.availableResolutions,
        };
        // Reload updated video row if encoding just finished & transitioned to PUBLISHED
        if (synced.isReady) {
          const refreshed = await this.prisma.client.video.findUnique({
            where: { id: videoId },
            include: {
              author: {
                select: {
                  id: true,
                  username: true,
                  displayName: true,
                  avatarKey: true,
                  isVerified: true,
                  _count: { select: { followers: true } },
                },
              },
              category: { select: { id: true, name: true, slug: true, iconKey: true } },
              sound: true,
              stats: true,
              assets: { select: { type: true, key: true, url: true } },
              hashtags: { include: { hashtag: true } },
            },
          });
          if (refreshed) video = refreshed;
        }
      }
    }

    // Enforce strict playback lock:
    // 1. Never playable while encoding is still in progress
    // 2. Scheduled videos are only preview-playable by the owner once encoded
    const playable =
      encoding.isReady &&
      (video.status === VideoStatus.PUBLISHED ||
        (video.status === VideoStatus.SCHEDULED && isOwner) ||
        (video.status === VideoStatus.DRAFT && isOwner));

    if (!playable && !isOwner) {
      return {
        ...video,
        hlsKey: null,
        assets: video.assets.filter((a) => a.type === "thumb"),
        encoding,
        isOwner,
        playable: false,
      };
    }

    return {
      ...video,
      encoding,
      isOwner,
      playable,
    };
  }

  async recordImpression(videoId: string) {
    const video = await this.prisma.client.video.findUnique({ where: { id: videoId }, select: { id: true, deletedAt: true } });
    if (!video || video.deletedAt) return { ok: false };
    const updated = await this.prisma.client.videoStats.upsert({
      where: { videoId },
      create: { videoId, impressionCount: 1 },
      update: { impressionCount: { increment: 1 } },
      select: { impressionCount: true },
    });
    return { ok: true, impressionCount: updated.impressionCount };
  }

  async incrementView(
    videoId: string,
    viewerId?: string,
    ipHash?: string,
    watchDurationMs = 0,
    completed = false,
    meta?: {
      sessionId?: string;
      source?: string;
      deviceType?: string;
      userAgent?: string;
      city?: string;
      country?: string;
    },
  ) {
    const video = await this.prisma.client.video.findUnique({ where: { id: videoId } });
    if (!video || video.deletedAt) return { ok: false };
    const safeWatch = Math.max(0, Math.min(Number(watchDurationMs) || 0, 3_600_000));

    // Resolve real Geo & Device context from client hint, active VisitorSession, or most recent online session
    let country: string | null = meta?.country ?? null;
    let city: string | null = meta?.city ?? null;
    let deviceType: string | null = meta?.deviceType ?? null;
    if (!city || !country || !deviceType) {
      const sess = await this.prisma.client.visitorSession
        .findFirst({
          where: meta?.sessionId
            ? { sessionId: meta.sessionId }
            : viewerId
              ? { userId: viewerId }
              : {},
          orderBy: { lastSeenAt: "desc" },
          select: { country: true, city: true, deviceCategory: true },
        })
        .catch(() => null);
      if (sess) {
        if (!country) country = sess.country;
        if (!city) city = sess.city;
        if (!deviceType) deviceType = sess.deviceCategory;
      }
    }
    if (!deviceType && meta?.userAgent) {
      deviceType = /Mobi|Android|iPhone|iPad/i.test(meta.userAgent) ? "Mobile" : "Desktop";
    }
    const cleanSource = (meta?.source || "foryou").slice(0, 40);

    const stats = await this.prisma.client.videoStats.findUnique({ where: { videoId } });
    const nextViews = (stats?.viewCount ?? 0) + 1;
    const nextPlays = (stats?.playCount ?? 0) + 1;
    const nextImpressions = Math.max(stats?.impressionCount ?? 0, nextViews);
    const nextTotalWatch = (stats?.totalWatchTimeMs ?? 0) + safeWatch;
    const nextAvgWatch = Math.round(nextTotalWatch / nextPlays);
    const completedWeight = completed ? 1 : 0;
    const prevRate = stats?.completionRate ?? 0;
    const nextCompletion = Number(
      (((prevRate * Math.max(0, nextPlays - 1)) + completedWeight * 100) / nextPlays).toFixed(2),
    );

    await this.prisma.client.$transaction([
      this.prisma.client.view.create({
        data: {
          videoId,
          userId: viewerId ?? null,
          sessionId: meta?.sessionId ?? null,
          ipHash: ipHash ?? null,
          userAgent: meta?.userAgent?.slice(0, 255) ?? null,
          country: country ?? "Sri Lanka (LK)",
          city: city ?? "Kegalle",
          deviceType: deviceType ?? "Desktop",
          source: cleanSource,
        },
      }),
      this.prisma.client.watchEvent.create({
        data: {
          videoId,
          userId: viewerId ?? null,
          sessionId: meta?.sessionId ?? null,
          startedAt: new Date(Date.now() - safeWatch),
          endedAt: new Date(),
          watchedMs: safeWatch,
          completed,
          deviceType: deviceType ?? "Desktop",
        },
      }),
      this.prisma.client.videoStats.upsert({
        where: { videoId },
        create: {
          videoId,
          impressionCount: 1,
          uniqueViewerCount: 1,
          viewCount: 1,
          playCount: 1,
          totalWatchTimeMs: safeWatch,
          averageWatchDurationMs: safeWatch,
          completionRate: completed ? 100 : 0,
        },
        update: {
          impressionCount: nextImpressions,
          viewCount: nextViews,
          playCount: nextPlays,
          totalWatchTimeMs: nextTotalWatch,
          averageWatchDurationMs: nextAvgWatch,
          completionRate: nextCompletion,
        },
      }),
    ]);

    const distinctViewers = await this.prisma.client.view
      .findMany({
        where: { videoId },
        distinct: ["ipHash", "userId"],
        select: { id: true },
        take: 1000,
      })
      .then((rows) => Math.max(1, rows.length))
      .catch(() => nextViews);

    await this.prisma.client.videoStats.update({
      where: { videoId },
      data: { uniqueViewerCount: distinctViewers },
    }).catch(() => {});

    if (viewerId) {
      const progress = video.durationMs && video.durationMs > 0
        ? Math.min(1, safeWatch / video.durationMs)
        : completed
          ? 1
          : 0.25;
      await this.prisma.client.watchHistory
        .upsert({
          where: { userId_videoId: { userId: viewerId, videoId } },
          create: {
            userId: viewerId,
            videoId,
            watchedAt: new Date(),
            watchDurationMs: safeWatch,
            progress,
            completed: Boolean(completed || progress >= 0.85),
          },
          update: {
            watchedAt: new Date(),
            watchDurationMs: safeWatch > 0 ? safeWatch : undefined,
            progress: progress > 0 ? progress : undefined,
            completed: completed ? true : undefined,
          },
        })
        .catch(() => {});
    }

    return { ok: true, viewCount: nextViews, impressionCount: nextImpressions, completionRate: nextCompletion };
  }

  async rateVideo(videoId: string, viewerId: string | undefined, raw: { rating: number; review?: string }) {
    const score = Math.max(1, Math.min(5, Math.round(Number(raw?.rating) || 0)));
    const review = typeof raw?.review === "string" ? raw.review.trim().slice(0, 500) : null;
    if (viewerId) {
      await this.prisma.client.videoRating.upsert({
        where: { videoId_userId: { videoId, userId: viewerId } },
        create: { videoId, userId: viewerId, rating: score, review },
        update: { rating: score, review },
      });
    } else {
      await this.prisma.client.videoRating.create({
        data: { videoId, userId: null, rating: score, review },
      });
    }
    return this.getRatingSummary(videoId, viewerId);
  }

  async getRatingSummary(videoId: string, viewerId?: string) {
    const rows = await this.prisma.client.videoRating.findMany({
      where: { videoId },
      orderBy: { createdAt: "desc" },
    });
    const total = rows.length;
    const sum = rows.reduce((acc, r) => acc + r.rating, 0);
    const average = total > 0 ? Number((sum / total).toFixed(2)) : 0;
    const breakdown: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const r of rows) breakdown[r.rating] = (breakdown[r.rating] ?? 0) + 1;
    const myRating = viewerId ? rows.find((r) => r.userId === viewerId)?.rating ?? null : null;
    return { videoId, average, total, breakdown, myRating };
  }

  /**
   * Lists all community-shared subtitles uploaded for a video so every viewer
   * can select Sinhala, English, Tamil, or any other contributed track.
   */
  async listSubtitles(videoId: string) {
    const assets = await this.prisma.client.videoAsset.findMany({
      where: { videoId, type: "subtitle" },
      orderBy: { createdAt: "desc" },
      take: 40,
    });
    return assets.map((a) => {
      let meta: { lang?: string; label?: string; uploaderName?: string; originalFilename?: string } = {};
      if (a.url) {
        try {
          meta = JSON.parse(a.url);
        } catch {}
      }
      return {
        id: a.id,
        videoId: a.videoId,
        lang: meta.lang || "und",
        label: meta.label || meta.originalFilename || "Subtitles",
        uploaderName: meta.uploaderName || "Community",
        originalFilename: meta.originalFilename || `${meta.lang || "sub"}.vtt`,
        key: a.key,
        url: `/api/v1/media/view?key=${encodeURIComponent(a.key)}`,
        sizeBytes: a.sizeBytes ?? 0,
        createdAt: a.createdAt.toISOString(),
      };
    });
  }

  /**
   * Saves a viewer-uploaded .srt or .vtt subtitle track to Xhare storage and
   * registers it on the video so every other viewer can pick and watch with it.
   */
  async uploadSubtitle(
    videoId: string,
    viewerId: string | undefined,
    body: { lang?: string; label?: string; filename?: string; content?: string },
  ) {
    const video = await this.prisma.client.video.findUnique({
      where: { id: videoId },
      select: { id: true, deletedAt: true },
    });
    if (!video || video.deletedAt) throw new NotFoundException("Video not found.");

    const rawText = typeof body?.content === "string" ? body.content.replace(/^\uFEFF/, "").trim() : "";
    if (!rawText) throw new BadRequestException("Subtitle file content is empty.");
    if (Buffer.byteLength(rawText, "utf8") > 3 * 1024 * 1024) {
      throw new BadRequestException("Subtitle file exceeds 3 MB limit.");
    }

    // Normalize SRT -> valid WebVTT cleanly so native <track> & custom renderers both work
    let vttText = rawText.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    if (!vttText.startsWith("WEBVTT")) {
      vttText =
        "WEBVTT\n\n" +
        vttText.replace(
          /(\d{1,2}:\d{2}:\d{2}),(\d{3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}),(\d{3})/g,
          "$1.$2 --> $3.$4",
        );
    }

    const safeLang = (body.lang || "si").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 12) || "si";
    const cleanLabel = (body.label || safeLang.toUpperCase()).trim().slice(0, 60);
    const originalFilename = (body.filename || `${cleanLabel}.vtt`).trim().slice(0, 120);

    let uploaderName = "Community";
    if (viewerId) {
      const u = await this.prisma.client.user.findUnique({
        where: { id: viewerId },
        select: { username: true, displayName: true },
      });
      if (u?.username) uploaderName = `@${u.username}`;
    }

    const storageKey = `subtitles/${videoId}/${safeLang}-${Date.now()}.vtt`;
    const buf = Buffer.from(vttText, "utf8");
    await this.storage.uploadBuffer(storageKey, buf, "text/vtt; charset=utf-8");

    const asset = await this.prisma.client.videoAsset.create({
      data: {
        videoId,
        type: "subtitle",
        key: storageKey,
        url: JSON.stringify({
          lang: safeLang,
          label: cleanLabel,
          uploaderName,
          originalFilename,
        }),
        sizeBytes: buf.length,
      },
    });

    return {
      id: asset.id,
      videoId,
      lang: safeLang,
      label: cleanLabel,
      uploaderName,
      originalFilename,
      key: storageKey,
      url: `/api/v1/media/view?key=${encodeURIComponent(storageKey)}`,
      sizeBytes: buf.length,
      createdAt: asset.createdAt.toISOString(),
    };
  }

  async update(userId: string, videoId: string, raw: unknown) {
    const existing = await this.ownedVideo(userId, videoId);
    const input = updateVideoSchema.parse(raw);

    const {
      hashtags,
      allowDownload,
      soundId,
      category,
      durationMs,
      status,
      scheduledAt,
      visibility,
      ...rest
    } = input;

    const resolvedCategoryId =
      category === null
        ? null
        : typeof category === "string"
          ? await this.resolveCategoryId(category)
          : undefined;

    let validatedSoundId: string | null | undefined;
    if (soundId === null) {
      validatedSoundId = null;
    } else if (typeof soundId === "string" && soundId.trim()) {
      const sound = await this.prisma.client.sound.findUnique({
        where: { id: soundId.trim() },
        select: { id: true, deletedAt: true },
      });
      if (sound && !sound.deletedAt) validatedSoundId = sound.id;
    }

    const scheduleDate = scheduledAt === null ? null : scheduledAt ? new Date(scheduledAt) : undefined;
    let nextStatus = status ? (status as VideoStatus) : undefined;
    if (nextStatus === VideoStatus.PUBLISHED) {
      const enc = await this.syncBunnyEncodingStatus(videoId).catch(() => ({ isReady: true }));
      if (!enc.isReady) nextStatus = VideoStatus.PROCESSING;
    }
    const resolvedDuration = typeof durationMs === "number" && durationMs > 0 ? durationMs : existing.durationMs ?? 0;

    await this.prisma.client.$transaction(async (tx) => {
      await tx.video.update({
        where: { id: videoId },
        data: {
          ...rest,
          ...(resolvedCategoryId !== undefined ? { categoryId: resolvedCategoryId } : {}),
          ...(visibility ? { visibility: VISIBILITY_MAP[visibility] ?? Visibility.PUBLIC } : {}),
          ...(nextStatus ? { status: nextStatus } : {}),
          ...(nextStatus === VideoStatus.PUBLISHED && !existing.publishedAt
            ? { publishedAt: new Date(), scheduledAt: null }
            : {}),
          ...(typeof allowDownload === "boolean" && rest.allowSave === undefined
            ? { allowSave: allowDownload }
            : {}),
          ...(validatedSoundId !== undefined ? { soundId: validatedSoundId } : {}),
          ...(typeof durationMs === "number" && durationMs > 0
            ? {
                durationMs,
                kind: resolvedDuration >= 60_000 ? VideoKind.LONG : VideoKind.SHORT,
              }
            : {}),
          ...(scheduleDate !== undefined ? { scheduledAt: scheduleDate } : {}),
        },
      });

      if (Array.isArray(hashtags)) {
        await this.syncHashtags(tx, videoId, hashtags);
      }
    });

    return this.getById(videoId, userId);
  }

  async remove(userId: string, videoId: string) {
    await this.ownedVideo(userId, videoId);
    const hlsAsset = await this.prisma.client.videoAsset.findFirst({
      where: { videoId, type: "hls" },
      select: { key: true },
    });
    const PROTECTED_BUNNY_GUIDS = new Set([
      "1649290e-50b7-4502-a885-3ac464a4d5f6",
      "86f70a6b-5bda-4deb-a323-795170272ba5",
    ]);
    if (hlsAsset?.key && !PROTECTED_BUNNY_GUIDS.has(hlsAsset.key)) {
      await this.storage.deleteBunnyVideo(hlsAsset.key).catch(() => {});
    }
    await this.prisma.client.video.update({
      where: { id: videoId },
      data: { deletedAt: new Date(), status: VideoStatus.REMOVED },
    });
    void this.classifier.markDeleted(`video:${videoId}`).catch(() => {});
    return { ok: true };
  }

  private async ownedVideo(userId: string, videoId: string) {
    const video = await this.prisma.client.video.findUnique({ where: { id: videoId } });
    if (!video || video.deletedAt) throw new NotFoundException("Video not found.");
    if (video.authorId !== userId) throw new ForbiddenException("Not the video owner.");
    return video;
  }

  private async syncHashtags(
    tx: Prisma.TransactionClient,
    videoId: string,
    hashtags: string[],
  ): Promise<void> {
    await tx.videoHashtag.deleteMany({ where: { videoId } });
    const uniqueNames = Array.from(
      new Set(
        hashtags
          .map((rawTag) => rawTag.replace(/^#/, "").trim().toLowerCase().slice(0, 140))
          .filter(Boolean),
      ),
    );
    for (const name of uniqueNames) {
      const slug = name.replace(/\s+/g, "-");
      const tag = await tx.hashtag.upsert({
        where: { name },
        create: { name, slug },
        update: {},
      });
      await tx.videoHashtag.create({ data: { videoId, hashtagId: tag.id } });
      await tx.hashtag.update({ where: { id: tag.id }, data: { postCount: { increment: 1 } } });
    }
  }

  private async syncMentions(
    tx: Prisma.TransactionClient,
    videoId: string,
    mentions: string[],
  ): Promise<void> {
    await tx.mention.deleteMany({ where: { videoId } });
    for (const username of mentions) {
      const user = await tx.user.findUnique({ where: { username: username.replace(/^@/, "") } });
      if (!user) continue;
      await tx.mention.create({ data: { videoId, mentionedUserId: user.id } });
    }
  }

  private async resolveCategoryId(categoryName?: string | null): Promise<string | undefined> {
    if (!categoryName || !categoryName.trim()) return undefined;
    const cleanName = categoryName.trim().slice(0, 80);
    const slug = cleanName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80);
    if (!slug) return undefined;
    const existing = await this.prisma.client.category.findFirst({
      where: { OR: [{ slug }, { name: { equals: cleanName, mode: "insensitive" } }] },
      select: { id: true },
    });
    if (existing) return existing.id;
    const created = await this.prisma.client.category.create({
      data: { name: cleanName, slug },
      select: { id: true },
    });
    return created.id;
  }

  private async promoteToCreator(userId: string): Promise<void> {
    const hasCreator = await this.prisma.client.userRole.findFirst({
      where: { userId, role: { key: RoleKey.CREATOR } },
    });
    if (hasCreator) return;
    const creatorRole = await this.prisma.client.role.findUnique({ where: { key: RoleKey.CREATOR } });
    if (!creatorRole) return;
    await this.prisma.client.userRole.create({
      data: { userId, roleId: creatorRole.id },
    });
  }
}

function cursorResult<T extends { id: string }>(items: T[], limit: number) {
  const hasMore = items.length > limit;
  const slice = hasMore ? items.slice(0, limit) : items;
  return { items: slice, nextCursor: hasMore ? slice[slice.length - 1]?.id ?? null : null, hasMore };
}