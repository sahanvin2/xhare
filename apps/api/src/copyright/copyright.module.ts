import { Module } from "@nestjs/common";
import { CopyrightController } from "./copyright.controller";
import { CopyrightService } from "./copyright.service";

@Module({
  controllers: [CopyrightController],
  providers: [CopyrightService],
})
export class CopyrightModule {}