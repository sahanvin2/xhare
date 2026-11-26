import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

export const MIN_PAYOUT_LKR = 3000;
export const DEFAULT_AD_CREATOR_PERCENT = 60;

/** Purchased coins and unexplained balance adjustments never become cash earnings. */
export function withdrawableEarnedCoins(
  entries: Array<{ type: string; amount: number; balanceAfter: number }>, balance: number,
): number {
  let earned = 0;
  let previous = 0;
  for (const entry of entries) {
    const delta = entry.balanceAfter - previous;
    if (delta < 0) earned = Math.max(0, earned + delta);
    else if (["EARN", "PLATFORM_FEE", "AD_REVENUE", "PAYOUT_REFUND"].includes(entry.type)) {
      earned += Math.min(Math.max(0, entry.amount), delta);
    }
    earned = Math.min(earned, Math.max(0, entry.balanceAfter));
    previous = entry.balanceAfter;
  }
  return Math.max(0, Math.min(earned, balance));
}

@Injectable()
export class MonetizationPolicyService {
  constructor(private readonly config: ConfigService) {}

  summary(now = Date.now()) {
    const rate = Number(this.config.get<string>("PAYOUT_USD_TO_LKR_RATE"));
    const quotedAt = this.config.get<string>("PAYOUT_FX_QUOTED_AT");
    const quoteTime = quotedAt ? Date.parse(quotedAt) : NaN;
    const maxAgeHours = Number(this.config.get<string>("PAYOUT_FX_MAX_AGE_HOURS")) || 72;
    const configured = Number.isFinite(rate) && rate > 0 && rate <= 10000 &&
      Number.isFinite(quoteTime) && quoteTime <= now && now - quoteTime <= maxAgeHours * 3_600_000;
    return {
      minimumLkr: MIN_PAYOUT_LKR,
      minimumUsd: configured ? Math.ceil((MIN_PAYOUT_LKR / rate - 1e-10) * 100) / 100 : null,
      lkrPerUsd: configured ? rate : null,
      quotedAt: configured ? quotedAt : null,
      available: configured,
      adCreatorPercent: DEFAULT_AD_CREATOR_PERCENT,
      adPlatformPercent: 100 - DEFAULT_AD_CREATOR_PERCENT,
    };
  }

  requireRate() {
    const policy = this.summary();
    if (!policy.available) throw new ServiceUnavailableException("Payouts require a current configured USD/LKR settlement rate. The minimum payout is LKR 3,000.");
    return policy as typeof policy & { minimumUsd: number; lkrPerUsd: number };
  }
}
