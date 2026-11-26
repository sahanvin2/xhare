# Xhare Recommendation System ("For You") v1

> How the "For You" feed selects and ranks videos. This document describes the
> designed candidate-generation and ranking pipeline, then documents exactly
> what the current v1 implementation in `apps/api/src/feed/feed.service.ts`
> computes.

## Table of contents

- [1. Overview](#1-overview)
- [2. Candidate generation](#2-candidate-generation)
- [3. Ranker (weighted score)](#3-ranker-weighted-score)
- [4. Diversity rules](#4-diversity-rules)
- [5. Safety filter](#5-safety-filter)
- [6. Cold-start onboarding](#6-cold-start-onboarding)
- [7. v1 implementation notes](#7-v1-implementation-notes)

## 1. Overview

The "For You" feed is a personalized, ranked list of public, published videos.
The pipeline is: **candidate generation** (build a pool of eligible videos) ->
**ranking** (score each candidate) -> **diversity** (de-duplicate and spread
results) -> **safety filtering** (drop age/region/restricted content). The v1
ships a transparent weighted-score ranker computed in SQL against Postgres;
richer signals (watch-time, completion, "Not interested", skip < 2s) and the
Redis-scored candidate pools are specified for a later iteration and are noted
as such below.

## 2. Candidate generation

Candidate generation is the set of sources that feed the ranking pool. The
designed sources are:

| Source | Description |
| --- | --- |
| Followed creators | Videos from accounts the viewer follows (also powers `/feed/following`). |
| Similar interests | Videos sharing hashtags, sounds, or categories with content the viewer previously engaged with. |
| Trending | Currently popular videos measured by recent velocity of views/likes/shares. |
| Fresh uploads exploration pool | Recently published videos from new or low-exposure creators, used for exploration and to avoid a rich-get-richer lock-in. |

The **v1** feed (see [Section 7](#7-v1-implementation-notes)) does not yet
materialize these pools as separate Redis/Postgres structures. It ranks the full
set of eligible public/published videos directly in one SQL query, and the
"following"/"friends" feeds are implemented separately by filtering on the
viewer's follow graph. The richer candidate pools are the intended next
iteration.

## 3. Ranker (weighted score)

Each candidate is assigned a score from a weighted sum of engagement signals.
The designed signal set includes watch-time, completion rate, likes, comments,
shares, follows, and negative signals ("Not interested", skip < 2s, reports).

The **v1 formula actually implemented** in `feed.service.ts` is:

```
score = log(view_count + 1.0) * views
      + like_count           * likes
      + comment_count        * comments
      + share_count          * shares
      + follow_count         * follows
      - report_count         * negative
```

with the weights declared as:

```
const WEIGHTS = {
  views:    1.0,   // applied to log(view_count + 1.0)
  likes:    1.5,
  comments: 2.0,
  shares:   3.0,
  follows:  0.5,   // follows on the author
  negative: 5.0,   // report count penalty
} as const;
```

`follow_count` is the number of follows on the video's author (a popularity
proxy); `report_count` is the number of video reports (`target_type = 'video'`),
which down-ranks reported content. The logarithmic term dampens the
rich-get-richer effect of raw view counts. Watch-time, completion rate, "Not
interested", and skip < 2s are part of the designed signal set but are **not yet
wired** into the v1 score.

## 4. Diversity rules

The designed diversity rules are:

- **No same creator back-to-back** in the feed.
- **Cap per sound** so a single trending audio does not dominate a page.

The **v1** enforces a slightly different rule: a **per-creator cap** of at most
3 videos from any single author per page (`CREATOR_DIVERSITY_CAP = 3`),
implemented with `ROW_NUMBER() OVER (PARTITION BY author_id ORDER BY score DESC,
created_at DESC)` and a `rn <= 3` filter. The stricter back-to-back and
per-sound caps are specified for a later iteration.

## 5. Safety filter

Before ranking or after it, content is filtered for safety and compliance:

- Only `status = PUBLISHED`, `visibility = PUBLIC`, and non-deleted videos are
  eligible.
- Videos from authors the viewer has **blocked or muted** are excluded (in v1,
  via `NOT EXISTS` subqueries against the `blocks` and `mutes` tables).
- **Age gating**: teen accounts have restricted-content filtering forced on;
  age-restricted and region-restricted content is excluded from teen/restricted
  feeds.
- **Region**: country-level restrictions are enforced via the
  `geo_restrictions` table (geo-IP at the edge).
- **Restricted/removed** content (moderation status) never enters the feed.

## 6. Cold-start onboarding

New users with little or no interaction history are handled by an onboarding
interest picker (select categories/hashtags) and by leaning on the trending and
fresh-upload exploration pools until enough signals accumulate. In v1, cold
start effectively means the global ranked list (no personalization), because
personalized candidate pools are not yet materialized; logged-out visitors see
the same trending-ranked feed.

## 7. v1 implementation notes

The v1 is a **transparent, deterministic weighted score computed in SQL against
Postgres** (`apps/api/src/feed/feed.service.ts`, `forYou()`):

- A single CTE (`scored`) joins `videos` -> `video_stats`, with `LEFT JOIN`
  aggregates for per-author follow counts and per-video report counts, and
  applies the weighted formula above.
- Filters are applied in the same query: `status = 'PUBLISHED'`,
  `visibility = 'PUBLIC'`, `deleted_at IS NULL`, and (for authenticated viewers)
  blocked/muted author exclusions.
- A `ranked` CTE applies the per-creator diversity cap via `ROW_NUMBER()`.
- Results are ordered by `score DESC, created_at DESC` and cursor-paginated
  using a base64url `score:id` cursor (`limit` defaults to 20, max 50).
- The **`following`** feed lists videos from followed accounts (newest first);
  the **`friends`** feed lists videos from mutual follows. Both use the same
  cursor-page envelope.

Implementation status summary:

- Implemented in v1: weighted SQL score (views/likes/comments/shares/follows/
  reports), per-creator diversity cap, block/mute exclusion, cursor pagination.
- Specified but not yet wired: Redis/Postgres candidate pools, watch-time and
  completion signals, "Not interested" and skip < 2s negatives, back-to-back
  and per-sound diversity rules, and the onboarding interest picker.
- The mock data layer in `apps/web/lib/mock/db.ts` returns a seeded-shuffle
  "For You" list (deterministic via `mulberry32`) so the frontend renders
  standalone without the real ranker.