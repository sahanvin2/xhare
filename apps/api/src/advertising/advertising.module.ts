import { Module } from "@nestjs/common";
import { WalletModule } from "../wallet/wallet.module";
import { AdvertisingService } from "./advertising.service";
import { AdAudienceService } from "./ad-audience.service";
import { AdAudienceController } from "./ad-audience.controller";

@Module({ imports: [WalletModule], controllers: [AdAudienceController], providers: [AdvertisingService, AdAudienceService], exports: [AdvertisingService] })
export class AdvertisingModule {}
