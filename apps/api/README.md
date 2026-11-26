# @xhare/api

NestJS REST + WebSocket (Socket.IO) backend for xhare.cc. Part of the
Xhare monorepo (pnpm workspaces + Turborepo).

## Stack

- **NestJS 10** (REST + Socket.IO gateways), TypeScript strict
- **PostgreSQL** via Prisma (`@xhare/db` shared singleton)
- **Redis** (cache, rate limiting, BullMQ)
- **JWT** auth (Argon2id, 15m access + 30d rotating refresh httpOnly cookies / bearer mobile tokens)
- **RBAC** central policy module (CASL-style abilities)
- **OpenAPI/Swagger** at `/api/docs`
- **RFC 7807** problem-details errors, zod validation

## Running

```bash
# from the monorepo root
pnpm install
cp apps/api/.env.example apps/api/.env   # adjust secrets/DATABASE_URL/REDIS_URL
pnpm --filter @xhare/db run db:generate
pnpm --filter @xhare/api run dev         # http://localhost:3001/api/v1
```

Swagger UI: `http://localhost:3001/api/docs`

## Endpoints (summary)

| Area | Routes |
|---|---|
| Auth | `POST /auth/signup`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/verify-email`, `/auth/2fa/*`, `/auth/passkeys/*`, `/auth/oauth/:provider/callback` |
| Users | `GET /users/me`, `PATCH /users/me`, `GET /users/username-availability`, block/mute, sessions, `GET /users/:id` |
| Follows | `POST/DELETE /follows/:targetId`, followers/following |
| Videos | upload-session, CRUD, publish, view increment, duet/stitch (`sourceVideoId`) |
| Feed | `GET /feed/foryou`, `/feed/following`, `/feed/friends` |
| Comments | list/create/pin/like/delete/replies |
| Likes | `POST /likes/:videoId`, `GET /likes` |
| Saves | save/unsave, collections CRUD |
| Shares | `POST /shares` |
| Search | `GET /search?q=&type=` |
| Hashtags | `GET /hashtags/:tag`, trending, videos |
| Sounds | `GET /sounds/:id`, videos |
| Playlists | CRUD + items |
| Messages | REST conversations/messages + WS `/messages` |
| Notifications | list/read/preferences + WS `/notifications` |
| Live | list/start/end/chat + WS `/live` |
| Wallet | balance/ledger/gifts/payouts |
| Studio | dashboard, per-video analytics, content bulk, comments, copyright |
| Reports | `POST /reports`, `GET /reports/mine` |
| Appeals | `POST /appeals`, `GET /appeals/mine` |
| Copyright | DMCA claims + counter-notices |
| Admin | moderation queue, users (masked PII), roles, sessions, strikes, announcements, flags, geo, blocklists, transparency, health |
| Settings | privacy |
| Data requests | export/delete (async) |
| Legal | consent accept/withdraw |
| Health | `GET /health`, `GET /health/ready` |

WebSocket gateways authenticate sockets via the access token (handshake `auth.token`
or `access_token` cookie) and scope events to the caller's own memberships.