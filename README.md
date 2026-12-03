<div align="center">
  <img src="apps/web/public/icon.png" alt="XHARE Logo" width="88" height="88" />
  <h1>XHARE</h1>
  <p><strong>Creator-first social video, live streaming, communities, music &amp; arcade mini-games platform.</strong></p>

  <p>
    <a href="https://xhare.cc"><img src="https://img.shields.io/badge/Web-xhare.cc-ff2e55?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Live Web" /></a>
    <a href="https://play.google.com/apps/testing/cc.xhare.xhare_mobile"><img src="https://img.shields.io/badge/Google_Play-Early_Access-111111?style=for-the-badge&logo=googleplay&logoColor=white" alt="Google Play Early Access" /></a>
    <a href="CONTRIBUTING.md"><img src="https://img.shields.io/badge/PRs-Welcome-16a34a?style=for-the-badge" alt="PRs Welcome" /></a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Next.js_14-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js" />
    <img src="https://img.shields.io/badge/NestJS-E0234E?style=flat-square&logo=nestjs&logoColor=white" alt="NestJS" />
    <img src="https://img.shields.io/badge/Flutter-02569B?style=flat-square&logo=flutter&logoColor=white" alt="Flutter" />
    <img src="https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL" />
    <img src="https://img.shields.io/badge/Redis-DC382D?style=flat-square&logo=redis&logoColor=white" alt="Redis" />
    <img src="https://img.shields.io/badge/Prisma-2D3748?style=flat-square&logo=prisma&logoColor=white" alt="Prisma" />
  </p>

  <br />
  <img src="docs/assets/feature-banner.png" alt="XHARE Feature Banner" width="100%" />
</div>

<br />

## Mobile App Preview

<div align="center">
  <table>
    <tr>
      <td align="center"><strong>Discover Hub</strong></td>
      <td align="center"><strong>XHARE Live</strong></td>
      <td align="center"><strong>Music Hub</strong></td>
      <td align="center"><strong>9 Arcade Mini-Games</strong></td>
    </tr>
    <tr>
      <td align="center"><img src="docs/assets/screen-discover.png" alt="Discover Hub" width="210" /></td>
      <td align="center"><img src="docs/assets/screen-live.png" alt="XHARE Live" width="210" /></td>
      <td align="center"><img src="docs/assets/screen-music.png" alt="XHARE Music" width="210" /></td>
      <td align="center"><img src="docs/assets/screen-games.png" alt="XHARE Mini-Games" width="210" /></td>
    </tr>
  </table>
</div>

---

## Key Features

- **Videos & Reels** — Vertical reels and long-form adaptive HLS videos in true original aspect ratio, adjustable playback speed (`0.5x`–`2x`), quality selector, Clean Mode, rotated Theater mode, and multi-language community subtitles (`.srt` / `.vtt`).
- **Real-Time Go LIVE** — Camera/screen live broadcasts with Socket.IO live chat, floating cheers, audience polls, scheduled streams, and replay recording.
- **Communities, Posts & Articles** — Topic-based communities, rich long-form articles, threads, collaborations, and multi-language UI (**English**, **Sinhala**, **Tamil**).
- **XHARE Music Hub** — Stream community tracks, upload original audio, and curate playlists.
- **9 Built-In Arcade Mini-Games** — Solo and real-time 1v1 live room matches (Tic-Tac-Toe Blitz, Mini Car Racing, Ping Pong Duel, Neon Snake Arena, Memory Match, Ludo Royale, Checkers Pro, Connect Four, and 2048 Arena).
- **Creator Studio & Safety** — Video analytics, audience reach, Report & Block controls, Private Accounts, 2FA, and self-serve account deletion.

---

## Architecture & Repository Structure

```text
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
├── docs/           # Architecture, security, API & assets
├── docker-compose.yml
├── turbo.json
├── pnpm-workspace.yaml
└── package.json
```

---

## Prerequisites

- **Node.js** 20+ and **pnpm** 9+
- **Docker Compose** (or local PostgreSQL + Redis)
- **Flutter** 3.50+ / Dart 3.14+ (optional, for `apps/mobile`)

---

## Quick Start

```bash
# 1. Copy example environment templates and insert local values
cp .env.example .env
cp apps/api/.env.example apps/api/.env

# 2. Start PostgreSQL & Redis
docker compose up -d

# 3. Install workspace packages
pnpm install

# 4. Generate Prisma client, migrate, and optionally seed local demo accounts
pnpm db:generate
pnpm db:migrate
SEED_ADMIN_PASSWORD="demo-local-password-only" pnpm db:seed

# 5. Start API (:3001), Web (:3000), and Worker
pnpm dev
```

For frontend-only development without Docker/PostgreSQL (`NEXT_PUBLIC_DATA_LAYER=mock`):

```bash
pnpm --filter @xhare/web dev
```

For the Flutter mobile & web app (`apps/mobile`, see [apps/mobile/README.md](apps/mobile/README.md)):

```bash
cd apps/mobile
flutter pub get
flutter run -d chrome
```

---

## Seeded Local Demo Users

The seed script populates example role accounts in **local development only** (`@xhare/db`). Set `SEED_ADMIN_PASSWORD` when running `pnpm db:seed` (defaults to `demo-local-password-only`; **never use seeded credentials in production**).

| Role | Example Handle |
| --- | --- |
| Super Admin | `sahan` |
| Verified Creator | `vindula` |
| Creator | `vinura`, `janith` |
| Standard User | `kasun` |

---

## Contributing

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a Pull Request against `main`.

---

## Documentation

- [Contributing Guide](CONTRIBUTING.md)
- [System Architecture](docs/architecture.md)
- [Security](docs/security.md)
- [Recommendation ("For You")](docs/recommendation.md)
- [API Reference](docs/api.md)
- [Mobile Auth & Notifications](docs/mobile-auth-and-notifications.md)
- [Runbook](docs/runbook.md)
- [Decisions Log](docs/decisions.md) & [DECISIONS.md](DECISIONS.md)
- [Licenses](LICENSES.md)

## Notes

- Configure OAuth, Bunny Stream CDN, SMTP, and FCM credentials exclusively through environment variables (`.env` files and signing keys are gitignored).
- Icons by [Flaticon](https://www.flaticon.com/uicons) (attribution included in app credits and [LICENSES.md](LICENSES.md)).
