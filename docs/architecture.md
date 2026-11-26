# Xhare System Architecture

> Xhare (xhare.cc) is a multi-platform social video and community platform
> blending the short-form, discover-first feel of TikTok with the longer-form,
> channel-centric model of YouTube across Next.js Web and Flutter Mobile/Web.
> This document describes the system architecture, component layout, principal
> data flows, and key design decisions.

## Table of contents

- [1. Overview](#1-overview)
- [2. Monorepo layout](#2-monorepo-layout)
- [3. Applications and packages](#3-applications-and-packages)
- [4. Data flows](#4-data-flows)
- [5. Tech stack](#5-tech-stack)
- [6. Key design decisions](#6-key-design-decisions)
- [7. Deployment topology](#7-deployment-topology)
- [8. Mock vs API data layer](#8-mock-vs-api-data-layer)

## 1. Overview

Xhare is a monorepo containing web, API, worker, and mobile apps
(`apps/web`, `apps/api`, `apps/worker`, and `apps/mobile`) alongside three shared
TypeScript packages (`packages/ui`, `packages/db`, `packages/config`). The web
frontend is a Next.js App Router client; the mobile/cross-platform client is a
Flutter app (`apps/mobile`); and the backend is a NestJS REST + WebSocket API.
Background work (transcoding, moderation, notifications, fingerprinting, and
cleanup) is modeled as BullMQ queues whose producers live in the API and whose
consumers run in the `apps/worker` package.

Short-form vertical content and mixed editorial streams are served through
unified API feeds, while long-form horizontal content plays via adaptive HLS
on Watch and Theater surfaces. Live streaming, direct messaging, and notifications
are carried over Socket.IO gateways.

## 2. Monorepo layout

```
xhare/
├── apps/
│   ├── web/        # Next.js App Router frontend        (@xhare/web)
│   ├── api/        # NestJS backend + WebSockets        (@xhare/api)
│   ├── worker/     # BullMQ background workers          (@xhare/worker)
│   └── mobile/     # Flutter mobile & web client        (xhare_mobile)
├── packages/
│   ├── ui/         # Design system + icon map           (@xhare/ui)
│   ├── db/         # Prisma schema / generated client   (@xhare/db)
│   └── config/     # Shared types, zod schemas, enums   (@xhare/config)
├── docker-compose.yml   # Postgres, Redis, MinIO, Meilisearch
├── turbo.json           # Turborepo task graph + env passthrough
├── pnpm-workspace.yaml
└── package.json
```

The monorepo is orchestrated by **pnpm workspaces** (package management) and
**Turborepo** (task orchestration and caching). Task ordering is defined in
`turbo.json`: `build`, `lint`, `typecheck`, and `test` depend on `^build` so
workspace dependencies (`@xhare/ui`, `@xhare/config`, `@xhare/db`) are built
or type-checked before consumers.

## 3. Applications and packages

### `apps/web` — Next.js App Router frontend (`@xhare/web`)

- **Next.js 14** (App Router), **React 18**, strict TypeScript.
- **Tailwind CSS** + CSS-variable design tokens, **Framer Motion** for animation.
- Client data via **TanStack Query**; UI state via **Zustand**.
- Playback via **hls.js** (adaptive HLS) with the `VerticalPlayer` (short-form)
  and `WatchPlayer` (long-form) components from `@xhare/ui`.
- Ships an **in-app mock data layer** (`apps/web/lib/mock`) so the frontend
  runs without Docker or a backend; see [Section 8](#8-mock-vs-api-data-layer).

Routes implemented as of this writing: `/` (For You), `/following`, `/friends`,
`/explore`, `/search`, `/profile/[username]`, `/sound/[id]`, `/tag/[name]`,
`/video/[id]` (short-form page), and `/watch/[id]` (long-form page). A Next.js
rewrite maps `/@:username -> /profile/:username` because `@` is reserved for
parallel-route slots in the App Router. The full product route map lives in
`README.md`.

### `apps/api` — NestJS backend (`@xhare/api`)

- **NestJS 10** REST API under the `/api/v1` global prefix, plus three Socket.IO
  gateways: `/messages`, `/notifications`, and `/live`.
- **Prisma** (via `@xhare/db`) for Postgres access; **ioredis** for caching,
  rate limiting, and queue/session storage.
- **BullMQ** producers for four queues: `transcoding`, `moderation`,
  `notification`, `fingerprint`.
- Cross-cutting concerns are applied globally in `AppModule`:
  authentication (`JwtAuthGuard`), roles (`RolesGuard`), permissions
  (`PermissionsGuard`), rate limiting (`ThrottlerGuard`), an RFC 7807 exception
  filter, a response-envelope interceptor, and an audit-log interceptor.
- Auto-generated **Swagger/OpenAPI** at `/api/docs`.

### `apps/worker` — BullMQ background worker (`@xhare/worker`)

The `QueueService` in the API enqueues jobs to four BullMQ queues, and a fifth
worker-internal `cleanup` queue handles scheduled maintenance. The consumers for
all five queues live in `apps/worker` (`apps/worker/src/index.ts`), which
registers one BullMQ `Worker` per queue:

- **Transcoding**: ffprobe validation -> ffmpeg HLS ladder (240p-1080p
  adaptive) -> thumbnails, loudness normalization.
- **Moderation**: automated first-pass scans (nudity, violence, CSAM
  hash-match, spam) behind pluggable classifier interfaces.
- **Notification**: fan-out of in-app notifications and email digests.
- **Fingerprint**: audio (chromaprint) and perceptual video hashing for
  copyright matching.
- **Cleanup**: expiry of stale drafts and purge of watch events.

Queue and job names mirror `apps/api/src/queue/queue.constants.ts`, so API
producers and worker consumers share a single contract.

### `packages/ui` — design system (`@xhare/ui`)

Publishes TypeScript source (no build step) consumed via Next.js
`transpilePackages`. Contains the design tokens, base styles, a Flaticon UIcons
icon map, and the component library (`Button`, `Avatar`, `VerticalPlayer`,
`WatchPlayer`, `CommentThread`, `ShareSheet`, `ReportDialog`, and more).

### `packages/db` — database layer (`@xhare/db`)

Owns the Prisma schema (`packages/db/prisma/schema.prisma`), the generated
client, and a cached singleton `prisma` export that survives hot reloads. All
tables map to snake_case; IDs are `cuid()`; timestamps and soft-delete
(`deletedAt`) follow repo conventions.

### `packages/config` — shared configuration (`@xhare/config`)

The single source of truth shared by the API and clients: domain enums
(`RoleKey`, `VideoStatus`, `ReportStatus`, ...), transport-neutral entity
interfaces, the RFC 7807 error and cursor-page envelope types, zod validation
schemas (signup, login, publish, report, comment, message, DMCA notices,
privacy/notification settings), and formatting helpers (`formatCount`,
`formatDuration`, `relativeTime`).

## 4. Data flows

### 4.1 Upload -> transcode -> moderation -> publish

```
browser                 api (NestJS)                        queues (BullMQ)          worker (apps/worker)
   |  initUploadSession     |                                     |                        |
   |----------------------->| create Video(DRAFT)                |                        |
   |  presigned PUT URL     | issue presigned upload             |                        |
   |<-----------------------| (StorageProvider)                  |                        |
   |  PUT media bytes       |                                     |                        |
   |----------------------->| (direct to object storage)         |                        |
   |  publish()             |                                     |                        |
   |----------------------->| status=PUBLISHED (or SCHEDULED)    |                        |
   |                        | enqueue transcode/fingerprint/mod  |                        |
   |                        |---------------------------------->|                        |
   |                        |                                     |  transcode to HLS      |
   |                        |                                     |  fingerprint/classify  |
   |                        |                                     |  moderation decision   |
   |                        |  (approved -> publicly viewable)    |                        |
```

1. The client calls `POST /api/v1/videos/upload-session`, which creates a `Video`
   row in `DRAFT` state and returns a short-lived presigned PUT URL (issued
   through the `StorageProvider` abstraction; a `MockStorageProvider` is used
   locally when no object store is configured).
2. The client uploads raw bytes directly to object storage.
3. The client calls `POST /api/v1/videos/:id/publish` with the validated
   `publishVideoSchema` payload (caption, visibility, hashtags, mentions,
   toggles, schedule). The service updates status to `PUBLISHED` (or
   `SCHEDULED`), syncs hashtags and mentions, upserts `VideoStats`, promotes the
   user to the `CREATOR` role on first publish, and enqueues three jobs:
   `transcode-video`, `fingerprint-video`, and `moderate-content`.
4. Consumers in `apps/worker` process the jobs; on approval the video is publicly
   discoverable in feeds and search.

### 4.2 Watch / playback

- Public video reads (`GET /videos/:id`, feeds, search) are served by the API
  with the author's public projection and stats.
- The browser plays adaptive HLS via `hls.js`. Object storage keys are exposed
  as public (or CDN) URLs through `StorageProvider.publicUrl`.
- A view is recorded via `POST /videos/:id/view`; the service writes a `View`
  row (deduplicated later by user/session in Redis per spec) and increments
  `VideoStats.viewCount`.

### 4.3 Live streaming

Live streams are scheduled/started through `POST /live` (requires `LIVE_HOST`,
granted to `VERIFIED_CREATOR`) and discovered through `GET /live`. Real-time
chat runs over the `/live` Socket.IO gateway, which enforces slow mode, a
banned-word filter, and follower-only mode, and provides per-stream moderator
commands (`mute`, `kick`, `timeout`, `delete`) scoped to the owner and
`LIVE_MODERATOR` role.

### 4.4 Direct messages

Conversations and messages are managed through the REST `messages` controller,
with real-time delivery over the `/messages` gateway (`join:conversation`,
`send:message`, `typing`, `read`). Every socket connection is authenticated from
the access token and membership is asserted before join.

### 4.5 Notifications

Notifications are created in Postgres, enqueued via the `notification` queue,
and pushed in real time over the `/notifications` gateway (`notification:new`
per-user rooms). REST endpoints list notifications, mark read, and manage
per-type preferences.

## 5. Tech stack

| Layer | Choice |
| --- | --- |
| Monorepo | pnpm workspaces + Turborepo |
| Frontend | Next.js 14 (App Router), React 18, TypeScript (strict) |
| Styling | Tailwind CSS + CSS-variable tokens, Framer Motion |
| Client state/data | TanStack Query, Zustand |
| Backend | NestJS 10 (REST + Socket.IO gateways) |
| Database | PostgreSQL 16 via Prisma 5 |
| Cache / queues / rate limits | Redis 7 (ioredis, BullMQ 5) |
| Search (v1) | Postgres `ILIKE` + `pg_trgm` similarity; Meilisearch provisioned for later |
| Object storage | MinIO (S3-compatible) locally; S3/CDN in production |
| Media pipeline | ffmpeg -> HLS adaptive ladder (240p-1080p), thumbnails, fingerprints |
| Player | hls.js |
| Auth | Argon2id, JWT access (15m) + rotating refresh cookies, TOTP 2FA, WebAuthn passkeys |
| Validation | zod (shared schemas in `@xhare/config`) |
| API docs | Swagger/OpenAPI at `/api/docs` |
| Observability | pino / Prometheus / Sentry (specified); health routes (implemented) |

## 6. Key design decisions

### HLS ladder

Video is transcoded to an adaptive HLS ladder (240p through 1080p) stored as
`VideoAsset` renditions and referenced by the video's `hlsKey`. The
`hls.js`-based players select the appropriate rendition for the device and
bandwidth. The transcode worker that produces these renditions lives in
`apps/worker`; the data model (`VideoAsset`, `Video.hlsKey`) and player are
already in place.

### Redis

Redis is the shared, horizontally-scalable source of truth for rate limiting
(atomic token bucket via a Lua script), BullMQ queue storage, and presence for
real-time rooms. A single shared ioredis client is provided by `RedisModule` and
injected via the `REDIS_CLIENT` token. Rate limiting fails open if Redis is
unavailable, and Redis connection errors do not crash the API.

### Meilisearch note

Meilisearch is provisioned in `docker-compose.yml` (with a master key) as the
planned full-text search engine. The **v1 search implementation**, however,
uses Postgres `ILIKE` substring matching with a `pg_trgm` similarity fallback
(`apps/api/src/search/search.service.ts`). Meilisearch is reserved for the
indexing/typo-tolerance scale-out and is not yet wired into the search path.

### RBAC policy

Authorization is centralized in `apps/api/src/policy`: a permission vocabulary
(`P`), a role-to-permission matrix (`ROLE_PERMISSIONS`), and an `AbilityFactory`
that builds a CASL-style ability without a hard dependency on `@casl/ability`.
Endpoints declare requirements with `@Permissions(...)` or `@Roles(...)`, which
are enforced by global guards. Roles are re-read from the database on every
request so role changes and suspensions take effect immediately.

### Mock data layer

The web app reads `NEXT_PUBLIC_DATA_LAYER` (`mock` by default) and serves
deterministic in-app data from `apps/web/lib/mock/db.ts` when it is `mock`, so
frontend development is unblocked without infrastructure. Setting it to `api`
switches the client to the live NestJS backend. The `CursorPage` envelope and
view models in `apps/web/lib/mock/types.ts` are the shared contract between the
two layers. See [Section 8](#8-mock-vs-api-data-layer).

## 7. Deployment topology

Local development runs infrastructure in Docker and the apps on the host via
`pnpm dev`. A production topology is sketched below (the app `Dockerfile`s and
CI are not yet present in the repository).

```
                               Internet
                                  |
                                  v
                        +-------------------+
                        |   CDN / WAF       |   (TLS, caching, DDoS, bot protection)
                        +--------+----------+
                                 |
                  +--------------+---------------+
                  |                              |
                  v                              v
     +-----------------------+        +------------------------+
     |  Next.js web (:3000)  |        |   NestJS API (:3001)   |
     |  SSR/ISR, static      |        |   REST /api/v1 + WS    |
     |  assets, PWA          |        |   (auth, RBAC, rate)   |
     +-----------+-----------+        +------+----+----+------+
                 |                            |    |    |
                 | (browser talks to API      |    |    |
                 |  directly for data)        |    |    |
                 |                            v    v    v
                 |                +---------+ +----+ +-----+ +------------+
                 +--------------->| Postgres| |Redis| |MinIO| |Meilisearch |
                                  |  :5432  | |:6379| | :9000| | :7700     |
                                  +---------+ +-----+ +-----+ +------------+
                                                    |
                                                    | BullMQ queues
                                                    v
                                        +---------------------+
                                        | Worker (apps/worker)|
                                        | transcode/mod/notify |
                                        | fingerprint         |
                                        +---------------------+
```

- **Web** serves the UI, server-renders public pages for SEO, and proxies API
  calls; it does not persist state.
- **API** is the only writer to Postgres and the only enqueuer to BullMQ.
- **Worker** instances scale independently and consume the four queues; they
  write derived media back to object storage.
- **Redis** is shared by API and worker for queues, cache, rate limits, and
  presence.
- Secrets are injected via the environment (or a secret manager in production);
  no secrets are committed.

## 8. Mock vs API data layer

The web app abstracts all data access behind a single switch so the same UI code
runs against two backends:

- **`mock`** (default): `apps/web/lib/mock/db.ts` exposes synchronous,
  deterministic functions over in-memory seed arrays (`users`, `videos`,
  `comments`, `sounds`, `hashtags`, `notifications`, `messages`, ...). Feed
  ordering is a seeded shuffle; pagination returns the shared `CursorPage`
  envelope. No network, no Docker, no database.
- **`api`**: the same functions are replaced with `fetch` calls to the NestJS
  API, returning the same `CursorPage` envelope and view models defined in
  `apps/web/lib/mock/types.ts`.

The switch is `NEXT_PUBLIC_DATA_LAYER=mock|api` (default `mock`). The
`CursorPage<T>` shape (`{ items, nextCursor, hasMore }`) in `@xhare/config` is
the contract both layers implement, so switching layers never requires UI
changes.