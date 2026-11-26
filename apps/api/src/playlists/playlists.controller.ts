import { Body, Controller, Delete, Get, Param, Patch, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser, Permissions, Public } from "../common/decorators";
import { P } from "../policy/permissions";
import { PlaylistsService } from "./playlists.service";

@ApiTags("playlists")
@Controller("playlists")
export class PlaylistsController {
  constructor(private readonly playlists: PlaylistsService) {}

  @Post()
  @Permissions(P.PLAYLIST_CREATE)
  @ApiBearerAuth()
  create(@CurrentUser("id") userId: string, @Body() body: unknown) {
    return this.playlists.create(userId, body);
  }

  @Get()
  @ApiBearerAuth()
  list(@CurrentUser("id") userId: string) {
    return this.playlists.list(userId);
  }

  @Public()
  @Get("user/:userId")
  listByUser(@Param("userId") userId: string, @CurrentUser("id") viewerId?: string) {
    return this.playlists.listByUser(userId, viewerId);
  }

  @Public()
  @Get(":id")
  get(@Param("id") id: string, @CurrentUser("id") viewerId?: string) {
    return this.playlists.get(id, viewerId);
  }

  @Patch(":id")
  @Permissions(P.PLAYLIST_UPDATE)
  @ApiBearerAuth()
  update(@CurrentUser("id") userId: string, @Param("id") id: string, @Body() body: unknown) {
    return this.playlists.update(userId, id, body);
  }

  @Delete(":id")
  @Permissions(P.PLAYLIST_DELETE)
  @ApiBearerAuth()
  remove(@CurrentUser("id") userId: string, @Param("id") id: string) {
    return this.playlists.remove(userId, id);
  }

  @Post(":id/items")
  @ApiBearerAuth()
  addItem(@CurrentUser("id") userId: string, @Param("id") id: string, @Body() body: { videoId: string }) {
    return this.playlists.addItem(userId, id, body.videoId);
  }

  @Post(":id/items/batch")
  @ApiBearerAuth()
  addItemsBatch(@CurrentUser("id") userId: string, @Param("id") id: string, @Body() body: { videoIds: string[] }) {
    return this.playlists.addItemsBatch(userId, id, body.videoIds || []);
  }

  @Patch(":id/reorder")
  @ApiBearerAuth()
  reorder(@CurrentUser("id") userId: string, @Param("id") id: string, @Body() body: { videoIds: string[] }) {
    return this.playlists.reorder(userId, id, body.videoIds || []);
  }

  @Delete(":id/items/:videoId")
  @ApiBearerAuth()
  removeItem(@CurrentUser("id") userId: string, @Param("id") id: string, @Param("videoId") videoId: string) {
    return this.playlists.removeItem(userId, id, videoId);
  }
}