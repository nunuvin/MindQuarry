<p align="center">
	<img src="branding/mindquarry-logo-primary.png" alt="MindQuarry logos" width="760">
</p>

# MindQuarry

MindQuarry is a Knowledge, Question & Answer site organized around named communities called quarries. It combines public knowledge sharing, membership-aware spaces, rich moderation workflows, live notifications, and direct or group messaging in one product.

## What This Is

MindQuarry is built for question-and-answer workflows first:

- Ask and answer queries inside topical communities.
- Vote, follow, mention, and track accepted answers.
- Keep some spaces public, some signed-in only, and some membership-gated.
- Moderate at both quarry scope and instance scope.
- Support real-time messaging and live notification delivery without splitting those workflows into a separate product.

## Brand Assets

- Primary logo set: [branding/mindquarry-logo-primary.png](branding/mindquarry-logo-primary.png)
- Alternate logo set: [branding/mindquarry-logo-alternate.png](branding/mindquarry-logo-alternate.png)
- Branding notes: [branding/README.md](branding/README.md)

## Feature Highlights

- Rich Q&A workflows: quarry pages, query threads, nested answers, accepted answers, votes, tags, follows, and view tracking.
- Discovery with permissions baked in: search, feed, and quarry listings all use the same visibility model and explain why the viewer can see a result.
- Social and profile features: follows, profile visibility controls, messaging privacy controls, mention notifications, and profile metrics.
- Messaging: direct conversations, group chats, read tracking, live updates, chat reporting, and recipient notifications.
- Moderation: pending review, hidden-content recovery, timed restrictions, posting policies, moderation history, escalation to instance admins, and protected-target rules.
- Administration: user management, reports, temporary passwords with forced reset, global admin visibility overrides, and instance-wide moderation tooling.
- Security-focused content handling: server-side authorization checks, Kysely parameterized queries, DOMPurify-backed rich-text sanitization, and route-level abuse throttling.

## Screenshots

| Feed | Feed Alt |
| --- | --- |
| [![Main feed](screenshots/home-feed.png)](screenshots/home-feed.png) | [![Alternate feed](screenshots/home-feed-alt.png)](screenshots/home-feed-alt.png) |
| Community | Profile |
| [![Quarry page](screenshots/quarry-overview.png)](screenshots/quarry-overview.png) | [![Profile](screenshots/user-profile.png)](screenshots/user-profile.png) |
| Messaging | Chat Thread |
| [![Messaging](screenshots/messaging-dark-theme.png)](screenshots/messaging-dark-theme.png) | [![Chat thread](screenshots/messaging-chat-thread.png)](screenshots/messaging-chat-thread.png) |
| Query Thread 1 | Query Thread 2 |
| [![Query thread 1](screenshots/query-thread-01.png)](screenshots/query-thread-01.png) | [![Query thread 2](screenshots/query-thread-02.png)](screenshots/query-thread-02.png) |

All current product captures are also available directly under [screenshots/](screenshots/).

## Stack

- Next.js 15 App Router
- React 19
- TypeScript 5
- TipTap rich-text editor with mentions, quick emoji insertion, and DOMPurify sanitization
- Better Auth
- Kysely + PostgreSQL
- Tailwind CSS v4
- Radix primitives, Lucide icons, and shadcn-style UI conventions

## Quick Start

For the full local bootstrap guide, see [mindquarry/docs/getting-started/README.md](mindquarry/docs/getting-started/README.md).

Short version:

1. Install dependencies.

```bash
cd mindquarry
npm install
```

2. Create a PostgreSQL database and apply the schema bootstrap.

```bash
psql -U your_postgres_user -d mindquarry_db -f postgres/extensions.sql
psql -U your_postgres_user -d mindquarry_db -f postgres/mqauth_init.sql
psql -U your_postgres_user -d mindquarry_db -f postgres/core_schema.sql
psql -U your_postgres_user -d mindquarry_db -f postgres/indexes.sql
```

3. Create `mindquarry/.env` with at least `DATABASE_URL`.

For authenticated Playwright coverage, the repository-root `.env` should also define:

```env
test_user="playwright"
test_password="Playwright_1"
test_email="playwright@example.com"
```

4. Start the app.

```bash
cd mindquarry
npm run dev
```

5. Open `http://localhost:3000`.

If you are upgrading an existing database instead of creating a new one, run `postgres/psql_update.sql` rather than replaying the scratch bootstrap files.

## Testing And QA

MindQuarry ships with Jest and Playwright coverage plus a single repo-wide verification command.

```bash
cd mindquarry
npm test -- --runInBand
npm run test:coverage
npm run test:e2e
npm run verify
```

More detail lives in [mindquarry/docs/testing/README.md](mindquarry/docs/testing/README.md).

## Database ERD

The standalone database diagram lives in [postgres/ERD.md](postgres/ERD.md).

## Repository Layout

- `mindquarry/`: the Next.js app, scripts, tests, and app-focused docs.
- `postgres/`: bootstrap and upgrade SQL for auth and application schemas.
- `branding/`: logo assets used by the documentation.
- `screenshots/`: product screenshots used in documentation.

## More Documentation

- Getting started: [mindquarry/docs/getting-started/README.md](mindquarry/docs/getting-started/README.md)
- Testing: [mindquarry/docs/testing/README.md](mindquarry/docs/testing/README.md)
- Security: [sec-readme.md](sec-readme.md)
- App overview: [mindquarry/README.md](mindquarry/README.md)
- PostgreSQL setup: [postgres/README.md](postgres/README.md)
- Database ERD: [postgres/ERD.md](postgres/ERD.md)
- Branding assets: [branding/README.md](branding/README.md)

## Security Notes

MindQuarry keeps auth tables isolated in `mqauth`, uses parameterized Kysely queries, sanitizes rich text with DOMPurify, and applies route-level authorization checks plus mutation throttling across the most sensitive actions. The deeper security review and remaining residual risks are documented in [sec-readme.md](sec-readme.md).