# Testing MindQuarry

This guide covers the practical commands and repo-specific setup for validating MindQuarry with Jest and Playwright.

## Test Stack

- Jest for unit, helper, route-handler, and component coverage
- Playwright for browser-level end-to-end checks
- `npm run verify` for the full build + Jest + Playwright pass

## Fast Command Reference

Run all Jest tests in-band:

```bash
cd mindquarry
npm test -- --runInBand
```

Run Jest in watch mode:

```bash
npm run test:watch
```

Run one Jest file:

```bash
npm test -- --runInBand __tests__/notifications.test.ts
```

Collect Jest coverage:

```bash
npm run test:coverage
```

Run all Playwright coverage:

```bash
npm run test:e2e
```

Run one Playwright spec:

```bash
npx playwright test e2e/notifications-live.spec.ts
```

Run the full verification chain:

```bash
npm run verify
```

## Recommended Workflow

1. Run the smallest relevant Jest file for the logic you changed.
2. Add or update Playwright only when the browser behavior itself matters.
3. Finish with `npm run verify` before closing a feature pass.

## Playwright Prerequisites

Playwright authenticated setup reads credentials from the repository-root `.env` file, not `mindquarry/.env`.

Required keys:

```env
test_user=playwright
test_password=Playwright_1
test_email=playwright@example.com
```

`e2e/global.setup.ts` uses those values to provision or sign in the admin test user and then derives the moderator, member, and outsider accounts automatically.

If the seeded moderator, member, and outsider accounts are missing in the database, run:

```bash
psql -U your_postgres_user -d mindquarry_db -f postgres/test_admin.sql
```

## Coverage Notes

`npm run test:coverage` writes the HTML report to:

```text
mindquarry/coverage/lcov-report/index.html
```

Use that report after a feature pass to find under-tested helpers, route handlers, or page states.

## When To Use Which Tool

Use Jest for:

- helper logic
- route handlers
- server-side permission checks
- component rendering and interaction
- focused regressions around search, moderation, notifications, mentions, or messaging logic

Use Playwright for:

- auth flows
- navigation shell behavior
- route-to-route interactions
- browser-only behaviors that depend on the real app runtime
- privacy and access-control regressions
- live updates such as notification badges, chat refresh, or role-gated UI surfaces

## Useful Playwright Commands

Run headed:

```bash
npx playwright test --headed
```

Open the HTML report:

```bash
npx playwright show-report
```

Open a failure trace:

```bash
npx playwright show-trace path/to/trace.zip
```

## Repo-Specific Notes

- Jest auth and route tests rely on the polyfills configured in `jest.env.ts` and `jest.setup.ts`.
- The local signup page can enforce stronger UI-level password rules than the bootstrap API path. For browser auth coverage, prefer the seeded `.env` account instead of manual signup.
- Playwright may print a Next.js warning if the surrounding shell exports a non-standard `NODE_ENV`. That warning is environmental and does not by itself mean the suite failed.
- Visibility bugs are best caught with Playwright specs that create their own restricted quarry and query data before checking anonymous or outsider views.
- Messaging and notification changes should generally add both focused Jest coverage and at least one Playwright check for the user-visible route behavior.
- `npm run verify` is the preferred pre-merge check because it catches build issues that Jest alone will miss.

## Related Docs

- Repository overview: [../../../README.md](../../../README.md)
- App overview: [../../README.md](../../README.md)
- Getting started: [../getting-started/README.md](../getting-started/README.md)
- PostgreSQL notes: [../../../postgres/README.md](../../../postgres/README.md)
- Database ERD: [../../../postgres/ERD.md](../../../postgres/ERD.md)
- Security review: [../../../sec-readme.md](../../../sec-readme.md)