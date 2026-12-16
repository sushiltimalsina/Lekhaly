# Implementation log

Append entries chronologically. Do not rewrite earlier results.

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

## F10 draft/post conditional validation continuation — 2026-12-07
- Moved posting-only payment-method validation out of payload builders in web/desktop sales editors and web/routed desktop purchase invoice editors; drafts can be persisted without a payment method. Purchase invoice and alternative evidence fields remain conditional and are checked before posting. Routed desktop purchase page now omits invoice-only VAT and supplier invoice data for alternative evidence.
- Verification: web/desktop pnpm exec tsc --noEmit passed; web identity/HS/draft suite 7/7 (includes sales and alternative-evidence purchase drafts); desktop identity/HS/draft suite 8/8; combined desktop identity and receipt/payment settlement regression 12/12. Initial desktop test assertions were corrected to match actual success labels and the route mock; a later assertion clarified that a supplier-invoice draft defaults invoice date to entry date, so the verified conditional draft case uses alternative evidence.
- Scope remains partial F10/F11: six form header/draft matrix for returns and receipt/payment vouchers, return reasons, due-date conditions, and live-API flow remain open. F01 remains unfinished; all 35 F groups and PM01-PM18 remain tracked.

## F10 web purchase draft/post continuation — 2026-12-07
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

## 2026-12-09 — Unified implementation and acceptance checkpoint

- Integrated the actual `parallel/copilot-frontend` and `parallel/codex-backend` heads on `codex/unified-finalization-live`; merge commit `b2f6c257`. Existing uncommitted journal edits were preserved and not staged. The central 53 F01-F35/PM01-PM18 groups remain tracked; policy and external blockers remain open.
- Fresh migration verification exposed duplicate `Company.legalStructure` creation across `20261209100000_company_configuration_metadata` and `20261209100000_company_profile_configuration`. Made the profile migration additive/idempotent with `ADD COLUMN IF NOT EXISTS`; the complete 68-migration chain then applied from empty on loopback disposable `lekhaly_tx_verify_full`.
- PostgreSQL regressions identified and corrected: company update dropped the legacy `panVat` alias; invoice draft retrieval synthesized an amount adjustment for legacy financial-only lines, causing valid quantity-based returns to be rejected; and the opening-balance fixture shifted account references by one due to an omitted inventory account. Reused the fixture's configured advance/equity accounts. No accounting validation was weakened.
- Final guarded PostgreSQL suite: 24/24 passed on fresh `lekhaly_tx_verify_accept`; full API Jest: 30/30 suites and 182/182 tests on `lekhaly_tx_verify_full`, including the guarded scenarios with zero skipped. Assertions cover landed-cost allocation over receipts, returns/amount adjustments, settlement, opening balances, advances/reversal, tenant and permission boundaries, fiscal dates, aging, and GL/subledger reconciliation.
- Prisma validation and generation, API TypeScript and production build passed. Web, desktop and mobile TypeScript passed. Company Configuration browser checks passed web 2/2 and desktop 1/1 for normalized registration creation, conflict/validation behavior and tax status controls.
- Follow-up acceptance remains: normalized-registration edit/delete and recoverable onboarding journey across web/desktop, complete Company Configuration visual/theme/responsive/accessibility review, full live end-to-end platform journeys, and remaining F01-F35/PM01-PM18 gates. `lekhaly_accounting` was never connected.

## 2026-12-09 — Company Configuration registration fields

- Added primary company/business registration number, registration date and authority controls; foreign entities show country of incorporation, foreign registration number and foreign tax identifier in both web and desktop. Values are sent through the existing company onboarding/update contracts.
- Date inputs for company tax dates and normalized registration issue/expiry dates now serialize date-only values as ISO datetimes required by the API schemas.
- Verification: web TypeScript passed; desktop TypeScript passed; web registration browser suite 3/3 passed; desktop registration browser suite 2/2 passed. Tests include create/edit/delete, conflict/validation behavior, ISO date serialization, local field visibility and foreign conditional fields. Playwright execution required an authorized local server/test process because the restricted sandbox denied child-process creation.
- Remaining Company Configuration acceptance: five-section collapsible layout, onboarding recovery flow, legacy municipal/DFTQC compatibility, actual persistence and tenant/permission checks, theme/responsive/accessibility review, and requested screenshots. Broader F01-F35/PM01-PM18 acceptance remains in progress.

## 2026-12-09 — Company Configuration sections

- Added independently collapsible Tax Registration, Business Registration, Registered Address and Contact Information sections under the existing Company Information accordion in both web and desktop clients. The existing two-column field styling and save workflow remain in use.
- Verification: web and desktop TypeScript passed; web browser acceptance passed 3/3; desktop browser acceptance passed 2/2. Browser coverage exercises collapse/reopen along with registration CRUD, field visibility and date conversion. Browser tests are mocked; live database persistence, tenant and permission acceptance remain open.

## 2026-12-09 — Company registration compatibility and removal safety

- Matched the web and desktop registration selectors to the established normalized/legacy identifiers `municipal_business` and `dftqc`. The migration backfills the same types, and company updates synchronize legacy `localRegistrationNumber` / `dftqcNumber` fields against those records. This avoids creating parallel category records. Added readable labels, a no-registrations empty state, explicit post-setup instructions, and confirmation before deleting a persisted registration.
- Verification: API registration schema tests 3/3; web browser tests 3/3; desktop browser tests 2/2; web and desktop TypeScript passed. Browser checks are mocked and do not prove persistence. Isolated PostgreSQL migration and existing registration CRUD tests had passed at the integrated baseline, but this UI change has not been exercised against a live API/database.

## 2026-12-09 — Purchase return amount-based value adjustments

- Added an explicit `adjustmentAmount` request field for purchase-return DTO lines. The API accepts only positive cent-precision amounts with zero quantity and `financial_only` treatment. The source-backed calculator caps cumulative credits at the original line value, computes the proportional input VAT adjustment, requires supplier credit-note data when VAT is adjusted, and credits the original account without a physical quantity.
- Limited purchase value adjustments to source service lines. Inventory-item value adjustments fail safely because the approved carrying-value/credit variance treatment is still pending; no inventory quantities or valuation layers are changed by this implementation. The shared web editor now blocks unsupported purchase inventory adjustments and uses returned/remaining amount fields supplied by the purchase voucher detail API. Existing physical return behavior is unchanged.
- Focused verification: purchase-return calculator and DTO schema suites 13/13 passed; full API Jest 165 passed, 24 guarded PostgreSQL tests skipped; API and web TypeScript passed; API production build passed. No PostgreSQL rerun: Docker Desktop engine access was denied and no local PostgreSQL listener was available. Prior integrated PostgreSQL 24/24 remains historical evidence and does not cover this change.
- Changed: API voucher DTO, purchase-return calculator/tests, voucher detail remaining-amount response, shared return editor, and execution records. Policy blocker: supplier return carrying-value variance and non-saleable inventory valuation/disposition remain unresolved; no policy was inferred.

## 2026-12-09 — PM18 historical COA purpose serialization

- The PM18 audit found that account-purpose and reference checks ran outside the transaction that updates the COA row. A concurrent voucher posting could acquire a new reference after the check but before the account was remapped, changing the historical purpose classification. Account updates now acquire the company posting lock before reading the account or references; group descendants are checked and updated in that transaction. Account creation uses the same lock before resolving inherited purpose, preventing a concurrent group-purpose change from producing stale child mappings.
- Verification: AccountsService suite 8/8, API TypeScript and API production build passed. The regression asserts the company lock is acquired before the historical reference lookup. Live concurrency/DB acceptance remains pending because Docker Desktop access is denied and no local PostgreSQL listener is available.

## 2026-12-09 — F26 mobile physical return parity

- Added Stock Return and Value Adjustment choices to mobile sales and purchase return sheets. Physical returns carry a selected warehouse where available, preserve the source batch/lot/expiry metadata, and require the selected quantity of serial numbers for serialized items. Source details now return the original serial list minus serials already returned, for both sales invoices and purchase vouchers. The backend remains authoritative for ownership, stock availability, cost and duplicate-return validation. No historical `no_restock` semantics were changed.
- Verification: mobile TypeScript passed; API TypeScript and API production build passed; invoice return schema, purchase return schema and purchase return calculator suites passed 17/17. Live device/emulator, API and isolated PostgreSQL acceptance remains pending; guarded PostgreSQL tests were not run because Docker engine access is denied and no local listener is available.

## 2026-12-09 — F27 mobile settlement allocation

- Added an Allocate action to posted receipts/payments on the mobile party profile. The sheet fetches party open balances from the existing API, filters by compatible document type and company base currency, caps the requested amount against both server-reported remaining balances, and posts through `POST /vouchers/:id/allocations`. The operation reuses an idempotency key for an identical retry; opening balance targets request the backend's existing due-date FIFO allocation. No voucher or GL posting is created by allocation.
- Verification: mobile TypeScript passed. Live device/emulator and isolated PostgreSQL acceptance remain pending; the current workspace has no accessible PostgreSQL engine. F27 remains in progress pending these gates and broader history/reversal flows.
- Fresh cross-slice API regression: 30 suites passed, 1 guarded suite skipped; 165 tests passed and 24 PostgreSQL scenarios were skipped because no isolated test engine was available. Skipped database scenarios are not counted as passed.

## 2026-12-09 — F26 returnable serial regression

- Extracted the case-insensitive returnable-serial filter shared by invoice and purchase voucher detail responses. The backend omits serials already returned while preserving the original serial casing/order for the mobile selector.
- Verification: common transaction rules suite 24/24; API TypeScript and API production build passed. Live inventory serial status and return-posting acceptance remains a guarded PostgreSQL/device task.

## 2026-12-09 — Docker-enabled PostgreSQL verification

- Accessed the healthy PostgreSQL 16 test container `lekhaly_tx_test_postgres` through Docker Desktop. Workspace `.env` resolves to `lekhaly_accounting`; it was not modified or used. Prisma and Jest commands received a process-scoped URL for `127.0.0.1:55432/lekhaly_tx_codex_verify` using the container's dedicated `lekhaly_tx_test` role.
- Left the pre-existing `lekhaly_tx_verify` untouched after migration status showed a stale failed `20261209100000_company_profile_configuration` record and partial schema. Created a separate empty disposable database and applied all 68 migrations successfully.
- Guarded PostgreSQL suite: 24/24 passed, zero skipped. Full API Jest: 31/31 suites and 190/190 tests passed, with guarded database scenarios enabled. Coverage includes landed cost across receipts, sales/purchase returns, six transaction forms, settlement allocations, advances/reversal, tenant and permission checks, and reconciliation.
- Prisma schema validation and client generation, API TypeScript `--noEmit`, and API production build passed using the same process-scoped disposable URL.
- The first full-suite invocation used an incorrect pnpm argument form and found no tests; reran with `pnpm exec jest --runInBand`, which passed. No assertion was weakened. Docker-required database access is now available for continued verification.
- F27 review found the mobile settlement selector included opening balances on the opposite AR/AP side; the server rejected invalid direction, but the UI offered an ineligible choice. Added source-side filtering for receipt/sales-return versus payment/purchase-return allocations. `pnpm typecheck` in `apps/mobile` passed, and the guarded PostgreSQL suite was rerun: 24/24 passed. No `adb` executable is installed, so live device acceptance remains open.
- Implementation commit: `8fac9dfa` (`fix mobile settlement target direction`).
## 2026-12-09 — Sales Invoice reversal PostgreSQL acceptance

- Preserved the posted Sales Invoice void workflow with numbered fiscal-session reversals, inverse ledger lines, inventory-layer/serial restoration, and permanent original/reversal links.
- Added explicit duplicate reversal detection and a database uniqueness constraint on `Voucher.reversalOfVoucherId`; system-generated reversal vouchers remain protected from independent voiding.
- Real disposable PostgreSQL verification (`lekhaly_tx_test_postgres`, database `lekhaly_tx_verify` only): guarded transaction suite passed 25/25, including concurrent void requests and exact debit/credit inversion. API, desktop, and web TypeScript checks passed. `lekhaly_accounting` was not accessed.
- Broader nine-document reversal matrix and linked inventory/settlement/fiscal-lock/report acceptance remain open and are not claimed complete.

## 2026-12-16 · F32 reporting continuation

- U10 Cash Flow Web/Desktop export authorization and filter consistency shipped in `ac49dc8a`. Desktop TypeScript and the focused mocked browser flow passed. See [frontend verification](reporting/FRONTEND_VERIFICATION.md).
- Mobile Balance Sheet now sends the selected as-of date for preview and export and displays server section rows, subtotals and balance checks. Trial Balance shows opening, movement and closing debit and credit values. Mobile opens the authoritative generated PDFs for these statements. Party Aging uses the same as-of date for preview and export.
- Mobile TypeScript passed. Native preview, download and share acceptance remain open.
- All 73 Prisma migrations applied to the disposable `lekhaly_tx_core_reporting_20261216` database on loopback port 55432. The pre-integration API regression ran 34 suites. 215/220 tests passed. The five failures were a landed-cost conversion yielding an empty voucher, two interactive transaction timeouts under concurrent verification load, a receivable aging expectation discrepancy, and a duplicate chart-of-accounts fixture code in the sales return test. The regular company database was outside the verification connection scope.

