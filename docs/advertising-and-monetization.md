# Advertising and monetization

Current advertising and gift allocation is **60% creator / 40% platform**.
Previously committed transactions retain their original values. Gift shares
round down to whole creator coins, with the remainder assigned to the platform;
a one-coin gift therefore produces zero creator coins. Advertising settlements
retain fractional coin earnings in microdollars until a full coin can be credited.

The minimum payout request is **LKR 3,000 in withdrawable earnings**. Purchased
coins, bonuses, and unexplained balance adjustments are not cash earnings.
Spending reduces the earned balance first, so buying new coins cannot restore
earnings that were already spent. Payout requests reserve coins atomically and
remain `PENDING` for processing; they do not claim a bank transfer has completed.
Browser retries reuse an idempotency key and cannot reserve the same request twice.

## Advertising dashboard

The dashboard keeps its existing sections and campaign controls. Its previous
formula-generated impressions, clicks, revenue, audience populations, conversion
rates, country shares, and growth figures have been removed. Reporting totals
come from persisted, reconciled provider reports. Empty data produces zeros and
empty breakdowns rather than synthetic campaigns or forecasts.

Campaigns and reports are stored in PostgreSQL. The additive migration is
`packages/db/prisma/migrations/20261126_advertising_accounting/migration.sql`.
The API also initializes these tables idempotently, following the repository's
existing discovery schema pattern. Redis legacy keys are preserved. Authored,
valid legacy campaign configurations are imported as paused; seeded example
campaigns and their invented metrics are not imported.

CPM budget usage is calculated from reported impressions, CPC from reported
clicks, and CPV from reported completed views. Accounting imports cannot exceed
the recorded campaign budget. This is not a substitute for configuring spend
limits in an external ad network: this repository does not automatically buy
inventory, pace an external campaign, or activate a provider account.

Only administrators can manage campaigns and inspect advertising audiences.
Revenue reconciliation requires a super administrator with `system:config`.
Client-side tracking events cannot mint earnings.

## Targeting and audience evidence

The campaign form saves country, district, town, age, gender, device, OS,
language, interest, and engagement-tier settings. Frontend and backend use the
same Sri Lankan district/town catalog. Unknown places and inconsistent district/
town combinations are rejected. Advertising targeting currently supports adults.

Selected towns narrow their parent district. Other selected districts without
town filters remain broad. Overseas targets use their selected country rather
than Sri Lankan districts. Gender and interests use supplied profile/preferences;
they are not inferred from names or private messages.
Language filters use saved language preferences. Restricted languages exclude
accounts with missing preferences or personalization disabled. Campaign selection
uses the same matcher as the audience preview; missing required age, gender,
device, interest, or activity signals do not satisfy a constrained campaign.

The new bottom panel separates these concepts:

- The dotted map highlights selected districts at district-level coordinates.
  A selected marker is not an audience count.
- Audience charts show matching observed signed-in accounts from the last
  30 days, deduplicated by account and capped at 5,000 sampled accounts.
- Missing demographic/location information, privacy preferences, sample limits,
  source, update time, and approximate geolocation are disclosed.
- Personalized filters exclude accounts without enabled personalization.
  Engagement tiers use recorded minutes per active day: under 10, 10–30, or 30+.

These are observations of available first-party records. They are not projected
population, guaranteed impressions, guaranteed clicks, or a promise of provider
earnings. No multiplier is applied to district or town selection counts.

## API

- Existing `/api/v1/admin/ads/overview`, `/campaigns`, campaign status, and
  `/smartlinks` routes keep their response structure and now use validated data.
- `POST /api/v1/admin/ads/audience-preview` accepts the targeting object and
  returns aggregate evidence without exposing user names, IDs, emails, or IPs.
- `POST /api/v1/admin/ads/campaigns/:id/reports` reconciles a confirmed provider
  report. Required fields include `provider`, `reportId`, `country`, `device`,
  `impressions`, and `occurredAt`. Optional counts include clicks, completions,
  skips and watch time. Revenue uses `verifiedRevenueUsd` and requires `creatorId`.
  Restricted campaigns also require matching demographic/geographic report fields.

The operator must verify the source report before reconciliation. This endpoint
is not a public provider webhook. Provider signature verification and automatic
report retrieval require a concrete connected network integration.

Provider/report IDs are unique and transaction-locked. Re-importing identical
data is idempotent; conflicting reuse is rejected. Revenue shares are snapshotted
per report. Report recording, budget usage, fractional earnings, wallet credits,
and their ledger receipts commit together.

## Live payout setup

Set these in the API's environment:

```dotenv
PAYOUT_USD_TO_LKR_RATE=<approved settlement LKR per USD>
PAYOUT_FX_QUOTED_AT=<ISO 8601 quote timestamp including timezone>
PAYOUT_FX_MAX_AGE_HOURS=72
```

The threshold in USD is rounded up to the next cent so the requested amount
meets LKR 3,000. Missing, invalid, future-dated, or stale exchange quotes disable
payout requests. A separate configured payout provider/processor is still needed
to review requests and send actual money. The current provider remains a mock;
no real bank payout is represented as completed.

## Validation

```powershell
pnpm --filter @xhare/api exec ts-node --transpile-only src/advertising/advertising.spec.ts
pnpm --filter @xhare/api exec ts-node --transpile-only src/advertising/audience-targeting.spec.ts
pnpm --filter @xhare/api exec ts-node --transpile-only src/wallet/monetization-policy.spec.ts
$env:XHARE_ADS_LOCAL_DB_TEST = '1'
pnpm --filter @xhare/api exec ts-node --transpile-only src/advertising/advertising.integration.spec.ts
pnpm --filter @xhare/api typecheck
pnpm --filter @xhare/web typecheck
pnpm --filter @xhare/ui typecheck
pnpm --filter @xhare/config typecheck
```

The integration test only uses local PostgreSQL, creates temporary accounts and
campaigns, checks concurrent report/payout retries and budgets, and cleans up its
own records. Browser checks covered portrait seeking with real touch events in
both phone orientations, the campaign form and evidence panel, and the admin,
finance, analytics, Studio, wallet and help routes.
