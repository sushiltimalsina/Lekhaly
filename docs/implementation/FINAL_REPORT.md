# Cumulative implementation status

This report is maintained during execution. It is not a declaration of project completion.

## Current backlog counts

- Total parent tasks: 35.
- Additional Party Master task groups: 18 (PM01-PM18), tracked separately from the 35 F parent tasks.
- Verified: 3 (F02, F03, F09 core due-date rules).
- Implemented but unverified: 11.
- In progress: 6.
- Not started: 12.
- Blocked by policy/external dependencies: 3 (F29-F31).

- Branch: `codex/transaction-standardization`.
- Phase 1 transaction standardization: existing implementation preserved.
- Phase 2: registration/PAN/VAT classification, imported goods origin/HS checks, VAT evidence, party credit days and invoice due-date work exist in the working tree; complete acceptance audit remains.
- Phase 3 mobile returns: mobile sales returns now post when authorized; mobile purchase returns create and post online financial-only returns using existing APIs. Mobile typecheck passed. API/database integration was not run for this UI slice.
- Current task: F10, mandatory and conditional fields across the six transaction forms; F21 customs declaration references are implemented and awaiting broader acceptance.
- F02-F09 update: Added durable settlement allocations, same-party/control-account/base-currency validation, company-locked idempotent allocation API, open-balance/list-allocation endpoints, and web/desktop detail panels for invoices and returns. Detail pages link to prefilled receipt/payment drafts. Allocations link existing GL postings without duplicating cash/bank journal entries. PostgreSQL coverage includes receipts, payments, credit notes, refunds, partial/excess allocation, concurrency, mixed cash/bank tenders, and customer/supplier due-date derivation/rejection. F10 covers catalog item/unit rules, inherited descriptions, six-form draft editing/retrieval, payment method and due dates, and order identity print fields. F11 requires four numeric HS digits for imported goods per IRD VAT Rules Rule 17, validates declared PAN/VAT statuses and conditional addresses, stores product type/size/model/brand in snapshots, and preserves return identities in print output. F13 reconciles sales and purchase party statements and input/output VAT registers against GL. Latest isolated PostgreSQL transaction suite 13/13; full API suite 104 passed/12 skipped; API typecheck passed. Web/desktop/mobile typechecks passed on their latest frontend changes.
- Migration note: all migration SQL was applied to isolated local database `lekhaly_tx_settlement_alloc_20261207`. Prisma migration-engine commands still fail with `spawn EPERM`; feature schema and accounting flows were verified via SQL application and PostgreSQL integration tests.
- Playwright harness installed; Chromium login smoke passed 1/1. Transaction/refund browser journeys remain unverified.
- PM01 inspection confirmed fabricated sample rows and fixed summary totals still exist on customer/vendor portals. The current party includeBalance query indiscriminately sums party-tagged posted lines; PM05 must replace it before the live portal integration.
- Overall executable work remains: complete P0 F and PM gates, six-form field/print matrix and validation, FX, advances, remaining landed cost cases, import documentation acceptance, inventory dispositions, mobile parity, reporting, security, builds and regression.
- Genuine blockers: F29 policy decision; F30/F31 official external specs and credentials; F34 official Prisma migrator deployment verification. See `BLOCKERS.md`.
- Current test errors: none known. Latest isolated PostgreSQL transaction + print suite: 14/14, including F21 customs reference persistence/print. Latest full API suite: 23 suites, 104 passed/13 skipped. Inventory service suite 6/6 and API/web/desktop typechecks passed. Playwright web login smoke passed 1/1; settlement/refund browser flows and production builds remain outstanding.

The exact checkpoint and resumption action are in `EXECUTION_STATE.json`.
