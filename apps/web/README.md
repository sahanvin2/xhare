# @xhare/web

The Xhare web client — a TikTok-like **and** YouTube-like social video platform
(`xhare.cc`). Built with Next.js 14 (App Router), React 18, TypeScript,
Tailwind CSS, Framer Motion, TanStack Query, and Zustand.

## Setup

From the repo root:

```bash
pnpm install
pnpm --filter @xhare/web dev
```

The app depends on two workspace packages that ship as TypeScript source and
are compiled on demand via `transpilePackages`:

- `@xhare/ui` — design system, components, and icons.
- `@xhare/config` — shared domain types, enums, schemas, and utilities.

## Scripts

| Command | Description |
|---|---|
| `pnpm --filter @xhare/web dev` | Start the dev server |
| `pnpm --filter @xhare/web build` | Production build |
| `pnpm --filter @xhare/web start` | Serve the production build |
| `pnpm --filter @xhare/web lint` | Run ESLint |
| `pnpm --filter @xhare/web typecheck` | Run `tsc --noEmit` |

## Data layer

The frontend renders standalone against a deterministic in-memory mock dataset
(`lib/mock/`). The real NestJS API in `apps/api` can replace it later by setting
the env flag:

```
NEXT_PUBLIC_DATA_LAYER=mock   # default — deterministic seeded data
NEXT_PUBLIC_DATA_LAYER=api    # switch db.ts to call the API (same shapes)
```

All data access goes through `lib/mock/db.ts`, which returns the shared
`CursorPage` envelope (`{ items, nextCursor, hasMore }`) and view models from
`lib/mock/types.ts`. To swap in the API, replace the bodies in `db.ts` with
`fetch` calls without touching the components.

## Routes

| Route | Description |
|---|---|
| `/` | For You vertical feed (scroll-snap, keyboard shortcuts) |
| `/following` | Following feed |
| `/friends` | Friends feed |
| `/explore` | Categories, trending hashtags/sounds/videos |
| `/search` | Tabbed search (Top / Videos / Users / Sounds / Hashtags / LIVE) |
| `/watch/[id]` | Long-form YouTube-style watch page |
| `/video/[id]` | Single short video page (JSON-LD + OG) |
| `/@[username]` | Profile (rewritten from `/@username` → `/profile/[username]`) |
| `/tag/[name]` | Hashtag page |
| `/sound/[id]` | Sound page |

Routes intentionally left to a later agent: `/upload`, `/messages`, `/inbox`,
`/live`, `/live/[id]`, `/studio`, `/settings`, `/wallet`, `/login`, `/signup`,
`/forgot-password`, `/verify-email`, `/2fa`, `/admin`, `/legal`, `/help`,
`/contact`, `/about`, `/careers`, `/playlists`, `/history`, `/saved`, `/liked`,
`/404`, `/500`, `/maintenance`, `/embed`.

## Design

Dark by default (`data-theme="dark"`), light opt-in via the account menu or
`data-theme="light"`. Colors come from CSS variables in `@xhare/ui/styles.css`;
the Tailwind config maps them to semantic utilities (`bg-surface`, `text-fg`,
`border-line`, `text-primary`, `text-accent`, …).

- Primary `#FE2C55` (pink-red), accent `#25F4EE` (cyan).
- Font: Inter (self-hosted via `next/font`) with the Proxima Nova/system stack
  as fallback.
- Icons by Flaticon (https://www.flaticon.com/uicons) — attribution is included
  in the sidebar footer.