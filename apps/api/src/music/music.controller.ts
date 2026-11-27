import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Request } from "express";
import { CurrentUser, Public } from "../common/decorators";
import { MusicService } from "./music.service";

@ApiTags("music")
@Controller("music")
export class MusicController {
  constructor(private readonly music: MusicService) {}

  @Public()
  @Get("tracks")
  @ApiOperation({ summary: "List free streaming music tracks (searchable & filterable by genre)." })
  listTracks(
    @CurrentUser("id") viewerId: string | undefined,
    @Query("genre") genre?: string,
    @Query("q") q?: string,
    @Query("uploaderId") uploaderId?: string,
    @Query("sort") sort?: string,
    @Query("limit") limit?: string,
  ) {
    return this.music.listTracks({
      genre,
      q,
      uploaderId,
      viewerId,
      sort,
      limit: limit ? Number(limit) : 40,
    });
  }

  @Public()
  @Get("tracks/:id")
  getTrack(@Param("id") id: string, @CurrentUser("id") viewerId: string | undefined) {
    return this.music.getTrackById(id, viewerId);
  }

  @Post("upload-audio")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Upload raw binary audio file (.mp3/.m4a/.wav/.ogg up to 25MB)." })
  async uploadAudio(
    @CurrentUser("id") userId: string,
    @Query("filename") filename: string,
    @Req() req: Request,
  ) {
    const chunks: Buffer[] = [];
    let total = 0;
    if (Buffer.isBuffer(req.body) && req.body.length > 0) {
      chunks.push(req.body);
      total = req.body.length;
    } else {
      await new Promise<void>((resolve, reject) => {
        req.on("data", (chunk: Buffer) => {
          total += chunk.length;
          if (total > 26 * 1024 * 1024) {
            reject(new BadRequestException("Audio file exceeds 25 MB limit."));
            return;
          }
          chunks.push(chunk);
        });
        req.on("end", () => resolve());
        req.on("error", reject);
      });
    }
    const contentType = String(req.headers["content-type"] || "audio/mpeg").split(";")[0]!.trim();
    return this.music.uploadBinaryAudio(userId, filename || "track.mp3", contentType, Buffer.concat(chunks));
  }

  @Post("tracks")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Publish a new free song to XHARE Music." })
  createTrack(
    @CurrentUser("id") userId: string,
    @Body()
    body: {
      title: string;
      artistName?: string;
      albumName?: string;
      genre?: string;
      audioUrl?: string;
      audioDataUri?: string;
      coverUrl?: string;
      coverDataUri?: string;
      durationSec?: number;
      lyrics?: string;
    },
  ) {
    return this.music.createTrack(userId, body);
  }

  @Patch("tracks/:id")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Update song cover image or metadata (uploader only)." })
  updateTrack(
    @CurrentUser("id") userId: string,
    @Param("id") id: string,
    @Body()
    body: {
      title?: string;
      artistName?: string;
      albumName?: string;
      genre?: string;
      lyrics?: string;
      coverDataUri?: string;
      coverUrl?: string;
    },
  ) {
    return this.music.updateTrack(userId, id, body || {});
  }

  @Delete("tracks/:id")
  @ApiBearerAuth()
  deleteTrack(@CurrentUser("id") userId: string, @Param("id") id: string) {
    return this.music.deleteTrack(userId, id);
  }

  @Post("tracks/:id/like")
  @ApiBearerAuth()
  toggleLike(@CurrentUser("id") userId: string, @Param("id") id: string) {
    return this.music.toggleLike(userId, id);
  }

  @Public()
  @Post("tracks/:id/play")
  recordPlay(
    @Param("id") id: string,
    @CurrentUser("id") viewerId: string | undefined,
    @Body() body: { listenedSec?: number; completed?: boolean; platform?: string },
  ) {
    return this.music.recordPlay(id, viewerId, body || {});
  }

  @Public()
  @Post("tracks/:id/share")
  recordShare(@Param("id") id: string) {
    return this.music.recordShare(id);
  }

  @Public()
  @Get("playlists")
  listPlaylists(
    @CurrentUser("id") viewerId: string | undefined,
    @Query("mine") mine?: string,
  ) {
    return this.music.listPlaylists(viewerId, mine === "true" || mine === "1");
  }

  @Post("playlists")
  @ApiBearerAuth()
  createPlaylist(
    @CurrentUser("id") userId: string,
    @Body() body: { title: string; description?: string; isPublic?: boolean; coverUrl?: string },
  ) {
    return this.music.createPlaylist(userId, body);
  }

  @Public()
  @Get("playlists/:id")
  getPlaylistDetail(@Param("id") id: string, @CurrentUser("id") viewerId: string | undefined) {
    return this.music.getPlaylistDetail(id, viewerId);
  }

  @Post("playlists/:id/tracks")
  @ApiBearerAuth()
  addTrackToPlaylist(
    @CurrentUser("id") userId: string,
    @Param("id") playlistId: string,
    @Body() body: { trackId: string },
  ) {
    if (!body?.trackId) throw new BadRequestException("trackId is required.");
    return this.music.addTrackToPlaylist(userId, playlistId, body.trackId);
  }

  @Get("studio/analytics")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Creator Studio Music Analytics (streams, listen minutes, completion rate, daily trend)." })
  studioAnalytics(@CurrentUser("id") creatorId: string, @Query("days") days?: string) {
    return this.music.getStudioMusicAnalytics(creatorId, days ? Number(days) : 28);
  }
}
