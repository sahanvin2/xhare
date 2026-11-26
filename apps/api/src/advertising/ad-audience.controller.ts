import { Body, Controller, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { RoleKey } from "@xhare/config";
import { Roles } from "../common/decorators";
import { AdAudienceService } from "./ad-audience.service";

@ApiTags("advertising")
@ApiBearerAuth()
@Roles(RoleKey.SUPER_ADMIN, RoleKey.ADMIN)
@Controller("admin/ads")
export class AdAudienceController {
  constructor(private readonly audience: AdAudienceService) {}
  @Post("audience-preview")
  preview(@Body() body: unknown) { return this.audience.preview(body); }
}
