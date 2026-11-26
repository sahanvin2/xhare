-- =============================================================================
-- XHARE Discovery Engine — Backward-Compatible PostgreSQL Migration
-- Safe, idempotent, zero destructive operations on existing tables or data.
-- =============================================================================

-- 1. Hierarchical Extensible Interest Taxonomy
CREATE TABLE IF NOT EXISTS xhare_topics (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  parent_id TEXT REFERENCES xhare_topics(id) ON DELETE SET NULL,
  level INT NOT NULL DEFAULT 0, -- 0 = Domain, 1 = Subcategory/Topic
  icon_key TEXT NOT NULL DEFAULT 'sparkles',
  description TEXT NOT NULL DEFAULT '',
  labels_json JSONB NOT NULL DEFAULT '{}'::jsonb, -- { en, si, ta }
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INT NOT NULL DEFAULT 100,
  merged_into_id TEXT REFERENCES xhare_topics(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_xhare_topics_parent ON xhare_topics(parent_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_xhare_topics_active ON xhare_topics(is_active, level, sort_order);

CREATE TABLE IF NOT EXISTS xhare_topic_aliases (
  id TEXT PRIMARY KEY,
  topic_id TEXT NOT NULL REFERENCES xhare_topics(id) ON DELETE CASCADE,
  alias TEXT UNIQUE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_xhare_topic_aliases_topic ON xhare_topic_aliases(topic_id);

CREATE TABLE IF NOT EXISTS xhare_topic_relationships (
  topic_id TEXT NOT NULL REFERENCES xhare_topics(id) ON DELETE CASCADE,
  related_topic_id TEXT NOT NULL REFERENCES xhare_topics(id) ON DELETE CASCADE,
  weight DOUBLE PRECISION NOT NULL DEFAULT 0.6,
  PRIMARY KEY (topic_id, related_topic_id)
);

-- 2. Unified Content Discovery Index (Projection referencing authoritative Video / Post records)
CREATE TABLE IF NOT EXISTS xhare_content_discovery (
  content_key TEXT PRIMARY KEY, -- 'video:<id>' | 'post:<id>'
  content_type TEXT NOT NULL, -- SHORT_VIDEO | LONG_VIDEO | ARTICLE | TEXT_POST | VIDEO_POST | RESOURCE | COMMUNITY_POST
  source_id TEXT NOT NULL,
  creator_id TEXT NOT NULL,
  community_id TEXT,
  is_private_community BOOLEAN NOT NULL DEFAULT FALSE,
  title TEXT NOT NULL DEFAULT '',
  excerpt TEXT NOT NULL DEFAULT '',
  searchable_text TEXT NOT NULL DEFAULT '',
  language TEXT NOT NULL DEFAULT 'en',
  primary_topic_slug TEXT,
  topic_slugs JSONB NOT NULL DEFAULT '[]'::jsonb,
  normalized_tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  visibility TEXT NOT NULL DEFAULT 'PUBLIC',
  moderation_status TEXT NOT NULL DEFAULT 'APPROVED',
  rights_eligible BOOLEAN NOT NULL DEFAULT TRUE,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  age_restricted BOOLEAN NOT NULL DEFAULT FALSE,
  duration_ms INT NOT NULL DEFAULT 0,
  word_count INT NOT NULL DEFAULT 0,
  thumb_url TEXT,
  media_available BOOLEAN NOT NULL DEFAULT TRUE,
  quality_score DOUBLE PRECISION NOT NULL DEFAULT 0.55,
  engagement_score DOUBLE PRECISION NOT NULL DEFAULT 0.0,
  trend_score DOUBLE PRECISION NOT NULL DEFAULT 0.0,
  freshness_score DOUBLE PRECISION NOT NULL DEFAULT 1.0,
  impression_count INT NOT NULL DEFAULT 0,
  meaningful_view_count INT NOT NULL DEFAULT 0,
  like_count INT NOT NULL DEFAULT 0,
  comment_count INT NOT NULL DEFAULT 0,
  save_count INT NOT NULL DEFAULT 0,
  share_count INT NOT NULL DEFAULT 0,
  classification_confidence DOUBLE PRECISION NOT NULL DEFAULT 0.5,
  classification_version INT NOT NULL DEFAULT 1,
  eligible BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE INDEX IF NOT EXISTS idx_xhare_cd_eligible_pub ON xhare_content_discovery(eligible, is_private_community, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_xhare_cd_type_eligible ON xhare_content_discovery(content_type, eligible, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_xhare_cd_creator ON xhare_content_discovery(creator_id, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_xhare_cd_community ON xhare_content_discovery(community_id, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_xhare_cd_topic ON xhare_content_discovery(primary_topic_slug, trend_score DESC);
CREATE INDEX IF NOT EXISTS idx_xhare_cd_trend ON xhare_content_discovery(eligible, trend_score DESC);

CREATE TABLE IF NOT EXISTS xhare_content_topics (
  content_key TEXT NOT NULL REFERENCES xhare_content_discovery(content_key) ON DELETE CASCADE,
  topic_id TEXT NOT NULL REFERENCES xhare_topics(id) ON DELETE CASCADE,
  topic_slug TEXT NOT NULL,
  weight DOUBLE PRECISION NOT NULL DEFAULT 1.0,
  source TEXT NOT NULL DEFAULT 'AUTO', -- CREATOR | AUTO | MOD
  PRIMARY KEY (content_key, topic_id)
);

CREATE INDEX IF NOT EXISTS idx_xhare_ct_slug_weight ON xhare_content_topics(topic_slug, weight DESC);

-- 3. Dynamic User Interest Profile & Preferences
CREATE TABLE IF NOT EXISTS xhare_user_interests (
  user_id TEXT NOT NULL,
  topic_id TEXT NOT NULL REFERENCES xhare_topics(id) ON DELETE CASCADE,
  topic_slug TEXT NOT NULL,
  explicit_selected BOOLEAN NOT NULL DEFAULT FALSE,
  explicit_excluded BOOLEAN NOT NULL DEFAULT FALSE,
  short_term_score DOUBLE PRECISION NOT NULL DEFAULT 0.0,
  long_term_score DOUBLE PRECISION NOT NULL DEFAULT 0.0,
  confidence DOUBLE PRECISION NOT NULL DEFAULT 0.0,
  interaction_count INT NOT NULL DEFAULT 0,
  negative_score DOUBLE PRECISION NOT NULL DEFAULT 0.0,
  last_interacted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, topic_id)
);

CREATE INDEX IF NOT EXISTS idx_xhare_ui_user_score ON xhare_user_interests(user_id, explicit_selected DESC, short_term_score DESC);

CREATE TABLE IF NOT EXISTS xhare_user_preferences (
  user_id TEXT PRIMARY KEY,
  preferred_languages JSONB NOT NULL DEFAULT '["en","si","ta"]'::jsonb,
  preferred_formats JSONB NOT NULL DEFAULT '["VIDEO","ARTICLE","COMMUNITY"]'::jsonb,
  personalization_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  non_personalized_mode BOOLEAN NOT NULL DEFAULT FALSE,
  autoplay_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  onboarding_skipped BOOLEAN NOT NULL DEFAULT FALSE,
  reset_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS xhare_user_creator_affinity (
  user_id TEXT NOT NULL,
  creator_id TEXT NOT NULL,
  affinity_score DOUBLE PRECISION NOT NULL DEFAULT 0.0,
  interaction_count INT NOT NULL DEFAULT 0,
  last_interacted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, creator_id)
);

CREATE INDEX IF NOT EXISTS idx_xhare_uca_user ON xhare_user_creator_affinity(user_id, affinity_score DESC);

-- 4. Validated Batched Behavioral Event Tracking & Exposure
CREATE TABLE IF NOT EXISTS xhare_recommendation_events (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT UNIQUE NOT NULL,
  schema_version INT NOT NULL DEFAULT 1,
  event_type TEXT NOT NULL,
  user_id TEXT,
  anon_session_id TEXT,
  session_id TEXT,
  content_key TEXT,
  content_type TEXT,
  source_id TEXT,
  creator_id TEXT,
  community_id TEXT,
  surface TEXT NOT NULL DEFAULT 'for_you',
  request_id TEXT,
  feed_position INT,
  config_version INT,
  duration_ms INT,
  progress DOUBLE PRECISION,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  event_ts TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS idx_xhare_re_user_time ON xhare_recommendation_events(user_id, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_xhare_re_content_type ON xhare_recommendation_events(content_key, event_type, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_xhare_re_creator_surface ON xhare_recommendation_events(creator_id, surface, event_type, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_xhare_re_surface_time ON xhare_recommendation_events(surface, received_at DESC);

CREATE TABLE IF NOT EXISTS xhare_user_feedback (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  feedback_type TEXT NOT NULL, -- NOT_INTERESTED_ITEM | NOT_INTERESTED_TOPIC | HIDE_ITEM | MUTE_CREATOR | BLOCK_CREATOR | REPORT
  content_key TEXT,
  topic_slug TEXT,
  target_creator_id TEXT,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_xhare_uf_user_type ON xhare_user_feedback(user_id, feedback_type);
CREATE INDEX IF NOT EXISTS idx_xhare_uf_user_content ON xhare_user_feedback(user_id, content_key);

CREATE TABLE IF NOT EXISTS xhare_user_exposure (
  user_id TEXT NOT NULL,
  content_key TEXT NOT NULL,
  impression_count INT NOT NULL DEFAULT 1,
  consumed BOOLEAN NOT NULL DEFAULT FALSE,
  last_shown_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, content_key)
);

CREATE INDEX IF NOT EXISTS idx_xhare_ue_user_time ON xhare_user_exposure(user_id, last_shown_at DESC);

-- 5. Versioned Ranking Configuration & Feed Telemetry Requests
CREATE TABLE IF NOT EXISTS xhare_ranking_configs (
  id TEXT PRIMARY KEY,
  version INT UNIQUE NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  weights_json JSONB NOT NULL,
  penalties_json JSONB NOT NULL,
  diversity_json JSONB NOT NULL,
  decay_json JSONB NOT NULL,
  candidate_limit INT NOT NULL DEFAULT 200,
  updated_by TEXT,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS xhare_feed_requests (
  request_id TEXT PRIMARY KEY,
  user_id TEXT,
  surface TEXT NOT NULL,
  config_version INT NOT NULL DEFAULT 1,
  candidate_count INT NOT NULL DEFAULT 0,
  served_count INT NOT NULL DEFAULT 0,
  latency_ms INT NOT NULL DEFAULT 0,
  used_fallback BOOLEAN NOT NULL DEFAULT FALSE,
  cache_hit BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_xhare_fr_surface_time ON xhare_feed_requests(surface, created_at DESC);

-- 6. Backward-compatible columns on xhare_posts (lifecycle, comments toggle, multi-topic)
ALTER TABLE xhare_posts ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE xhare_posts ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;
ALTER TABLE xhare_posts ADD COLUMN IF NOT EXISTS comments_disabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE xhare_posts ADD COLUMN IF NOT EXISTS topic_slugs JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE xhare_posts ADD COLUMN IF NOT EXISTS language TEXT NOT NULL DEFAULT 'en';
ALTER TABLE xhare_posts ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE xhare_post_comments ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;
ALTER TABLE xhare_post_comments ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS xhare_post_comment_likes (
  comment_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (comment_id, user_id)
);
