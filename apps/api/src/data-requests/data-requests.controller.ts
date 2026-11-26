import { Controller, Get, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser, Permissions } from "../common/decorators";
import { P } from "../policy/permissions";
import { DataRequestsService } from "./data-requests.service";

@ApiTags("data-requests")
@Controller("data-requests")
export class DataRequestsController {
  constructor(private readonly dataRequests: DataRequestsService) {}

  @Post("export")
  @Permissions(P.DATA_REQUEST)
  @ApiBearerAuth()
  export(@CurrentUser("id") userId: string) {
    return this.dataRequests.request(userId, "EXPORT");
  }

  @Post("delete")
  @Permissions(P.DATA_REQUEST)
  @ApiBearerAuth()
  remove(@CurrentUser("id") userId: string) {
    return this.dataRequests.request(userId, "DELETE");
  }

  @Get()
  @ApiBearerAuth()
  listMine(@CurrentUser("id") userId: string, @Query("cursor") cursor?: string, @Query("limit") limit?: string) {
    return this.dataRequests.listMine(userId, cursor, limit ? Number(limit) : 20);
  }

  @Get("download-archive")
  @ApiBearerAuth()
  downloadArchive(@CurrentUser("id") userId: string) {
    return this.dataRequests.buildArchive(userId);
  }
}