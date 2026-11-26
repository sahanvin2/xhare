# Xhare (`xhare.cc`)

Xhare is a multi-platform social video and community platform combining short-form vertical feeds, long-form adaptive HLS video playback, editorial posts/articles, communities with live chat, direct messaging, creator monetization, and native mobile support via Flutter alongside Next.js Web and NestJS.

## Architecture & Repository Structure

```
xhare/
├── apps/
│   ├── web/        # Next.js 14 App Router frontend       (@xhare/web)
│   ├── api/        # NestJS REST + Socket.IO API          (@xhare/api)
│   ├── worker/     # BullMQ background job consumer         (@xhare/worker)
│   └── mobile/     # Flutter mobile & web app               (xhare_mobile)
├── packages/
│   ├── ui/         # Design system + Flaticon UIcons        (@xhare/ui)
│   ├── db/         # Prisma schema / migrations / seed      (@xhare/db)
│   └── config/     # Shared types, zod schemas & constants  (@xhare/config)
├── docker-compose.yml
├── turbo.json
├── pnpm-workspace.yaml
└── package.json
```

## Prerequisites

- **Node.js** 20+ and **pnpm** 9+
- **Docker Compose** (or local PostgreSQL + Redis)
- **Flutter** 3.50+ / Dart 3.14+ (optional, for `apps/mobile`)

## Quick Start

```bash
# 1. Copy example environment templates and insert dummy/local values
cp .env.example .env
cp apps/api/.env.example apps/api/.env

# 2. Start PostgreSQL & Redis (or Docker infrastructure)
docker compose up -d

# 3. Install workspace packages
pnpm install

# 4. Generate Prisma client, migrate, and optionally seed dummy accounts
pnpm db:generate
pnpm db:migrate
# Pass SEED_ADMIN_PASSWORD to set a custom local dummy password for seeded accounts:
SEED_ADMIN_PASSWORD="demo-local-password-only" pnpm db:seed

# 5. Start API (:3001), Web (:3000), and Worker
pnpm dev
```

For frontend-only development without Docker/PostgreSQL (`NEXT_PUBLIC_DATA_LAYER=mock`):

```bash
pnpm --filter @xhare/web dev
```

For the Flutter app (`apps/mobile`, see [apps/mobile/README.md](apps/mobile/README.md)):

```bash
cd apps/mobile
flutter pub get
flutter run -d chrome
```

## Seeded Local Demo Users

The seed script populates example role accounts in local development only (`@xhare/db`). Set `SEED_ADMIN_PASSWORD` when running `pnpm db:seed` (defaults to the local-only dummy placeholder `demo-local-password-only`; **never use seeded credentials in production**).

| Role | Example Handle |
| --- | --- |
| Super Admin | `sahan` |
| Verified Creator | `vindula` |
| Creator | `vinura`, `janith` |
| Standard User | `kasun` |

## Documentation

- [System architecture](docs/architecture.md)
- [Security](docs/security.md)
- [Recommendation ("For You")](docs/recommendation.md)
- [API reference](docs/api.md)
- [Runbook](docs/runbook.md)
- [Decisions log](docs/decisions.md) & [DECISIONS.md](DECISIONS.md)
- [Licenses](LICENSES.md)

## Notes

- Configure OAuth, Bunny Stream CDN, SMTP, PayHere, and FCM credentials exclusively through environment variables (`.env` is gitignored).
- Icons by [Flaticon](https://www.flaticon.com/uicons) (attribution included in app credits and [LICENSES.md](LICENSES.md)).
