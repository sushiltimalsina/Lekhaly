# Current blockers

## Local API schema drift — resolved 2026-12-08

- The configured local database was behind the checked-out Prisma schema. Five pending migrations through `20261208190000` were applied successfully and Prisma Client was regenerated. Restart the API process, then recheck dashboard, PDF and outbox requests.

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
- Verified alternative: all 63 migrations are applied to the isolated local database `lekhaly_tx_verify`; Prisma reports the schema up to date, and the guarded PostgreSQL suite passed 17/17. The configured `lekhaly_accounting` database was not used.
- Remaining: execute official Prisma migration deployment verification in an environment where Prisma child processes are permitted before production release.
- This limitation does not prevent further code work or isolated feature verification.

## Settlement/refund browser journeys

- Playwright is now installed in the web workspace; Chromium is installed and `apps/web/e2e/auth-smoke.spec.ts` passed in a real browser. The earlier missing-harness limitation is resolved.
- The authenticated browser-to-live-API party flow now passes 1/1 against the isolated database, covering the real routed directory/profile, opening-detail reconciliation, automatic FIFO settlement and direct unaged allocation. The mocked party-directory/profile journey passes 1/1 from a cold web-server start. Guarded PostgreSQL accounting integration passes 17/17.
- Existing mocked settlement/refund browser suites remain useful UI coverage, but complete live-API receipt/payment and return/refund browser journeys plus a clean serial desktop regression remain open. This is active verification work, not an external blocker.

## Order print output parity — resolved 2026-12-07

- Chromium verifies both sales and purchase order detail output in print media (2/2), including identity, addresses, PAN, due date, item description, HS code and total. Guarded PostgreSQL integration covers four invoice/return PDF snapshots.
- No remaining print-specific blocker is known; F10 header-field parity remains active separately.
