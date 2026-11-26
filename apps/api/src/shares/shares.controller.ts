import { Body, Controller, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser, Permissions } from "../common/decorators";
import { P } from "../policy/permissions";
import { SharesService } from "./shares.service";

@ApiTags("shares")
@Controller("shares")
export class SharesController {
  constructor(private readonly shares: SharesService) {}

  @Post()
  @Permissions(P.SHARE_CREATE)
  @ApiBearerAuth()
  record(@CurrentUser("id") userId: string, @Body() body: unknown) {
    return this.shares.record(userId, body);
  }
}