import { Controller, Get, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser, Public } from "../common/decorators";
import { FeedService } from "./feed.service";

@ApiTags("feed")
@Controller("feed")
export class FeedController {
  constructor(private readonly feed: FeedService) {}

  @Public()
  @Get("foryou")
  forYou(
    @CurrentUser("id") viewerId: string | undefined,
    @Query("cursor") cursor?: string,
    @Query("limit") limit?: string,
  ) {
    return this.feed.forYou(viewerId, cursor, limit ? Number(limit) : 20);
  }

  @Public()
  @Get("explore")
  explore(
    @Query("category") category?: string,
    @Query("sort") sort?: string,
    @Query("limit") limit?: string,
    @Query("offset") offset?: string,
  ) {
    return this.feed.explore({
      category,
      sort,
      limit: limit ? Number(limit) : 24,
      offset: offset ? Number(offset) : 0,
    });
  }

  @Get("following")
  @ApiBearerAuth()
  following(
    @CurrentUser("id") viewerId: string,
    @Query("cursor") cursor?: string,
    @Query("limit") limit?: string,
  ) {
    return this.feed.following(viewerId, cursor, limit ? Number(limit) : 20);
  }

  @Get("friends")
  @ApiBearerAuth()
  friends(
    @CurrentUser("id") viewerId: string,
    @Query("cursor") cursor?: string,
    @Query("limit") limit?: string,
  ) {
    return this.feed.friends(viewerId, cursor, limit ? Number(limit) : 20);
  }
}