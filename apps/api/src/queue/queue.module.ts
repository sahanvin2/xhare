import { Global, Module } from "@nestjs/common";
import { QueueService } from "./queue.service";

/** Makes the BullMQ producers available to feature modules globally. */
@Global()
@Module({
  providers: [QueueService],
  exports: [QueueService],
})
export class QueueModule {}