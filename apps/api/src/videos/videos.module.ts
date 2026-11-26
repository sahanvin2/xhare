import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { STORAGE_PROVIDER, S3StorageProvider } from "../common/providers/storage.provider";
import { VideosController } from "./videos.controller";
import { VideosService } from "./videos.service";
import { VideoDownloadsController } from "./video-downloads.controller";
import { VideoDownloadsService } from "./video-downloads.service";
import { DownloadMediaService } from "./download-media.service";

@Module({
  controllers: [VideosController, VideoDownloadsController],
  providers: [
    VideosService,
    VideoDownloadsService,
    DownloadMediaService,
    { provide: STORAGE_PROVIDER, useClass: S3StorageProvider },
    ConfigService,
  ],
  exports: [VideosService, STORAGE_PROVIDER],
})
export class VideosModule {}
