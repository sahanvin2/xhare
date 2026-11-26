# Decisions Log

A running record of significant architectural and process decisions for the
Xhare monorepo. Entries are dated and recorded newest-first. Each entry states
the decision, its rationale, and any notable consequences.

## Table of contents

- [D-001 - Monorepo tooling: pnpm workspaces + Turborepo](#d-001)
- [D-002 - Web app ships with an in-app mock data layer](#d-002)
- [D-003 - Site logo and favicon assets](#d-003)
- [D-004 - Git is not initialized in this environment](#d-004)
- [D-005 - Runtime baseline: Node >= 20 / pnpm >= 9](#d-005)
- [D-006 - Late-stage integration decisions](#d-006)

---

## D-005 - Runtime baseline: Node >= 20 / pnpm >= 9

**Date:** 2026-10-31
**Status:** Accepted

**Decision:** Every package in the monorepo targets Node.js 20 or newer and pnpm
9 or newer, enforced via the root `package.json` `engines` and `packageManager`
fields.

**Rationale:** Node 20 is the current LTS line and provides a stable, modern
runtime (native `fetch`, structured clone, and current V8) for the API, worker,
and Next.js tooling. pnpm 9 is the chosen package manager and its lockfile
format and workspace protocol are required for correct dependency resolution.

---

## D-004 - Git is not initialized in this environment

**Date:** 2026-10-31
**Status:** Accepted

**Decision:** The working directory is not a git repository, and no commits are
made in this environment. Scaffolding is delivered as files only.

**Rationale:** The environment explicitly forbids `git init` and commits.
Repository initialization, commit history, and branch management are deferred
to the repository owner.

---

## D-003 - Site logo and favicon assets

**Date:** 2026-10-31
**Status:** Accepted

**Decision:** The Xhare logo is stored under `apps/web/public/icon.png` / `apps/web/public/images/` and used as the primary brand asset across web and mobile.

**Rationale:** The provided WebP is the intended brand asset and offers a good
quality/size tradeoff for web delivery. An original SVG mark provides crisp
favicon rendering at small sizes and avoids licensing ambiguity for a derived
brand glyph.

---

## D-002 - Web app ships with an in-app mock data layer

**Date:** 2026-10-31
**Status:** Accepted

**Decision:** The Next.js web app ships with an in-app mock data layer so that
`pnpm dev --filter @xhare/web` runs standalone without Postgres or Docker. The
NestJS API is the production backend, and the web data layer can be switched to
it via an environment flag (`NEXT_PUBLIC_DATA_LAYER`).

**Rationale:** This keeps frontend development fast and unblocked, independent
of infrastructure availability, while preserving a single production path. The
data layer is isolated behind a common interface so switching between mock and
live API does not require UI changes.

---

## D-001 - Monorepo tooling: pnpm workspaces + Turborepo

**Date:** 2026-10-31
**Status:** Accepted

**Decision:** Use pnpm workspaces for package management and Turborepo for task
orchestration and caching.

**Rationale:** pnpm workspaces provide efficient, content-addressed installs and
first-class support for the workspace protocol across `apps/*` and `packages/*`.
Turborepo provides incremental, parallel task execution with content-aware
caching and correct cross-package dependency ordering (for example,
`build` depends on `^build`), which keeps the build fast and correct as the
monorepo grows.
---

## Phase 1-7 decisions

**Date:** 2026-10-31
**Status:** Accepted

Consolidated decisions recorded across build phases 1-7 (monorepo scaffold,
data model, upload pipeline, feeds, search/social, studio, and trust & safety).

### (a) Logo asset and favicon

The Xhare icon & brand assets live in `apps/web/public/icon.png` and
`apps/web/public/images/` (also referenced for OpenGraph, Twitter, Apple icons,
and bundled in `apps/mobile/assets/images/`). See D-003.

### (b) `@username` route via a Next.js rewrite

Profile URLs use the TikTok-style `/@username` form. Because `@` is reserved for
parallel-route slots in the Next.js App Router, the route is implemented as a
rewrite `"/@:username" -> "/profile/:username"` in `apps/web/next.config.mjs`;
the literal `/profile/[username]` segment is the canonical file path.

### (c) Mock data layer; NestJS is the production API

The web app ships an in-app mock data layer (`apps/web/lib/mock`) and reads
`NEXT_PUBLIC_DATA_LAYER=mock|api` (default `mock`) so it runs standalone without
Docker or a database. NestJS (`apps/api`) is the production backend, and the
client switches to it by setting the flag to `api`. See D-002.

### (d) Placeholder media sources

Placeholder seed media uses Google's public sample video bucket
(`commondatastorage.googleapis.com`) for video, and picsum.photos / pravatar.cc
for images and avatars. These origins are allow-listed in the CSP, the image
`remotePatterns`, and the media/connect sources, and are attributed on
`/about/credits` (see `LICENSES.md`).

### (e) Flaticon UIcons attribution

Icons use Flaticon UIcons (free license) via `@flaticon/flaticon-uicons`, mapped
through the central icon map in `@xhare/ui` (`src/icons.tsx`) and `XhareIcons` in `apps/mobile`. Required
attribution ("Icons by Flaticon") is reproduced in `LICENSES.md` and in the app
footer/credits area.

### (f) Git is not initialized

The working directory is not a git repository and no per-phase commits are made;
scaffolding is delivered as files only. Repository initialization and commit
history are deferred to the owner. See D-004.

### (g) Third-party providers mocked behind interfaces

Third-party providers (payments/payouts, SMS, OAuth, CSAM hash lists, content
classifiers, web push) are mocked behind clean interfaces so flows remain
testable without credentials. Real integrations are stubbed until credentials
and accounts are configured. Examples: `PayoutProvider` (mock),
`SmsProvider` / `EmailProvider` (mock), `OAuthProvider` (mock),
`PasskeyProvider` (mock), and the moderation/fingerprint classifier interfaces
consumed by the worker queues.

### (h) Legal documents are first drafts

Legal pages (Terms of Service, Privacy Policy, Community Guidelines, Copyright
Policy, and related policies) are complete first drafts marked for review by
legal counsel before any real-world use.

## D-006 - Late-stage integration decisions

**Date:** 2026-11-01
**Status:** Accepted

**Decision:** Late-stage integration choices finalized as the worker package
and the remaining web routes landed:

- **(a) `PROCESSING` added to the `VideoStatus` enum** in
  `packages/db/prisma/schema.prisma`, so videos can be explicitly marked as
  processing between upload and publish. The Prisma client was regenerated for
  the API and worker.
- **(b) `/500` served via `app/error.tsx` plus a rewrite**
  (`/500 -> /server-error`) in `apps/web/next.config.mjs`, because Next.js
  reserves a literal `500` page for its built-in status output.
- **(c) `/embed/[id]` returns bare HTML**: the root `AppShell` exempts
  `/embed` routes so the iframe surface renders only the player, without the
  surrounding app chrome.
- **(d) `/@username` served via a rewrite** to `/profile/[username]` (already
  recorded in the Phase 1-7 section; kept here for completeness).
- **(e) The web app ships a mock data layer** (`NEXT_PUBLIC_DATA_LAYER=mock`),
  also already recorded; kept for completeness.

**Rationale:** These choices reconcile Next.js App Router constraints (reserved
route names and the `@` slot) with the product URL design, and make the upload
pipeline intermediate state explicit in the data model. The two already-recorded
items are restated so this entry is a complete record of the integration phase.
