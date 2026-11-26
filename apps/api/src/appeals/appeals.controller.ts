import { Body, Controller, Get, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser } from "../common/decorators";
import { AppealsService } from "./appeals.service";

@ApiTags("appeals")
@Controller("appeals")
export class AppealsController {
  constructor(private readonly appeals: AppealsService) {}

  @Post()
  @ApiBearerAuth()
  create(@CurrentUser("id") userId: string, @Body() body: unknown) {
    return this.appeals.create(userId, body);
  }

  @Get("mine")
  @ApiBearerAuth()
  listMine(@CurrentUser("id") userId: string, @Query("cursor") cursor?: string, @Query("limit") limit?: string) {
    return this.appeals.listMine(userId, cursor, limit ? Number(limit) : 20);
  }
}