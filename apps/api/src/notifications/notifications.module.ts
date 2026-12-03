import { Module } from "@nestjs/common";
import { NotificationsController } from "./notifications.controller";
import { NotificationsGateway } from "./notifications.gateway";
import { NotificationsService } from "./notifications.service";
import { EngagementService } from "./engagement.service";

@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService, NotificationsGateway, EngagementService],
  exports: [NotificationsService, NotificationsGateway],
})
export class NotificationsModule {}
