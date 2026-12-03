import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, Res } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Request, Response } from "express";
import { CurrentUser, Public } from "../common/decorators";
import { NotificationsService, type PushSubscriptionInput } from "./notifications.service";

@ApiTags("notifications")
@Controller("notifications")
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Public()
  @Get("email/unsubscribe")
  confirmEmailUnsubscribe(@Query("uid") userId: string, @Query("token") token: string, @Res() res: Response) {
    this.notifications.validateEmailUnsubscribe(userId, token);
    res.setHeader("Cache-Control", "no-store");
    res.type("html").send('<!doctype html><html><head><meta name="viewport" content="width=device-width"><title>XHARE email preferences</title></head><body style="font-family:sans-serif;padding:32px;max-width:560px;margin:auto"><h1>Activity email preferences</h1><p>Stop activity reminders and creator-update emails. Account verification emails will still be sent when needed.</p><form method="post"><button type="submit" style="padding:12px">Unsubscribe from activity emails</button></form></body></html>');
  }

  @Public()
  @Post("email/unsubscribe")
  async emailUnsubscribe(@Query("uid") userId: string, @Query("token") token: string, @Res() res: Response) {
    await this.notifications.unsubscribeEmail(userId, token);
    res.setHeader("Cache-Control", "no-store");
    res.type("text").send("You have unsubscribed from XHARE activity emails. You can turn them on again in Settings → Notifications.");
  }

  @Public()
  @Get("vapid-public-key")
  @ApiOperation({ summary: "Return the VAPID public key for browser Web Push registration." })
  vapidPublicKey() {
    return this.notifications.getVapidPublicKey();
  }

  @Get()
  @ApiBearerAuth()
  list(@CurrentUser("id") userId: string, @Query("cursor") cursor?: string, @Query("limit") limit?: string) {
    return this.notifications.list(userId, cursor, limit ? Number(limit) : 20);
  }

  @Get("unread-count")
  @ApiBearerAuth()
  unreadCount(@CurrentUser("id") userId: string) {
    return this.notifications.unreadCount(userId);
  }

  @Post("subscribe")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Register a Web Push subscription for the signed-in user." })
  subscribe(
    @CurrentUser("id") userId: string,
    @Body() body: PushSubscriptionInput,
    @Req() req: Request,
  ) {
    return this.notifications.subscribePush(userId, body, req.get("user-agent"));
  }

  @Delete("subscribe")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Unregister a Web Push subscription." })
  unsubscribe(@CurrentUser("id") userId: string, @Body() body: { endpoint: string }) {
    return this.notifications.unsubscribePush(userId, body.endpoint);
  }

  @Post("devices")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Register an iOS/Android FCM or APNs device push token for the signed-in user." })
  registerDevice(
    @CurrentUser("id") userId: string,
    @Body() body: { token: string; platform: string; deviceName?: string },
  ) {
    return this.notifications.registerDevice(userId, body);
  }

  @Delete("devices")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Unregister an iOS/Android device push token." })
  unregisterDevice(@CurrentUser("id") userId: string, @Body() body: { token: string }) {
    return this.notifications.unregisterDevice(userId, body.token);
  }

  @Post("read-all")
  @ApiBearerAuth()
  markAllRead(@CurrentUser("id") userId: string) {
    return this.notifications.markAllRead(userId);
  }

  @Post(":id/read")
  @ApiBearerAuth()
  markRead(@CurrentUser("id") userId: string, @Param("id") id: string) {
    return this.notifications.markRead(userId, id);
  }

  @Get("preferences")
  @ApiBearerAuth()
  getPreferences(@CurrentUser("id") userId: string) {
    return this.notifications.getPreferences(userId);
  }

  @Patch("preferences")
  @ApiBearerAuth()
  updatePreferences(@CurrentUser("id") userId: string, @Body() body: unknown) {
    return this.notifications.updatePreferences(userId, body);
  }
}
