import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { z } from "zod";
import { RoleKey } from "@xhare/db";
import { MailService } from "../common/mail.service";
import { NotificationsService } from "../notifications/notifications.service";
import { PrismaService } from "../prisma/prisma.service";
import { PayhereService, type PayhereNotifyPayload } from "./payhere.service";
import { PayoutProvider } from "./payout-provider";
import { createHash } from "node:crypto";
import { MonetizationPolicyService, withdrawableEarnedCoins } from "./monetization-policy.service";

const giftSchema = z.object({
  giftId: z.string().min(1),
  toUserId: z.string().min(1),
  videoId: z.string().optional(),
});

const purchaseSchema = z.object({
  packId: z.string().min(1),
  paymentMethod: z.string().optional(),
});

const payhereCheckoutSchema = z.object({
  kind: z.enum(["COIN_PACK", "GIFT_DIRECT", "PREAPPROVE"]).default("COIN_PACK"),
  packId: z.string().optional(),
  giftId: z.string().optional(),
  toUserId: z.string().optional(),
  videoId: z.string().optional(),
  currency: z.enum(["USD", "LKR"]).default("USD"),
  autoRenew: z.boolean().optional().default(false),
  origin: z.string().optional(),
});

const payhereConfirmSchema = z.object({
  orderId: z.string().min(1),
});

const cancelSubSchema = z.object({
  subscriptionId: z.string().min(1),
});

const payoutSchema = z.object({
  amountUsd: z.number().positive().max(100_000).refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-7, "Use at most two decimal places."),
  method: z.string().min(1),
  accountRef: z.string().trim().min(3).max(200),
  requestId: z.string().uuid().optional(),
});

export const CREATOR_GIFT_SHARE = 0.6;
export const PLATFORM_GIFT_FEE = 0.4;
export const USD_TO_LKR_RATE = 300;

export const COIN_PACKS = [
  { id: "pack-100", coins: 100, priceUsd: 0.99, bonusCoins: 0 },
  { id: "pack-500", coins: 500, priceUsd: 4.99, bonusCoins: 20 },
  { id: "pack-1000", coins: 1000, priceUsd: 9.99, bonusCoins: 100 },
  { id: "pack-2000", coins: 2000, priceUsd: 19.99, bonusCoins: 400 },
  { id: "pack-5000", coins: 5000, priceUsd: 49.99, bonusCoins: 1500 },
  { id: "pack-10000", coins: 10000, priceUsd: 99.99, bonusCoins: 4500 },
] as const;

export function calculateGiftSplit(priceCoins: number): { creatorCoins: number; platformCoins: number } {
  const creatorCoins = Math.floor((priceCoins * 60) / 100);
  const platformCoins = Math.max(0, priceCoins - creatorCoins);
  return { creatorCoins, platformCoins };
}

@Injectable()
export class WalletService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly payhere: PayhereService,
    @Inject("PAYOUT_PROVIDER") private readonly payouts: PayoutProvider,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly mail?: MailService,
    @Optional() private readonly monetization?: MonetizationPolicyService,
  ) {}

  listCoinPacks() {
    return {
      items: COIN_PACKS.map((p) => ({
        ...p,
        priceLkr: Math.round(p.priceUsd * USD_TO_LKR_RATE),
      })),
    };
  }

  async listGifts() {
    const gifts = await this.prisma.client.gift.findMany({
      where: { isActive: true },
      orderBy: { priceCoins: "asc" },
    });
    return {
      items: gifts.map((g) => ({
        ...g,
        ...calculateGiftSplit(g.priceCoins),
      })),
      split: { creatorPct: 60, platformPct: 40 },
    };
  }

  async getWallet(userId: string) {
    const wallet = await this.prisma.client.wallet.upsert({
      where: { userId },
      create: { userId, currency: "USD" },
      update: {},
    });
    const entries = await this.prisma.client.coinLedgerEntry.findMany({
      where: { userId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { type: true, amount: true, balanceAfter: true },
    });
    const earnedCoins = withdrawableEarnedCoins(entries, wallet.balanceCoins);
    return { ...wallet, withdrawableEarnedCoins: earnedCoins, payoutPolicy: this.monetization?.summary() };
  }

  async ledger(userId: string, cursor?: string, limit = 20) {
    const take = Math.min(limit, 100);
    const items = await this.prisma.client.coinLedgerEntry.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: take + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const hasMore = items.length > take;
    const slice = hasMore ? items.slice(0, take) : items;
    return { items: slice, nextCursor: hasMore ? slice[slice.length - 1]?.id ?? null : null, hasMore };
  }

  async purchaseCoins(userId: string, raw: unknown) {
    const input = purchaseSchema.parse(raw);
    const pack = COIN_PACKS.find((p) => p.id === input.packId);
    if (!pack) throw new NotFoundException("Coin pack not found.");
    const totalCoins = pack.coins + pack.bonusCoins;

    const result = await this.prisma.client.$transaction(async (tx) => {
      const wallet = await tx.wallet.upsert({
        where: { userId },
        create: { userId, balanceCoins: totalCoins, currency: "USD" },
        update: { balanceCoins: { increment: totalCoins } },
      });
      const entry = await tx.coinLedgerEntry.create({
        data: {
          userId,
          type: "PURCHASE",
          amount: totalCoins,
          balanceAfter: wallet.balanceCoins,
          reason: `Purchased ${pack.coins.toLocaleString()} coins${pack.bonusCoins ? ` (+${pack.bonusCoins} bonus)` : ""} · $${pack.priceUsd.toFixed(2)}`,
          relatedId: pack.id,
        },
      });
      return { wallet, entry };
    });

    if (this.mail) {
      const buyer = await this.prisma.client.user.findUnique({
        where: { id: userId },
        select: { email: true, displayName: true, username: true },
      });
      if (buyer?.email) {
        await this.mail
          .sendPurchaseInvoiceEmail({
            to: buyer.email,
            customerName: buyer.displayName || buyer.username,
            invoiceNumber: `INV-${Date.now().toString().slice(-8)}`,
            orderId: result.entry.id,
            itemName: `${pack.coins.toLocaleString()} Xhare Coins${pack.bonusCoins ? ` (+${pack.bonusCoins} bonus)` : ""}`,
            paymentMethod: input.paymentMethod || "Xhare Wallet Checkout",
            amountDisplay: `$${pack.priceUsd.toFixed(2)} USD`,
            coins: totalCoins,
          })
          .catch(() => {});
      }
    }

    return { ok: true, pack, totalCoins, ...result };
  }

  /**
   * Creates a PayHere order record in PostgreSQL and generates the official MD5
   * signed checkout object for `payhere.startPayment(payment)`.
   */
  async createPayhereCheckout(userId: string, raw: unknown) {
    if (this.config.get<string>("PAYMENTS_ENABLED", "false") !== "true") {
      throw new ServiceUnavailableException("PayHere checkout is not available yet.");
    }
    const input = payhereCheckoutSchema.parse(raw);
    const user = await this.prisma.client.user.findUnique({
      where: { id: userId },
      select: { id: true, username: true, displayName: true, email: true, phone: true },
    });
    if (!user) throw new NotFoundException("User not found.");

    const orderId = `XH-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
    let coins = 0;
    let amountUsd = 0;
    let itemsLabel = "Xhare Coins";
    let kind: "COIN_PACK" | "GIFT_DIRECT" | "RECURRING_PASS" | "PREAPPROVE" = input.kind;
    let recurrence: string | undefined;
    let duration: string | undefined;
    let packId: string | undefined;
    let giftId: string | undefined;
    let toUserId: string | undefined;

    if (input.kind === "COIN_PACK") {
      const pack = COIN_PACKS.find((p) => p.id === (input.packId || "pack-500"));
      if (!pack) throw new NotFoundException("Coin pack not found.");
      packId = pack.id;
      const baseTotal = pack.coins + pack.bonusCoins;
      const autoBonus = input.autoRenew ? Math.round(baseTotal * 0.1) : 0;
      coins = baseTotal + autoBonus;
      amountUsd = pack.priceUsd;
      if (input.autoRenew) {
        kind = "RECURRING_PASS";
        recurrence = "1 Month";
        duration = "Forever";
        itemsLabel = `Xhare Auto-Renew Monthly ${coins.toLocaleString()} Coins`;
      } else {
        itemsLabel = `Xhare ${coins.toLocaleString()} Coins Pack`;
      }
    } else if (input.kind === "GIFT_DIRECT") {
      if (!input.giftId || !input.toUserId) {
        throw new BadRequestException("giftId and toUserId are required for direct gift checkout.");
      }
      if (input.toUserId === userId) throw new BadRequestException("Cannot gift yourself.");
      const [gift, recipient] = await Promise.all([
        this.prisma.client.gift.findUnique({ where: { id: input.giftId } }),
        this.prisma.client.user.findUnique({ where: { id: input.toUserId }, select: { id: true, username: true } }),
      ]);
      if (!gift || !gift.isActive) throw new NotFoundException("Gift not found.");
      if (!recipient) throw new NotFoundException("Recipient creator not found.");
      giftId = gift.id;
      toUserId = recipient.id;
      coins = gift.priceCoins;
      // Enforce valid PayHere minimum transaction amount (>= $0.99 USD)
      amountUsd = Math.max(0.99, Number((gift.priceCoins * 0.01).toFixed(2)));
      itemsLabel = `Xhare Gift: ${gift.name} for @${recipient.username}`;
    } else {
      kind = "PREAPPROVE";
      coins = 0;
      amountUsd = 1.0;
      itemsLabel = "Save Card for Xhare Gifts & Auto-Renewal";
    }

    const amount =
      input.currency === "LKR"
        ? Math.max(100, Math.round(amountUsd * USD_TO_LKR_RATE))
        : Number(amountUsd.toFixed(2));

    await this.prisma.client.paymentOrder.create({
      data: {
        orderId,
        userId,
        kind,
        packId: packId ?? null,
        giftId: giftId ?? null,
        toUserId: toUserId ?? null,
        videoId: input.videoId ?? null,
        coins,
        amount,
        currency: input.currency,
        recurrence: recurrence ?? null,
        duration: duration ?? null,
        status: "PENDING",
      },
    });

    const siteOrigin = (input.origin || this.config.get<string>("NEXT_PUBLIC_SITE_URL", "https://xhare.cc")).replace(/\/+$/, "");
    const apiBase = this.config.get<string>("API_PUBLIC_URL", `${siteOrigin}`).replace(/\/+$/, "");
    const notifyUrl = this.config.get<string>("PAYHERE_NOTIFY_URL", `${apiBase}/api/v1/wallet/payhere/notify`);

    const nameParts = (user.displayName || user.username || "Xhare User").trim().split(/\s+/);
    const firstName = nameParts[0] || "Xhare";
    const lastName = nameParts.slice(1).join(" ") || "Creator";

    const payment = this.payhere.buildClientPaymentPayload({
      orderId,
      items: itemsLabel,
      amount,
      currency: input.currency,
      firstName,
      lastName,
      email: user.email || `${user.username}@xhare.cc`,
      phone: user.phone || "+94770000000",
      returnUrl: `${siteOrigin}/wallet?payhere=completed&order_id=${encodeURIComponent(orderId)}`,
      cancelUrl: `${siteOrigin}/wallet?payhere=canceled&order_id=${encodeURIComponent(orderId)}`,
      notifyUrl,
      recurrence,
      duration,
      preapprove: kind === "PREAPPROVE",
      custom1: userId,
      custom2: kind,
    });

    return {
      orderId,
      kind,
      coins,
      amount,
      currency: input.currency,
      sandbox: this.payhere.sandbox,
      payment,
    };
  }

  /**
   * Handles PayHere server-to-server asynchronous IPN notifications (`notify_url`).
   */
  async handlePayhereNotify(payload: PayhereNotifyPayload) {
    const valid = this.payhere.verifyNotifySignature(payload);
    if (!valid || !payload.order_id) {
      throw new UnauthorizedException("Invalid PayHere md5sig signature.");
    }

    const statusCode = String(payload.status_code ?? "");
    if (statusCode === "2") {
      return this.fulfillOrder(payload.order_id, {
        payherePaymentId: payload.payment_id,
        customerToken: payload.customer_token,
        subscriptionId: payload.subscription_id,
        method: payload.method,
        statusMessage: payload.status_message || "PayHere payment confirmed",
      });
    }

    const mapped =
      statusCode === "-1" ? "CANCELED" : statusCode === "-2" || statusCode === "-3" ? "FAILED" : "PENDING";
    await this.prisma.client.paymentOrder.updateMany({
      where: { orderId: payload.order_id, status: { not: "PAID" } },
      data: {
        status: mapped,
        payherePaymentId: payload.payment_id ?? null,
        method: payload.method ?? null,
        statusMessage: payload.status_message ?? `PayHere status ${statusCode}`,
      },
    });
    return { ok: true, orderId: payload.order_id, status: mapped };
  }

  /**
   * Called after PayHere JS popup `onCompleted(orderId)`. Queries PayHere Retrieval API
   * when reachable and idempotently fulfills Sandbox orders if IPN cannot reach localhost.
   */
  async confirmPayhereOrder(userId: string, raw: unknown) {
    const input = payhereConfirmSchema.parse(raw);
    const order = await this.prisma.client.paymentOrder.findUnique({ where: { orderId: input.orderId } });
    if (!order || order.userId !== userId) {
      throw new NotFoundException("PayHere order not found.");
    }
    if (order.status === "PAID") {
      const wallet = await this.getWallet(userId);
      return { ok: true, alreadyCredited: true, order, wallet };
    }

    const remote = await this.payhere.lookupPaymentByOrderId(input.orderId);
    if (remote && (remote.status === "RECEIVED" || remote.status === "2")) {
      return this.fulfillOrder(input.orderId, {
        payherePaymentId: remote.paymentId,
        method: remote.method,
        statusMessage: "Verified via PayHere Retrieval API",
      });
    }

    // In Sandbox mode on localhost, external notify_url webhooks cannot reach 127.0.0.1.
    // Once PayHere popup invokes `onCompleted(orderId)`, fulfill the pending sandbox order once.
    if (this.payhere.sandbox) {
      return this.fulfillOrder(input.orderId, {
        payherePaymentId: `SBX-${Date.now()}`,
        method: "PAYHERE_SANDBOX_POPUP",
        statusMessage: "Completed via PayHere Sandbox popup",
      });
    }

    return { ok: false, status: order.status, message: "Awaiting PayHere IPN confirmation." };
  }

  async simulateSandboxOrder(userId: string, raw: unknown) {
    if (!this.payhere.sandbox) {
      throw new UnauthorizedException("Sandbox simulation is disabled in live production mode.");
    }
    const input = payhereConfirmSchema.parse(raw);
    const order = await this.prisma.client.paymentOrder.findUnique({ where: { orderId: input.orderId } });
    if (!order || order.userId !== userId) {
      throw new NotFoundException("PayHere order not found.");
    }
    if (order.status === "PAID") {
      const wallet = await this.getWallet(userId);
      return { ok: true, alreadyCredited: true, order, wallet };
    }
    return this.fulfillOrder(input.orderId, {
      payherePaymentId: `SBX-LOCAL-${Date.now()}`,
      method: "PAYHERE_SANDBOX_LOCAL",
      statusMessage: "Completed in Local Sandbox Checkout Simulator",
    });
  }

  async listPayhereOrders(userId: string) {
    const items = await this.prisma.client.paymentOrder.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 25,
    });
    return { items };
  }

  async cancelPayhereSubscription(userId: string, raw: unknown) {
    const input = cancelSubSchema.parse(raw);
    const order = await this.prisma.client.paymentOrder.findFirst({
      where: { userId, subscriptionId: input.subscriptionId },
    });
    const res = await this.payhere.cancelSubscription(input.subscriptionId);
    if (order) {
      await this.prisma.client.paymentOrder.update({
        where: { id: order.id },
        data: { statusMessage: "Auto-renewal canceled by user" },
      });
    }
    return { ok: res.ok || Boolean(order), message: res.message ?? "Subscription canceled." };
  }

  private async fulfillOrder(
    orderId: string,
    meta: {
      payherePaymentId?: string;
      customerToken?: string;
      subscriptionId?: string;
      method?: string;
      statusMessage?: string;
    },
  ) {
    const existing = await this.prisma.client.paymentOrder.findUnique({ where: { orderId } });
    if (!existing) throw new NotFoundException("Order not found.");

    const outcome = await this.prisma.client.$transaction(async (tx) => {
      const claim = await tx.paymentOrder.updateMany({
        where: { orderId, status: { not: "PAID" } },
        data: {
          status: "PAID",
          creditedAt: new Date(),
          payherePaymentId: meta.payherePaymentId ?? null,
          customerToken: meta.customerToken ?? null,
          subscriptionId: meta.subscriptionId ?? null,
          method: meta.method ?? "PAYHERE",
          statusMessage: meta.statusMessage ?? "Paid",
        },
      });

      if (claim.count === 0) {
        const currentWallet = await tx.wallet.findUnique({ where: { userId: existing.userId } });
        return { alreadyCredited: true, wallet: currentWallet, split: null };
      }

      if (existing.kind === "COIN_PACK" || existing.kind === "RECURRING_PASS") {
        const wallet = await tx.wallet.upsert({
          where: { userId: existing.userId },
          create: { userId: existing.userId, balanceCoins: existing.coins, currency: existing.currency },
          update: { balanceCoins: { increment: existing.coins } },
        });
        await tx.coinLedgerEntry.create({
          data: {
            userId: existing.userId,
            type: "PURCHASE",
            amount: existing.coins,
            balanceAfter: wallet.balanceCoins,
            reason: `PayHere ${existing.kind === "RECURRING_PASS" ? "Auto-Renew" : "Checkout"} (${existing.currency} ${existing.amount.toFixed(2)}) · ${existing.orderId}`,
            relatedId: existing.orderId,
          },
        });
        return { alreadyCredited: false, wallet, split: null };
      }

      if (existing.kind === "GIFT_DIRECT" && existing.toUserId && existing.giftId) {
        const gift = await tx.gift.findUnique({ where: { id: existing.giftId } });
        const recipient = await tx.user.findUnique({
          where: { id: existing.toUserId },
          select: { id: true, username: true },
        });
        const split = calculateGiftSplit(existing.coins);

        const senderWallet = await tx.wallet.upsert({
          where: { userId: existing.userId },
          create: { userId: existing.userId, totalSpentCoins: existing.coins },
          update: { totalSpentCoins: { increment: existing.coins } },
        });
        await tx.coinLedgerEntry.create({
          data: {
            userId: existing.userId,
            type: "PURCHASE",
            amount: existing.coins,
            balanceAfter: senderWallet.balanceCoins,
            reason: `PayHere Direct Gift (${gift?.name ?? "Gift"}) to @${recipient?.username ?? "creator"} · ${existing.currency} ${existing.amount.toFixed(2)}`,
            relatedId: existing.orderId,
          },
        });

        const creatorWallet = await tx.wallet.upsert({
          where: { userId: existing.toUserId },
          create: {
            userId: existing.toUserId,
            balanceCoins: split.creatorCoins,
            totalEarnedCoins: split.creatorCoins,
          },
          update: {
            balanceCoins: { increment: split.creatorCoins },
            totalEarnedCoins: { increment: split.creatorCoins },
          },
        });
        await tx.coinLedgerEntry.create({
          data: {
            userId: existing.toUserId,
            type: "EARN",
            amount: split.creatorCoins,
            balanceAfter: creatorWallet.balanceCoins,
            reason: `PayHere Gift (60% creator share): ${gift?.name ?? "Gift"}`,
            relatedId: existing.orderId,
          },
        });

        if (split.platformCoins > 0) {
          const platformAdmin = await tx.user.findFirst({
            where: { roles: { some: { role: { key: RoleKey.SUPER_ADMIN }, deletedAt: null } } },
            select: { id: true },
            orderBy: { createdAt: "asc" },
          });
          if (platformAdmin) {
            const pWallet = await tx.wallet.upsert({
              where: { userId: platformAdmin.id },
              create: {
                userId: platformAdmin.id,
                balanceCoins: split.platformCoins,
                totalEarnedCoins: split.platformCoins,
              },
              update: {
                balanceCoins: { increment: split.platformCoins },
                totalEarnedCoins: { increment: split.platformCoins },
              },
            });
            await tx.coinLedgerEntry.create({
              data: {
                userId: platformAdmin.id,
                type: "PLATFORM_FEE",
                amount: split.platformCoins,
                balanceAfter: pWallet.balanceCoins,
                reason: `Platform fee (40%) on PayHere ${gift?.name ?? "Gift"}`,
                relatedId: existing.orderId,
              },
            });
          }
        }
        return { alreadyCredited: false, wallet: senderWallet, split };
      }

      const wallet = await this.getWallet(existing.userId);
      return { alreadyCredited: false, wallet, split: null };
    });

    if (!outcome.alreadyCredited && outcome.split && existing.toUserId && this.notifications) {
      await this.notifications
        .dispatch({
          userId: existing.toUserId,
          type: "GIFT_RECEIVED",
          actorId: existing.userId,
          title: "You received a PayHere gift!",
          body: `You earned ${outcome.split.creatorCoins} coins (60% creator share).`,
          data: { orderId: existing.orderId, creatorCoins: outcome.split.creatorCoins },
        })
        .catch(() => {});
    }

    if (!outcome.alreadyCredited && this.mail && existing.kind !== "PREAPPROVE") {
      const [buyer, creator, gift] = await Promise.all([
        this.prisma.client.user.findUnique({
          where: { id: existing.userId },
          select: { email: true, displayName: true, username: true },
        }),
        existing.toUserId
          ? this.prisma.client.user.findUnique({ where: { id: existing.toUserId }, select: { username: true } })
          : Promise.resolve(null),
        existing.giftId
          ? this.prisma.client.gift.findUnique({ where: { id: existing.giftId }, select: { name: true } })
          : Promise.resolve(null),
      ]);
      if (buyer?.email) {
        const itemLabel =
          existing.kind === "GIFT_DIRECT"
            ? `Direct Gift: ${gift?.name ?? "Gift"} to @${creator?.username ?? "creator"}`
            : existing.kind === "RECURRING_PASS"
              ? `Monthly Auto-Renew ${existing.coins.toLocaleString()} Coins Pass`
              : `${existing.coins.toLocaleString()} Xhare Coins Pack`;
        await this.mail
          .sendPurchaseInvoiceEmail({
            to: buyer.email,
            customerName: buyer.displayName || buyer.username,
            invoiceNumber: `INV-${existing.orderId.replace(/[^A-Z0-9]/g, "").slice(-8)}`,
            orderId: existing.orderId,
            itemName: itemLabel,
            paymentMethod: meta.method || "PayHere",
            amountDisplay: `${existing.currency} ${existing.amount.toFixed(2)}`,
            coins: existing.coins,
            creatorUsername: creator?.username,
            creatorCoins: outcome.split?.creatorCoins,
            platformCoins: outcome.split?.platformCoins,
            videoId: existing.videoId ?? undefined,
            isAutoRenew: existing.kind === "RECURRING_PASS",
          })
          .catch(() => {});
      }
    }

    const updatedOrder = await this.prisma.client.paymentOrder.findUnique({ where: { orderId } });
    return { ok: true, order: updatedOrder, ...outcome };
  }

  async sendGift(userId: string, raw: unknown) {
    const input = giftSchema.parse(raw);
    const gift = await this.prisma.client.gift.findUnique({ where: { id: input.giftId } });
    if (!gift || !gift.isActive) throw new NotFoundException("Gift not found.");
    if (userId === input.toUserId) throw new BadRequestException("Cannot gift yourself.");

    const recipient = await this.prisma.client.user.findUnique({
      where: { id: input.toUserId },
      select: { id: true, username: true, displayName: true },
    });
    if (!recipient) throw new NotFoundException("Creator not found.");

    const { creatorCoins, platformCoins } = calculateGiftSplit(gift.priceCoins);

    const txResult = await this.prisma.client.$transaction(async (tx) => {
      const sender = await tx.wallet.findUnique({ where: { userId } });
      if (!sender || sender.balanceCoins < gift.priceCoins) {
        throw new BadRequestException("Insufficient coins.");
      }

      const debit = await tx.wallet.updateMany({
        where: { userId, balanceCoins: { gte: gift.priceCoins } },
        data: {
          balanceCoins: { decrement: gift.priceCoins },
          totalSpentCoins: { increment: gift.priceCoins },
        },
      });
      if (debit.count !== 1) throw new BadRequestException("Insufficient coins.");
      const updatedSender = await tx.wallet.findUniqueOrThrow({ where: { userId } });

      const senderEntry = await tx.coinLedgerEntry.create({
        data: {
          userId,
          type: "SPEND",
          amount: -gift.priceCoins,
          balanceAfter: updatedSender.balanceCoins,
          reason: `Sent ${gift.name} to @${recipient.username}`,
          relatedId: input.videoId ?? gift.id,
        },
      });

      const updatedCreator = await tx.wallet.upsert({
        where: { userId: recipient.id },
        create: {
          userId: recipient.id,
          balanceCoins: creatorCoins,
          totalEarnedCoins: creatorCoins,
        },
        update: {
          balanceCoins: { increment: creatorCoins },
          totalEarnedCoins: { increment: creatorCoins },
        },
      });

      const creatorEntry = await tx.coinLedgerEntry.create({
        data: {
          userId: recipient.id,
          type: "EARN",
          amount: creatorCoins,
          balanceAfter: updatedCreator.balanceCoins,
          reason: `Gift received (60% creator share): ${gift.name}`,
          relatedId: input.videoId ?? gift.id,
        },
      });

      let platformFeeCredited = 0;
      if (platformCoins > 0) {
        const platformAdmin = await tx.user.findFirst({
          where: {
            roles: { some: { role: { key: RoleKey.SUPER_ADMIN }, deletedAt: null } },
          },
          select: { id: true, username: true },
          orderBy: { createdAt: "asc" },
        });
        if (platformAdmin) {
          const updatedPlatform = await tx.wallet.upsert({
            where: { userId: platformAdmin.id },
            create: {
              userId: platformAdmin.id,
              balanceCoins: platformCoins,
              totalEarnedCoins: platformCoins,
            },
            update: {
              balanceCoins: { increment: platformCoins },
              totalEarnedCoins: { increment: platformCoins },
            },
          });
          await tx.coinLedgerEntry.create({
            data: {
              userId: platformAdmin.id,
              type: "PLATFORM_FEE",
              amount: platformCoins,
              balanceAfter: updatedPlatform.balanceCoins,
              reason: `Platform fee (40%) on ${gift.name} gift to @${recipient.username}`,
              relatedId: gift.id,
            },
          });
          platformFeeCredited = platformCoins;
        }
      }

      return {
        senderWallet: updatedSender,
        creatorWallet: updatedCreator,
        senderEntry,
        creatorEntry,
        creatorCoins,
        platformCoins: platformFeeCredited,
      };
    });

    if (this.notifications) {
      await this.notifications
        .dispatch({
          userId: recipient.id,
          type: "GIFT_RECEIVED",
          actorId: userId,
          title: `You received a ${gift.name}!`,
          body: `You earned ${creatorCoins} coins (60% creator share).`,
          data: { giftId: gift.id, creatorCoins, platformCoins, videoId: input.videoId ?? null },
        })
        .catch(() => {});
    }

    if (this.mail) {
      const buyer = await this.prisma.client.user.findUnique({
        where: { id: userId },
        select: { email: true, displayName: true, username: true },
      });
      if (buyer?.email) {
        await this.mail
          .sendPurchaseInvoiceEmail({
            to: buyer.email,
            customerName: buyer.displayName || buyer.username,
            invoiceNumber: `GFT-${Date.now().toString().slice(-8)}`,
            orderId: txResult.senderEntry.id,
            itemName: `Virtual Gift: ${gift.name} to @${recipient.username}`,
            paymentMethod: "Xhare Coin Balance",
            amountDisplay: `${gift.priceCoins.toLocaleString()} coins`,
            coins: gift.priceCoins,
            creatorUsername: recipient.username,
            creatorCoins,
            platformCoins,
            videoId: input.videoId,
          })
          .catch(() => {});
      }
    }

    return {
      ok: true,
      gift: { id: gift.id, name: gift.name, priceCoins: gift.priceCoins },
      split: { creatorCoins, platformCoins },
      ...txResult,
    };
  }

  async requestPayout(userId: string, raw: unknown) {
    const parsed = payoutSchema.safeParse(raw);
    if (!parsed.success) throw new BadRequestException("Provide a valid amount with two decimal places and a payout account reference.");
    const input = parsed.data;
    const policy = (this.monetization ?? new MonetizationPolicyService(this.config)).requireRate();
    if (input.amountUsd < policy.minimumUsd) {
      throw new BadRequestException(`The minimum payout is LKR 3,000 (USD ${policy.minimumUsd.toFixed(2)} at the configured settlement rate).`);
    }
    const coinsRequired = Math.round(input.amountUsd * 100);
    const requestKey = input.requestId ? `payout_${createHash("sha256").update(`${userId}:${input.requestId}`).digest("hex")}` : undefined;
    const payout = await this.prisma.client.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM wallets WHERE user_id = ${userId} FOR UPDATE`;
      if (requestKey) {
        const previous = await tx.payout.findUnique({ where: { id: requestKey } });
        if (previous) {
          if (previous.userId !== userId || previous.amountUsd !== input.amountUsd || previous.method !== input.method || previous.accountRef !== input.accountRef) {
            throw new BadRequestException("This payout request ID has already been used with different details.");
          }
          return previous;
        }
      }
      const wallet = await tx.wallet.findUnique({ where: { userId } });
      if (!wallet) throw new BadRequestException("No withdrawable earnings are available.");
      const entries = await tx.coinLedgerEntry.findMany({
        where: { userId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { type: true, amount: true, balanceAfter: true },
      });
      if (withdrawableEarnedCoins(entries, wallet.balanceCoins) < coinsRequired) {
        throw new BadRequestException("Insufficient withdrawable earnings. Purchased coins and bonuses cannot be paid out.");
      }
      const updated = await tx.wallet.update({
        where: { userId },
        data: {
          balanceCoins: { decrement: coinsRequired },
        },
      });
      await tx.coinLedgerEntry.create({
        data: {
          userId,
          type: "PAYOUT",
          amount: -coinsRequired,
          balanceAfter: updated.balanceCoins,
          reason: `Payout reserved ($${input.amountUsd.toFixed(2)} via ${input.method}; USD/LKR ${policy.lkrPerUsd}; quote ${policy.quotedAt})`,
        },
      });
      return tx.payout.create({
        data: {
          userId,
          ...(requestKey ? { id: requestKey } : {}),
          amountUsd: input.amountUsd,
          status: "PENDING",
          method: input.method,
          accountRef: input.accountRef ?? null,
          failureReason: null,
        },
      });
    });
    // Reserve funds for processing; a PENDING request is not a completed bank transfer.
    return payout;
  }

  async listPayouts(userId: string, cursor?: string, limit = 20) {
    const take = Math.min(limit, 100);
    const items = await this.prisma.client.payout.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: take + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const hasMore = items.length > take;
    const slice = hasMore ? items.slice(0, take) : items;
    return { items: slice, nextCursor: hasMore ? slice[slice.length - 1]?.id ?? null : null, hasMore };
  }
}
