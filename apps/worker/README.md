# @xhare/worker

Background worker for the Xhare platform (xhare.cc). Consumes BullMQ jobs
from Redis and performs transcoding, moderation, fingerprinting, notifications,
and maintenance cleanup.

## Stack

- Node.js + TypeScript (strict), compiled with `tsc` (CommonJS).
- BullMQ + ioredis for job queues.
- Prisma (`@prisma/client`) for persistence.
- ffmpeg / ffprobe via `child_process` for media processing.
- S3-compatible MinIO / Bunny storage providers.

> The worker imports `@prisma/client` directly so `tsc` emits a self-contained
> `dist/` that only requires compiled packages. `@xhare/db` re-exports the
> same client and `@xhare/config` holds the shared domain enums; both remain
> available as workspace peers.

## Getting started

```bash
# From the repository root, install workspace dependencies:
pnpm install

# Start the worker in watch mode:
pnpm --filter @xhare/worker run dev

# Build and run the compiled output:
pnpm --filter @xhare/worker run build
pnpm --filter @xhare/worker run start

# Type-check:
pnpm --filter @xhare/worker run typecheck
```

Copy `apps/worker/.env.example` to `.env` (or rely on the repository root
`.env`) and point `DATABASE_URL`, `REDIS_URL`, and the `MINIO_*` values at your
local services (`docker-compose up`).

## Queue inventory

Queue names mirror the producer constants in `apps/api/src/queue/queue.constants.ts`.

| Queue         | Job names                    | Processor                                    | Description |
| ------------- | ---------------------------- | -------------------------------------------- | ----------- |
| `transcoding` | `transcode-video`            | `transcode.processor.ts`                     | Validate with ffprobe, build a 240p–1080p HLS ladder, EBU R128 loudness normalize, generate a thumbnail, upload to MinIO, and set `hlsKey`/`thumbKey`/dimensions/duration. |
| `moderation`  | `moderate-content`           | `moderation.processor.ts`                    | Automated first-pass safety check (child-safety first). On hit: `RESTRICTED`/`REMOVED` + `Report` + `ModerationAction` + uploader notification; otherwise publish. |
| `fingerprint` | `fingerprint-video`          | `fingerprint.processor.ts`                   | Compute SHA-256 + chromaprint audio fingerprint, store `ContentFingerprint` rows, compare against the rights-holder registry, and create `CopyrightClaim`s. |
| `notification`| `send-notification`          | `notification.processor.ts`                  | Create an in-app `Notification`, send web push (stub) and email digest (stub). Retries with exponential backoff. |
| `cleanup`     | `cleanup-expired-drafts`, `purge-watch-events` | `cleanup.processor.ts` | Delete expired `DRAFT` videos and purge old `WatchEvent` rows. |

## Processors

- **Transcode** — sets `Video.status` to `PROCESSING`, probes the source,
  produces `media/videos/<id>/master.m3u8` with per-rendition playlists and
  segments, plus `media/videos/<id>/thumb.jpg`, and ends at `PENDING_REVIEW`
  (or `PUBLISHED` when `AUTO_APPROVE=true` / the job carries `autoApprove`).
  If ffmpeg/ffprobe are missing it logs a warning and marks the video with
  placeholder keys so development keeps working.
- **Moderation** — uses pluggable `NudityClassifier`, `ViolenceClassifier`,
  `CsamHashMatcher`, and `SpamClassifier` interfaces (all `Stub*` impls return
  safe). Child safety is evaluated first. Automated actions are attributed to
  a reserved `system` user (or the first SUPER_ADMIN/ADMIN) when available.
- **Fingerprint** — real SHA-256 of the HLS output; the chromaprint audio
  fingerprint is a stub. The rights-holder registry is a stub that never
  matches.
- **Notification** — persists the row, then fans out to web push and email via
  stub providers.
- **Cleanup** — retention windows controlled by `DRAFT_TTL_DAYS` and
  `WATCH_EVENT_TTL_DAYS`.

## Providers

| Provider                    | File                           | Notes |
| --------------------------- | ------------------------------ | ----- |
| Storage (S3/MinIO)          | `storage.provider.ts`          | `S3StorageProvider` with `forcePathStyle` for MinIO; `uploadDirectory`, `downloadFile`, `deletePrefix`, presigned GETs. |
| Safety classifiers          | `classifier.provider.ts`       | Interfaces + `Stub*` impls; NCMEC/IWF reporting hooks documented on the CSAM matcher. |
| Fingerprint / rights        | `fingerprint.provider.ts`      | SHA-256 + chromaprint stub; `RightsRegistry` with `Block`/`Monetize`/`Track` policy. |
| Notifications               | `notification.provider.ts`     | Web push + email interfaces with `Stub*` impls. |
| Payments                    | `payments.provider.ts`         | `MockPaymentsProvider` returning deterministic success. |