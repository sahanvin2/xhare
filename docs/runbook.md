# Xhare Runbook

> Local development, build/test/lint commands, troubleshooting, deployment, and
> observability for the Xhare monorepo.

## Table of contents

- [1. Prerequisites](#1-prerequisites)
- [2. Local development](#2-local-development)
- [3. Running individual apps](#3-running-individual-apps)
- [4. Build, lint, typecheck, test](#4-build-lint-typecheck-test)
- [5. Common troubleshooting](#5-common-troubleshooting)
- [6. Deployment notes](#6-deployment-notes)
- [7. Monitoring and observability](#7-monitoring-and-observability)

## 1. Prerequisites

- **Node.js** 20 or newer (enforced via `engines` in `package.json`).
- **pnpm** 9 or newer (`packageManager: pnpm@9.12.0`).
- **Docker** with Docker Compose for local Postgres, Redis, MinIO, and
  Meilisearch.
- **ffmpeg** on the PATH (or `FFMPEG_PATH` set) for the media transcode worker
  in `apps/worker`.

## 2. Local development

```bash
# 1. Copy the environment template and adjust values as needed
cp .env.example .env

# 2. Start infrastructure (Postgres, Redis, MinIO, Meilisearch)
docker compose up -d

# 3. Install dependencies
pnpm install

# 4. Prepare and seed the database
pnpm db:generate
pnpm db:migrate
pnpm db:seed

# 5. Run the full stack in watch mode
pnpm dev
```

`pnpm dev` runs `turbo run dev`, which starts `apps/web` (port 3000),
`apps/api` (port 3001), and the BullMQ worker (`apps/worker`) in watch mode.
Infrastructure ports: Postgres `5432`, Redis `6379`, MinIO `9000`
(console `9001`), Meilisearch `7700`.

The web app defaults to the in-app mock data layer, so the frontend runs without
Docker or the database:

```bash
pnpm dev --filter @xhare/web
```

Set `NEXT_PUBLIC_DATA_LAYER=api` (and `NEXT_PUBLIC_API_URL`) to point the web
app at the live API.

## 3. Running individual apps

```bash
# Frontend only (Next.js App Router)
pnpm dev --filter @xhare/web

# API only (NestJS + WebSockets)
pnpm dev --filter @xhare/api

# Worker only (BullMQ consumers)
pnpm dev --filter @xhare/worker

# Database tooling
pnpm db:generate      # prisma generate (client)
pnpm db:migrate       # prisma migrate dev
pnpm db:seed          # tsx prisma/seed.ts
pnpm db:studio        # prisma studio (data browser)
```

## 4. Build, lint, typecheck, test

```bash
pnpm build          # turbo run build (Next build, nest build, ^build first)
pnpm lint           # turbo run lint (eslint; api uses --max-warnings=0)
pnpm typecheck      # turbo run typecheck (tsc --noEmit)
pnpm test           # turbo run test (coverage/** output)
pnpm format         # prettier --write across the repo
pnpm format:check   # prettier --check
pnpm clean          # turbo run clean
```

Per-package scripts are available via `pnpm --filter` (e.g.
`pnpm --filter @xhare/api run build`, `pnpm --filter @xhare/web run lint`).
The root `test` task is wired through Turborepo; individual test runners are
added per package as they are introduced.

## 5. Common troubleshooting

### Prisma client not generated / "module not found"

Run `pnpm db:generate` (or `pnpm --filter @xhare/db run db:generate`) after any
schema change. The `@xhare/db` package exports a cached `prisma` singleton from
`globalThis` to survive hot reloads; regenerate the client if the schema and
client drift.

### Migrations not present

`packages/db/prisma/schema.prisma` and `packages/db/prisma/seed.ts` are
committed, but the `prisma/migrations/` directory is not yet present. Until an
initial migration lands, create the tables with `prisma db push` (or run
`prisma migrate dev --name init`); `pnpm db:seed` then runs `tsx prisma/seed.ts`
to populate demo data.

### Port conflicts

The stack occupies 3000 (web), 3001 (api), 5432 (Postgres), 6379 (Redis), 9000
and 9001 (MinIO), 7700 (Meilisearch). If any are already bound, stop the
conflicting process or override the ports in `docker-compose.yml` / `.env`.

### Redis connection errors

The API does not crash on Redis errors; it logs them and the rate limiter fails
open. Check `/api/v1/health/ready` to see whether Redis and the database report
`up`. Start Redis with `docker compose up -d redis` if it is down.

### ffmpeg missing / transcode fallback

Transcoding is performed by the worker in `apps/worker` using `FFMPEG_PATH`
(default `/usr/bin/ffmpeg`). If ffmpeg is absent, transcode jobs cannot run; set
`FFMPEG_PATH` to a valid binary or install ffmpeg. Upload and publish flows
remain testable via the mock storage/provider path without running the worker.

### Database credentials mismatch

`.env` uses `DATABASE_URL=postgresql://xhare:changeme@localhost:5432/xhare`
or align with `apps/api/.env.example` / `docker-compose.yml` (`POSTGRES_USER=xhare`).

## 6. Deployment notes

- **Infrastructure** is provisioned with `docker-compose.yml` (Postgres, Redis,
  MinIO, Meilisearch) with named volumes and health checks.
- **App containers**: per-app `Dockerfile`s and CI are not yet present in the
  repository. Production images are planned to build `apps/web` (`next build` /
  `next start`), `apps/api` (`nest build` / `node dist/...`), and `apps/worker`
  (`tsc -p tsconfig.json` / `node dist/index.js`).
- **Environment**: copy `.env.example`, set production values, and inject via
  the platform secret store. Never commit `.env` or real secrets. `turbo.json`
  lists the env vars passed through to tasks.
- **`NODE_ENV=production`** flips cookies to `Secure` and adjusts Prisma
  logging.

## 7. Monitoring and observability

- **Health routes** (implemented): `GET /api/v1/health` (liveness) and
  `GET /api/v1/health/ready` (readiness, checks Postgres and Redis and returns
  `ok`/`degraded`).
- **Structured logs**: pino is the specified logger; the current API uses
  NestJS's default logger with `console` output. Prisma logs errors/warnings in
  development.
- **Metrics**: a Prometheus metrics endpoint is specified (and BullMQ supports
  Prometheus export) but not yet exposed by the API.
- **Error tracking**: a Sentry hook is specified; `SENTRY_DSN` is provisioned in
  `.env.example` and `turbo.json` but not yet wired into the request pipeline.
- **Queue visibility**: BullMQ queues (`transcoding`, `moderation`,
  `notification`, `fingerprint`) are created by the API; a Bull Board-style
  dashboard is not yet included.