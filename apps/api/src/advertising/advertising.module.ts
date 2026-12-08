import { Module } from "@nestjs/common";
import { WalletModule } from "../wallet/wallet.module";
import { AdvertisingService } from "./advertising.service";
import { AdAudienceService } from "./ad-audience.service";
import { AdAudienceController } from "./ad-audience.controller";
import { AdsDeliveryController } from "./ads-delivery.controller";

@Module({ imports: [WalletModule], controllers: [AdAudienceController, AdsDeliveryController], providers: [AdvertisingService, AdAudienceService], exports: [AdvertisingService] })
export class AdvertisingModule {}
