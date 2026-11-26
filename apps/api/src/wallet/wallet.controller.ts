import { Body, Controller, Get, HttpCode, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { CurrentUser, Permissions, Public } from "../common/decorators";
import { P } from "../policy/permissions";
import type { PayhereNotifyPayload } from "./payhere.service";
import { WalletService } from "./wallet.service";
import { MonetizationPolicyService } from "./monetization-policy.service";

@ApiTags("wallet")
@Controller("wallet")
export class WalletController {
  constructor(private readonly wallet: WalletService, private readonly monetization: MonetizationPolicyService) {}

  @Public()
  @Get("payout-policy")
  payoutPolicy() { return this.monetization.summary(); }

  @Public()
  @Get("packs")
  @ApiOperation({ summary: "List available Xhare coin recharge packs." })
  listCoinPacks() {
    return this.wallet.listCoinPacks();
  }

  @Public()
  @Get("gifts")
  @ApiOperation({ summary: "List active virtual gifts (60% creator / 40% platform split)." })
  listGifts() {
    return this.wallet.listGifts();
  }

  @Get()
  @Permissions(P.WALLET_VIEW)
  @ApiBearerAuth()
  getWallet(@CurrentUser("id") userId: string) {
    return this.wallet.getWallet(userId);
  }

  @Get("ledger")
  @Permissions(P.WALLET_VIEW)
  @ApiBearerAuth()
  ledger(@CurrentUser("id") userId: string, @Query("cursor") cursor?: string, @Query("limit") limit?: string) {
    return this.wallet.ledger(userId, cursor, limit ? Number(limit) : 20);
  }

  @Post("purchase")
  @Permissions(P.SYSTEM_CONFIG)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Admin-only test recharge. Customer purchases must use verified payment checkout." })
  purchaseCoins(@CurrentUser("id") userId: string, @Body() body: unknown) {
    return this.wallet.purchaseCoins(userId, body);
  }

  @Post("payhere/checkout")
  @Permissions(P.WALLET_VIEW)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Create a PayHere Checkout / Auto-Renewal / Direct Gift order with MD5 hash." })
  createPayhereCheckout(@CurrentUser("id") userId: string, @Body() body: unknown) {
    return this.wallet.createPayhereCheckout(userId, body);
  }

  @Post("payhere/confirm")
  @Permissions(P.WALLET_VIEW)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Confirm completed PayHere popup payment via Retrieval API or verified sandbox order." })
  confirmPayhereOrder(@CurrentUser("id") userId: string, @Body() body: unknown) {
    return this.wallet.confirmPayhereOrder(userId, body);
  }

  @Post("payhere/sandbox-simulate")
  @Permissions(P.WALLET_VIEW)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Simulate Sandbox completion when testing on un-whitelisted localhost domain." })
  simulateSandboxPayhere(@CurrentUser("id") userId: string, @Body() body: unknown) {
    return this.wallet.simulateSandboxOrder(userId, body);
  }

  @Public()
  @Post("payhere/notify")
  @HttpCode(200)
  @ApiOperation({ summary: "PayHere server-to-server IPN webhook (`notify_url`) with `md5sig` verification." })
  handlePayhereNotify(@Body() body: PayhereNotifyPayload) {
    return this.wallet.handlePayhereNotify(body);
  }

  @Get("payhere/orders")
  @Permissions(P.WALLET_VIEW)
  @ApiBearerAuth()
  @ApiOperation({ summary: "List recent PayHere payment orders and auto-renewal subscriptions." })
  listPayhereOrders(@CurrentUser("id") userId: string) {
    return this.wallet.listPayhereOrders(userId);
  }

  @Post("payhere/subscriptions/cancel")
  @Permissions(P.WALLET_VIEW)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Cancel an active PayHere auto-renewal subscription." })
  cancelPayhereSubscription(@CurrentUser("id") userId: string, @Body() body: unknown) {
    return this.wallet.cancelPayhereSubscription(userId, body);
  }

  @Post("gifts")
  @Permissions(P.WALLET_GIFT_SEND)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Send a gift to a creator (60% creator share / 40% platform fee)." })
  sendGift(@CurrentUser("id") userId: string, @Body() body: unknown) {
    return this.wallet.sendGift(userId, body);
  }

  @Post("payouts")
  @Permissions(P.WALLET_PAYOUT)
  @ApiBearerAuth()
  requestPayout(@CurrentUser("id") userId: string, @Body() body: unknown) {
    return this.wallet.requestPayout(userId, body);
  }

  @Get("payouts")
  @Permissions(P.WALLET_VIEW)
  @ApiBearerAuth()
  listPayouts(@CurrentUser("id") userId: string, @Query("cursor") cursor?: string, @Query("limit") limit?: string) {
    return this.wallet.listPayouts(userId, cursor, limit ? Number(limit) : 20);
  }
}
