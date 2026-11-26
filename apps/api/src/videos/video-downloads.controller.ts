import { Body, Controller, Get, Param, Post, Query, Req, Res } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Request, Response } from "express";
import { CurrentUser, Public } from "../common/decorators";
import { VideoDownloadsService } from "./video-downloads.service";

@ApiTags("video-downloads")
@Controller("videos")
export class VideoDownloadsController {
  constructor(private readonly downloads: VideoDownloadsService) {}

  @Public()
  @Get(":id/download-options")
  @ApiOperation({ summary: "Available download resolutions, server-calculated coin price, and balance." })
  options(@Param("id") id: string, @CurrentUser("id") userId?: string) {
    return this.downloads.options(id, userId);
  }

  @Public()
  @Post(":id/downloads")
  @ApiOperation({ summary: "Issue an SD download or atomically unlock 720p at one coin per started hour." })
  create(@Param("id") id: string, @CurrentUser("id") userId: string | undefined, @Body() body: unknown) {
    return this.downloads.create(id, userId, body);
  }

  @Public()
  @Get(":id/download")
  @ApiOperation({ summary: "Stream an exact-resolution MP4 using a short-lived signed download ticket." })
  async file(@Param("id") id: string, @Query("ticket") ticket = "", @Req() req: Request, @Res() res: Response) {
    await this.downloads.send(id, ticket, res, req.headers.range);
  }
}
