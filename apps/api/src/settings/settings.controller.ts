import { Body, Controller, Get, Patch } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser } from "../common/decorators";
import { SettingsService } from "./settings.service";

@ApiTags("settings")
@Controller("settings")
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get("privacy")
  @ApiBearerAuth()
  getPrivacy(@CurrentUser("id") userId: string) {
    return this.settings.getPrivacy(userId);
  }

  @Patch("privacy")
  @ApiBearerAuth()
  updatePrivacy(@CurrentUser("id") userId: string, @Body() body: unknown) {
    return this.settings.updatePrivacy(userId, body);
  }

  @Get("language")
  @ApiBearerAuth()
  getLanguage(@CurrentUser("id") userId: string) {
    return this.settings.getLanguage(userId);
  }

  @Patch("language")
  @ApiBearerAuth()
  updateLanguage(@CurrentUser("id") userId: string, @Body() body: unknown) {
    return this.settings.updateLanguage(userId, body);
  }

  @Get("content")
  @ApiBearerAuth()
  getContent(@CurrentUser("id") userId: string) {
    return this.settings.getContent(userId);
  }

  @Patch("content")
  @ApiBearerAuth()
  updateContent(@CurrentUser("id") userId: string, @Body() body: unknown) {
    return this.settings.updateContent(userId, body);
  }
}