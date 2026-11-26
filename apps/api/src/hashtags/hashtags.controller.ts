import { Controller, Get, Param, Query } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Public } from "../common/decorators";
import { HashtagsService } from "./hashtags.service";

@ApiTags("hashtags")
@Controller("hashtags")
export class HashtagsController {
  constructor(private readonly hashtags: HashtagsService) {}

  @Public()
  @Get("trending")
  trending(@Query("limit") limit?: string) {
    return this.hashtags.trending(limit ? Number(limit) : 20);
  }

  @Public()
  @Get(":tag")
  get(@Param("tag") tag: string) {
    return this.hashtags.get(tag);
  }

  @Public()
  @Get(":tag/videos")
  videos(@Param("tag") tag: string, @Query("cursor") cursor?: string, @Query("limit") limit?: string) {
    return this.hashtags.videos(tag, cursor, limit ? Number(limit) : 20);
  }
}