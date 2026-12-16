# Copilot frontend execution log

## 2026-12-08 — PM01/PM12/PM13 frontend closeout slice

- Implemented create-time warning-only duplicate candidate checks on the routed web and desktop customer/vendor creation pages using existing party listing data. Name, normalized PAN and normalized VAT matches are reported without merging or blocking creation.
- Implemented real party statement PDF export on routed web and desktop profiles from the loaded authoritative statement response. PDFs include company identity, party identity, reporting period, currency, separate trade receivable/payable balances and movement rows.
- Verification:
  - Web TypeScript check passed.
  - Desktop TypeScript check passed.
  - Routed web party profile browser test passed 1/1, including CSV and PDF exports.
  - Routed desktop party profile browser test passed 1/1, including CSV and PDF exports.
  - Routed desktop vendor creation duplicate-warning test passed 1/1.
- API dependencies remain existing party-list, party statement and company profile endpoints.
- Mocked browser tests verify frontend behavior only; live accounting/financial acceptance remains to be run where isolated database setup is available.
- Implementation commit: `6c05e220`.

## 2026-12-08 — PM17 mobile party management

- Extended the Expo party directory to create and edit customer, supplier and both-role parties.
- Added PAN, VAT, credit days, credit limit, role-compatible receivable/payable control account selection and local duplicate candidate warnings.
- Extended party activity profiles to display separate trade receivables/payables, customer/supplier advances, unaged opening balances, overdue balances and credit-limit warnings.
- Verification: `pnpm --filter lekhaly-mobile run typecheck` passed.
- Implementation commit: `8d51077a`.

## 2026-12-08 — F04-F08 settlement browser verification

- Corrected settlement browser mocks to handle both allocation-history GET requests and allocation POST requests.
- Updated the desktop payment validation scenario to align with the real balanced-save guard.
- Fresh serial verification:
  - Web settlement/allocation/refund suites: 7/7 passed.
  - Desktop settlement suite: 6/6 passed.
  - Web TypeScript check passed.
  - Desktop TypeScript check passed.
  - Mobile TypeScript check passed.
- Live API browser journeys remain unrun because no isolated API server/database was started; mocked browser results verify frontend behavior only.
- Implementation commit: `1dd79cb2`.

## 2026-12-08 — F18-F19 advance applications and party duplicate responses

- Implemented routed web and desktop advance application panels from the reviewed backend DTO: role selection for Both parties, application date and confirmation, multiple invoice allocations, opening invoice-detail and unaged opening-balance allocations, server-reported available balances, remaining amounts, application history, and reversal with mandatory reason.
- Added `Idempotency-Key` handling and in-flight guards for application and reversal submissions. Server permission, fiscal lock, and validation messages are surfaced. Foreign-currency target invoices are excluded with an explicit company-base-currency-only explanation. The UI does not create cash or bank transactions.
- The party profile advance balance is aggregate. If multiple eligible advance accounts exist, the UI requires account selection and clearly states that the server validates selected-account availability; the reviewed API does not expose per-account advance balances.
- Web, desktop, and mobile party creation now use POST `/parties` `duplicateWarnings` as the authoritative post-submit warning set, replacing pre-submit paginated/local advisory candidates. Warning-only behavior is preserved and no merge or creation block is introduced.
- Focused mocked browser verification: web advance/duplicate suites passed 9/9; desktop Both-role duplicate response journey passed 1/1. Covered customer and supplier role selection, invoice and opening-detail allocations, reversal, duplicate-submit guard, unsupported currency, permission denial, over-allocation, fiscal-lock errors, and customer/supplier/both duplicate warnings. Mocked tests are not live accounting acceptance.
- Web, desktop, and mobile TypeScript checks passed. Web and desktop production builds passed. The web build logged non-blocking external Google Fonts network retries; the build completed successfully.
- Backend-owned files were not changed. Advance endpoints and authoritative POST duplicate warnings remain dependent on reviewed backend commits `7151e419` and `ed329edd` being integrated into the backend release. No live API journey or database test was run; `lekhaly_accounting` was not used.
- Implementation commit: `471fab71`.
- Remaining: disposable test database setup, authenticated live API/browser acceptance after backend integration, mobile runtime verification, and assigned F10-F12/F24-F28 work.

## 2026-12-08 — F10-F12 routed transaction verification continuation

- Continued the six-document and receipt/payment acceptance work without changing transaction behavior.
- Serial mocked browser results: web transaction identity/HS/draft suite 7/7; desktop transaction identity/HS/draft suite 8/8; web order print plus receipt/payment draft validation 4/4.
- These checks cover invoice and return identity headers, HS preflight, draft save/post guard behavior, persisted sales/purchase order print, and receipt/payment date/ledger validation. They do not close the full six-form conditional header/edit/retrieval matrix or represent live accounting acceptance.
- Focused live API/browser transaction journeys and the broader F10-F12 and F24-F28 requirements remain open.

## 2026-12-08 - Desktop advance application acceptance

- Added dedicated routed desktop browser tests for Both-role customer/supplier selection; partial allocations across multiple invoices, opening details, and unaged opening balance; reversal; pending-submit protection; permission denial; unsupported foreign currency; server allocation errors; and fiscal-lock errors.
- Simulated an uncertain network outcome after server-side idempotent processing: retry reused the original `Idempotency-Key` and did not duplicate the operation. A later, distinct application received a new key.
- Verification: serial desktop Playwright suite passed 5/5 mocked tests:
  `pnpm --filter lekhaly-web exec playwright test e2e-desktop/party-advance-applications.spec.ts --config=playwright.desktop.config.ts --workers=1`.
- Contract review: advance applications use explicit caller-selected allocations. Settlement FIFO is a separate API and is not applicable to advance applications.
- Account-specific party balances are integrated in web, desktop and mobile from `advanceAccountBalances`; aggregate balances remain available for summaries.
- These are mocked frontend tests, not live accounting acceptance. Backend release integration and an isolated disposable database are still prerequisites for authenticated live journeys; `lekhaly_accounting` was not accessed.

## 2026-12-08 - Mobile advance application continuation

- Added an online-only advance application and history sheet from the mobile party financial profile. It loads current party, open-invoice, opening-detail, advance-account, and application-history data from existing APIs; supports customer/supplier role selection, partial/multiple allocations, opening details, unaged opening balances, base-currency-only handling, and reversal with a required reason.
- Added `voucher.preview`/`voucher.post` permission messaging, server error display, explicit confirmations, in-flight duplicate guards, and stable idempotency keys for uncertain application/reversal retries. Financial applications cannot be queued or posted offline.
- Verification: `pnpm --filter lekhaly-mobile run typecheck` passed; `pnpm --filter lekhaly-mobile exec expo export --platform android --output-dir <temporary-directory>` bundled successfully. The temporary export was removed.
- Expo runtime/emulator verification was not available because ADB/emulator tooling is absent. The Android bundle and typecheck are not full mobile acceptance.
- The mobile panel also does not implement oldest-due-first assistance because the approved application contract has no such operation or invoice due dates; the Codex dependency is recorded above.

## 2026-12-08 - Receipt/payment browser regression continuation

- Inspected the pre-existing web/desktop receipt and payment changes before testing; did not alter those implementation files.
- Web receipt/payment draft validation and sales/purchase order print tests passed 4/4 after an initial Next dev-server readiness timeout.
- Desktop receipt/payment settlement suite passed 6/6. The first run exposed a test interaction issue: typing into the date input opens the calendar, so the test now commits the date with Enter before clicking the ledger selector. The receipt and payment draft payloads, receipt allocation, and sales HS-code preflight all passed on the successful run.
- Current checks are mocked frontend acceptance; they do not represent live financial posting acceptance or close the full six-document matrix.
- Implementation commit: `846ab1ee`.

## 2026-12-08 - Account-specific advance balance integration

- Integrated the approved additive party fields `baseCurrency` and `advanceAccountBalances` in the web, desktop, and mobile advance application surfaces.
- The selected advance account now controls the displayed available balance and submission guard. Aggregate party customer/supplier advance balances remain visible for financial summaries.
- Successful application/reversal refreshes already reload authoritative party data, so account-specific balances are refreshed after each operation.
- Added a desktop mocked multiple-account test covering account selection and different account-specific available balances.
- Verification: web, desktop, and mobile TypeScript checks passed; desktop advance suite passed 6/6; web advance suite passed 5/6 on the first serial run and the one artifact-race scenario passed on an isolated rerun. Mobile Android Expo bundle export passed and temporary export output was removed.
- These remain mocked/browser and bundle checks, not live accounting acceptance.
- Implementation commit: `adaa55ed`.

## 2026-12-08 - Mobile reporting preview continuation

- Added online report previews using the actual server routes and response rows for stock summary (`/inventory/report`), inventory valuation (`/inventory/valuation`), and VAT register (`/taxes/reports/vat`). Query parameters are limited to those accepted by each route; inventory valuation does not show irrelevant date controls.
- Stock summary displays the server's `closingQty` and `closingAmt`; valuation displays server `totalQty` and `totalValue`; VAT preview displays server-returned taxable and VAT amounts. No report totals or financial calculations are synthesized in the client.
- Inventory valuation requires the existing inventory-read permission. VAT and inventory valuation PDF export controls are disabled with an explanation because the reviewed backend export contract does not support those report types. An inventory-disabled valuation response is shown as such.
- Verification: `pnpm --filter lekhaly-mobile run typecheck` passed; `pnpm --filter lekhaly-mobile exec expo export --platform android --output-dir <temporary-directory>` completed and the temporary bundle was removed. `git diff --check` passed.
- No emulator/runtime or live API report journey was run. Bundle export and typecheck are not full mobile acceptance.
- Implementation commit: `45dd777a`.

## 2026-12-08 - Mobile purchase return retry safety

- Fixed purchase-return submission retry behavior: the same serialized request reuses its `Idempotency-Key` after an uncertain response; changed request contents receive a new key, and confirmed operations clear the create key for a later new operation.
- Added an in-flight guard, explicit connection/permission/error messages, and preserved the original post idempotency key when opening a saved draft after posting fails.
- Verification: mobile TypeScript check passed; Android Expo export completed and its temporary output was removed. No emulator/runtime or live API journey was run; this is not full mobile acceptance.
- Implementation commit: `e0ed1967`.

## 2026-12-08 - Mobile party opening balances

- Added a party-profile opening balance interface. It supports customer receivable/advance and supplier payable/advance amounts (including Both-role parties), requires an active general-purpose balance-sheet counterpart, posts in company base currency only, and clearly surfaces server fiscal-lock and validation errors.
- Added dated opening invoice detail entry against the server-reported remaining unaged amount. It uses the approved `/parties/:id/opening-details` contract and stable idempotency keys; financial opening-balance creation uses the existing one-opening-voucher-per-party server guard.
- Verification: `pnpm --filter lekhaly-mobile run typecheck` passed; Android Expo export completed and its temporary output was removed. No emulator/runtime or live API journey was run.
- Mandatory order-create `Idempotency-Key` support was reviewed and integrated in the frontend for `POST /quotations`, `POST /sales-orders`, and `POST /purchase-orders`. Identical retries reuse the operation key, changed payloads rotate or conflict by contract, and missing keys are surfaced.
- Implementation commit: `a4773edc`.

## 2026-12-08 - Mobile party aging accuracy

- Changed the mobile party-aging report to use the server's explicit as-of invoice-due aging contract and display separate receivable/payable totals, undated balances, unaged opening balances, unapplied credits and gross control balances.
- The client does not infer due dates or calculate aging from posted voucher dates. Mobile runtime remains outstanding without an emulator/ADB.
- Verification: `pnpm --filter lekhaly-mobile run typecheck` passed; Android Expo export completed and its temporary output was removed; `git diff --check` passed.
- No emulator/runtime or live API report journey was run. Typecheck and bundle export are not full mobile acceptance.
- Implementation commit: `00a3bf5b`.

## 2026-12-08 - Frontend order idempotency and invoice-aging integration

- Preserved the restored Sales/Purchase Return layouts and replaced the return stock-treatment labels with `Stock Return`, `Value Adjustment`, and `Non-Saleable Return`; internal payload enums remain `physical`, `financial_only`, and `no_restock`.
- Added mandatory `Idempotency-Key` support to web and desktop quotation, sales-order and purchase-order create API helpers and threaded stable operation keys through each routed create workflow. Identical retries reuse the key, changed payloads receive a new key, concurrent in-flight submissions are blocked, and HTTP 400/409 errors are surfaced explicitly.
- Added mobile create operation-key reuse and concurrent-submission guards for quotation, sales-order and purchase-order POST workflows.
- Updated party-profile, web/desktop party-aging, and mobile party-aging surfaces to consume server-authoritative receivable/payable buckets, undated balances, unaged opening balances, unapplied credits and gross control balances. Invoice due dates are not inferred.
- Web and desktop party-aging pages now expose separate Receivables/Payables views and CSV/XLSX export controls.
- Verification: web, desktop and mobile TypeScript passed; web order-print Playwright 2/2 passed; mobile Android Expo bundle export passed and temporary output was removed. Mocked/browser and bundle checks are not live accounting acceptance.
- Implementation commit: `defaccf0`.
- State checkpoint commit: `aa1b0667`.

## 2026-12-08 - Frontend finalization checkpoint

- Cleaned stale state dependencies: account-specific advance balances, invoice-level AR/AP aging, and order-create idempotency are implemented; advance applications do not use automatic FIFO.
- Added focused web coverage for quotation/sales-order/purchase-order mandatory Idempotency-Key, identical retry, changed-payload 409 and missing-key 400 behavior.
- Added web and desktop authoritative party-aging coverage for separate receivable/payable server totals, undated balances and CSV/XLSX export.
- Verification: web idempotency 3/3 passed; web aging 2/2 passed; desktop aging 1/1 passed; web/desktop/mobile TypeScript passed; web and desktop production builds passed; mobile Android Expo bundle passed. These are mocked/browser/build checks, not live accounting or mobile runtime acceptance.
- Acceptance commit: `9b4b1d12`.

## 2026-12-08 - Live integration preparation and database status

- Codex reports all 64 migrations applied to an isolated PostgreSQL database; seven database integration failures are still being resolved. This frontend work does not start API servers, alter the database, or run destructive fixtures.
- The existing party live browser spec remains gated by `RUN_LIVE_PARTY_E2E=1` and targets the local isolated API on port 4000; it is not run until backend integration gates pass.
- Added desktop browser contract coverage for quotation, sales-order and purchase-order create keys, including missing-key 400, uncertain-outcome stable-key retry, changed-payload 409 and new-operation key rotation.
- Live accounting acceptance, actual mobile runtime and emulator journeys remain separate and unreported until executed.
- Desktop idempotency acceptance commit: `c1845c44`.

## 2026-12-14 - Balance Sheet reporting

- Implemented the Balance Sheet API and matching web/desktop report surfaces, including company-local as-of dates, fiscal-session scoping, COA hierarchy and subtotals, current-period profit, comparative periods and variance, pending-voucher disclosure, search/display filters, drill-down, printing and exports.
- Added the shared report view, typed API contract, Ratio-page integration and focused API/browser coverage. Company-wide totals remain independent of account search and display filters.
- Matched the supplied Balance Sheet theme across shared summary cards and hierarchy panels: blue assets, orange liabilities, and purple equity. The existing balance-verification warning and backend calculations remain unchanged.
- Current/non-current analysis, working capital and current/quick ratios are deliberately unavailable until explicit COA maturity classifications exist; classifications are not inferred from account names or codes. The company schema has no reporting-framework configuration, and no Balance Sheet-specific bank-reconciliation adjustments are available, so neither is fabricated.
- Verification: focused API report suite passed 17/17; shared UI, web and desktop TypeScript checks passed. The Balance Sheet browser flow and production builds passed before this color-only follow-up; the updated browser rerun remained in "Loading balance sheet..." and did not reach the new color assertions. The API-wide TypeScript check remains blocked by unrelated pre-existing posting/voucher spec errors. No authenticated live API/database acceptance was run.
- Non-blocking build warnings remain for the existing Tailwind content glob and desktop bundle chunk size.
