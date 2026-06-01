# MindQuarry App

`mindquarry/` contains the Next.js application for the MindQuarry product.

Use the repository root [README](../README.md) for the product overview, screenshots, ERD, and high-level setup path. This document is the app-focused companion: what lives here, how to run it, and which docs to open next.

## What Lives In This Folder

- App Router routes under `src/app/`
- shared UI under `src/components/`
- shared auth, data, moderation, search, and utility code under `src/lib/`
- Jest tests under `__tests__/`
- Playwright coverage under `e2e/`
- local maintenance scripts under `scripts/`

## Current App Capabilities

- Core Q&A: quarries, queries, answers, accepted answers, votes, tags, follows, and view tracking.
- Discovery: search plus access-reason-aware feed and listing surfaces.
- Identity: Better Auth signup and login with username support.
- Social: profiles, follows, mention notifications, unread badge counts, and live notification streaming.
- Messaging: direct chats, group chats, read tracking, hide flows, reports, and recipient notifications.
- Moderation: pending review, history, reversals, extensions, intensification, escalations, and posting restrictions.
- Administration: reports, user management, temporary passwords, global-admin overrides, and instance-wide moderation surfaces.

## Main Commands

```bash
npm run dev
npm run build
npm run start
npm run lint
npm test -- --runInBand
npm run test:watch
npm run test:coverage
npm run test:e2e
npm run verify
npm run sessions:cleanup
npm run sessions:watch
```

## Environment And Local Config

At minimum, local app runtime expects `DATABASE_URL` in `mindquarry/.env`.

The app also reads `mq_config.toml` for:

- feed sizing
- search limits
- rate-limit budgets
- notification polling
- cookie notice text
- unique query-view timing

Playwright reads seeded browser-test credentials from the repository-root `.env` file via `test_user`, `test_password`, and `test_email`.

## Testing Notes

- `npm run verify` is the preferred app-level pre-merge check.
- Playwright authenticated setup is handled in `e2e/global.setup.ts`.
- If the moderator/member/outsider seeded accounts are missing, run `postgres/test_admin.sql` before browser coverage.
- The app still logs a Next.js warning if the surrounding shell exports a non-standard `NODE_ENV`; that warning is environmental rather than an app failure.

For day-to-day testing commands and workflow guidance, see [docs/testing/README.md](docs/testing/README.md).

## Related Docs

- Local bootstrap: [docs/getting-started/README.md](docs/getting-started/README.md)
- Testing: [docs/testing/README.md](docs/testing/README.md)
- Security review: [../sec-readme.md](../sec-readme.md)
- Postgres setup: [../postgres/README.md](../postgres/README.md)
- Database ERD: [../postgres/ERD.md](../postgres/ERD.md)
- Branding assets: [../branding/README.md](../branding/README.md)

## Notes

- Session cleanup is handled in Node rather than PostgreSQL scheduler extensions such as `pg_cron`.
- Search includes fallbacks for older local databases that do not yet have every newer visibility or validation column.
- Password reset is currently implemented as authenticated password change plus admin-issued temporary reset; a full self-service forgot-password flow is still future work.
