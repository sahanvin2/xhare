import { Module } from "@nestjs/common";
import { VideosModule } from "../videos/videos.module";
import { SoundsController } from "./sounds.controller";
import { SoundsService } from "./sounds.service";

@Module({
  imports: [VideosModule],
  controllers: [SoundsController],
  providers: [SoundsService],
  exports: [SoundsService],
})
export class SoundsModule {}
