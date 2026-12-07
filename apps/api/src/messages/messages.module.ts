import { Module } from "@nestjs/common";
import { S3StorageProvider, STORAGE_PROVIDER } from "../common/providers/storage.provider";
import { NotificationsModule } from "../notifications/notifications.module";
import { MessagesController } from "./messages.controller";
import { MessagesGateway } from "./messages.gateway";
import { MessagesService } from "./messages.service";

@Module({
  imports: [NotificationsModule],
  controllers: [MessagesController],
  providers: [
    MessagesService,
    MessagesGateway,
    { provide: STORAGE_PROVIDER, useClass: S3StorageProvider },
  ],
  exports: [MessagesService],
})
export class MessagesModule {}