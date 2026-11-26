-- Additive advertising accounting tables; existing content and balances are preserved.

CREATE TABLE IF NOT EXISTS xhare_ad_campaigns (
    id TEXT PRIMARY KEY, config JSONB NOT NULL, status TEXT NOT NULL CHECK (status IN ('ACTIVE','PAUSED','ENDED','EXHAUSTED')),
    budget_micros BIGINT NOT NULL CHECK (budget_micros > 0), cpm_micros BIGINT NOT NULL CHECK (cpm_micros > 0),
    spent_micros BIGINT NOT NULL DEFAULT 0 CHECK (spent_micros >= 0 AND spent_micros <= budget_micros),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW());

CREATE TABLE IF NOT EXISTS xhare_ad_settings (id TEXT PRIMARY KEY, config JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW());

CREATE TABLE IF NOT EXISTS xhare_ad_reports (
    id TEXT PRIMARY KEY, campaign_id TEXT NOT NULL REFERENCES xhare_ad_campaigns(id), provider TEXT NOT NULL,
    report_id TEXT NOT NULL, payload JSONB NOT NULL, impressions BIGINT NOT NULL CHECK (impressions >= 0),
    clicks BIGINT NOT NULL, completions BIGINT NOT NULL, skips BIGINT NOT NULL, watch_time_ms BIGINT NOT NULL,
    revenue_micros BIGINT NOT NULL CHECK (revenue_micros >= 0), creator_micros BIGINT NOT NULL,
    platform_micros BIGINT NOT NULL, creator_percent INT NOT NULL CHECK (creator_percent BETWEEN 0 AND 100),
    country TEXT NOT NULL, device TEXT NOT NULL, occurred_at TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(provider,report_id), CHECK (creator_micros + platform_micros = revenue_micros));

CREATE INDEX IF NOT EXISTS xhare_ad_reports_campaign_time ON xhare_ad_reports(campaign_id, occurred_at);

CREATE INDEX IF NOT EXISTS xhare_ad_reports_time ON xhare_ad_reports(occurred_at);

CREATE TABLE IF NOT EXISTS xhare_ad_creator_earnings (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    total_micros BIGINT NOT NULL DEFAULT 0 CHECK (total_micros >= 0),
    credited_coins BIGINT NOT NULL DEFAULT 0 CHECK (credited_coins >= 0));
