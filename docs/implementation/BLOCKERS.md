# Current blockers

## F29 — NFRS 15 recognition policy

- Needed: approved policy for performance obligations, recognition timing, contract modifications, variable consideration, and reversals.
- Reason: revenue recognition rules materially affect accounting and must not be invented.
- Work that continues: all unrelated settlement, transaction, frontend, and operational backlog.

## F30/F31 — IRD electronic billing and CBMS

- Needed: current official interface specifications, registration/approval, sandbox credentials, and explicit authorization for external submissions.
- Reason: endpoints, credentials, and live taxpayer submission behavior cannot be safely inferred.
- Work that continues: local readiness and unrelated implementation; no live submission has been made.

## F34 — Prisma migration-engine deployment verification

- Issue: Prisma migration diff/deploy cannot start the schema-engine child process in this environment (`spawn EPERM`).
- Verified alternative: migration SQL chain was applied to isolated local database `lekhaly_tx_settlement_alloc_20261207`; PostgreSQL settlement and concurrency integration suite passed. The configured `lekhaly_accounting` database was not used.
- Remaining: execute official Prisma migration deployment verification in an environment where Prisma child processes are permitted before production release.
- This limitation does not prevent further code work or isolated feature verification.

## Settlement/refund browser journeys

- Playwright is now installed in the web workspace; Chromium is installed and `apps/web/e2e/auth-smoke.spec.ts` passed in a real browser. The earlier missing-harness limitation is resolved.
- Web settlement/refund Chromium suites pass 6/6 and desktop identity plus settlement regression passes 12/12 with mocked browser APIs; guarded PostgreSQL suite independently passes 15/15 for accounting on the pinned localhost test database. Remaining: a joint browser-to-live-API journey. This is active verification work, not an external blocker.

## Order print output parity — resolved 2026-12-07

- Chromium verifies both sales and purchase order detail output in print media (2/2), including identity, addresses, PAN, due date, item description, HS code and total. Guarded PostgreSQL integration covers four invoice/return PDF snapshots.
- No remaining print-specific blocker is known; F10 header-field parity remains active separately.
