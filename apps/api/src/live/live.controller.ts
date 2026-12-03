import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Req,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Request } from "express";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser, Permissions, Public } from "../common/decorators";
import { P } from "../policy/permissions";
import { LiveService } from "./live.service";

interface UploadedRecordingFile {
  buffer: Buffer;
  originalname?: string;
  mimetype?: string;
  size?: number;
}

@ApiTags("live")
@Controller("live")
export class LiveController {
  constructor(private readonly live: LiveService) {}

  @Public()
  @Get("categories")
  listCategories() {
    return this.live.listCategories();
  }

  @Public()
  @Get()
  listLive(
    @Query("cursor") cursor?: string,
    @Query("limit") limit?: string,
    @Query("category") category?: string,
  ) {
    return this.live.listLive(cursor, limit ? Number(limit) : 30, category);
  }

  @Post()
  @Permissions(P.LIVE_HOST)
  @ApiBearerAuth()
  start(@CurrentUser("id") userId: string, @Body() body: unknown) {
    return this.live.start(userId, body);
  }

  @Post("schedule")
  @Permissions(P.LIVE_HOST)
  @ApiBearerAuth()
  schedule(@CurrentUser("id") userId: string, @Body() body: unknown) {
    return this.live.schedule(userId, body);
  }

  @Post(":id/thumbnail-binary")
  @Permissions(P.LIVE_HOST)
  @ApiBearerAuth()
  async uploadThumbnailBinary(
    @CurrentUser("id") userId: string,
    @Param("id") streamId: string,
    @Req() req: Request,
  ) {
    const chunks: Buffer[] = [];
    let total = 0;
    for await (const chunk of req) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > 10 * 1024 * 1024) {
        throw new BadRequestException("Cover thumbnail exceeds 10 MB limit.");
      }
      chunks.push(buf);
    }
    if (total === 0) {
      throw new BadRequestException("Empty thumbnail payload received.");
    }
    const contentType = String(req.headers["content-type"] || "image/jpeg");
    const filenameHeader = req.headers["x-filename"] ? String(req.headers["x-filename"]) : undefined;
    return this.live.uploadThumbnailBinary(userId, streamId, Buffer.concat(chunks), contentType, filenameHeader);
  }

  @Public()
  @Get(":id")
  get(@Param("id") id: string, @CurrentUser("id") viewerId?: string) {
    return this.live.get(id, viewerId);
  }

  @Post(":id/go-live")
  @Permissions(P.LIVE_HOST)
  @ApiBearerAuth()
  goLiveNow(@CurrentUser("id") userId: string, @Param("id") id: string) {
    return this.live.goLiveNow(userId, id);
  }

  @Post(":id/end")
  @Permissions(P.LIVE_HOST)
  @ApiBearerAuth()
  end(@CurrentUser("id") userId: string, @Param("id") id: string) {
    return this.live.end(userId, id);
  }

  @Post(":id/recording")
  @Permissions(P.LIVE_HOST)
  @ApiBearerAuth()
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 200 * 1024 * 1024 } }))
  async uploadRecording(
    @CurrentUser("id") userId: string,
    @Param("id") streamId: string,
    @UploadedFile() file: UploadedRecordingFile | undefined,
    @Query("publish") publishQuery: string | undefined,
    @Req() req: Request,
  ) {
    let buffer: Buffer;
    let contentType = "video/webm";
    let filename = req.headers["x-filename"] ? String(req.headers["x-filename"]) : "live-replay.webm";

    if (file?.buffer && file.buffer.length > 0) {
      buffer = file.buffer;
      contentType = file.mimetype || contentType;
      filename = file.originalname || filename;
    } else {
      const chunks: Buffer[] = [];
      let total = 0;
      for await (const chunk of req) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        total += buf.length;
        if (total > 200 * 1024 * 1024) {
          throw new BadRequestException("Live recording exceeds 200 MB limit.");
        }
        chunks.push(buf);
      }
      if (total === 0) {
        throw new BadRequestException("Empty live recording payload received.");
      }
      buffer = Buffer.concat(chunks);
      contentType = String(req.headers["content-type"] || contentType);
    }

    const publishToFeed = publishQuery !== "false";
    return this.live.saveRecording(userId, streamId, buffer, contentType, filename, publishToFeed);
  }

  @Delete(":id")
  @Permissions(P.LIVE_HOST)
  @ApiBearerAuth()
  remove(@CurrentUser("id") userId: string, @Param("id") id: string) {
    return this.live.remove(userId, id);
  }

  @Public()
  @Post(":id/view")
  recordView(@Param("id") id: string) {
    return this.live.recordView(id);
  }

  @Public()
  @Get(":id/chat")
  chat(@Param("id") id: string, @Query("cursor") cursor?: string, @Query("limit") limit?: string) {
    return this.live.listChat(id, cursor, limit ? Number(limit) : 50);
  }

  @Post(":id/chat")
  @Permissions(P.COMMENT_CREATE)
  @ApiBearerAuth()
  postChat(@CurrentUser("id") userId: string, @Param("id") id: string, @Body() body: unknown) {
    return this.live.postChat(userId, id, body);
  }

  @Public()
  @Post(":id/like")
  like(@Param("id") id: string, @CurrentUser("id") userId?: string) {
    return this.live.like(id, userId);
  }
}
