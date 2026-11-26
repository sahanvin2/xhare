import { Global, Module } from "@nestjs/common";
import { PrismaService } from "./prisma.service";

/** Makes {@link PrismaService} available to every feature module without imports. */
@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}