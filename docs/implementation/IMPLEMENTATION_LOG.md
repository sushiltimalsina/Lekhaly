# Implementation log

Append entries chronologically. Do not rewrite earlier results.

## 2026-12-16 — Day Book and ledger-book full-dataset exports

- Added repeatable-read server exports for Day Book and general, cash, bank, expense and account ledger books in CSV, XLSX and PDF. Exports query the full requested company/date/account/party dataset rather than the visible page, include totals and running balances, and reuse the report export encoders.
- Protected both export routes with `reports.view`, `export.pdf`, sensitive step-up and report-export audit metadata. Web/Desktop offer all three formats through the shared report UI; Mobile uses the same server PDF exports and its native save/share flow.
- Verification: isolated PostgreSQL reporting integration passed 22/22, including authorization/step-up checks and decoded Day Book CSV, ledger XLSX and PDF signature/content checks. Full API regression passed 264/264 tests across 39 suites. API build, Web TypeScript, Desktop production build, Mobile TypeScript and the focused Day Book browser suite (2/2) passed.
- Limitation: the shared PDF encoder rejects reports over 3,000 lines with an explicit error; CSV/XLSX exports are not page-limited. Search remains explicitly page-local and is not included in the exported dataset.
- Remaining: verify ledger-to-control-account reconciliation across clients; implement server-side search/filter totals and complete remaining report exports and Mobile report coverage. This verified slice is checkpointed locally; it is not pushed while the broader reporting task remains in progress.

## 2026-12-16 — Mainline reporting integration and verification

- Consolidated the ledger-book, day-book, cash-book, bank-book and Trading Account reporting paths with the existing mainline changes in the primary `C:\Lekhaly` workspace. Added focused Trading Account service coverage and browser coverage for Trading Account comparison filters and general-ledger running balances.
- Aligned quotation controller guards with the registered `voucher.preview` and `voucher.draft.edit` permissions after the API suite exposed the mismatch.
- Removed 14,981 tracked `node_modules` entries and 316 tracked API `dist` entries from the Git index only. The local dependency and compiled-output directories remain on disk; ignore rules cover those paths, TypeScript build metadata and Playwright output.
- Verification: API Jest 37 suites passed (215 tests); two database-guarded suites skipped (47 tests) because no qualifying disposable PostgreSQL URL was available. Report-center Chromium E2E passed 15/15. Prisma validation/generation and API/web/desktop/mobile typechecks passed.
- Remaining: rerun the guarded PostgreSQL integration suite against a disposable loopback database.

## 2026-12-08 — PM04 opening-detail settlement and live acceptance

- Implemented the approved policy for imported opening details: explicit invoice allocation takes priority, automatic allocation follows oldest due date, residual settlement reduces the unaged pool, authorized users can allocate directly to that pool, and excess remains classified as unapplied credit/advance. Detail imports remain subledger-only and do not create duplicate GL, revenue, expense or VAT entries.
- Verified the flow with the isolated PostgreSQL suite (17/17), focused party/voucher API unit tests (45/45), and authenticated routed web-to-live-API acceptance (1/1). The browser test reconciles a dated opening invoice, applies FIFO and direct-unaged settlement, and confirms remaining detail, unaged and source balances. All 63 isolated database migrations are applied and Prisma reports the schema up to date.
- The mocked routed party-directory/profile journey passed from a cold Next.js start; its test now allows up to 120 seconds for first compile and 30 seconds for route navigation. Web TypeScript check passed.
- Remaining: full live desktop/transaction browser coverage, PDF export and broader PM01-PM13/PM18 acceptance; F18/F19 advance application still needs balanced reclassification and audited reversal.

## 2026-12-08 — PM01/PM13 party statement CSV export

- Added date-scoped statement CSV export to routed web and desktop party profiles. Exports include separate AR/AP opening, unaged and closing balances plus movement rows; loaded API date bounds are used so an unrefreshed filter cannot misstate the exported period.
- CSV fields are quoted/escaped and formula-like text is neutralized. Desktop uses the existing Tauri save-file command with a browser-download fallback.
- Verification: web Chromium export test passed 1/1 and desktop party portal suite passed 3/3, both reading downloaded files to assert balances, dates and formula neutralization. Web and desktop TypeScript checks passed.
- Remaining: PDF statement export, full live desktop transaction journeys, broader portal and accounting acceptance.

## 2026-12-08 — PM11/PM12 party profile acceptance

- Wired the existing company-scoped duplicate-candidate endpoint into web and desktop party profiles. Candidate matches show the matched record and reason; no merge or role changes occur. API client response types are explicit, and lookup failures are surfaced.
- Added profile warnings when current gross trade receivables exceed the configured party credit limit; the displayed exposure includes opening receivables and is informational alongside the existing posting guard.
- Verification: mocked web party journey 1/1 and desktop party suite 3/3 assert duplicate warnings and credit-limit overage; web and desktop TypeScript checks passed.
- Remaining: create-time duplicate checks, broader live tenant/permission acceptance, and the zero-credit-limit posting edge require focused verification.
- Implementation commit: `c02dd0c3`.

## 2026-12-08 — PM04 unaged opening-balance reconciliation

- Implemented the approved policy for aggregate opening AR/AP: show remaining amounts separately from dated aging buckets; include them in profile exposure, directory balances, statements and open-balance lookup; exclude them from dated buckets and overdue totals; reduce them when customer receipts or supplier payments are allocated to the linked opening voucher.
- Made explicit as-of day filters inclusive through the full UTC calendar day and limited historical allocations by their creation date. Opening settlements use base-currency control-line amounts and exclude advance accounts.
- Added web/desktop routed profile aging panels and explicit unaged AR/AP presentation. No new GL postings or fabricated invoice/due dates are introduced.
- Verification: API build passed; party/voucher unit suites passed 31/31; guarded isolated PostgreSQL suite passed 17/17, including authenticated opening posting, customer/supplier opening settlement, aging/statement/open-balance and GL reconciliation; web profile journey passed 1/1 and desktop party portal 3/3 with mocked APIs; API/web/desktop typechecks passed.
- Remaining at that checkpoint: invoice-level opening-detail reconciliation was not yet implemented; see the later PM04 verification entry above.

## 2026-12-08 — PM09–PM15, PM12 and F16 continuation

- Added party invoice-level aging with configurable as-of date and current/1–30/31–60/61–90/over-90 buckets for AR/AP.
- Added party profile gross exposure, advance balances, open documents, overdue amounts and allocation-adjusted exposure on web and desktop.
- Added credit days and credit limits, with sales posting enforcement against actual trade-receivable exposure.
- Added warning-only normalized duplicate candidate lookup without merging records or changing roles.
- Added effective-date related-party metadata and profile fields for NAS 24 reporting preparation.
- Added document currency and exchange-rate fields to voucher drafts and base-currency conversion on posting. Focused party/voucher suites pass 26/26; API/web/desktop typechecks pass.

## 2026-12-08 — PM05/PM06 party balance classification

- Extended the authoritative party directory API with `asOf` reporting, separate customer/supplier advance balances, receivable/payable unapplied-credit balances, and gross/net fields. Added net-debit/net-credit/net-zero classification and server-side directory filtering.
- Added financial-position and balance fields to web/desktop party directory types and controls. Commercial role values remain unchanged; gross receivables and payables remain separate from advances and credits.
- Verification: focused party/account suites passed 15/15; API, web and desktop TypeScript checks passed. PostgreSQL migration/live acceptance for the PM04 opening slice remains pending on the isolated database.

## 2026-12-08 — PM07 party create/edit metadata

- Completed web/desktop party profile editing for tax registration status, credit days, and role-compatible receivable/payable control accounts. Existing create forms already support roles, PAN/VAT, registration status, credit days, and configured control accounts.
- Verification: party service suite passed 10/10 and web/desktop TypeScript checks passed.

## 2026-12-08 — PM04 party opening balance accounting

- Implemented a party opening-balance API and web/desktop profile action. Posting creates one balanced, posted opening journal in the active fiscal session, with separate trade receivable, trade payable, customer-advance and supplier-advance lines, an approved balance-sheet counterpart, opening date/reference/currency/exchange-rate snapshots, and a unique party opening-voucher link preventing duplicate posting.
- Added `customer_advance` and `supplier_advance` COA control purposes plus account-dialog choices and validation. The party opening form is available on web and desktop party profiles; it disables itself after a party opening voucher is linked.
- Focused verification: party/account unit suites passed 13/13; API, web and desktop TypeScript checks passed; Prisma Client regenerated successfully.
- Database verification remains pending: the configured `lekhaly_accounting` database was not modified. The isolated PostgreSQL migration was not applied because `psql` is unavailable and Prisma migration deployment remains blocked by the existing schema-engine environment issue.

## 2026-12-08 — F21 customs declaration references

- Added optional customs declaration number/date to purchase voucher drafts, with an additive SQL migration; connected web/desktop editors and purchase detail/print views. The integration test creates, edits, retrieves, posts and prints declaration data.
- Verification: guarded isolated PostgreSQL + print suites 14/14; API `tsc --noEmit` and web/desktop `tsc --noEmit` passed. Full API suite 23 suites/104 passed/13 skipped ran before this F21 test was added; rerun after following P0 code slices.
- Commit: `0c891f77`.

## 2026-12-08 — Browser E2E harness bootstrap

- Added Playwright to the web workspace and a reusable config plus login rendering smoke test. Installed Chromium and ran the real web server/browser test successfully (1/1). The sandbox first denied child process spawning; the authorized elevated run passed after fixing a Next CLI argument issue.
- This proves the harness works; transaction/refund browser journeys are still outstanding. Do not call the absent-harness issue a blocker now.

## 2026-12-07 — F20 landed-cost allocation safety

- Added duplicate/out-of-scope purchase-line rejection, remaining expense caps checked inside a serializable PostgreSQL transaction, decimal-only GL totals, and stock-layer lookup through goods-receipt lines. Allocations after any source-layer consumption are rejected to avoid misstating inventory/COGS.
- Verification: isolated PostgreSQL test reconciled receipt-backed source ledger and layer costs to the balanced adjustment voucher and rejected allocation after consumption; transaction suite 13/13. Inventory service suite 6/6 and API `tsc --noEmit` passed.
- Commits: `4264965a`, `c2e77645`.

## 2026-12-07 — Checkpoint reconciliation

- Read all six persistent implementation records. Reconciled the backlog/state next action and added F01 to unfinished work; execution state now enumerates every parent ID F01–F35 with an explicit status.
- Existing count reconciliation holds: 3 verified/core, 10 implemented-unverified, 5 in progress, 14 not started, and 3 blocked. F29–F31 remain in the unfinished list as blocked tasks.
- Next task remains F10: source-linked return requirements, historical snapshots, and print fields; then draft create/edit/persist/retrieve across six transaction pages.

## 2026-12-07 — F10 draft edit and retrieval integration

- Implemented: invoice draft editing now persists each line's `originalLineId`. Before this fix, editing a sales-return draft silently cleared its source-line link and posting then failed with “Each return line must identify a different item line on the original sale.”
- Integration coverage: isolated PostgreSQL now edits and retrieves sales invoice, sales return, purchase invoice, purchase return, sales order, and purchase order drafts; it asserts return source-line linkage and updated order due dates.
- Verification: the integration suite passed 8/8 after the regression fix. Full API suite remains 22 suites/100 passed/8 skipped. API, web, desktop and mobile typechecks passed.
- Exact next task: finish the six-form PAN/VAT/address/HS and historical snapshot field matrix, then verify web/desktop print and interactions. Follow with outstanding-balance due-date policy and P0 accounting reconciliation.

## 2026-12-07 — F11 HS snapshots, order print fields, and overdue balances

- Implemented: sales and purchase order detail/print views now include party address/PAN/VAT and item HS code where present. Order detail APIs now return imported HS metadata.
- Implemented: dashboard overdue balances now subtract actual settlement allocations per overdue invoice instead of capping invoice totals by the party-wide GL balance, preventing payments allocated to one invoice from hiding a separate overdue invoice and preventing current balances from marking a settled invoice overdue.
- Verification: isolated PostgreSQL transaction suite passed 9/9, including missing-HS rejection and original HS snapshot rendering on sales invoice/return and purchase invoice/return. Dashboard allocation-based overdue unit tests passed 3/3. Full API suite passed 22 suites, 101 tests, 9 skipped. API/web/desktop typechecks passed; mobile typecheck passed in the preceding checkpoint.
- Limitation: no web/desktop browser E2E harness is configured in this workspace; page interaction and print rendering still need a supported browser environment.
- Exact next task: finish F10/F11 conditional PAN/VAT/address/HS checks and six-form print audit, then verify settlement/refund frontend flows and accounting/VAT reconciliation. Do not access the configured accounting database; use only the isolated verification database.

## 2026-12-06 — PH3-MOBILE-RETURNS

- Files inspected: `apps/mobile/src/App.tsx`, existing voucher and invoice controllers/services, return editor, purchase return calculation.
- Files changed: `apps/mobile/src/App.tsx`; `docs/PHASE_3_IMPLEMENTATION_REPORT.md`.
- Reused: source-linked return endpoints, server-side remaining quantity logic, VAT credit note validation, idempotency headers, permission checks.
- Implemented: permission-aware direct posting of mobile sales returns and online financial-only purchase return source selection, draft creation, and authorized posting.
- Tests: `pnpm run typecheck` in `apps/mobile` passed. No integration/e2e environment run.
- Limitations: no physical mobile return, settlement integration, or actual DB posting verification from mobile.
- Next: F02 settlement allocations.

## 2026-12-07 — F02/F03 settlement allocation layer

- Files inspected: Prisma voucher/party/account models; `VouchersService` control-account normalization and posting lock; web/desktop invoice and return detail screens.
- Files changed: Prisma schema and `20261206180000_voucher_settlement_allocations` migration; voucher allocation DTO/controller/service; OpenAPI; focused service tests; web/desktop voucher API clients and allocation panels; sales, purchase, sales-return and purchase-return detail pages; persistent execution records.
- Reused: posted receipt/payment vouchers, party control-account lines, company posting lock, idempotency service, tenant/permission guards. Allocation links existing GL postings and creates no duplicate journal entry.
- Implemented: base-currency-only allocation for posted, same-party docs; opposite party-control balances; valid receipt/payment/credit-note pairings; source and target remaining capacity; idempotency; company lock; open balances and allocation history; web/desktop allocation UI.
- Tests: focused `vouchers.service.spec.ts` passed 13/13; API, web and desktop TypeScript checks passed. Prisma format/generate passed.
- Error: API TypeScript initially rejected property access on a JSON-or-object return union in a test; changed assertions to `toMatchObject`. Prisma migration diff failed with `spawn EPERM`; this is an environment/tool process failure, not a schema assertion.
- Limitations: PostgreSQL migration/integration verification pending; settlement voucher creation is still separate from allocation; mobile allocation UI, integrated multi-tender creation, auto-FIFO allocation are pending.
- Next: finish desktop typecheck, then F04 actual receipt/payment allocation and isolated PostgreSQL verification.

## 2026-12-07 — F04 mixed tender and PostgreSQL checkpoint

- Files changed: `apps/api/src/common/transactions/posting.postgres.spec.ts`; verification matrix and cumulative report.
- Implemented/verified: added a PostgreSQL scenario that posts a receipt with cash and bank GL lines, allocates it against an invoice, and confirms both vouchers remain balanced. Existing scenarios cover sales/purchase partial allocations, return credits, refunds, excess prevention, and competing allocation requests.
- Verification: isolated PostgreSQL transaction suite passed 6/6. Focused voucher tests (13/13) and API/web/desktop typechecks passed at the preceding checkpoint.
- Limitation: receipt/payment creation remains the existing separate workflow; the new panels allocate posted documents. Prisma migration CLI remains unavailable with `spawn EPERM`; isolated SQL migration and PostgreSQL feature tests passed.
- Exact next task: F04 connect receipt/payment creation to invoice and purchase allocation flow; then complete F09 due-date scenario coverage and F10 mandatory/conditional field enforcement.

## 2026-12-07 — F04/F09 completion checkpoint; F10 started

- Files changed: web/desktop settlement panel and receipt/payment draft pages; PostgreSQL transaction integration test; backlog, verification, state, and summary records.
- Implemented: document panels now link to prefilled receipt/payment drafts with the party control line and current open amount. User selects the actual cash/bank account, posts the draft through the established voucher workflow, then allocates it. Added PostgreSQL checks for mixed cash/bank tenders, due-date derivation from customer/supplier credit days, and rejection of dates before the document date.
- Verification: full API suite passed (97 passed, 6 skipped); isolated PostgreSQL transaction suite passed 7/7; API, web, desktop typechecks passed. `git diff --check` found no whitespace errors (Git emitted line-ending notices for preexisting/generated files).
- Exact next task: F10 inspect six document schemas/services and close the highest-risk mandatory/conditional field gaps with focused backend tests, then ensure web/desktop input and print paths match.

## 2026-12-07 — F10 item/service and unit field enforcement

- Files inspected: approved final directive field matrix; invoice, sales order and purchase order DTO/service validation; current order and transaction tests.
- Files changed: invoice DTO/service; sales and purchase order DTO/service; transaction rule tests; PostgreSQL integration assertions; backlog, verification matrix, execution state and cumulative report.
- Implemented: sales invoice lines must identify a catalog item/service; selected sales invoice items require a unit; omitted descriptions are populated from the selected item's name and persisted. Sales and purchase order lines must identify an item/service and the item must have a unit. Existing frontend item selectors remain the source for these catalog fields.
- Verification: full API suite passed (22 suites, 100 passed, 7 skipped); focused transaction-rule/order tests passed 27/27; isolated PostgreSQL suite passed 7/7; API/web/desktop typechecks passed.
- Failure corrected during verification: PostgreSQL posting passes stored quantity as Prisma Decimal, while the validation input type initially accepted only number; propagated quantity into the posting reference check and widened the internal validation type to `number | Prisma.Decimal`. PostgreSQL suite and API typecheck passed after correction.
- Limitations: F10 remains partial. Purchase invoice, both returns, six-form print, and web/desktop E2E field behavior still need auditing. New order-item unit validation has service/DTO regression coverage but no dedicated PostgreSQL order-creation test yet.
- Exact next task: audit purchase invoices and returns for required descriptions/units without rejecting legitimate charge/sundry lines; verify inherited snapshots and print rendering.

## 2026-12-07 — F10 purchase item and return snapshot enforcement

- Files inspected: `purchase-return.ts`, invoice sales-return calculation, voucher reference validation, and isolated PostgreSQL transaction scenarios.
- Files changed: voucher validation/posting handoff, purchase-return and sales-return source description inheritance, PostgreSQL assertions, verification matrix and execution checkpoint.
- Implemented: purchase voucher item lines require a unit and positive quantity; missing descriptions are filled from the catalog item. Sales and purchase returns inherit descriptions from the original document snapshot when the original line description is empty. Charge and sundry lines without catalog items remain supported.
- Verification: isolated PostgreSQL transaction suite passed 7/7, including item-unit, due-date, settlement, refund, return description and balanced GL scenarios. API typecheck passed. Full API suite (100 passed, 7 skipped) and web/desktop typechecks passed immediately before this final small API validation change.
- Failure corrected: initial posting verification omitted stored line quantity when invoking purchase item validation, causing false missing-quantity rejections. The posting handoff now passes the persisted quantity as Prisma Decimal and the internal validator accepts Decimal safely. A test assertion was also moved to the invoice retrieval response because the post result does not include item rows.
- Limitations: F10 still lacks full six-form header, editing, print and frontend E2E verification. Existing required/conditional rules are only partially audited.
- Exact next task: finish mandatory/conditional header-field parity, draft retrieval/edit behavior and six-form print audit; then complete F11 PAN/VAT/address/HS verification.

## 2026-12-07 — F10 order description population

- Files changed: `apps/api/src/modules/sales-orders/sales-orders.service.ts` and `apps/api/src/modules/purchase-orders/purchase-orders.service.ts`.
- Implemented: order preparation now loads the validated company catalog item and fills an omitted line description with the item's name, while preserving an entered description. Existing unit and item requirements remain authoritative.
- Verification: API TypeScript check passed; sales and purchase order service suites passed 4/4. These changes reuse order detail's catalog item lookup and do not post accounting entries at order creation.
- Limitation: no dedicated PostgreSQL order creation scenario or browser E2E was run; F10 remains in progress.
- Exact next task: complete mandatory/conditional header fields, draft retrieval/edit behavior, and print coverage for all six document types.

## 2026-12-07 — F10 order due dates and invoice method enforcement

- Files inspected: sales/purchase order DTOs, services, shared web/desktop editors, order detail views, invoice posting services and payment method model.
- Files changed: Prisma schema and additive `20261207190000_order_due_dates` migration; sales/purchase order DTOs/services; web/desktop order API types, editors, and detail views; invoice/voucher post validation; unit and PostgreSQL tests; persistent checkpoint records.
- Implemented: optional nullable AD/BS due dates now persist on sales and purchase orders, are rejected when before the order date, appear in web/desktop forms and detail views, and survive retrieval. Conversion carries an order due date to an invoice only when it is not before the new invoice date. Sales/purchase invoice posting requires a selected method, with inactive/cross-company purchase method IDs rejected at draft/update validation. These methods classify the document; actual tender cash/bank accounting still comes from posted receipt/payment vouchers and allocation.
- Migration/test database: additive SQL applied only to `lekhaly_tx_settlement_alloc_20261207`; isolated PostgreSQL test proves order create/get, earlier-date rejection, and order creation does not create a GL voucher.
- Verification: PostgreSQL transaction suite passed 8/8; full API suite passed (22 suites, 100 tests, 8 skipped); API/web/desktop typechecks passed.
- Verification correction: first full API regression found a purchase voucher unit fixture without a required payment method. Updated the fixture to model the selected method. Focused voucher tests and subsequent full API regression passed.
- Limitations: F10 remains in progress; complete six-form conditional headers, edit/retrieval matrix, print layouts, and web/desktop E2E are not finished. Official Prisma deploy still hits `spawn EPERM` in this environment.
- Exact next task: audit required/conditional header and edit/retrieval behavior on all six forms, then add due-date and field coverage to applicable print outputs.

## 2026-12-07 — F10 mobile method parity and invoice due-date printing

- Files changed: `apps/mobile/src/App.tsx`, `apps/api/src/modules/pdf/transaction-print.ts`, `apps/api/src/modules/pdf/pdf.service.ts`, and `apps/api/src/common/transactions/posting.postgres.spec.ts`.
- Implemented: mobile sales invoice and purchase bill now require a configured payment-method classification before saving; payload includes it for purchase bills. Shared transaction print output now includes AD/BS due dates for sales invoices and purchase vouchers.
- Verification: mobile typecheck passed; API PDF/transaction unit tests passed 25/25; isolated PostgreSQL transaction suite passed 8/8, including assertions that sales and purchase due dates render in printed output.
- Limitations: order detail screens already show due dates and browser printing uses those details, but no browser E2E is available here. Full six-form required/conditional header and edit/retrieval audit remains open.
- Exact next task: continue F10 across the six document types: document required/conditional header matrix and verify draft edit/retrieval, then audit print content beyond due dates.

## 2026-12-07 — F10 active method enforcement and regression checkpoint

- Implemented: sales invoice preview/post now validates payment method is active in the current company, matching purchase invoice enforcement.
- Verification: PostgreSQL transaction suite passed 8/8 including inactive-method rejection; full API suite passed 22 suites and 100 tests (8 PostgreSQL tests skipped in that broad run); mobile typecheck and API typecheck passed; isolated PostgreSQL suite separately enabled and passed.
- Additional matrix coverage: the same PostgreSQL flow now proves a taxable invoice draft cannot post without buyer billing address; it posts after the party address is restored. Historical party identity remains covered by the print snapshot assertion in the return scenario.
- Exact next task: finish F10/F11 PAN/VAT/address/HS conditions and six-form print audit; continue settlement/refund web/desktop E2E and extend F13 reconciliation to purchase/payable balances and VAT.

## 2026-12-07 — Resumption checkpoint update

- Reconciled the six persistent records: F01 remains unfinished and all 35 parent groups now have explicit status entries. Current counts are 3 verified/core, 10 implemented-unverified, 6 in progress, 13 not started, and 3 blocked.
- Latest verification after this continuation: full API 22 suites/101 passed/10 skipped; isolated PostgreSQL transaction suite 10/10; API typecheck passed; API root E2E smoke 1/1 passed on the isolated DB. Web, desktop and mobile typechecks passed after their latest changes.
- Exact next task: finish F10/F11 conditional PAN/VAT/address/HS and six-form print coverage, then verify settlement/refund web/desktop flows and extend F13 reconciliation across purchase/payable balances and VAT.

## 2026-12-07 — F10/F11/F13 continuation and checkpoint reconciliation

- Read all six persistent implementation records. Execution state now tracks parent task IDs F01–F35 individually, includes F01 in unfinished work, and aligns its next action with the backlog. Reconciled counts are 3 verified/core, 10 implemented-unverified, 6 in progress, 13 not started, and 3 blocked.
- Fixed an F10 bug found by draft edit coverage: invoice draft updates were dropping sales-return line `originalLineId`; editing then made the return unpostable. Edit/retrieve coverage now exercises all six transaction forms in PostgreSQL.
- F11 coverage now proves imported goods without HS codes cannot post, and the original HS value survives catalog edits and prints correctly on sales invoices, sales returns, purchase invoices and purchase returns. Sales/purchase order printable details now show party identity and HS fields when present.
- F09 dashboard overdue values now sum each overdue invoice's remaining balance after allocation. Unit and PostgreSQL tests cover settled, partially settled, and not-yet-due invoices.
- F13 PostgreSQL coverage compares the sales-return customer statement to the AR GL balance and the net output VAT register to the output-tax GL balance.
- Verification: isolated PostgreSQL suite passed 10/10; dashboard tests passed 3/3; full API suite previously passed 22 suites/101 passed/9 skipped; API, web, desktop and mobile typechecks passed. API root smoke E2E passed 1/1 using isolated local PostgreSQL. No browser E2E harness is configured.
- Exact next task: complete the conditional PAN/VAT/address/HS matrix and six-form print audit, then verify settlement/refund frontend behavior and extend F13 reconciliation across purchase/payable balances and VAT.

## 2026-12-07 — F10 mobile invoice due dates

- Implemented: mobile sales invoices, purchase bills, sales orders and purchase orders can now set or clear an optional due date; AD and BS values are sent with the draft. The forms block a due date earlier than the document date, with API validation still authoritative. Quotations do not expose the field.
- Verification: `apps/mobile` typecheck passed. API due-date derivation, rejection, persistence, retrieval and print behavior are covered by the isolated PostgreSQL suite (8/8).
- Limitation: mobile UI behavior has not been exercised in an E2E/device run. F10 remains in progress.
- Exact next task: document required/conditional header behavior and draft edit/retrieval across all six forms; continue print audit beyond due dates.

## 2026-12-07 — F10/F11 print audit continuation

- Print output now labels sales identities as Seller/Customer and purchase identities as Supplier/Purchaser. Added a renderer regression covering addresses, PAN/VAT identifiers, AD/BS due dates, HS code, escaped party content and totals.
- Verification: focused print test passed 1/1; API `tsc --noEmit` passed. Shared renderer is used by sales invoice/return and purchase invoice/return (four document kinds); order screens use browser print and remain unverified.
- Exact next task: complete the conditional registration/address/HS matrix and validate print content for all six forms, then continue settlement/refund UI and purchase-side F13 reconciliation.

## 2026-12-07 — F13 purchase reconciliation continuation

- Added isolated PostgreSQL reconciliation assertions after a partially returned taxable purchase: supplier payable party-ledger ending balance equals the remaining payable, and net input VAT register equals the input VAT control-account balance.
- Web/desktop settlement panel review confirmed the correct receipt/payment class is prefilled with party and outstanding amount; allocation remains a separate action after posting. No browser E2E harness is configured.
- Verification: isolated transaction integration suite passed 10/10 on `lekhaly_tx_settlement_alloc_20261207`; API typecheck passed. Initial invocation was rejected by its safety guard because the disposable DB name environment variable was missing; corrected invocation used only the isolated DB.
- Exact next task: complete F10/F11 conditional registration/address/HS matrix and order print coverage; then exercise settlement/refund screens where a browser E2E harness is available.

## 2026-12-07 — F10 order print identity coverage

- Sales/purchase order detail APIs now return company name, address, PAN and VAT. Web and desktop order print views show issuer/purchaser identity fields alongside party identity and item HS codes.
- Verification: sales/purchase order service tests passed 4/4; isolated PostgreSQL transaction suite passed 10/10 with company identity retrieval assertions; API, web and desktop typechecks passed.
- Exact next task: finish the conditional PAN/VAT/address/HS rules matrix and any remaining print-field gaps, then run settlement/refund frontend E2E if an executable browser harness is available.

## 2026-12-07 — F11 imported HS minimum digits

- Posting now rejects imported goods whose HS value contains fewer than four numeric digits; labels and registration code formatting are ignored when counting digits. Web and desktop item forms state the requirement. The catalog retains the full code for print and historical snapshots.
- Basis: IRD VAT Rules Rule 17, consolidated Rules page and Schedule 5 requirements (official sources: https://ird.gov.np/category/valueaddedtaxrules/ and https://ird.gov.np/public/pdf/1365577538.pdf).
- Verification: conditional validation tests 23/23, isolated PostgreSQL integration 10/10, and API/web/desktop typechecks passed.
- Exact next task: complete remaining PAN/VAT/address conditional cases and historic return identity matrix, then continue frontend settlement/refund verification and remaining P0 checks.

## 2026-12-07 — F11 transaction-time identity enforcement

- Taxable sales posting now validates issuer and customer identifiers against explicit registration statuses after the full-tax-invoice address check. Taxed purchase posting validates purchaser and supplier identifiers; return postings continue using source identity snapshots.
- Verification: isolated PostgreSQL and conditional-rule suites passed 33/33; full API regression passed 23 suites, 102 tests (10 skipped); API typecheck passed.
- Remaining: audit historical source identity for supplier returns and conditional party/address exceptions across all six pages; settlement UI E2E remains without a browser harness.

## 2026-12-07 — F11 purchase return identity snapshot

- Extended the purchase return integration case to change the supplier and purchaser master identities after posting, then verify the debit-note print retains the original supplier/company identity snapshots.
- Verification: isolated PostgreSQL transaction suite passed 10/10; API typecheck passed.
- Exact next task: finish document-specific PAN/VAT/address matrix and execute available web/desktop settlement flows; then continue outstanding P0 migration and end-to-end checks.

## 2026-12-07 — F01 read-only SKU preflight

- Added `apps/api/prisma/preflight/duplicate-item-sku.sql` to report existing duplicate `(companyId, sku)` groups before the historical unique-index migration. It is read-only and lists item IDs for review.
- Verification: the exact SQL file ran in the isolated PostgreSQL transaction suite and returned no duplicate groups; suite passed 11/11 and API typecheck passed. No configured or production database was queried.
- Limitation: this does not establish whether a separate existing deployment contains duplicates; run the preflight against that target only within its authorized migration process.

## 2026-12-07 — F10 conditional identity/address regression

- Extended isolated PostgreSQL transaction coverage for missing company address on a taxable sales invoice and missing PAN for a buyer explicitly classified PAN registered. Earlier cases cover missing VAT IDs for registered issuer, customer and supplier, plus customer-address rejection.
- Verification: isolated PostgreSQL transaction suite 11/11 and API typecheck passed.
- Exact next task: finish review of conditional fields across all six transaction forms and continue any executable P0 integration work.

## 2026-12-07 — F11 purchase VAT invoice address evidence

- Recoverable input VAT now requires both supplier and purchaser addresses to be recorded, in addition to registration status, supplier VAT invoice reference and date. Zero-recovery lines do not gain these new address restrictions.
- Verification: isolated PostgreSQL verifies missing supplier/purchaser address rejection and restored valid purchase/return posting; suite 11/11 and API typecheck passed.
- Basis: IRD VAT Rules Rule 17 Schedule 5 calls for seller and buyer address fields (official consolidated rules PDF: https://ird.gov.np/public/pdf/1365577538.pdf).

## 2026-12-07 — F11 statutory item descriptors

- Added optional product type, size, model and brand to item records, create/edit APIs, web/desktop item forms, transaction snapshots and print lines. Sales/purchase order detail print views show the same item descriptors and HS code.
- Added an additive Prisma migration and applied the exact SQL through the guarded isolated PostgreSQL test setup. Regression verifies all four document kinds retain the original descriptors and HS code after catalog edits.
- Verification: Prisma client generation and API typecheck passed; item create/edit service persistence and four document print snapshots passed in PostgreSQL + print tests 13/13; web and desktop typechecks passed.
- Remaining: verify imported item descriptors are populated from import declaration evidence; the current catalog does not yet store the declaration number or source document.

## 2026-12-07 — PM03/PM05 configurable trade controls and party balances

- Added COA control-purpose classification (`general`, trade receivable, trade payable), additive migration/backfill, account-editor purpose selection and service validation. Invoice/voucher mappings now resolve by purpose rather than fixed 1121/3111 codes.
- Party directory balances now sum only posted lines on purpose-classified trade control accounts, keeping AR and AP separate and excluding unrelated party-tagged journal lines. Web and desktop customer/vendor lists now use live server-filtered pages and show distinct trade balances with loading/error/empty states; fabricated sample data and fixed KPI totals were removed.
- Verification: Prisma generate and API/web/desktop TypeScript checks passed; focused party/account tests 12/12; full API unit suite 108 passed/14 skipped; guarded local PostgreSQL transaction suite 14/14, including custom AR mapping, invoice posting, party balance and unrelated journal exclusion.
- Added Customer/Supplier/Both role choice and purpose-filtered control-account selectors to customer/vendor create forms on web and desktop; mapping IDs flow to the validated party API.
- Remaining: PM01 profile/edit/statement actions, PM03 complete posting-path audit, PM04 proper opening-balance accounting, and PM05 advances/unapplied credits/as-of overdue summary. Non-persisted opening-balance inputs were removed from web/desktop forms to prevent misleading entry; F01 and all unfinished F groups remain tracked.

## 2026-12-07 — PM01/PM13 party profile and trade statement

- Added a tenant-scoped party statement endpoint over posted trade-control voucher lines. It supports date ranges, separate receivable/payable opening and closing balances, and chronological movements; unrelated party-tagged accounts are excluded.
- Added profile editing and statement views to web and desktop; the web directory-to-profile-to-statement Chromium journey passes.
- Verification: API/web/desktop TypeScript checks passed; guarded PostgreSQL transaction suite 14/14 verifies custom AR invoice statement closing balance and unrelated journal exclusion; Playwright party-directory browser journey 1/1 passed.
- Remaining: statement export/confirmation and full settlement/refund browser journeys; F04-F08 UI E2E remains the next P0 path.

## 2026-12-07 — F04/F06/F07 settlement browser coverage

- Added Chromium journeys for sales invoice receipt allocation, remaining-balance prefilled receipt link, purchase invoice supplier payment allocation, sales-return refund payment allocation, and purchase-return refund receipt allocation.
- Browser assertions verify source/target IDs, allocated amount and success state. The browser tests stub API responses; accounting correctness remains separately verified in guarded PostgreSQL integration, including mixed cash/bank and partial allocation.
- Verification: sales/purchase allocation E2E 2/2; return/refund E2E 2/2. Party profile/statement E2E 1/1 remains passing.
- Remaining: mixed-tender UI, actual receipt/payment create-post-allocation through real API, desktop E2E, and unapplied-credit UX (F05/F08).

## 2026-12-07 — PM04 opening-balance input safety

- Removed opening-balance amount/type inputs from web and desktop party forms and quick-create dialogs because the party API did not persist them or create balanced opening vouchers. The create-party client types no longer imply those values are accepted.
- PM04 remains NOT_STARTED: implement dated, balanced, idempotent AR/AP and advance opening vouchers before restoring an opening-balance UI.
- Verification: web and desktop typechecks passed; `git diff --check` is clean.

## 2026-12-07 — F05 mixed-tender editor verification

- Added a Chromium receipt-editor journey that selects cash and bank tenders, splits a 100.00 receipt into 40.00 + 60.00, and confirms a balanced 100.00 party credit.
- Fixed the shared searchable ledger picker in web and desktop to open above its anchor when the remaining viewport space is too small.
- Verification: mixed-tender browser journey 1/1; API/web/desktop typechecks passed. Actual posting remains covered by the guarded PostgreSQL mixed-tender integration case.
- Remaining: real API draft/post E2E and desktop browser workflow.

## 2026-12-07 — F08 customer and supplier credit allocation browser coverage

- Expanded return settlement journeys to apply customer credit notes against open sales invoices and supplier credit notes against open purchases. Assertions cover selected source/target, amount, API request and saved state.
- Verification: Chromium settlement-return suite 4/4 passed; API responses are mocked, while allocation balances and accounting posting remain covered by guarded PostgreSQL integration.
- F08 remains IMPLEMENTED_UNVERIFIED pending real-API browser allocation and balance/reporting acceptance. Next: real API receipt/payment draft→edit/retrieve→post→allocate journey (F04/F05). F01 remains explicitly unfinished.

- Regression after the F08 browser addition: full API suite passed 23 suites / 108 tests, with 14 skipped. No DB was used.
- Web and desktop TypeScript checks both passed after the settlement E2E addition.

## 2026-12-07 — F04 authenticated settlement API integration

- Extended the guarded local PostgreSQL transaction suite to call the authenticated voucher HTTP API: create/edit/retrieve/post/allocate a receipt against a posted sales invoice and a payment against a posted purchase, retrieve each party's open balance and verify allocation history and balanced GL vouchers.
- Verification: isolated `lekhaly_tx_settlement_alloc_20261207` PostgreSQL transaction suite passed 15/15; API `tsc --noEmit` passed. The first run exposed a mistaken test expectation about the allocation-list response shape; corrected it to assert the endpoint’s actual array response and reran green.
- F04/F05 remain IMPLEMENTED_UNVERIFIED pending browser-to-real-API and desktop UI flows. F01 remains unfinished; production database was not accessed.
- Follow-up regression: the same guarded PostgreSQL suite passed 15/15; the full API unit suite passed 23 suites / 108 passed / 15 skipped.

## 2026-12-07 — F04/F05 desktop settlement draft UI

- Added a Playwright configuration and npm script for the desktop Vite app; Chromium verifies that the receipt and payment editors each save a balanced two-line draft with the expected customer AR/supplier AP control line and navigate to the saved draft ID.
- Guarded the Tauri close-window hook against browser preview environments where `getCurrentWindow()` throws synchronously because the native bridge is absent.
- Verification: desktop browser journeys 2/2; web and desktop TypeScript checks passed. Browser API endpoints are mocked; live accounting behavior remains verified by authenticated HTTP integration on isolated PostgreSQL (15/15).
- Remaining: browser-to-live-API end-to-end and desktop detail posting/allocation journey; then F10/F11 six-form field/print closeout and the remaining P0 gates. F01 remains unfinished.

## 2026-12-07 — F04/F05 desktop posting/allocation and F10 order line validation

- Expanded desktop Chromium coverage to post a customer receipt, allocate it to a sales invoice, post a supplier payment, and allocate it to a purchase invoice. The desktop suite passed 3/3 when serialized; running all three browser workers concurrently produced a UI allocation timeout, so its Playwright config now uses one worker for stable execution.
- Extended guarded PostgreSQL order scenarios: sales and purchase orders reject catalog items with blank units without persisting an order; omitted descriptions inherit the catalog item name. Existing due-date create/edit/retrieve and no-GL assertions remain in the same test.
- Verification: isolated PostgreSQL transaction suite 15/15; API typecheck passed; desktop Chromium 3/3; web typecheck passed after desktop E2E changes. Browser API is mocked; database posting is verified by the authenticated HTTP integration suite.
- Active task moves to F10 six-form header validation and print coverage. Browser-to-live-API joint run remains a verification gap; F01 remains unfinished.

## 2026-12-07 — F10 draft persistence and six-document print checkpoint

- Authenticated HTTP PostgreSQL coverage now creates, edits and retrieves sales invoice, purchase voucher, sales return, purchase return, receipt and payment drafts. The isolated transaction suite passed 15/15; configured accounting DB was not accessed.
- Added Chromium checks for sales and purchase order detail print actions; 2/2 passed serially. Together with existing guarded PostgreSQL snapshot assertions for sales/purchase invoices and returns, all six print paths are exercised. F14 remains in progress until order print markup/field output parity is asserted.
- Initial package-script invocation accidentally ran the full web suite with eight workers and all 11 failed under resource contention/timeouts; rerunning only the new spec serially passed 2/2. Do not treat the parallel run as product regressions. Playwright artifacts are left untouched.
- Remaining: F10 header visibility and F11 six-page conditional identity audit, joint browser-to-live-API settlement flow, F12/F13 broader integration/reconciliation, F01 safe migration preflight/verification. F01 remains in pending task IDs.

## 2026-12-07 — F10 sales payment-method validation parity

- Corrected the web and desktop sales editors to validate the selected payment-method ID, which is the value submitted to the API, instead of checking only the display name. Purchase editors already validated the ID.
- Verification: web and desktop `tsc --noEmit` passed. This closes one header-validation inconsistency; full six-form UI field visibility and conditional identity audit remains open.

## 2026-12-07 — F14 order print field verification

- Strengthened sales and purchase order Chromium coverage to emulate print media and assert persisted company/party identities, addresses, PANs, due date, line description, HS code, total and the print action.
- Verification: focused Chromium order-print suite passed 2/2 serially. Together with the guarded PostgreSQL snapshots for sales/purchase invoices and returns, F14 now has evidence for all six document outputs and is marked VERIFIED. The F10 six-form header and F11 broader frontend identity audit remain open.

## 2026-12-07 — F11 distinct PAN/VAT presentation on returns

- Updated web and desktop sales/purchase invoice selectors and shared return editors to show PAN and VAT as separate values when both are present, retaining the existing missing-ID fallback.
- Verification: Chromium sales-return and purchase-return identity checks passed 2/2 for both IDs and address. Web and desktop typechecks passed. Invoice editor browser parity and the broader six-form audit remain open.

## F11 invoice and return identity E2E

- Extended Chromium coverage to select customer/supplier parties in sales and purchase invoice editors as well as source parties in both return editors.
- Verification: all four invoice/return editor journeys display separate PAN, VAT and address values (4/4); web `tsc --noEmit` passed. Remaining F11 work includes conditional registration behavior and HS UI parity across the six transaction page families.

## F11 imported HS selector parity

- Added imported item HS code to sales and purchase invoice item-selector detail text on web and desktop. HS code remains optional for unclassified/domestic items; existing backend validation continues to enforce declared imported-item codes.
- Verification: Chromium sales/purchase invoice selectors find and display HS `8471.30`; combined invoice/return identity-and-HS suite passed 4/4. Web and desktop TypeScript checks passed. Six-form conditional validation remains open.

## F11 imported HS posting preflight continuation

- Added matching web and desktop sales/purchase invoice preflight checks. Posting is blocked with the offending line number when a catalog item is classified as imported goods and has fewer than four numeric HS digits; draft save and backend validation remain intact.
- Verification: web and desktop `tsc --noEmit` passed; Chromium invoice/return identity and HS selector suite passed 4/4. Existing isolated PostgreSQL transaction coverage verifies backend missing-HS rejection. The preflight's dedicated browser assertion and six-form conditional field matrix remain unfinished.
- Exact next task: complete F10/F11 conditional field and draft/post matrix across six transaction forms, including missing-HS preflight browser assertion. Then complete joint browser-to-live-API settlement, F12/F13 reconciliation, and F01/F15 safe migration verification. F14 is VERIFIED; preserve F01 and all 35 parent task IDs; never access configured accounting database.
- Follow-up: fixed the browser fixture to select the mandatory payment method and sales type and enter quantity. The full focused Chromium suite now passes 5/5, including imported-goods HS preflight rejection before any draft request. Desktop preflight browser proof and the six-form field matrix remain open.
- Desktop verification: the imported-goods/incomplete-HS sales invoice case passed 1/1 in the desktop Chromium harness and also verified no draft request was sent. The six-form mandatory/conditional field matrix remains the next task.

## Desktop routed purchase invoice audit

- Browser inspection exposed duplicated desktop implementations: `/purchase/create` renders `src/pages/purchase/create.tsx`, not the similarly named app component. The routed page lacked selected-supplier PAN/VAT/address display, imported-HS selector detail, and pre-post HS validation; its vendor picker also placed options below the viewport.
- Fixed the routed page with visible supplier identity, imported HS selector detail, the same pre-post guard as other invoice editors, and a viewport-aware picker. Kept the corresponding app component picker viewport-aware for purchase-order routes.
- Verification: desktop Chromium identity/HS suite passed 5/5, including all four identity-bearing invoice/return forms, purchase selector HS visibility, and purchase no-draft rejection; separate desktop sales preflight passed 1/1. Web and desktop `tsc --noEmit` passed.
- Regression: the existing desktop receipt/payment draft and posting/allocation suite plus sales HS guard passed 4/4 after the picker change.
- Exact next task: complete the conditional header and draft/post matrix across sales/purchase invoices, sales/purchase returns, receipts and payments, including PAN/VAT registration and VAT-evidence conditions plus due-date policy. Then proceed through live-API settlement, F12/F13 reconciliation and F01/F15 safety checks. F01 remains unfinished; preserve all 35 parent IDs and do not access the configured accounting database.

## F10 draft/post conditional validation continuation � 2026-12-07
- Moved posting-only payment-method validation out of payload builders in web/desktop sales editors and web/routed desktop purchase invoice editors; drafts can be persisted without a payment method. Purchase invoice and alternative evidence fields remain conditional and are checked before posting. Routed desktop purchase page now omits invoice-only VAT and supplier invoice data for alternative evidence.
- Verification: web/desktop pnpm exec tsc --noEmit passed; web identity/HS/draft suite 7/7 (includes sales and alternative-evidence purchase drafts); desktop identity/HS/draft suite 8/8; combined desktop identity and receipt/payment settlement regression 12/12. Initial desktop test assertions were corrected to match actual success labels and the route mock; a later assertion clarified that a supplier-invoice draft defaults invoice date to entry date, so the verified conditional draft case uses alternative evidence.
- Scope remains partial F10/F11: six form header/draft matrix for returns and receipt/payment vouchers, return reasons, due-date conditions, and live-API flow remain open. F01 remains unfinished; all 35 F groups and PM01-PM18 remain tracked.

## F10 web purchase draft/post continuation � 2026-12-07
- Added Chromium coverage for web purchase invoices saved without posting-only payment method and alternative-evidence reference. Save persists the draft; post blocks at missing payment method and no extra draft is created.
- Verification: web identity/HS/draft suite 7/7; desktop identity/HS/draft suite 8/8; combined desktop identity and settlement regression 12/12; web and desktop TypeScript checks passed on the source changes. F10 remains IN_PROGRESS: return and receipt/payment form validation plus remaining due-date and conditional-field matrix is unfinished.
- Exact next task: audit and implement the remaining mandatory/conditional header and draft/post matrix for sales/purchase returns and receipts/payments, then live-API settlement, F12/F13, F01/F15, and P0 Party Master reconciliation.

## F04-F08 settlement/refund browser verification - 2026-12-07
- Web Chromium allocation and credit/refund suites passed 6/6, including customer receipt, supplier payment, return refund directions, and customer/supplier credit allocation. Desktop identity plus settlement regression passed 12/12. Guarded transaction PostgreSQL suite passed 15/15 on explicitly pinned localhost database lekhaly_tx_settlement_alloc_20261207; no configured accounting database was contacted.
- PostgreSQL coverage includes authenticated create/edit/retrieve/post/allocation for six draft forms, balanced mixed cash/bank receipt, VAT claim reversal, due-date enforcement, overdue open-balance calculation, imported HS snapshots/prints and inventory/GL reconciliation.
- Exact next task remains the F10 six-form mandatory/conditional and draft matrix for returns and receipts/payments, followed by joint browser-to-live-API settlement and remaining F12/F13/F01/F15/P0 Party Master work.

## 2026-12-08 — PM04 opening-voucher and PM05/PM06 reconciliation

- Applied the nine pending migrations only to the explicitly isolated `lekhaly_tx_verify` database; migration status reported up to date. No production or configured accounting database was accessed.
- Added authenticated HTTP integration coverage for the party opening-balance endpoint. At USD 133, AR 15,960, AP 10,640, customer advance 3,990, and supplier advance 1,330 reconcile to balanced GL totals with a 2,660 equity counterpart; duplicate posting returns HTTP 409. The party remains `both`, gross AR/AP and advances remain distinct, and the balances reconcile to party-ledger reports.
- Verification: guarded PostgreSQL transaction suite 17/17; party/voucher unit suites 26/26; API/web/desktop typechecks passed. Focused browser runs: web party journey 1/1, web settlement validation 2/2, desktop party portal 3/3, and desktop settlement/identity 14/14.
- PM04 remains `IMPLEMENTED_UNVERIFIED` because aggregate opening balances have no invoice-level due dates and their aging treatment remains unresolved. PM05/PM06 and PM18 remain in progress pending full credit, tenant-boundary, portal and reconciliation acceptance.
- The isolated PostgreSQL integration test was committed as `359d3917`; existing portal, generated, and dependency-file changes remain untouched.
- Added opening-form assertions to the actual routed web and desktop party-profile journeys; web passed 1/1 and desktop party portal passed 3/3 with mocked APIs. The forms submit all role-specific amounts and mark the opening action disabled after the mocked successful response.
- Added a second isolated PostgreSQL assertion that an authenticated user from another company receives 404 for the same party; the follow-up test was committed as `8d58a4b3`.
- Added PM18 integration coverage that settles 30 of a 100 sales invoice and verifies the party profile, open-document allocation/outstanding amounts, party-ledger report and actual AR GL all reconcile at 70; the guarded suite now passes 17/17.
- The reconciliation test was committed as `b843540d`; only this test file was included in the focused test commits.
- Added explicit active-fiscal-session/date/type and advance-account type assertions; committed as `e3cc2f15`.

## 2026-12-07 — automatic account purpose (partial)

- Extended the existing COA purpose enum, added an explicit override flag, implemented parent-group resolution, compatibility and permission checks, and blocked purpose/parent changes with referenced descendants. Existing company seed rows are no longer overwritten on reseed.
- Moved web and desktop purpose selection under collapsed Advanced Settings. Ordinary account creation now lets the backend resolve purpose.
- Local PostgreSQL at `localhost:5432` is offline; PDF and outbox worker warnings are connection failures. No configured accounting database was accessed. Isolated migration and GL reconciliation remain pending.
- Focused AccountsService tests pass 7/7; web and desktop typechecks passed. API typecheck remains blocked by existing missing party opening-detail and voucher reversal methods in controllers. Account-purpose migration was not applied in that earlier check.
- The running API then exposed schema drift: the database stopped at `20261208100000`, while the checked-out code required five later migrations. All five were applied to the local database and Prisma Client was regenerated. API restart and dashboard smoke check remain.


## 2026-12-09 - Unified backend/frontend integration and Company Configuration

- Source checkpoints preserved: backend f886ea63 and frontend 9da94752. Integrated on codex/unified-finalization at 5b754f73; main was not changed.
- Company Configuration is implemented on web and desktop with profile sections, explicit tax classification, normalized additional registrations, existing address selectors, and manual tax-office entry. Legacy municipal and DFTQC fields remain supported.
- Browser acceptance exposed and fixed stale registration labels after edit. Web mocked CRUD passes create, edit, confirmed removal, pending status, validation and duplicate conflict; desktop passes create/edit/remove.
- Verification: API Jest 159 passed; 25 guarded DB tests skipped in the no-database run. Prisma validation passed. API/web/desktop/mobile TypeScript passed. API/web/desktop production builds passed. Web Company Configuration E2E 2/2; desktop 1/1.
- Screenshots: docs/implementation/screenshots/company-configuration-web-before.png, company-configuration-web-after.png, company-configuration-desktop-before.png, company-configuration-desktop-after.png.
- PostgreSQL is unreachable in this session. Docker Desktop named-pipe access was denied; 127.0.0.1:55432 could not be reached. A guarded attempt failed during connection setup before scenario assertions. Historical 24/24 and migration counts are not current-run evidence.
- Remaining project scope is open, including PM18, P0 transactions, F20-F23 and F32-F35.


## 2026-12-09 - Company section order acceptance

- Ordered the five collapsible sections as Company Information, Tax Registration, Business Registration, Registered Address, and Contact Information on web and desktop.
- Browser suites assert the exact order and still pass: web 2/2, desktop 1/1. Refreshed after screenshots are committed.
- Web and desktop production builds passed after the section move.
- Follow-up commit: 17413ca5; Company registration editor fix: 29f7bea6; integration merge: 5b754f73.

## 2026-12-09 - F23 expired stock issue eligibility

- Sales invoice and stock dispatch costing now exclude layers expired before the transaction accounting date. The listed expiry date remains valid through that calendar day.
- Expiry-tracked issues fail closed if inventory layers are unavailable. Expired stock remains in custody and valuation; no write-down or disposition account mapping was inferred.
- Verification: inventory service 7/7; party reconciliation and historical aging 19/19; API TypeScript check completed without diagnostics. Guarded PostgreSQL remains blocked by the unavailable isolated endpoint.
- F23 remains in progress: quarantine and broader disposition rules still need implementation and acceptance.

## 2026-12-09 - PM18 historical settlement reversal dates

- Added nullable `VoucherSettlementAllocation.reversalDate`; retained `reversedAt` for the operational audit timestamp. New reversals store a caller-supplied accounting date or default to the company-local current date.
- Settlement reversal now requires an active unlocked fiscal session and rejects dates outside it. Historical party aging and unaged-opening reconciliation use `reversalDate`; legacy rows with no effective date continue using `reversedAt`.
- Added migration `20261209130000_voucher_settlement_reversal_date` and additive optional `voucherDate` in the reversal API request.
- Verification: Prisma Client regenerated; Prisma schema validation passed; party, voucher and inventory focused suites passed 51/51; API TypeScript check completed without diagnostics. Migration application and guarded PostgreSQL verification remain pending because the isolated database endpoint is unavailable.
- PM18 remains in progress pending full mapping audit and guarded database reconciliation.

## 2026-12-09 - F23 batch/lot quarantine custody

- Added `POST /inventory/batch-lots/disposition` for an authorized company user to block or release a selected tracked batch/lot scope. It requires `masters.write`, resolves the exact company-owned tracked row, and rejects missing inventory workflow support.
- A blocked scope remains in the tracked-stock master with its quantity and value unchanged. Refreshes preserve blocked status, including zero-quantity tombstones, and sales invoice/dispatch cost allocation excludes blocked layers. Release restores `expired` or `active` from expiry date using the company-local date.
- Added `POST /inventory/serials/:id/disposition` with `masters.write` authorization. It supports available-to-quarantined and quarantined-to-available transitions, records a company-local serial movement, rejects incompatible terminal statuses, and never posts stock quantity or GL.
- This is a custody/saleability status only: it creates no voucher or stock-ledger movement and does not define non-saleable recoverable value. No frontend files or schema/migrations were changed.
- Verification: inventory service 11/11; API TypeScript check completed without diagnostics. Guarded PostgreSQL runtime verification remains unavailable.

## 2026-12-09 - F32 party-aging report aggregates

- Extended `GET /reports/party-aging` receivable/payable aggregate objects additively with per-party unapplied-credit details and total unapplied-credit amounts. Existing rows, legacy net buckets, gross AR/AP control balances, unaged openings, and CSV/XLSX exports remain compatible.
- Verification: reports service 9/9; API TypeScript check completed without diagnostics. PostgreSQL report-to-GL reconciliation remains pending.

## 2026-12-09 - F33 inventory disposition authorization

- Added explicit controller metadata tests for `masters.write` on batch/lot and serial disposition endpoints and `masters.read` on batch/lot and serial movement reads. Added a tenant-isolation regression proving a serial from another company returns not-found and is not mutated.
- Verification: inventory service/controller and reports focused suites passed 24/24; API TypeScript check completed without diagnostics. Broader authorization and concurrency regression remains open.
- Route sweep found company profile GET/PATCH handlers on both `/auth/company` and `/v1/auth/company` lacked the established read/write permissions. Added `masters.read`/`masters.write` enforcement; onboarding remains self-service. Auth-controller, inventory and tenant tests pass 20/20.
- Full API Jest after the permission fix: 174 passed, 25 guarded PostgreSQL cases skipped, 31/32 suites. API TypeScript and production build passed.

## 2026-12-09 - F34/F35 migration scan and API regression

- Static scan of all API migration SQL found no `DROP TABLE`, `DROP COLUMN`, `TRUNCATE`, destructive delete, or column type alteration. The current PM18 migration adds a nullable `reversalDate`; Prisma schema validation passed earlier in this slice. Fresh empty-database and legacy-upgrade application remain unverified until isolated PostgreSQL is reachable.
- Full API Jest: 174 passed, 25 guarded PostgreSQL cases skipped, 31/32 suites. Skips are not counted as passes. The focused party/voucher/inventory/controller/report suites passed 68/68; API TypeScript passed.
- API production build completed after the company-profile permission fix and emitted a fresh `apps/api/dist/src/main.js`. Full browser/platform regression has not been rerun after these latest changes.

## 2026-12-16 · F32 reporting continuation

- U10 Cash Flow Web/Desktop export authorization and filter consistency shipped in `ac49dc8a`. Desktop TypeScript and the focused mocked browser flow passed. See [frontend verification](reporting/FRONTEND_VERIFICATION.md).
- Mobile Balance Sheet now sends the selected as-of date for preview and export and displays server section rows, subtotals and balance checks. Trial Balance shows opening, movement and closing debit and credit values. Mobile opens the authoritative generated PDFs for these statements. Party Aging uses the same as-of date for preview and export.
- Mobile TypeScript passed. Native preview, download and share acceptance remain open.
- All 73 Prisma migrations applied to the disposable `lekhaly_tx_core_reporting_20261216` database on loopback port 55432. The pre-integration API regression ran 34 suites. 215/220 tests passed. The five failures were a landed-cost conversion yielding an empty voucher, two interactive transaction timeouts under concurrent verification load, a receivable aging expectation discrepancy, and a duplicate chart-of-accounts fixture code in the sales return test. The regular company database was outside the verification connection scope.

## 2026-12-16 · F32 settlement reliability regression

- The operational integration resolved the landed-cost draft and historical split-allocation errors. The full API run passed 243/245 and still reported two settlement-related test timeouts and a PostgreSQL write conflict.
- Settlement allocation and reversal retain the company lock, serializable isolation and atomic idempotency record. A database serialization conflict is now retried in a fresh transaction up to three attempts. The transaction allowance is 15 seconds for valid multi-document allocations.
- Both targeted settlement cases passed on the disposable database. The six-document case verified authenticated draft, posting and settlement routes. A fresh complete run is pending.

## 2026-12-16 · F32 outstanding balances and ledger-book clients

- Customer and Supplier Outstanding now use the explicit receivable/payable aging sides rather than the unsupported `type` query or the legacy net balance. The API adds gross outstanding, overdue totals and separate customer/supplier advance balances while preserving legacy fields. Web and Desktop show credits, advances, unaged opening amounts and control balances separately, support an as-of date, and keep whole-company summary totals independent of table search.
- Web/Desktop Day Book and ledger-book views gained page-local text search. Search filters only the already-loaded page and does not change server totals or running balances. Day Book search and both outstanding pages now have focused mocked E2E coverage in each client.
- Fixed the Trial Balance group-row fallback when a response omits `subtotal`; the focused browser regression passes.
- Mobile now previews Day Book, General Ledger, Cash Book and Bank Book through the existing paginated endpoints, including server totals and running balances. Preview pagination is wired; PDF export remains unavailable because there is no corresponding export endpoint.
- Stabilized the guarded PostgreSQL posting fixtures: landed cost uses allocation creation date; the taxable sale/return case uses its own customer and isolated June 2027 dates and scopes VAT aggregation to that period; Trading Account uses June 30, 2027 to avoid overlap with other fixtures. These are test-only changes.
- Verification: focused PartiesService/ReportsService tests passed 38/38 and Nest build passed; Web TypeScript, Desktop production build, and Mobile TypeScript passed. Focused mocked E2E passed 1/1 for outstanding summaries and 1/1 for Day Book search on each Web and Desktop, plus the Trial Balance missing-subtotal test 1/1. The earlier fresh disposable-database full API regression passed 262/262 across 39 suites; it was not rerun after these latest application changes. `FRONTEND_STATE.json` parses and `git diff --check` passes.
- Remaining: authenticated disposable-PostgreSQL acceptance for the newest outstanding-balance change, historical AR/AP reconciliation, authorized exports for ledger books, Mobile native acceptance and report reconciliation. Work remains uncommitted.

## 2026-12-16 · Posting PostgreSQL regression rerun

- Re-ran the tagged `posting.postgres.spec.ts` against the disposable `lekhaly_tx_verify4` database after confirming its 74 migrations were applied. All 26/26 tests passed, including landed-cost allocation-date reporting, the isolated taxable sales/returns fixture, and Trading Account date isolation.
- API Nest build passed; the earlier TS5033 output-write failure did not recur. No additional application-code change was needed.

## 2026-12-27 — COA purpose inheritance from account groups

- Completed the existing `controlPurpose` / `purposeOverride` model instead of adding another classification system. New default COAs configure Bank Accounts, Trade Receivables, Fixed Assets, and Trade Payables groups once; child ledgers inherit the group purpose. Seeder upserts retain `update: {}` and use the actual existing parent role, so a configured company group is not overwritten.
- Account create/update now distinguishes leaving an override unchanged from explicitly clearing it (`purposeOverride: false`). Exceptional overrides remain permission checked. Updating a group role reclassifies unreferenced descendants; descendants with existing financial references retain their prior purpose as an explicit pinned mapping, while new child ledgers inherit the new group role. Posted voucher lines and existing account IDs are not rewritten.
- Web and Desktop COA editors show the inherited role and source group, expose group-role configuration once, mark general-role groups that may need setup, and explain pinned historical mappings. Receipt/payment mobile account selection now uses configured cash/bank purpose rather than account names or code prefixes. Inventory account resolution uses configured purpose with a narrow legacy-code fallback; fixed-asset register selection accepts configured fixed-asset groups. Bank-account setup records an explicit override only when the selected group does not already classify the ledger as a bank.
- No schema migration was needed: the purpose fields already exist. No existing-company data migration or company database write was performed. Existing custom group settings remain untouched; the COA screen surfaces generic-purpose groups for administrator review.
- Also aligned the Web fixed-asset register API response type with the existing depreciation schedule shape and restored its schedule button route so the Web typecheck covers the current shared UI contract.
- Verification: focused account-purpose and COA seeder tests passed 16/16 across 2 suites; API Nest production build passed; Web TypeScript (`tsc --noEmit`) passed; Mobile TypeScript passed; Desktop TypeScript + production build passed; `git diff --check` passed. Desktop emitted existing non-blocking warnings for a mixed Tauri import and a >500 kB bundle chunk. PostgreSQL acceptance was not run because no isolated database was made available. Existing historical ledger mappings intentionally remain pinned where references exist.

## 2026-12-28 — COA hierarchy classification and statement placement

- COA ledgers now derive Financial Type from the selected parent group; an omitted or stale client `type` is normalized to that group. COA summary and account-picker responses/filtering also report the inherited type without rewriting legacy rows. Financial Type is no longer editable for ledgers in Web/Desktop. Accounting Purpose controls, warnings and badges were removed from normal COA screens; existing purpose fields and permission-checked exceptional API overrides remain for compatibility.
- New company defaults add protected system keys and report sections to standard groups, including operating revenue, other income, cost of sales, operating expenses, administration, selling/distribution, finance costs and income tax. Custom subgroups inherit statement placement from the nearest configured group. TDS remains separate from Financial Type and continues to require its existing company configuration and eligible ledger role.
- P&L and Balance Sheet resolve effective classification from hierarchy for report placement and totals. Sales returns/discounts reduce net operating revenue; Cost of Sales, Operating Expenses, Finance Costs and tax use their configured sections. Balance Sheet current/non-current classification now comes from account/group maturity metadata only; workflow-purpose fallbacks were removed. Standard groups carry the appropriate current, quick-current or non-current values.
- Added an idempotent additive migration for nullable report metadata. It tags only exact default group identities and leaves non-null company configuration unchanged. The migration was not applied and no company database was written. Standard tagged groups are protected against deletion, type changes or reparenting.
- Verification: 38/38 focused tests across AccountsService, COA seeder and ReportsService; API Nest build, Web Next production build, Desktop TypeScript plus Vite production build, Prisma schema validation and `git diff --check` passed. Desktop reports the existing mixed Tauri import and large-bundle warnings. PostgreSQL migration application remains unverified because no disposable database is available; no company database was touched.

## 2026-12-28 · COA ledger parent-group filtering

- Updated the Web and Desktop Add Ledger Account dialog to choose a main parent group first, then filter the required account-group selector to that hierarchy. Changing the main group clears the prior subgroup and updates the inherited Financial Type; no classification-by-ledger-name was added. The selected subgroup is still sent as `parentId`, so the existing API hierarchy inheritance remains authoritative.
- Verification: Web TypeScript passed; Desktop Vite production build passed (existing mixed Tauri import and large-bundle warnings only); `git diff --check` passed. No API or database changes were needed.

## 2026-12-28 · Cascading ledger group selection

- Updated the Web and Desktop Add Ledger Account dialog so each selected group reveals a selector for its immediate child groups. The chain continues through nested levels, clears stale descendants when an ancestor changes, and submits the deepest selected group as the ledger parent. A root with no child groups remains a valid parent.
- Verification: Web TypeScript passed; Desktop production build passed; `git diff --check` passed. Desktop emitted its existing mixed Tauri import and large-bundle warnings.

## 2026-12-28 · Searchable select field anchoring

- Fixed Web and Desktop SearchableSelect popup placement to measure the actual rendered menu height before choosing above/below placement. Search menus now stay aligned to their triggering field rather than jumping to the top of a dialog; the same component powers the root and every nested group selector.
- Verification: Web TypeScript and Desktop production build passed; `git diff --check` passed. Desktop emitted existing mixed Tauri import and large-bundle warnings.

## 2026-12-28 · COA group option ordering

- Sorted the main-parent list and each cascading account-group/subgroup list by account code ascending, using group name as a stable tie-breaker. Applied identically in Web and Desktop.
- Verification: Web TypeScript passed; Desktop production build is running; `git diff --check` passed.

## 2026-12-28 · Create subgroup from selected ledger parent

- The ledger dialog now passes its selected parent group and financial type into Add Account Group. Group creation opens with the root-to-selected-parent chain populated, so a newly created subgroup is attached beneath the current selection without reselecting the hierarchy.
- Verification: Web TypeScript and Desktop production build passed; `git diff --check` passed. Desktop emitted existing build warnings.

## 2026-12-28 · Ledger form tax options and layout

- Moved Contra and TDS applicability options below ledger identity and group fields. The TDS option now loads the authenticated company profile and is shown only when `tdsEnabled` is true; TDS rules are fetched only for enabled companies. Existing hidden TDS state is preserved when editing unrelated ledger fields.
- Verification: Web TypeScript and Desktop production build passed; `git diff --check` passed. Desktop emitted existing bundler warnings.

## 2026-12-28 · Contra asset ledgers and checkbox presentation

- Added a Contra-asset option for asset ledgers and type-specific labels/help text for contra-asset, contra-income and contra-expense accounts. Styled the Contra and TDS options as selected-state cards with visible keyboard focus; retained the TDS company-configuration gate.
- API create/update validation now permits contra asset ledgers while continuing to reject contra liabilities/equity. Balance Sheet uses the existing debit-normal asset balance calculation, so credit balances on contra-asset ledgers offset total assets. COA list/detail badges now identify Contra-Asset explicitly.
- Verification: AccountsService regression 17/17 passed (including asset acceptance and liability rejection); API build, Web TypeScript, Desktop production build and `git diff --check` passed. Desktop emitted existing bundler warnings.

## 2026-12-28 · Contra checkbox title case

- Capitalized each word in the ledger contra checkbox labels: Contra-Asset Account, Contra-Income Account and Contra-Expense Account, consistently in Web and Desktop.
- Verification: Web TypeScript, Desktop production build and `git diff --check` passed. Existing Desktop bundler warnings remain.

## 2026-12-28 · Balance Sheet maturity classification exceptions

- Removed the manual current/non-current editor from the everyday Web and Desktop COA pages. Added a collapsed, `masters.write`-controlled maturity override in group details and in the account ledger detail flow; clearing a value resumes inheritance. The API response now separately exposes the nearest inherited class, the stored value on the selected account/group, and the effective class. Mobile copy now describes group-only inheritance and labels the feature as advanced overrides.
- Expanded Balance Sheet review to list nonzero unclassified asset/liability ledgers and link each one to its advanced override view. The explanation identifies missing maturity metadata in the account’s group hierarchy. No classification is inferred from account names or `controlPurpose`; Financial Type and workflow picker roles remain separate.
- Added API validation and service-level `masters.write` enforcement for maturity-only updates. Kept `balanceSheetClass` and the report resolver contract. Existing seeding already provides standard group defaults; added a read-only company-by-company preview and an idempotent null-only migration for missing standard system-key values. Backfilled records receive a system audit event. Migration was not applied and no company database was accessed.
- Verification: 46/46 focused API tests passed; API Nest build, Web TypeScript and production build, Desktop TypeScript and production build, Mobile TypeScript, Prisma validate and `git diff --check` passed. Mobile Expo export was attempted but blocked because `react-dom` and `react-native-web` are not installed for the configured web target. No browser acceptance or database migration was run. Desktop build emitted its existing Tauri mixed-import and large-chunk warnings.

## 2026-12-28 · Report Centre contract audit and Mobile export corrections

- Audited the checked-out `main` branch (starting HEAD `046f67fe6b1bf23831890149e9403ce459f18399`), the 45-entry shared Web/Desktop report registry, concrete route files, report controllers/services, Mobile's separate 33-item registry and API contract helper. Added [REPORT_CENTRE_RECONCILIATION_MATRIX.md](REPORT_CENTRE_RECONCILIATION_MATRIX.md) with each registry route, API family, Mobile coverage, cross-family date/status/pagination/export semantics, and explicit acceptance gaps.
- Fixed Mobile Stock Summary export routing to use the report endpoint that returns encoded files; the previous inventory report endpoint returned JSON data. Stock Summary now supports the export formats and AD/BS date filters that the matching report API accepts.
- Removed Mobile VAT Summary export options because it incorrectly called VAT Reconciliation export, a different report. Preserved the VAT Summary preview. Stock Valuation now sends its selected as-of date, item, warehouse, and search filters to preview and export.
- Focused verification: 4 API report suites passed (27/27 tests); Mobile report-contract script passed after adding route/filter/format assertions; Mobile TypeScript, Web TypeScript, Desktop TypeScript, API Nest build, `git diff --check`, and execution-state JSON parse passed. Full report acceptance remains incomplete: database-backed reconciliation, authenticated export permissions and file contents, Browser/native-device flows, large-page previews, and report-row drilldowns have not all been accepted. `lekhaly_accounting` was not accessed; no database or migration was run.
