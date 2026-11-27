import { Module } from "@nestjs/common";
import { MediaModule } from "../media/media.module";
import { PrismaModule } from "../prisma/prisma.module";
import { MusicController } from "./music.controller";
import { MusicService } from "./music.service";

@Module({
  imports: [PrismaModule, MediaModule],
  controllers: [MusicController],
  providers: [MusicService],
  exports: [MusicService],
})
export class MusicModule {}
