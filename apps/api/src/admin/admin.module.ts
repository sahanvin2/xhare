import { Module } from "@nestjs/common";
import { VideosModule } from "../videos/videos.module";
import { AdvertisingModule } from "../advertising/advertising.module";
import { AdminController } from "./admin.controller";
import { AdminService } from "./admin.service";
import { TelemetryController } from "./telemetry.controller";
import { TelemetryService } from "./telemetry.service";

@Module({
  imports: [VideosModule, AdvertisingModule],
  controllers: [AdminController, TelemetryController],
  providers: [AdminService, TelemetryService],
  exports: [AdminService, TelemetryService],
})
export class AdminModule {}
