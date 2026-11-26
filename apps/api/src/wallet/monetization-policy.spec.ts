import assert from "node:assert/strict";
import test from "node:test";
import { MonetizationPolicyService, withdrawableEarnedCoins } from "./monetization-policy.service";

test("payout eligibility is exactly LKR 3,000 at a fresh configured settlement rate", () => {
  const now = Date.now();
  const values: Record<string, string> = { PAYOUT_USD_TO_LKR_RATE: "320", PAYOUT_FX_QUOTED_AT: new Date(now - 1000).toISOString() };
  const policy = new MonetizationPolicyService({ get: (name: string) => values[name] } as any);
  assert.equal(policy.summary(now).minimumUsd, 9.38);
  assert.equal(policy.summary(now).minimumLkr, 3000);
  assert.equal(policy.summary(now).adCreatorPercent, 60);
  assert.equal(policy.summary(now).adPlatformPercent, 40);
  values.PAYOUT_FX_QUOTED_AT = new Date(now - 100 * 3_600_000).toISOString();
  assert.equal(policy.summary(now).available, false);
  assert.throws(() => policy.requireRate(), /current configured/);
});

test("missing, nonfinite, negative and future settlement quotes never authorize payouts", () => {
  for (const rate of ["", "-1", "Infinity", "abc"]) {
    const policy = new MonetizationPolicyService({ get: (name: string) => name === "PAYOUT_USD_TO_LKR_RATE" ? rate : new Date().toISOString() } as any);
    assert.equal(policy.summary().minimumUsd, null);
  }
  const policy = new MonetizationPolicyService({ get: (name: string) => name === "PAYOUT_USD_TO_LKR_RATE" ? "300" : new Date(Date.now() + 100_000).toISOString() } as any);
  assert.equal(policy.summary().available, false);
});

test("purchased coins, bonuses and metadata-only direct gifts are not withdrawable", () => {
  assert.equal(withdrawableEarnedCoins([
    { type: "PURCHASE", amount: 14500, balanceAfter: 14500 },
    { type: "BONUS", amount: 1000, balanceAfter: 15500 },
    { type: "EARN", amount: 700, balanceAfter: 16200 },
    { type: "PURCHASE", amount: 500, balanceAfter: 16200 },
  ], 16200), 700);
});

test("spending earnings then buying new coins cannot recreate withdrawable earnings", () => {
  const entries = [
    { type: "EARN", amount: 1000, balanceAfter: 1000 },
    { type: "SPEND", amount: -1000, balanceAfter: 0 },
    { type: "PURCHASE", amount: 1000, balanceAfter: 1000 },
  ];
  assert.equal(withdrawableEarnedCoins(entries, 1000), 0);
});

test("payout reservations and ad earnings reconcile against actual balances", () => {
  const entries = [
    { type: "AD_REVENUE", amount: 2000, balanceAfter: 2000 },
    { type: "PAYOUT", amount: -1000, balanceAfter: 1000 },
    { type: "PAYOUT_REFUND", amount: 1000, balanceAfter: 2000 },
  ];
  assert.equal(withdrawableEarnedCoins(entries, 2000), 2000);
  assert.equal(withdrawableEarnedCoins(entries, 400), 400);
});
