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

## Web/desktop browser E2E environment

- No Playwright/Cypress configuration or web/desktop E2E test files are present in the workspace, and no browser E2E package scripts are defined.
- Settlement/refund paths are covered by service, API, PostgreSQL and typecheck verification; interactive browser-level completion remains unverified until a harness is available.
