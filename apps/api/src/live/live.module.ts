import { Module } from "@nestjs/common";
import { VideosModule } from "../videos/videos.module";
import { LiveController } from "./live.controller";
import { LiveGateway } from "./live.gateway";
import { LiveService } from "./live.service";

@Module({
  imports: [VideosModule],
  controllers: [LiveController],
  providers: [LiveService, LiveGateway],
})
export class LiveModule {}