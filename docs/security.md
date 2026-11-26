# Xhare Security Architecture

> Security model for Xhare (xhare.cc): authentication, authorization,
> transport and application-layer defenses, upload safety, secrets handling,
> moderation, and audit logging. This document also maps the key controls to the
> OWASP ASVS L2 categories with their current implementation status.

## Table of contents

- [1. Authentication](#1-authentication)
- [2. Authorization (RBAC / permissions)](#2-authorization-rbac--permissions)
- [3. Security headers](#3-security-headers)
- [4. Input validation](#4-input-validation)
- [5. Rate limiting](#5-rate-limiting)
- [6. Upload safety](#6-upload-safety)
- [7. Secrets management](#7-secrets-management)
- [8. Strike + appeal moderation model](#8-strike--appeal-moderation-model)
- [9. Audit logging](#9-audit-logging)
- [10. OWASP ASVS L2 checklist](#10-owasp-asvs-l2-checklist)

## 1. Authentication

Authentication lives in `apps/api/src/auth` and is implemented with:

- **Argon2id** password hashing. Passwords are hashed with
  `argon2.hash(password, { type: argon2.argon2id })`; verification uses
  `argon2.verify`. Plaintext passwords are never stored.
- **Password policy**: minimum 10 characters (`PASSWORD_MIN_LENGTH` in
  `@xhare/config`); signup enforces username rules (3-24 chars, `a-z0-9._`),
  a reserved-name list, and age gating (13+; 13-17 become `TEEN` with
  private-by-default accounts).
- **JWT access tokens (15 minutes)**, signed with `JWT_ACCESS_SECRET`. Tokens
  carry a `typ: "access"` discriminator. Access is delivered both as an
  `Authorization: Bearer` header value and as an httpOnly `access_token` cookie.
- **Rotating refresh tokens (30 days)**. Refresh tokens carry `typ: "refresh"`
  and `jti` (session id); only their SHA-256 digest is stored in the `Session`
  table. On refresh, the presented token is revoked and a fresh pair is issued.
  Token reuse detection revokes the entire session family.
- **2FA (TOTP)**: dependency-free RFC 6238 TOTP (HMAC-SHA1, 30s window, 6
  digits) with a one-step clock-drift tolerance and 8 hashed backup codes.
- **Passkeys (WebAuthn)**: exposed behind a `PasskeyProvider` interface; the
  current implementation is a mock that returns placeholder credentials and does
  not perform cryptographic attestation/assertion verification (stubbed until a
  FIDO2 server library is integrated).
- **OAuth (Google/Apple/Facebook)**: exposed behind an `OAuthProvider`
  interface; the current implementation is a mock that fabricates a profile from
  the authorization code. Real token/userinfo exchange is stubbed until client
  secrets are configured.
- **Email / SMS delivery**: abstracted behind `EmailProvider` and `SmsProvider`;
  mocks log messages to stdout so verification and reset flows remain testable.
- **Password reset** uses single-use tokens: a JWT (`typ: "reset"`) plus a Redis
  `DEL`-based one-time key so a token cannot be replayed, and all sessions are
  revoked on reset.
- **Email verification** records state in Redis (the Prisma schema has no
  dedicated verified column in this iteration).

## 2. Authorization (RBAC / permissions)

Authorization is centralized in `apps/api/src/policy`:

- A permission vocabulary `P` (e.g. `video:create`, `comment:moderate`,
  `user:ban`, `copyright:process`).
- A `ROLE_PERMISSIONS` matrix mapping every `RoleKey` (`GUEST`, `USER`, `TEEN`,
  `CREATOR`, `VERIFIED_CREATOR`, `BUSINESS`, `LIVE_MODERATOR`,
  `COMMUNITY_MODERATOR`, `SENIOR_MODERATOR`, `COPYRIGHT_AGENT`, `SUPPORT_AGENT`,
  `ADMIN`, `SUPER_ADMIN`) to its granted permissions.
- An `AbilityFactory` that builds a CASL-style ability (a flattened permission
  set) from the union of a principal's roles, without a hard dependency on
  `@casl/ability`.

Enforcement is by global guards applied in declaration order:

1. `JwtAuthGuard` authenticates (unless the route is `@Public()`).
2. `RolesGuard` enforces `@Roles(...)` (any-of).
3. `PermissionsGuard` enforces `@Permissions(...)` (all-of).
4. `ThrottlerGuard` enforces rate limits.

Key properties:

- **Least privilege**: unauthenticated visitors get only the `GUEST` matrix;
  users get a base set; creators gain extra powers only at first publish.
- **Re-read on every request**: `JwtStrategy.validateAccessToken` re-reads roles
  and suspension state from the database so role changes, role expiry, and bans
  take effect immediately, independent of the short-lived access token.
- **Teen restrictions** are enforced as attribute checks in services (private
  default, no `LIVE_HOST`, no `WALLET_GIFT_SEND`, forced restricted-content
  filter, no personalized ads), not purely via permissions.
- **Super-admin-only permissions** (`USER_ROLE_ASSIGN`, `SYSTEM_CONFIG`,
  `DATA_EXPORT`, `KEY_MANAGE`, `AUDIT_VIEW`) are enumerated in
  `SUPER_ADMIN_ONLY` and may never be granted through normal role assignment.

## 3. Security headers

The web app sets headers in `apps/web/next.config.mjs`:

| Header | Value |
| --- | --- |
| `Content-Security-Policy` | `default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline' https://cdn-uicons.flaticon.com; img-src 'self' data: blob: https://picsum.photos https://fastly.picsum.photos https://i.pravatar.cc; font-src 'self' data: https://cdn-uicons.flaticon.com; media-src 'self' blob: https://commondatastorage.googleapis.com; connect-src 'self' https://picsum.photos https://fastly.picsum.photos https://i.pravatar.cc https://commondatastorage.googleapis.com; frame-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'` |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains; preload` |
| `X-Frame-Options` | `SAMEORIGIN` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `camera=(self), microphone=(self), geolocation=()` |

Notes:

- `script-src 'unsafe-inline' 'unsafe-eval'` accommodates Next.js hydration and
  dev HMR and should be tightened for production (remove `unsafe-eval`).
- The media/image/connect allow-lists reflect the current placeholder media
  origins (Google public sample video bucket, picsum, pravatar) and the Flaticon
  CDN. These should be narrowed as production media moves to the platform CDN.
- The API applies `helmet()` defaults in `apps/api/src/main.ts` and restricts
  CORS to `CORS_ORIGINS` with credentials enabled.

## 4. Input validation

- **zod** is the primary validation layer. Schemas live in the shared
  `@xhare/config` package (`signupSchema`, `loginSchema`, `publishVideoSchema`,
  `commentSchema`, `messageSchema`, `takedownNoticeSchema`,
  `counterNoticeSchema`, `privacySettingsSchema`, `notificationSettingsSchema`,
  and more), so the API and clients enforce the same contract.
- The `ZodValidationPipe` applies a schema to a request body and replaces it
  with the parsed/coerced output; failures produce field-level errors surfaced
  in the RFC 7807 `errors` array.
- A global NestJS `ValidationPipe` (class-validator) provides `whitelist` and
  `transform` behavior for any DTO-based routes.
- Service-local zod schemas (e.g. `updateVideoSchema` in `videos.service.ts`)
  are `.strict()` where appropriate.

## 5. Rate limiting

Rate limiting is a **Redis-backed atomic token bucket**:

- `RedisRateLimiter` refills and consumes tokens inside a single Lua script, so
  concurrent requests never over-allow and Redis is the only shared source of
  truth across horizontally-scaled API instances.
- Defaults (`DEFAULT_RATE_LIMIT`): capacity 60, refill 2 tokens/second, key
  prefix `rl`. Route classes can override.
- The global `ThrottlerGuard` identifies callers by user id when authenticated,
  otherwise by IP, and keys buckets by `identity:route`. Exceeded buckets return
  an RFC 7807 `429 Too Many Requests` with `retryAfterSeconds`.
- On Redis failure the limiter **fails open** (allows the request) so an outage
  does not take the API down.
- Per-route and per-IP login throttling, progressive delays, and CAPTCHA step-up
  (hCaptcha/Turnstile) are specified but not yet wired (see the ASVS table).

## 6. Upload safety

- Uploads use **presigned PUT URLs** issued through the `StorageProvider`
  abstraction (`presignPut(key, contentType, sizeBytes)`), so browsers upload
  directly to object storage without the API ever holding credentials in the
  request path. A `MockStorageProvider` returns deterministic fake URLs locally.
- The upload session records the caller-provided `contentType` and filename and
  creates the `Video` in `DRAFT` before any media is accepted.
- The publish flow enqueues **transcoding**, **fingerprinting**, and
  **moderation** jobs. The moderation stage is the intended home of automated
  first-pass safety scans (nudity, violence, spam, and CSAM hash matching
  against an industry hash list) behind pluggable classifier interfaces; content
  stays gated from public discovery until a decision is recorded. Until the
  `apps/worker` consumers are scaffolded, this scanning stage is stubbed.
- **Content-type sniffing** and **virus scanning** are specified in the upload
  pipeline spec; the presigned upload captures the declared content type, but
  server-side magic-byte sniffing and AV scanning are not yet implemented.
- Downloads/derivatives (duet, stitch, save) honor per-video permission flags
  (`allowDuet`, `allowStitch`, `allowSave`/`allowDownload`).

## 7. Secrets management

- All secrets are environment variables; `.env` is git-ignored and
  `.env.example` ships placeholders only. `turbo.json` explicitly lists which
  env vars are passed through to tasks.
- Secrets include `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `COOKIE_SECRET`,
  `EMAIL_VERIFICATION_SECRET`, object-storage keys, Meilisearch master key, and
  OAuth client secrets.
- `.env.example` documents the production guidance: rotate every secret to a
  unique, strong random value; store secrets in a dedicated secret manager
  (Vault, AWS Secrets Manager, Doppler, or the deployment platform's secret
  store); and restrict OAuth/captcha/storage credentials to minimum scope and
  origins. The secret-manager integration itself is stubbed.

## 8. Strike + appeal moderation model

Moderation uses a **strike escalation** model plus an appeals path:

- **Reports** (`Report`) carry a target type (video/comment/profile/message/
  sound/live), a category, and an optional note. Minor-safety and illegal-goods
  reports are auto-prioritized (`priority: 10`).
- **Strikes** (`Strike`) record severity, reason, moderator, and an optional
  expiry. The policy is Warning -> 1 strike (feature limit, 7 days) -> 2 strikes
  (30 days) -> 3 strikes (ban), with decay after 90 days. Severe violations
  (CSAM, terrorism, credible threats) trigger immediate ban and legal
  escalation.
- **Repeat infringer** tracking for copyright (`RepeatInfringerRecord`,
  `three_strikes` policy, `maxStrikes: 3`) supports account termination after
  repeated valid claims.
- **Appeals** (`Appeal`) let a user challenge a removal/strike within 30 days;
  appeals are reviewed by a different moderator than the original decision
  (enforced by policy and workflow; `SENIOR_MODERATOR` holds `APPEAL_REVIEW`).
- Every moderation decision is a `ModerationAction` row and, for privileged
  actions, an `AuditLog` entry (see below).

## 9. Audit logging

- The `audit_logs` table is an immutable record of privileged, security-relevant
  actions with actor, action, entity type/id, metadata (method, URL), and IP.
- The global `AuditLogInterceptor` writes an entry for any route decorated with
  `@Audit(action)`. The write is fire-and-forget and best-effort so a logging
  failure never breaks the request it describes.
- Privileged actions (role assignment, strikes, bans, session revocation,
  copyright decisions, admin config) are decorated for audit; admin actions
  additionally require a reason and, per spec, Super Admin grants require a
  second approver and re-authentication with 2FA.

## 10. OWASP ASVS L2 checklist

Status legend: **Implemented** = present in code; **Stubbed** = interface or
data model present, provider/behavior mocked or pending.

| # | Control | ASVS category | Status | Notes |
| --- | --- | --- | --- | --- |
| 1 | Argon2id password hashing | V2 / V6 | Implemented | `argon2.hash(..., { type: argon2.argon2id })` |
| 2 | Password minimum length (10) | V2 | Implemented | `PASSWORD_MIN_LENGTH` |
| 3 | Breached-password check (HIBP k-anonymity) | V2 | Stubbed | specified, provider not wired |
| 4 | TOTP 2FA + backup codes | V2 | Implemented | RFC 6238, 8 hashed backup codes |
| 5 | Passkeys (WebAuthn) | V2 | Stubbed | `MockPasskeyProvider`, no crypto verification |
| 6 | OAuth2 login | V2 | Stubbed | `MockOAuthProvider`, real exchange pending |
| 7 | SMS / email OTP delivery | V2 | Stubbed | `MockSmsProvider` / `MockEmailProvider` |
| 8 | Short-lived access token (15m) | V3 | Implemented | `JWT_ACCESS_TTL=15m` |
| 9 | Rotating refresh tokens | V3 | Implemented | SHA-256 stored in `Session`; reuse detection |
| 10 | Session management / remote logout | V3 | Implemented | `Session` revoke + `/users/me/sessions` |
| 11 | httpOnly/Secure/SameSite cookies | V3 | Implemented | access + refresh cookies, `SameSite=Lax` |
| 12 | RBAC permission matrix | V4 | Implemented | `ROLE_PERMISSIONS` + guards |
| 13 | Least privilege + role re-read | V4 | Implemented | roles re-read per request |
| 14 | Super-admin-only permissions | V4 | Implemented | `SUPER_ADMIN_ONLY` |
| 15 | Attribute checks (teen/age gating) | V4 | Implemented | service-level age/teen checks |
| 16 | zod input validation | V5 | Implemented | shared schemas + `ZodValidationPipe` |
| 17 | DTO validation + whitelist | V5 | Implemented | global `ValidationPipe` |
| 18 | Output encoding (XSS) | V5 | Stubbed | React escapes by default; explicit encoding pending |
| 19 | SSRF-safe URL fetchers | V5 | Stubbed | specified, not yet wired |
| 20 | Encryption at rest | V6 / V8 | Stubbed | specified; not wired |
| 21 | TLS in transit | V9 | Implemented | HSTS + `secure` cookies in production |
| 22 | Security headers (CSP/HSTS/XFO/etc.) | V14 | Implemented | `next.config.mjs` + `helmet` |
| 23 | CORS allow-list | V14 | Implemented | `CORS_ORIGINS` |
| 24 | CSRF protection | V4 / V11 | Stubbed | `SameSite=Lax` mitigates; explicit token pending |
| 25 | Rate limiting (Redis token bucket) | V11 / V13 | Implemented | `ThrottlerGuard` + Lua script |
| 26 | Login throttling / CAPTCHA step-up | V2 / V11 | Stubbed | Turnstile/hCaptcha keys present, logic pending |
| 27 | Upload content-type + virus scan | V12 | Stubbed | presigned PUT captures type; AV scan pending |
| 28 | Signed URLs for media | V12 | Implemented | `StorageProvider.presignPut` (mock locally) |
| 29 | CSAM hash match + NCMEC/IWF hooks | V10 / V12 | Stubbed | pluggable interface specified |
| 30 | RFC 7807 error handling (no leakage) | V7 | Implemented | `HttpExceptionFilter` |
| 31 | Audit logging | V7 / V8 | Implemented | `AuditLogInterceptor` + `audit_logs` |
| 32 | Secrets in env only | V6 / V14 | Implemented | `.env` ignored, `.env.example` placeholders |
| 33 | Secret manager integration | V14 | Stubbed | documented, not wired |
| 34 | Dependency scanning | V14 | Stubbed | Dependabot / `pnpm audit` specified |
| 35 | DMCA / repeat-infringer workflow | V11 | Implemented (model) | `CopyrightClaim`, `CounterNotice`, `RepeatInfringerRecord` |