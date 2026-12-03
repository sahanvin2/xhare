# Contributing to XHARE

Thank you for helping improve **XHARE**!

## Workflow

1. **Fork** the repository on GitHub and create a feature branch from `main`:
   ```bash
   git checkout -b feat/your-feature-name
   ```
2. **Keep secrets out of Git.** Never commit `.env`, `key.properties`, `*.jks`, `*.keystore`, `google-services.json`, or user data exports. Copy `.env.example` files locally.
3. **Make focused, tested changes:**
   - **API (`apps/api`)**: NestJS + Prisma (`pnpm --filter @xhare/api test` / `build`)
   - **Web (`apps/web`)**: Next.js (`pnpm --filter @xhare/web build`)
   - **Worker (`apps/worker`)**: BullMQ (`pnpm --filter @xhare/worker test`)
   - **Mobile (`apps/mobile`)**: Flutter (`flutter analyze` and `flutter test`)
4. **Open a Pull Request** against `main` describing what changed, how you tested it, and screenshots for UI changes.

## Maintainer Review & Publishing

All PRs are reviewed by the maintainers before merging into `main`. Approved changes are deployed to `xhare.cc` and packaged into signed Android releases (`v1.0.x`).
