# Getting Started With MindQuarry

This guide walks through the local setup path for a fresh MindQuarry workspace.

## What You Will End Up With

After these steps, you should have:

- PostgreSQL running with the MindQuarry schemas loaded
- the Next.js app starting locally from `mindquarry/`
- login and signup working against your local database
- optional seeded accounts ready for Playwright coverage

## Prerequisites

- Node.js 20 or newer
- npm
- PostgreSQL 15 or newer
- `psql` available in your shell

## Repository Layout

- `mindquarry/`: Next.js app, tests, and scripts
- `postgres/`: schema bootstrap, upgrades, and seeded browser-test accounts

## 1. Install Dependencies

From the app folder:

```bash
cd mindquarry
npm install
```

## 2. Create A Local Database

Create a PostgreSQL database for the app. Example:

```bash
createdb mindquarry_db
```

If your local role and schema setup is already handled, move on to the SQL bootstrap.

## 3. Bootstrap The Schema

From the repository root, run the SQL files in this order:

```bash
psql -U your_postgres_user -d mindquarry_db -f postgres/extensions.sql
psql -U your_postgres_user -d mindquarry_db -f postgres/mqauth_init.sql
psql -U your_postgres_user -d mindquarry_db -f postgres/core_schema.sql
psql -U your_postgres_user -d mindquarry_db -f postgres/indexes.sql
```

What those files do:

- `extensions.sql`: enables required PostgreSQL extensions such as `pgcrypto`, `unaccent`, and `pg_trgm`
- `mqauth_init.sql`: creates Better Auth tables and seeds the deleted-user sentinel
- `core_schema.sql`: creates the main Q&A, messaging, moderation, and notification tables
- `indexes.sql`: adds non-primary indexes, including search-related indexes

## 4. Configure Local Environment

Create `mindquarry/.env` with at least your database connection string:

```env
DATABASE_URL="postgres://mqauth_user:your_password@localhost:5432/mindquarry_db"
```

The app currently reads `DATABASE_URL` directly for Kysely and Postgres listeners.

## 5. Optional App Config

`mindquarry/mq_config.toml` controls local app behavior such as:

- feed sizes
- search limits
- rate-limit budgets
- notification polling interval
- cookie notice text
- unique query view windows

If you do not change it, the app falls back to built-in defaults.

## 6. Start The App

From `mindquarry/`:

```bash
npm run dev
```

Open:

```text
http://localhost:3000
```

## 7. Seed Playwright Accounts

Playwright authenticated coverage expects credentials in the repository-root `.env` file, not in `mindquarry/.env`.

Add:

```env
test_user=playwright
test_password=Playwright_1
test_email=playwright@example.com
```

Then seed the moderator, member, and outsider accounts:

```bash
psql -U your_postgres_user -d mindquarry_db -f postgres/test_admin.sql
```

That script creates or refreshes these accounts:

- `playwright`: global admin and seeded quarry admin
- `playwright1`: quarry moderator
- `playwright2`: quarry member
- `playwright3`: authenticated outsider

## 8. Verify The Setup

From `mindquarry/`:

```bash
npm run build
npm test -- --runInBand
npm run test:e2e
```

Or run the full chain with:

```bash
npm run verify
```

## Updating An Existing Database

If you already have a local MindQuarry database and only need newer columns, tables, or indexes, apply the additive upgrade script instead of replaying the scratch bootstrap:

```bash
psql -U your_postgres_user -d mindquarry_db -f postgres/psql_update.sql
```

## Troubleshooting

- If Playwright cannot sign in seeded users, make sure the repository-root `.env` has `test_user`, `test_password`, and `test_email`, then rerun `postgres/test_admin.sql`.
- If `npm run test:e2e` prints a Next.js warning about a non-standard `NODE_ENV`, that is environmental noise from the shell and not automatically a test failure.
- If local auth tables are missing, rerun `postgres/mqauth_init.sql` and confirm your `DATABASE_URL` points at the same database you bootstrapped.
- If text search indexes fail to build, ensure the required PostgreSQL extensions were created successfully first.

## Related Docs

- Product overview: [../../../README.md](../../../README.md)
- App overview: [../../README.md](../../README.md)
- Testing guide: [../testing/README.md](../testing/README.md)
- PostgreSQL notes: [../../../postgres/README.md](../../../postgres/README.md)
- Database ERD: [../../../postgres/ERD.md](../../../postgres/ERD.md)
- Security review: [../../../sec-readme.md](../../../sec-readme.md)
