# Video quality and downloads

Playback starts in **Auto**, with a 480p automatic target. HLS bandwidth adaptation can choose
240p/360p on a poor connection and recover to 480p. Data Saver and Network
Information hints lower the initial rendition. Viewers can select a higher
available playback resolution for free. Buffering still depends on bandwidth,
the media source, and device support; it cannot be eliminated on every network.

The shared player discovers real renditions from the HLS manifest, uses the
short side for portrait resolutions, and changes HLS levels without reloading
the player. Native HLS browsers use discovered variants, step down after
sustained waiting, and periodically recover when enough video is buffered.
Iframe embeds use the same automatic quality policy.

## Download pricing

| Download | Cost |
| --- | --- |
| 240p, 360p, 480p | Free |
| 720p, duration up to and including 60 minutes | 1 coin |
| 720p, over 60 through 120 minutes | 2 coins |
| 720p, over 120 through 180 minutes | 3 coins |

The general rule is `ceil(durationMs / 3_600_000)` for 720p. Unknown or invalid
durations block HD purchases until metadata is available. Higher download
resolutions and original-file downloads are not offered by this feature.

A 720p purchase unlocks that video for that account. Retrying or downloading it
again does not charge twice. The API reads the actual wallet; browser storage,
the displayed price, and client-submitted durations do not authorize a debit.
Insufficient balances block HD while leaving SD available. No demo coins are
created by this feature, and it does not enable a new payment integration.
The old unverified `/wallet/purchase` test endpoint now requires `system:config`
instead of ordinary wallet access so it cannot bypass the coin requirement.

The debit and its ledger receipt commit in one database transaction. A wallet
row lock serializes competing requests; a deterministic unique ledger ID is an
additional guard against duplicate unlocks. No schema migration is needed.
Existing gift, purchase, and payout entries keep their existing format and historical amounts.

## API

- `GET /api/v1/videos/:id/download-options`: real resolutions, prices, current
  balance, and existing unlock status. Authentication is optional.
- `POST /api/v1/videos/:id/downloads`, JSON `{ "quality": "480p" }` or
  `{ "quality": "720p" }`: validate access and exact rendition availability,
  optionally debit the wallet, and return a signed ticket. HD requires login.
- `GET /api/v1/videos/:id/download?ticket=...`: stream the authorized MP4. Tickets
  expire after ten minutes. A new ticket for an existing unlock is free.
- `GET /api/download?videoId=...&ticket=...`: same-origin web streaming proxy.
  The previous arbitrary `url`/`quality` proxy is disabled.

Tickets are scoped to a video, resolution, expiry, and optional account. Creator
download restrictions, video state, privacy, following requirements, blocks,
and account suspension are checked again when a ticket is used. Only the
configured CDN and configured S3 public storage prefix are accepted as sources.

These controls govern the app's download feature. Publicly playable HD streams
remain accessible to a determined viewer; this feature is not DRM.

## Media and runtime configuration

The worker creates aligned HLS segments and real 480p/720p MP4 renditions for new
transcodes when those resolutions are supported by the source. It records these
assets so the app does not invent quality options. Existing Bunny HLS videos
do not need to be re-uploaded: the API first checks for the exact MP4 fallback,
then can remux the exact HLS rendition into a fragmented MP4 using FFmpeg.
It never labels concatenated MPEG-TS segments as MP4 or silently downloads the
original when an SD rendition is missing.

- Set `FFMPEG_PATH` to the FFmpeg executable on the API and worker hosts.
- Set `FFPROBE_PATH` on the worker host.
- Set `DOWNLOAD_TICKET_SECRET` to a strong separate secret if desired; otherwise
  the API uses its existing `JWT_ACCESS_SECRET`. No hardcoded ticket secret exists.
- If worker assets use S3, configure the same `S3_PUBLIC_URL` in the API.
- Use the API data layer to test wallet-backed downloads. Mock videos do not
  create real server assets or wallet credit.

The API verifies delivery availability before charging. If delivery fails after
an unlock commits, the unlock remains valid and retries are free. Requests to
missing/disabled renditions fail instead of substituting a different resolution.
MP4 downloads support upstream byte ranges; on-the-fly remuxing does not.

## Checks

```powershell
pnpm --filter @xhare/api exec ts-node --transpile-only src/videos/video-downloads.spec.ts
pnpm --filter @xhare/api exec ts-node --project tsconfig.json --transpile-only ../../packages/ui/src/utils/adaptive-playback.spec.ts

# Optional integration test: temporary records in local PostgreSQL only, cleaned up afterward.
$env:XHARE_MEDIA_LOCAL_DB_TEST = '1'
pnpm --filter @xhare/api exec ts-node --transpile-only src/videos/video-downloads.integration.spec.ts

# Optional real HLS-to-MP4 test (FFprobe must be beside FFmpeg).
$env:XHARE_MEDIA_FFMPEG_TEST_PATH = $env:FFMPEG_PATH
pnpm --filter @xhare/api exec ts-node --transpile-only src/videos/download-media.integration.spec.ts

pnpm --filter @xhare/api typecheck
pnpm --filter @xhare/web typecheck
pnpm --filter @xhare/ui typecheck
pnpm --filter @xhare/worker typecheck
```
