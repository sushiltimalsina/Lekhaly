# Cumulative implementation status

This report is maintained during execution. It is not a declaration of project completion.

## Current backlog counts

- Total parent tasks: 35.
- Additional Party Master task groups: 18 (PM01-PM18), tracked separately from the 35 F parent tasks.
- Verified task statuses are maintained individually in `EXECUTION_STATE.json`; latest PM03/PM05 verification is recorded below.
- Implemented but unverified: 11.
- In progress: 6.
- Not started: 12.
- Blocked by policy/external dependencies: 3 (F29-F31).

- Branch: `codex/transaction-standardization`.
- Phase 1 transaction standardization: existing implementation preserved.
- Phase 2: registration/PAN/VAT classification, imported goods origin/HS checks, VAT evidence, party credit days and invoice due-date work exist in the working tree; complete acceptance audit remains.
- Phase 3 mobile returns: mobile sales returns now post when authorized; mobile purchase returns create and post online financial-only returns using existing APIs. Mobile typecheck passed. API/database integration was not run for this UI slice.
- Current task: F10 six-form header validation, conditional field, draft persistence, and print matrix; F04/F05 API and desktop UI are separately covered, while joint browser-to-live-API verification remains open. F01 remains unfinished; P0 is not complete.
- F02-F09 update: Added durable settlement allocations, same-party/control-account/base-currency validation, company-locked idempotent allocation API, open-balance/list-allocation endpoints, and web/desktop detail panels for invoices and returns. Detail pages link to prefilled receipt/payment drafts. Allocations link existing GL postings without duplicating cash/bank journal entries. PostgreSQL coverage includes receipts, payments, credit notes, refunds, partial/excess allocation, concurrency, mixed cash/bank tenders, and customer/supplier due-date derivation/rejection. Chromium journeys verify sales invoice/receipt, purchase/payment, and both return/refund directions; sales invoice also verifies remaining amount on the prefilled receipt. A separate mixed-tender editor journey verifies a balanced cash 40 + bank 60 receipt. Settlement/refund browser coverage also exercises customer credit-note→sales invoice and supplier credit-note→purchase allocation; return suite passes 4/4 with mocked APIs. Browser tests use mocked APIs; actual accounting effects are covered by PostgreSQL. F10 covers catalog item/unit rules, inherited descriptions, six-form draft editing/retrieval, payment method and due dates, and order identity print fields. F11 requires four numeric HS digits for imported goods per IRD VAT Rules Rule 17, validates declared PAN/VAT statuses and conditional addresses, stores product type/size/model/brand in snapshots, and preserves return identities in print output. F13 reconciles sales and purchase party statements and input/output VAT registers against GL. Latest isolated PostgreSQL transaction suite 14/14; full API suite 108 passed/14 skipped. API/web/desktop typechecks passed after PM03/PM05 changes.
- Migration note: all migration SQL was applied to isolated local database `lekhaly_tx_settlement_alloc_20261207`. Prisma migration-engine commands still fail with `spawn EPERM`; feature schema and accounting flows were verified via SQL application and PostgreSQL integration tests.
- Playwright harness installed. Web settlement/refund flows and desktop receipt/payment flows use mocked APIs; desktop E2E now passes 3/3 including posting/allocation in both customer and supplier directions. Guarded PostgreSQL authenticated receipt/payment HTTP settlement flow passes within the 15/15 transaction suite.
- PM01/PM02/PM03/PM05/PM13 are in progress: fabricated portal rows and fixed totals were removed; web/desktop now load live server-filtered pages, support profile editing and show a date-filtered purpose-aware statement with separate AR/AP balances. Create forms support both roles and purpose-filtered control-account mapping. Custom control-purpose balances reconcile to PostgreSQL postings, and the party browser journey passed. Statement export, full posting-path audit, actual opening-voucher accounting and advances/credits/as-of summaries remain.
- Overall executable work remains: complete P0 F and PM gates, six-form field/print matrix and validation, FX, advances, remaining landed cost cases, import documentation acceptance, inventory dispositions, mobile parity, reporting, security, builds and regression.
- Genuine blockers: F29 policy decision; F30/F31 official external specs and credentials; F34 official Prisma migrator deployment verification. See `BLOCKERS.md`.
- Current test errors: none known in latest green runs. Latest isolated PostgreSQL transaction suite: 15/15, including authenticated receipt/payment create/edit/retrieve/post/allocation and balanced GL plus F10 unit/description/due-date order checks. Latest full API suite: 23 suites, 108 passed/15 skipped. API and web TypeScript checks passed; desktop Chromium settlement E2E passed 3/3 serially. Joint browser-to-live-API integration remains outstanding.

The exact checkpoint and resumption action are in `EXECUTION_STATE.json`.
