# Codex backend implementation log

## Current checkpoint

- Branch: `parallel/codex-backend`.
- Latest implementation commit: `9091a71e`.
- Advance application and account-specific balance implementation is preserved. The Codex-owned branch does not contain Copilot source changes.
- No isolated PostgreSQL database is available. Docker is not available and no local PostgreSQL service or `psql` was found. Do not use `lekhaly_accounting`.

## POST idempotency contract

The following create endpoints require `Idempotency-Key` (trimmed, 1 to 200 characters) and retain their existing `voucher.draft.create` permission and request DTOs:

- `POST /quotations` (`quotation.create`). Body follows `CreateQuotationSchema`: party, quotation date, items, and optional expiry, notes, terms, and sundries. Returns the created quotation with items and sundries.
- `POST /sales-orders` (`sales-order.create`). Body follows `CreateSalesOrderSchema`: party, order date, items, and optional status, due/delivery dates, payment/sales type, terms, and sundries. Returns the created order with items and sundries.
- `POST /purchase-orders` (`purchase-order.create`). Body follows `CreatePurchaseOrderSchema`: party, order date, items, and optional status, due/delivery dates, payment/purchase type, terms, and sundries. Returns the created order with items and sundries.

Keys are scoped by company and endpoint action using the existing `ApiIdempotency` table from migration `20260116155707_add_api_idempotency`; no schema migration is needed. Canonical request hashes ignore JSON object key order and normalize dates. Identical retries return the stored response, including after an uncertain network outcome. A changed body with the same key returns HTTP 409. A missing or invalid key returns HTTP 400. The response and created document commit atomically. A PostgreSQL transaction advisory lock serializes requests sharing the tenant/action/key; the existing unique index remains the final guard. A new operation requires a new key. Tenant access and permission checks remain in the existing authenticated controller path.

### Backward-compatibility and Copilot handoff

- This is a deliberate strict contract for create operations: existing clients must send `Idempotency-Key`; calls without a key or with a key longer than 200 characters are no longer accepted.
- A stable key with the unchanged canonicalized request replays the stored created-document response. Changing JSON object key order or date representation does not change the request hash; changing business fields does.
- Reuse the same key only for an uncertain retry of the same operation. Generate a new key after confirmation or when the create payload changes.
- Keys are separate for `quotation.create`, `sales-order.create`, and `purchase-order.create`, scoped by company and authenticated tenant. The key is not interchangeable across endpoint actions or companies.
- Copilot must not add frontend-only financial posting or offline posting for these create operations. Quotation/order mobile or desktop retries should remain online and use the backend response replay contract.
- Client integration survey at this checkpoint found web, desktop, and mobile quotation/sales-order/purchase-order POST callers still omit the required header. This is a release integration dependency for Copilot: thread an operation key through each create call, retain it only for a retry of the same payload, and rotate it for a new create. No frontend-owned file was changed.

### Return accounting acceptance

- Sales Return `physical` restores inventory at the source invoice's cost and reverses the matching COGS; `financial_only` and `no_restock` create no stock movement. Purchase Return `financial_only` creates no stock movement; physical returns consume current inventory cost.
- Physical Purchase Return now fails closed when supplier credit differs from current carrying value, because no approved return variance account/treatment is documented. It does not post an unbalanced or silently forced inventory adjustment.
- Regression coverage asserts physical sales/purchase return movements at cost and quantity-neutral financial-only value adjustment. The first PostgreSQL run exposed a voucher/invoice ID mismatch in the test query; it was corrected and the sales return was verified to restore stock once at source cost (see closeout below).
- The UI label `Non-Saleable Return` currently maps to financial-only behavior; it does not model physical custody, quarantine, or inventory disposition. Complete F23 disposition after an approved recoverable-value/write-down policy is available. No zero-value assumption was added.

## Party aging contract

- `GET /parties/:id/aging?asOf=YYYY-MM-DD` (`reports.view`) uses the existing party invoice, opening balance, settlement, and advance reconciliation calculations.
- `GET /reports/party-aging?asOf=YYYY-MM-DD` (`reports.view`) aggregates that same per-party result and retains legacy `rows`, `buckets`, and `total` fields. Additive receivable and payable sections provide separate totals and documents.
- Documents age from actual invoice due dates. `current` means not overdue; `1_30`, `31_60`, `61_90`, and `over_90` are days overdue. Missing due dates stay `dueDate: null` and are reported in `undated`; the API does not invent a date.
- Opening details age separately from unaged opening balances. Partial settlement, advance applications, and allocated return credits reduce the relevant document balance. Unapplied return credits are reported separately. Reversal and history filters use accounting dates where the underlying operation has an accounting voucher.
- Receivable and payable control balances are returned independently from document aging totals, preserving gross AR/AP sides. The as-of boundary follows the company's local accounting day.
- CSV and XLSX exports retain the prior net columns and add separate AR/AP aging, undated and unaged balances, gross control balances, and unapplied credit totals.

## Advance API handoff

- `GET /parties/:id` (`masters.read`) adds `baseCurrency` and `advanceAccountBalances: [{accountId, accountCode, accountName, partyRole, controlPurpose, ledgerBalance, availableBalance}]`, calculated from existing ledger lines.
- `POST /vouchers/advance-applications` (`voucher.post`) requires `Idempotency-Key`; callers explicitly select invoice/opening-detail/unaged allocations. Base currency only. No automatic advance FIFO.
- `GET /vouchers/advance-applications` (`voucher.preview`) returns tenant-scoped history with company-local `asOf`.
- `POST /vouchers/advance-applications/:applicationVoucherId/reverse` (`voucher.post`) requires `Idempotency-Key`; body `{reason, voucherDate?}`. It posts a reversing journal.
- Ordinary receipt/payment settlement keeps its explicit-first, automatic due-date FIFO fallback, then unaged behavior. Active advances reduce remaining eligible invoice/opening balances so settlement cannot consume the same amount again.
- Copilot commit `471fab71` is compatible. Its current advance screen uses aggregate balances; integration should consume `advanceAccountBalances`. No frontend file was changed.
- Existing `POST /parties` duplicate response additively returns `duplicateWarnings`; duplicate matches remain warnings and never merge parties.

## Verification

- Full API Jest: 145 passed; 22 guarded PostgreSQL tests skipped (not passed), including the authored concurrent quotation/order idempotency scenario.
- Focused Jest: 36 passed across idempotency, party aging/reporting, and sales/purchase order service tests.
- Reporting export Jest after adding separate AR/AP columns: 9 passed.
- TypeScript: `pnpm --filter lekhaly-api exec tsc -p tsconfig.json --noEmit --incremental false` passed.
- API production build: `pnpm --filter lekhaly-api build` passed.
- Earlier advance checkpoint: Prisma validate/generate passed; account-specific advance, effective-date history, and PM18 unit review are recorded in commits `6487cfc5` and `f787809c`.
- Fresh continuation verification: full API Jest 151 passed, 23 guarded PostgreSQL tests skipped; 27 suites passed and 1 suite skipped. Focused order idempotency suites: 12 passed, including quotation replay/missing-key coverage and separate action namespaces. TypeScript passed. API production build passed on a clean retry after a transient EPERM removing `dist/src/common/idempotency`.
- This continuation's fresh focused run: 3 suites / 12 tests passed (purchase-return value guard, quotation idempotency replay and idempotency action namespace); API TypeScript passed; production build passed on retry. Guarded posting suite reported 23 skipped, not passed.
- PostgreSQL migrations and guarded tests were subsequently run on isolated test DB `lekhaly_tx_verify`; details follow. `lekhaly_accounting` was never accessed.

## Disposable PostgreSQL verification — 2026-12-08

- Added `infra/docker/docker-compose.tx-test.yml`: PostgreSQL 16, loopback-only port `55432`, test-only credentials, `lekhaly_tx_verify`, and tmpfs storage. Container `lekhaly_tx_test_postgres` started healthy.
- First migration attempt found UTF-8 BOMs at the start of `20261208090000_purchase_customs_declaration/migration.sql` and `20261208100000_party_control_account_purpose/migration.sql`; PostgreSQL rejected the leading BOM as SQL. Removed both BOMs and recreated only the disposable test database.
- `prisma migrate deploy`: all 64 migrations applied successfully, including `20261208200000_party_advance_application`.
- Initial guarded Jest result: 16 passed, 7 failed. The failures were investigated individually and closed in the PostgreSQL failure closeout below; the initial result is historical and superseded by the later full passing runs.
- No application migrations or tests touched `lekhaly_accounting`; only the test container/database was used. The disposable DB and container remain available for debugging and reruns.

## Superseded checkpoint

- The seven initial PostgreSQL failures are closed as documented below; do not treat that original failed run as current status.
- All final acceptance and currently open work is summarized in the final backend acceptance section at the end of this file.

## PostgreSQL failure closeout — 2026-12-08

- Root causes corrected: multi-receipt landed-cost fixture omitted the required purchase payment method; Sales Return test queried stock movements by invoice ID instead of the posted voucher ID and aggregated original layer `totalCost` instead of remaining quantity × unit cost; opening advance test assumed a particular eligible account instead of selecting by the documented account-purpose ordering; advance GL checks now use the account ID persisted on the application; three advance fixtures now create valid same-tenant, active, postable general-purpose equity counterparts; historical advance listing now suppresses reversal metadata until the reversal voucher's accounting date is in the as-of period; three HS descriptor assertions now expect the actual UTF-8 middle-dot output.
- Verification: focused seven-scenario rerun passed 7/7. Full guarded PostgreSQL suite passed 23/23. Full API Jest passed 174/174. API TypeScript check passed. API production build passed.
- The BOM fixes and isolated test Compose service are in commit `39110cc5`; this regression and as-of correction is the next backend implementation commit. The disposable PostgreSQL container remains isolated on loopback with tmpfs. `lekhaly_accounting` was not accessed.

## PM18 and company-profile backend progress — 2026-12-09

- Added a PostgreSQL PM18 assertion that an already referenced trade-AR account cannot be reclassified and that the party profile remains reconciled to the posted AR GL after the rejected update.
- Stabilized the opening-balance aging integration scenario with a fixed as-of date after its reversal event; a moving wall-clock date made the assertion race the reversal effective boundary.
- Added an additive `CompanyRegistration` table and company profile fields for legal structure/activity, registration dates/authority, foreign registration identifiers, tax application reference and manually entered tax-office metadata. Existing local registration and DFTQC numbers backfill as registration rows; legacy columns and owner names remain unchanged. Added the `pending` tax-status enum value while retaining legacy statuses. No official IRD office list is fabricated.
- Applied migration `20261209100000_company_profile_configuration` to the disposable DB; 65 migrations now apply. `prisma validate`, Prisma client generation, API TypeScript, full API Jest (174/174), guarded PostgreSQL (23/23), and API production build passed after these changes.
- Company-registration collection CRUD and frontend integration remain incomplete. Frontend files were not edited because the brief requires frontend ownership coordination first. FX accounting and supplier-return variance/non-saleable valuation policies remain blocked pending approval.

## Fresh-database closeout — 2026-12-09

- Created isolated `lekhaly_tx_codex_verify` inside the existing loopback-only tmpfs PostgreSQL test container. Applied the complete 65-migration chain from empty, including `20261208200000_party_advance_application` and the company-profile migration.
- Guarded PostgreSQL posting suite: 23/23 passed, including F20 multi-receipt allocation, physical/financial return inventory treatment, opening balances, advance allocation/concurrency, tenant/permission boundaries, and PM18 party/GL reconciliation.
- Full API Jest with database guard enabled: 28 suites, 174/174 passed; no guarded cases skipped. Prisma validate/generate, API TypeScript (`tsc --noEmit --incremental false`), and API production build passed. One initial client generate hit Windows EPERM; elevated retry completed successfully.
- Initial seven failures are closed at their actual test/fixture roots, documented above. No assertions were weakened. Neither this run nor the previous runs accessed `lekhaly_accounting`.
- This verification closes the current database slice only. PM18 full historical audit, PM18 CRUD completeness, remaining P0, F23 disposition, F32/F33/F34/F35 remain open. Supplier-return variance, non-saleable recoverable valuation, and FX accounting remain policy blockers. No frontend files changed.

## Company registration API progress — 2026-12-09

- Added tenant-scoped registration collection endpoints: `GET /auth/company/registrations` (`masters.read`), `POST /auth/company/registrations`, `PATCH /auth/company/registrations/:id`, and `DELETE /auth/company/registrations/:id` (write routes require `masters.write`). `GET /auth/company` and company update responses include the registration list additively.
- Create requires `{type, number}` and accepts optional `{name, issuingAuthority, issuedAt, expiresAt}`. Type is a lowercase stable identifier; no official registry categories or tax-office data are fabricated. Update is partial and keeps type immutable. Expiry cannot precede issue date. Duplicate `(company,type,number)` returns 409; invalid fields/date order return 400; missing or cross-company rows return 404.
- Existing `localRegistrationNumber` and `dftqcNumber` fields remain supported. Updating them synchronizes one corresponding normalized row atomically; the previous migration backfilled current scalar values. No frontend files were changed.
- Focused registration schema tests: 3/3 passed. The PostgreSQL scenario verifies CRUD, legacy compatibility, route responses, and 403 enforcement for missing `masters.read`/`masters.write`; guarded database suite is 24/24. Full API Jest: 29 suites, 178/178 passed, zero skips. API TypeScript and production build passed after registration-controller/service changes. Route testing caught and corrected a method-scoped validation pipe that was validating the user ID instead of the request body.
- Commit references: company profile fields and migration `8533db35`; registration service/contracts/tests `2f30e831`; route-level validation fix and permission tests `3ed2cb74`; execution-state pointer `aae58c67`.

## Final backend acceptance and return adjustment — 2026-12-09

- Implemented `adjustmentAmount` for sales Value Adjustments as an additive, original-line-linked net amount. It requires `qty: 0`, `rate: 0`, and `financial_only`; enforces positive cents precision and remaining original line value; derives VAT proportionally from the original line; persists across draft/post; creates no stock movement. Historical `no_restock` behavior remains unchanged and never implies a physical movement. No frontend source was modified.
- Added nullable `InvoiceItem.adjustmentAmount` with migration `20261209110000_sales_return_amount_adjustment`. Existing rows remain unchanged. Physical sales-return inventory remains cost-restored and duplicate guarded; physical purchase returns continue to fail safely on unresolved supplier-credit/carrying-value mismatch.
- Company Configuration handoff and onboarding boundary are documented in `CODEX_COMPANY_PROFILE_API.md`; outstanding accounting decisions are listed in `CODEX_ACCOUNTING_POLICY_DECISIONS.md`.
- Fresh final DB `lekhaly_tx_codex_final`: all 66 migrations applied from empty. Full API Jest: 30 suites, 182/182 passed with PostgreSQL guard enabled; guarded transaction scenarios: 24/24, zero skips. Focused amount-return and tax/register cases passed. Prisma validate/generate, TypeScript, and API production build passed. Only disposable loopback PostgreSQL was accessed; `lekhaly_accounting` was not accessed.
- Still open: F01 intended-database preflight, connected browser/live acceptance for several P0 flows, full PM18 historical control-account audit, F10-F13 remaining matrix, F22/F23 disposition/custody, F32 reconciliation coverage, F33 broader security matrix, F35 cross-platform regression, and remaining party master/mobile groups. Policy-dependent supplier variance, non-saleable write-down, and FX posting work is not implemented pending approvals.
- The legacy `panVat` update alias now persists to `panVatNumber`; targeted PostgreSQL registration/company-profile regression passed after this fix. Final implementation commit: `f51de269`.
- Contract review found `taxRegistrationStatus` was accepted and persisted but omitted from both company-profile response selectors. Added it to `GET /auth/company` and `PATCH /auth/company` responses with a PostgreSQL regression assertion. Focused guarded scenario: 24/24 passed; full API suite: 182/182 across 30 suites, zero guarded skips; API TypeScript passed; production build passed on retry after an initial Windows `EPERM` removing generated `dist`. The first build attempt did not complete. `lekhaly_accounting` was not accessed.

## Sales invoice reversal acceptance — 2026-12-09

- Preserved the corrected posted Sales Invoice void workflow: it creates a numbered, posted reversal in the fiscal session containing the reversal date, inverses every original ledger line, restores stock ledger/layers and sold serial ownership, and marks the original voucher/invoice void without deleting history.
- Added an explicit existing-reversal guard and a database unique constraint on `Voucher.reversalOfVoucherId`, preventing duplicate reversals under concurrent requests. Invoice detail responses now expose both original/reversal links for permanent navigation. System-generated reversals remain non-voidable through the voucher service.
- Added a real disposable PostgreSQL acceptance case covering concurrent void requests, exact debit/credit inversion, posted reversal numbering, original void visibility, and one-to-one reversal linkage. `pnpm --filter lekhaly-api exec jest src/common/transactions/posting.postgres.spec.ts --runInBand`: 25/25 passed against `127.0.0.1:55432/lekhaly_tx_verify`; Prisma migrations applied successfully. API TypeScript, desktop TypeScript, and web TypeScript passed.
- Only the repository's disposable `lekhaly_tx_test_postgres` database was accessed. `lekhaly_accounting` was not accessed or modified. Broader inventory batch/serial, linked settlement, fiscal-lock, report-as-of, and nine-document-type matrix acceptance remains open and is not claimed as verified here.

## Fiscal-year voucher suffix correction — 2026-12-09

- Corrected legacy `80/81` suffix defaults for all voucher series. Active and newly created fiscal sessions now derive suffixes from their BS start/end dates (the current session displays `83/84`), while explicitly customized suffixes remain unchanged.
- Posting and reversal numbering normalize the legacy default at the backend boundary, and company/session configuration responses expose the derived suffix so purchase, return, receipt, payment, journal, contra, quotation, order, and reversal previews match sales invoices.
- Disposable PostgreSQL transaction suite rerun: 25/25 passed; API, web, and desktop TypeScript checks passed.

## Voucher numbering series lock — 2026-12-09

- Numbering changes are now rejected by the API after the first document is issued in that series. The guard covers prefixes, suffixes, and next-sequence values across invoices, purchases, returns, receipts, payments, journals, contra, reversals, and the related numbering series.
- Web and desktop numbering controls disable issued series and label them “locked”; backend enforcement remains authoritative for direct API callers.
- API, web, and desktop TypeScript checks passed.
- Follow-up correction: configuration now uses the active fiscal session's effective sequence (`max(company counter, session counter)`), so a payment or other voucher posted through the session locks its series even when the legacy company counter remains at 1.

## 2026-12-23 — VAT/TDS continuation on main

Continued in the existing `C:\Lekhaly` checkout on `main` at task start HEAD `0fa6c460`. Added explicit standard/zero-rated/exempt tax-code treatment and legal-reference metadata, export supply type/evidence fields on sales invoices, historical invoice/VAT/TDS snapshots, configurable TDS legal references/categories, and a mobile TDS register preview. Fixed ledger theme references and nullable PostgreSQL test totals.

Verification: Prisma validate/generate, API/web/desktop/mobile TypeScript checks, focused VAT/export/TDS unit tests, and API build passed. Final web/desktop builds and a final check pass are pending. No migration was applied and no database was contacted. Full remittance, certificate, GL reconciliation, and mobile tax-configuration work remain open; no legal rates or eligibility rules were invented.

Final verification update: API/web/desktop/mobile TypeScript checks passed. Prisma validate/generate passed. Focused VAT/export/TDS schema and service tests passed (9/9). API, web, and desktop production builds passed. The migration remains unapplied because no approved disposable test database was provided. Full TDS remittance/certificate and reconciliation acceptance is still open.

## VAT/TDS continuation checkpoint (2026-12-24)

Continued on existing `main` at task-start HEAD `0fa6c460`; no branch or directory was created. Added company-scoped TDS remittance and allocation records, certificate and match records, API routes, and accounting operations. Remittance creation serializes company-level allocation checks, supports partial amounts, reserves allocations against available TDS payable, and posts Dr TDS Payable / Cr Bank through `VouchersService`. Reversal uses the existing voucher reversal path; active remittance allocations block reversal of their source withholding vouchers. Certificate matching validates party, direction, posted payment/receipt source, and both certificate/source amount caps; it writes no GL entries.

Added a TDS-to-GL reconciliation endpoint with mapped-account differences and voucher drill-down. The existing VAT reconciliation now considers posted tax-account snapshots and lists GL drill-down rows. Added VAT input/output account snapshots to invoice tax/register rows and signed VAT register rows on voucher reversals. New migrations are additive. Historical mappings are not backfilled from current settings.

Mobile now exposes TDS rule listing/creation, payment-event rule configuration with explicit user-entered parameters, partial remittance from a posted withholding entry, remittance history/reversal, and TDS-to-GL reconciliation. The rule form does not select a statutory rate or legal timing by default. Credit-event withholding remains blocked pending the documented legal policy decision in `CODEX_ACCOUNTING_POLICY_DECISIONS.md`.

Verified: Prisma validate/generate; API/web/desktop/mobile TypeScript; focused VAT/TDS/invoice tests 34/34 across 4 suites; mobile reporting contract check 29 required reports; API, web, and desktop production builds. The desktop build emitted existing chunk-size warnings. No database was accessed. Migration apply, PostgreSQL-backed accounting/integration tests, browser workflows, and native-device workflows remain unverified. The configured database is `lekhaly_accounting` and was not accessed; only an authorized disposable database may be used for migration/integration work. TDS certificate management has API support but no dedicated client UI yet.

## VAT and purchase-cost continuation follow-up (2026-12-24)

- Rechecked the current `main` worktree at HEAD `0fa6c460` and preserved its existing mixed report/configuration work. No branch was created, no database was accessed, and no migration was applied.
- Re-ran the focused transaction-rules, invoice-service, and voucher-service suites: 3 suites / 57 tests passed. This replaces the earlier 34-test focused count above for those suites.
- Confirmed the mobile purchase action still creates a single account-level supplier voucher. It cannot yet enter item VAT treatment, supplier VAT evidence, customs-document VAT, or non-recoverable VAT capitalization. This is recorded as an open cross-platform gap rather than treating mobile purchase VAT as complete.
- Remaining acceptance gaps: disposable PostgreSQL migration/integration run after resolving migration history drift; the complete VAT scenario matrix including GL/register agreement and returns/reversals; browser and native-device workflow acceptance; mobile itemized purchase VAT workflow; client UI for TDS certificates; and manual review of legacy drafts containing VAT sundries. Credit-event TDS timing remains blocked pending an approved policy.
- No commit was created because the worktree contains broad existing unrelated changes and untracked archives; isolating a reliable intended-only commit is not currently possible without risking other work.

## Company TDS setup continuation (2026-12-24)

Implemented the company-level TDS setup flow on the existing `main` checkout. Added an explicit enable flag and company default payable/receivable control-account mappings with validation that mappings are same-company, active, postable, and liability/asset respectively. Disabling TDS hides setup, returns no active rules to transaction clients, and blocks new withholding voucher posts without changing posted history. Remittance and certificate history is not deleted.

Web and desktop configuration now show an enable/setup path, account mapping controls, a truthful empty verified-template library, and a custom-rule review path. New rules are inactive by default, custom rules require a legal reference, and an explicit activation action is guarded by company TDS enablement. Existing payment/receipt transaction previews remain the supported event flow; credit-event withholding remains blocked pending approved timing policy.

Verified Prisma schema validation and client generation, API production build, and web/desktop TypeScript checks. Added migration `20261224140000_company_tds_configuration`; it was not applied and no database was contacted. PostgreSQL integration, browser/mobile flows, and migration application remain unverified. `lekhaly_accounting` was not accessed.

TDS account mapping follow-up: Added an “Add ledger” action beside each company TDS account selector in web and desktop. It reuses the shared Chart of Accounts ledger dialog with liability or asset preselected and selects the created ledger in the matching field. Web and desktop TypeScript checks passed. No database was accessed.

TDS mapping selector refinement: Replaced the liability and asset native dropdowns with the shared searchable select and restyled the adjacent Add ledger actions with the existing emerald ledger-action theme. Web and desktop TypeScript checks passed.

TDS mapping UI correction: Removed the duplicate company receivable selector, retained one payable and one receivable control, and set both searchable menus to open directly below their triggers. Add ledger remains aligned to the right of each selector in the same row on desktop and uses the emerald ledger action style. Web and desktop TypeScript checks passed.

TDS selector follow-up: Explicitly removed the remaining native duplicate receivable dropdown. Each company mapping now has one searchable selector, with its green Add ledger action integrated inside the same bordered control on the right. Search menus stay below their trigger. Web and desktop TypeScript checks passed.

TDS action styling follow-up: Matched the Add ledger action to the supplied customer selector reference: solid emerald pill, uppercase label, plus icon, positioned inside the shared selector outline at the right. Web and desktop TypeScript checks passed.
## TDS rule workflow continuation (2026-12-24)

Reworked the web and desktop custom TDS rule editor into a guided three-step flow: applicability and who withholds, calculation settings with an illustrative live preview, then effective dates, legal reference, applicability categories, and the relevant payable/receivable mapping. Rule direction is selected through payer cards; rule codes are generated from the rule name. The active/inactive rule tabs now filter their respective lists, and newly created rules are routed to the inactive review list. The verified standard-template tab explicitly reports that no templates are available rather than supplying unverified rates. Credit-event timing remains disabled until its legal policy is approved.

Verified: web and desktop TypeScript checks passed. `git diff --check` passed. No API schema or migration changes were made, and no database, browser, or native mobile workflow was run. Mobile already has TDS rule/remittance screens, but this three-step configuration UI has not been ported to mobile. Party type/residency/VAT classification and threshold-period/threshold-excess behavior are not represented in the current rule model and remain unimplemented.


## Standard TDS template follow-up (2026-12-24)

Added one web and desktop standard TDS template for qualifying resident service-fee payments: 1.5%, FY 2083/84, Income Tax Act 2058 section 88(1)(4). It is sourced to the IRD withholding FAQ and links to the FY 2083/84 IRD rate notice. Using it opens the existing guided editor with an inactive draft; no rule is activated automatically. The card states that qualifying residency/VAT status and tax base need review because Lekhaly does not currently validate these party attributes. TypeScript/browser/database verification was not run for this small UI-only change; git diff --check passed. No database or migrations were touched.

## TDS master assignment and automatic settlement follow-up (2026-12-24)

Added payable/receivable rule assignments to customer/supplier parties and TDS applicability plus rule assignment to income/expense ledger accounts. Web and desktop master forms expose eligibility checkboxes and searchable active-rule selectors. Payment/receipt forms now select the matching assigned rule automatically, preview the base/rate/withheld/net amounts, show a read-only TDS ledger row, reduce the cash/bank side by the withheld amount, and add the mapped TDS payable/receivable entry. Mixed rule assignments are blocked with a split-voucher message. A configured minimum below the transaction amount results in no withholding. API draft validation now requires the rule to be assigned to the applicable party or ledger, and optional legal reference is no longer required to save a rule. TDS summary copy now explains payable withholding, customer-held tax credit, and net remittance in plain language. The rule date fields use the shared dual-calendar date input.

Verification: Prisma validate and generate passed; API build, web TypeScript, desktop production build, and mobile TypeScript passed; `git diff --check` passed. No unit/integration tests were run, no migration was applied, and no database was accessed. Browser/native workflow acceptance and posting reconciliation remain unverified. Existing `lekhaly_accounting` remains untouched. Desktop build reported existing dynamic-import and large-bundle warnings.

Scope note: Mobile payment/receipt screens still do not resolve party/ledger TDS assignments or preview and post the corresponding withholding lines. Mobile TDS configuration/report/remittance screens exist, but this automatic transaction workflow is not complete there. Do not treat the mobile typecheck as mobile workflow verification.

## Unified purchase, sales, other-income and settlement flow (2026-12-25)

Web and desktop supplier bill editors now support stock item, service item, expense account, and mixed bill lines. Expense account lines post to the selected expense ledger and do not create stock movement. Purchase VAT validation/register handling now accepts account-only taxed lines. Purchase Register data includes inventory and expense/service lines, supplier invoice reference/date, recoverable and non-recoverable VAT, and gross document totals.

Customer-withheld TDS on receipts now requires an explicit “customer actually withheld this amount” confirmation. Confirmed TDS reduces cash/bank received, debits the configured TDS receivable ledger, and may store an optional certificate/reference. API validation rejects unconfirmed receipt TDS lines. Existing purchase/sales documents and settlement allocations remain separate, so later settlement does not repeat revenue or expense.

Verification: Prisma validate/generate, API production build, web TypeScript check, desktop production build, focused VouchersService tests (30/30), and `git diff --check` passed. Desktop emitted existing Tauri dynamic-import and large-chunk warnings. Migration `20261225100000_receipt_tds_confirmation` was not applied; no database was accessed and `lekhaly_accounting` was not accessed.

Remaining: mobile purchase VAT evidence and TDS settlement workflow; a distinct accrued other-income document/report; Quick Expense supplier invoice evidence and complete VAT-register inclusion; full source-report/VAT/TDS/GL reconciliation matrix; browser/native mobile workflow acceptance. Credit-event withholding remains blocked pending approved legal timing policy. No tests were skipped and none are claimed passed beyond the focused unit suite.

## Mobile purchase bill parity continuation (2026-12-25)

Replaced the mobile single-account supplier purchase input with itemized stock/service and expense-account rows. Each row carries quantity and unit cost; users can mark VAT as actually shown by supplier evidence, select a configured tax code, and set recovery percentage. The payable is the gross document total while base debit and VAT details remain separated for the API purchase-cost and evidence checks. Added service/non-inventory items through the same item selector; backend inventory tracking remains authoritative.

Verification: `pnpm run typecheck` in `apps/mobile` passed. No native device workflow or API/database integration test was run. Existing backend and web/desktop verification from commit 9a95d71c remains documented above. Mobile receipt TDS confirmation and TDS settlement preview are still incomplete. No database was accessed.
