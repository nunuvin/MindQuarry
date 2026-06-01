# MindQuarry Security Review

This document summarizes the current security posture of MindQuarry, what was checked in the latest pass, and which residual risks still matter.

## Final Security Pass Summary

Current result: no new critical or high-severity issues were identified in the latest review of the implemented Q&A, moderation, search, messaging, and notification flows.

The strongest controls in the current codebase are:

- parameterized SQL through Kysely
- schema separation between auth data and app data
- server-side authorization for mutations and restricted reads
- DOMPurify-backed rich-text sanitization
- route and action throttling for sensitive write paths
- protected-target moderation rules for quarry staff and instance admins

The main remaining risks are operational rather than immediate code exploits: shared rate limiting across multiple instances, continued pressure-testing of complex access-control combinations, and keeping security headers aligned with any future frontend expansion.

## 1. Database And Persistence

- **Schema separation**: auth identity data lives in `mqauth`, while product data lives in `mq_public`. That does not replace authorization checks, but it reduces accidental blast radius when working on content queries and joins.
- **Parameterized queries**: app-side reads and writes use Kysely, which emits parameterized PostgreSQL queries and materially reduces SQL injection risk.
- **Deleted-user sentinel**: account deletion reassigns authored content to the sentinel user instead of leaving dangling ownership or encouraging ad hoc cleanup logic.
- **Search-path hardening**: app connections explicitly use `search_path=mq_public,mqauth`, which keeps table resolution stable across environments.

## 2. Authorization And Access Control

- **Server-side permissions are authoritative**: visibility badges explain why content is visible, but the actual access rules are enforced by server-side queries and permission checks.
- **IDOR protection**: server actions that mutate user, content, chat, or moderation state validate the authenticated actor against the target record or target scope.
- **Global admin derivation**: instance-admin capability is driven by `site_settings.first_admin_user_id` plus `mq_public.global_admins`, not by trusting a client-visible role label alone.
- **Protected moderation targets**: quarry staff cannot punish equal-or-higher quarry staff, and instance admins cannot punish other instance admins.
- **Discovery parity**: search results, feed aggregation, quarry listings, and thread views all now flow through the same access-reason model, which reduces the risk of one surface leaking restricted content while another stays correct.

## 3. Content Safety And XSS Controls

- **Rich-text sanitization**: content from TipTap is sanitized with `isomorphic-dompurify` before rendering through `dangerouslySetInnerHTML`.
- **Default React escaping**: plain string interpolation continues to benefit from React’s default escaping behavior.
- **Structured rendering boundaries**: server components and route handlers typically select only the fields needed for a given surface instead of forwarding wide records to the client.

## 4. Messaging, Notifications, And Reporting

- **Message authorization**: conversation membership is checked before sending, reading, or mutating chat state.
- **Recipient notifications**: direct and group message notifications are now created for non-sender participants, using the same notification infrastructure as other activity.
- **Read and stream boundaries**: chat stream and read routes remain conversation-scoped rather than globally queryable.
- **Report context capture**: chat and content reports store snapshots and previews so moderation context does not depend on untrusted later edits.

## 5. Abuse Mitigation

- **Sliding-window throttling**: `src/lib/rateLimit.ts` currently limits high-value writes such as new queries, answers, new direct-message starts, message sends, report actions, and moderation mutations.
- **Moderation budgets**: quarry-scoped moderation and instance-admin actions share aligned mutation budgets, reducing the chance that the admin surface becomes the unthrottled bypass.
- **Residual risk**: the limiter is still process-local memory. That is acceptable for local development and smaller single-process deployments, but it is not enough for horizontally scaled or highly elastic deployments.

## 6. Transport And Browser Protections

`next.config.ts` configures security headers including:

- `Content-Security-Policy`
- `Strict-Transport-Security`
- `X-Frame-Options`

Those controls reduce exposure to injected remote scripts, clickjacking, and insecure transport downgrade in deployed environments that terminate TLS correctly.

## 7. Open Redirect And Input Handling Notes

- Redirect targets are derived from server-known route shapes and database results rather than blindly replaying user-supplied URLs.
- The app relies on route params, validated form data, and lookup-backed identifiers rather than trusting arbitrary client payloads for privileged mutations.

## 8. Residual Risks And Follow-Ups

- Move rate limiting to a shared backend such as Redis for multi-instance deployments.
- Keep adding integration coverage around visibility, moderation escalation, and reporting flows as those are the most permission-dense parts of the product.
- Revisit CSP allowances whenever richer frontend integrations or third-party embeds are added.
- Continue treating browser-access control regressions as Playwright concerns, not only unit-test concerns.

## 9. Recommended Security QA Commands

From `mindquarry/`:

```bash
npm run build
npm test -- --runInBand
npm run test:e2e
npm run verify
```

For focused review of recent high-sensitivity areas, the most useful current suites are:

- `__tests__/moderation.test.ts`
- `__tests__/notifications.test.ts`
- `__tests__/messaging.test.tsx`
- `e2e/discovery-access.spec.ts`
- `e2e/home-privacy.spec.ts`
- `e2e/notifications-live.spec.ts`

## Related Docs

- Repository overview: [README.md](README.md)
- App overview: [mindquarry/README.md](mindquarry/README.md)
- Getting started: [mindquarry/docs/getting-started/README.md](mindquarry/docs/getting-started/README.md)
- Testing: [mindquarry/docs/testing/README.md](mindquarry/docs/testing/README.md)
- PostgreSQL notes: [postgres/README.md](postgres/README.md)
- Database ERD: [postgres/ERD.md](postgres/ERD.md)
