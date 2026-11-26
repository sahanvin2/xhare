import { BadRequestException, Body, Controller, Get, Param, Post, Query, Req } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import type { Request } from "express";
import { CurrentUser, Permissions, Public } from "../common/decorators";
import { P } from "../policy/permissions";
import { SoundsService } from "./sounds.service";

const MAX_AUDIO_RELAY_BYTES = 50 * 1024 * 1024;

@ApiTags("sounds")
@Controller("sounds")
export class SoundsController {
  constructor(private readonly sounds: SoundsService) {}

  @Public()
  @Get()
  list(@Query("q") q?: string, @Query("limit") limit?: string) {
    return this.sounds.list(q, limit ? Number(limit) : 40);
  }

  @Post("upload-session")
  @Permissions(P.VIDEO_CREATE)
  @ApiBearerAuth()
  initUploadSession(
    @CurrentUser("id") userId: string,
    @Body() body: { title?: string; artist?: string; filename: string; contentType?: string; durationMs?: number },
  ) {
    return this.sounds.initUploadSession(userId, body);
  }

  @Post(":id/upload-binary")
  @Permissions(P.VIDEO_CREATE)
  @ApiBearerAuth()
  async uploadBinary(
    @CurrentUser("id") userId: string,
    @Param("id") soundId: string,
    @Req() req: Request,
  ) {
    const chunks: Buffer[] = [];
    let total = 0;
    for await (const chunk of req) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > MAX_AUDIO_RELAY_BYTES) {
        throw new BadRequestException("Audio file exceeds 50 MB limit.");
      }
      chunks.push(buf);
    }
    if (total === 0) {
      throw new BadRequestException("Empty audio payload received.");
    }
    const contentType = String(req.headers["content-type"] || "audio/mpeg");
    const filenameHeader = req.headers["x-filename"] ? String(req.headers["x-filename"]) : undefined;
    return this.sounds.uploadBinary(userId, soundId, Buffer.concat(chunks), contentType, filenameHeader);
  }

  @Public()
  @Get(":id")
  get(@Param("id") id: string) {
    return this.sounds.get(id);
  }

  @Public()
  @Get(":id/videos")
  videos(@Param("id") id: string, @Query("cursor") cursor?: string, @Query("limit") limit?: string) {
    return this.sounds.videos(id, cursor, limit ? Number(limit) : 20);
  }
}
