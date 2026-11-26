import { Controller, Get, Query } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { CurrentUser, Public } from "../common/decorators";
import { SearchService } from "./search.service";

@ApiTags("search")
@Controller("search")
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Public()
  @Get("suggest")
  suggest(@Query("q") query?: string, @Query("limit") limit?: string) {
    return this.searchService.suggest(query, limit ? Number(limit) : 6);
  }

  @Public()
  @Get()
  search(
    @Query("q") query: string,
    @Query("type") type?: string,
    @Query("cursor") cursor?: string,
    @Query("limit") limit?: string,
    @CurrentUser("id") viewerId?: string,
  ) {
    return this.searchService.search(query, viewerId, { type, cursor, limit: limit ? Number(limit) : 20 });
  }
}