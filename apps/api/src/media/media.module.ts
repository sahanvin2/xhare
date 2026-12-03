import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { S3StorageProvider, STORAGE_PROVIDER } from "../common/providers/storage.provider";
import { MediaController } from "./media.controller";

@Module({
  controllers: [MediaController],
  providers: [
    ConfigService,
    { provide: STORAGE_PROVIDER, useClass: S3StorageProvider },
  ],
  exports: [STORAGE_PROVIDER],
})
export class MediaModule {}
