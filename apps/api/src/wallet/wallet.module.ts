import { Module } from "@nestjs/common";
import { NotificationsModule } from "../notifications/notifications.module";
import { PayhereService } from "./payhere.service";
import { MockPayoutProvider } from "./payout-provider";
import { WalletController } from "./wallet.controller";
import { WalletService } from "./wallet.service";
import { MonetizationPolicyService } from "./monetization-policy.service";

@Module({
  imports: [NotificationsModule],
  controllers: [WalletController],
  providers: [
    PayhereService,
    WalletService,
    MonetizationPolicyService,
    { provide: "PAYOUT_PROVIDER", useClass: MockPayoutProvider },
  ],
  exports: [WalletService, PayhereService, MonetizationPolicyService],
})
export class WalletModule {}
