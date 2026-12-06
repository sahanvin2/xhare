import * as crypto from "node:crypto";
import * as fsSync from "node:fs";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Ip,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import type { Request } from "express";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { publishVideoSchema } from "@xhare/config";
import { CurrentUser, Permissions, Public } from "../common/decorators";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import { STORAGE_PROVIDER, StorageProvider } from "../common/providers/storage.provider";
import { P } from "../policy/permissions";
import { VideosService } from "./videos.service";

const MAX_RELAY_BYTES = 512 * 1024 * 1024;

@ApiTags("videos")
@Controller("videos")
export class VideosController {
  constructor(
    private readonly videos: VideosService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  @Post("upload-session")
  @Permissions(P.VIDEO_CREATE)
  @ApiBearerAuth()
  initUploadSession(@CurrentUser("id") userId: string, @Body() body: { kind?: string; filename: string; contentType?: string }) {
    return this.videos.initUploadSession(userId, body);
  }

  @Post(":id/upload-binary")
  @Permissions(P.VIDEO_CREATE)
  @ApiBearerAuth()
  async uploadBinary(
    @CurrentUser("id") userId: string,
    @Param("id") videoId: string,
    @Req() req: Request,
  ) {
    const tmpDir = this.storage.getTempUploadDir();
    await fs.mkdir(tmpDir, { recursive: true });
    const safeId = videoId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 48) || "vid";
    const tmpPath = path.join(tmpDir, `${safeId}-${Date.now()}-${crypto.randomBytes(6).toString("hex")}.part`);

    // Stream request bytes directly to SSD temp file (zero Node.js RAM buffering; safe for parallel uploads)
    let total = 0;
    const writeStream = fsSync.createWriteStream(tmpPath);
    try {
      await new Promise<void>((resolve, reject) => {
        let settled = false;
        const fail = (err: Error) => {
          if (settled) return;
          settled = true;
          writeStream.destroy();
          reject(err);
        };

        writeStream.on("error", (err) => fail(err));
        req.on("error", (err) => fail(err));
        req.on("aborted", () => fail(new BadRequestException("Upload stream was interrupted before completion.")));

        req.on("data", (chunk: Buffer | string) => {
          if (settled) return;
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          total += buf.length;
          if (total > MAX_RELAY_BYTES) {
            req.pause();
            fail(new BadRequestException("Video exceeds direct relay size limit (512 MB); use presigned upload."));
            return;
          }
          if (!writeStream.write(buf)) {
            req.pause();
            writeStream.once("drain", () => {
              if (!settled) req.resume();
            });
          }
        });

        req.on("end", () => {
          if (settled) return;
          writeStream.end(() => {
            if (!settled) {
              settled = true;
              resolve();
            }
          });
        });
      });

      if (total === 0) {
        throw new BadRequestException("Empty video payload received.");
      }

      const contentType = String(req.headers["content-type"] || "video/mp4");
      const filenameHeader = req.headers["x-filename"] ? String(req.headers["x-filename"]) : undefined;
      return await this.videos.uploadBinaryFile(userId, videoId, tmpPath, total, contentType, filenameHeader);
    } catch (err) {
      await fs.unlink(tmpPath).catch(() => {});
      throw err;
    }
  }

  @Post(":id/confirm-upload")
  @Permissions(P.VIDEO_CREATE)
  @ApiBearerAuth()
  confirmDirectUpload(
    @CurrentUser("id") userId: string,
    @Param("id") videoId: string,
    @Body() body?: { key?: string; sizeBytes?: number },
  ) {
    return this.videos.confirmDirectUpload(userId, videoId, body);
  }

  @Post(":id/thumbnail-binary")
  @Permissions(P.VIDEO_CREATE)
  @ApiBearerAuth()
  async uploadThumbnailBinary(
    @CurrentUser("id") userId: string,
    @Param("id") videoId: string,
    @Req() req: Request,
  ) {
    const chunks: Buffer[] = [];
    let total = 0;
    for await (const chunk of req) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > 10 * 1024 * 1024) {
        throw new BadRequestException("Thumbnail exceeds 10 MB limit.");
      }
      chunks.push(buf);
    }
    if (total === 0) {
      throw new BadRequestException("Empty thumbnail payload received.");
    }
    const contentType = String(req.headers["content-type"] || "image/jpeg");
    const filenameHeader = req.headers["x-filename"] ? String(req.headers["x-filename"]) : undefined;
    return this.videos.uploadThumbnailBinary(userId, videoId, Buffer.concat(chunks), contentType, filenameHeader);
  }

  @Post()
  @Permissions(P.VIDEO_CREATE)
  @ApiBearerAuth()
  createVideo(@CurrentUser("id") userId: string, @Body() body: { kind?: string; title?: string; caption?: string; sourceVideoId?: string }) {
    return this.videos.createVideo(userId, body);
  }

  @Post(":id/publish")
  @Permissions(P.VIDEO_CREATE)
  @ApiBearerAuth()
  publish(
    @CurrentUser("id") userId: string,
    @Param("id") videoId: string,
    @Body(new ZodValidationPipe(publishVideoSchema)) body: unknown,
  ) {
    return this.videos.publish(userId, videoId, body);
  }

  @Post(":id/publish-now")
  @Permissions(P.VIDEO_UPDATE)
  @ApiBearerAuth()
  publishNow(@CurrentUser("id") userId: string, @Param("id") videoId: string) {
    return this.videos.publishNow(userId, videoId);
  }

  @Get("user/:userId")
  @Public()
  listByUser(
    @Param("userId") userId: string,
    @CurrentUser("id") viewerId?: string,
    @Query("status") status?: string,
    @Query("kind") kind?: string,
    @Query("cursor") cursor?: string,
    @Query("limit") limit?: string,
  ) {
    return this.videos.listByUser(userId, {
      viewerId,
      status,
      kind,
      cursor,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get(":id")
  @Public()
  getById(@Param("id") videoId: string, @CurrentUser("id") viewerId?: string) {
    return this.videos.getById(videoId, viewerId);
  }

  @Post(":id/impression")
  @Public()
  recordImpression(@Param("id") videoId: string) {
    return this.videos.recordImpression(videoId);
  }

  @Post(":id/view")
  @Public()
  incrementView(
    @Param("id") videoId: string,
    @CurrentUser("id") viewerId: string | undefined,
    @Ip() ip: string,
    @Req() req: Request,
    @Body()
    body?: {
      watchDurationMs?: number;
      completed?: boolean;
      sessionId?: string;
      source?: string;
      deviceType?: string;
    },
  ) {
    return this.videos.incrementView(
      videoId,
      viewerId,
      ip,
      body?.watchDurationMs,
      body?.completed,
      {
        sessionId: body?.sessionId,
        source: body?.source,
        deviceType: body?.deviceType,
        userAgent: req.get("user-agent"),
      },
    );
  }

  @Post(":id/rate")
  @Public()
  rateVideo(
    @Param("id") videoId: string,
    @CurrentUser("id") viewerId: string | undefined,
    @Body() body: { rating: number; review?: string },
  ) {
    return this.videos.rateVideo(videoId, viewerId, body);
  }

  @Get(":id/rating")
  @Public()
  getRating(@Param("id") videoId: string, @CurrentUser("id") viewerId?: string) {
    return this.videos.getRatingSummary(videoId, viewerId);
  }

  @Get(":id/subtitles")
  @Public()
  listSubtitles(@Param("id") videoId: string) {
    return this.videos.listSubtitles(videoId);
  }

  @Post(":id/subtitles")
  @Public()
  uploadSubtitle(
    @Param("id") videoId: string,
    @CurrentUser("id") viewerId: string | undefined,
    @Body() body: { lang?: string; label?: string; filename?: string; content?: string },
  ) {
    return this.videos.uploadSubtitle(videoId, viewerId, body);
  }

  @Get(":id/encoding-status")
  @Public()
  getEncodingStatus(@Param("id") videoId: string) {
    return this.videos.syncBunnyEncodingStatus(videoId);
  }

  @Post("bunny-webhook")
  @Public()
  handleBunnyWebhook(@Body() body: { VideoLibraryId?: number; VideoGuid?: string; Status?: number }) {
    return this.videos.handleBunnyWebhook(body);
  }

  @Patch(":id")
  @Permissions(P.VIDEO_UPDATE)
  @ApiBearerAuth()
  update(@CurrentUser("id") userId: string, @Param("id") videoId: string, @Body() body: unknown) {
    return this.videos.update(userId, videoId, body);
  }

  @Delete(":id")
  @Permissions(P.VIDEO_DELETE)
  @ApiBearerAuth()
  remove(@CurrentUser("id") userId: string, @Param("id") videoId: string) {
    return this.videos.remove(userId, videoId);
  }
}