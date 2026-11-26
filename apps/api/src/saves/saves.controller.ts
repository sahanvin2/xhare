import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser, Permissions } from "../common/decorators";
import { P } from "../policy/permissions";
import { SavesService } from "./saves.service";

@ApiTags("saves")
@Controller("saves")
export class SavesController {
  constructor(private readonly saves: SavesService) {}

  @Post(":videoId")
  @Permissions(P.SAVE_CREATE)
  @ApiBearerAuth()
  toggle(
    @CurrentUser("id") userId: string,
    @Param("videoId") videoId: string,
    @Body() body: { collectionId?: string },
  ) {
    return this.saves.toggle(userId, videoId, body.collectionId);
  }

  @Get()
  @ApiBearerAuth()
  list(@CurrentUser("id") userId: string, @Query("cursor") cursor?: string, @Query("limit") limit?: string) {
    return this.saves.list(userId, cursor, limit ? Number(limit) : 20);
  }

  @Get("collections")
  @ApiBearerAuth()
  collections(@CurrentUser("id") userId: string) {
    return this.saves.collections(userId);
  }

  @Post("collections")
  @ApiBearerAuth()
  createCollection(@CurrentUser("id") userId: string, @Body() body: unknown) {
    return this.saves.createCollection(userId, body);
  }

  @Patch("collections/:id")
  @ApiBearerAuth()
  updateCollection(@CurrentUser("id") userId: string, @Param("id") id: string, @Body() body: unknown) {
    return this.saves.updateCollection(userId, id, body);
  }

  @Delete("collections/:id")
  @ApiBearerAuth()
  deleteCollection(@CurrentUser("id") userId: string, @Param("id") id: string) {
    return this.saves.deleteCollection(userId, id);
  }
}