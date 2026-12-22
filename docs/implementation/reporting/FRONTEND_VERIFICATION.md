# Reporting frontend verification

## U02 — Centralized Reports Center

| Check | Result |
|---|---|
| Shared registry and UI type-check | PASS (included in both app checks) |
| Web TypeScript check | PASS |
| Desktop TypeScript check | PASS |
| Browser tests | PASS: 3/3 mocked Playwright scenarios |
| Web production build | NOT COMPLETED: no completion result was returned |
| Desktop production build | NOT COMPLETED: no completion result was returned |
| Permission visibility | BLOCKED_DEPENDENCY: frontend has no current-user permission-code contract |
| Live API acceptance | NOT RUN |

The ratio page remains explicitly unavailable pending verified source data/contracts. Playwright tests mock company/inventory settings and do not constitute live API acceptance.

## U10 — Direct Cash Flow Statement

| Check | Result |
|---|---|
| Web/desktop API wiring | PASS: both clients call `GET /reports/cash-flow` |
| Web production build | PASS: compile, type validation, static generation completed; Google Fonts fetch retries logged `ECONNABORTED` |
| Desktop production build | PASS |
| Focused browser tests | PASS: 3/3 mocked Reports Center/cash-flow scenarios |
| Error and retry state | PASS in mocked browser test |
| Authoritative values | Mocked API response is rendered; no live data verification |
| Live API acceptance | NOT RUN |
| CSV/XLSX/PDF export | NOT IMPLEMENTED in this slice; backend export requires sensitive step-up |

The interface supports AD current/comparison dates, server pagination, and browser printing. BS dates, fiscal-year and counterpart-account classification selectors, voucher drill-down, mobile reporting, and sensitive-step-up exports remain outstanding. This report is `IMPLEMENTED_UNVERIFIED`, not `VERIFIED`.

## U04.01 and U05.01 — Invoice registers

| Check | Result |
|---|---|
| Web/desktop sales API | PASS: `GET /reports/sales/register` |
| Web/desktop purchase API | PASS: `GET /reports/purchases/register` |
| Server summary totals and pagination | PASS by UI contract; values are not recomputed from visible rows |
| Web production build | PASS |
| Desktop production build | PASS |
| Focused browser tests | PASS: 5/5 mocked report-center, cash-flow, sales-register and purchase-register scenarios |
| Live API acceptance | NOT RUN |
| CSV/XLSX exports | NOT AVAILABLE in published sales/purchase report contracts |

This verifies rendering of mocked contract-shaped responses only; it is not accounting or live API acceptance.

## U08 — VAT register, reconciliation, and tax summary

| Check | Result |
|---|---|
| Web/desktop VAT register | PASS: `GET /taxes/reports/vat` and `/taxes/reports/vat/summary` |
| Web/desktop VAT reconciliation | PASS: `GET /reports/vat-reconciliation` |
| Tax Summary response fields | PASS: server-returned sales VAT, purchase VAT, and net VAT |
| Unsupported compliance claim | PASS: “Verified” hardcoded status removed; reports distinguish internal reporting from statutory support |
| Web production build | PASS |
| Desktop production build | PASS |
| Focused browser tests | PASS: 11/11 mocked report-center and report scenarios |
| Live API acceptance | NOT RUN |
| Statutory filing/export | NOT IMPLEMENTED or claimed |

These checks verify mocked contract-shaped responses only. VAT reports remain `IMPLEMENTED_UNVERIFIED`, not live-accounting or statutory verification.

Implementation commit: `24f14c8f`.

## U03.18 — Cash and Bank Movement Summary

| Check | Result |
|---|---|
| Web/desktop routes and API client | Implemented: `GET /reports/cash-bank-movements` |
| Backend values and totals | Displays returned per-ledger balances and response totals; no frontend financial aggregation |
| Date filter and server pagination | Implemented |
| Focused browser test | PASS: 1/1 mocked contract-shaped response and date query |
| Complete report-center spec | PASS: 12/12 mocked scenarios |
| Web production build | PASS |
| Desktop production build | PASS |
| Live API acceptance | NOT RUN |

This report remains `IMPLEMENTED_UNVERIFIED`; builds and mocked UI acceptance do not establish live API/accounting correctness.

Implementation commit: `fc1cfb9a`.

## U03.12 — Opening Balance Report

| Check | Result |
|---|---|
| Web/desktop routes and API client | Implemented: `GET /reports/opening-balances` |
| Opening balances | Displays backend-returned amount per postable account |
| Period movements | Not displayed; response mode contains zero movement for this report |
| Focused browser test | PASS: 1/1 mocked contract-shaped response |
| Complete report-center spec | PASS: 13/13 mocked scenarios |
| Web production build | PASS |
| Desktop production build | PASS |
| Live API acceptance | NOT RUN |

This report remains `IMPLEMENTED_UNVERIFIED`; mocked responses do not verify live accounting data.

Implementation commit: `63777979`.

## U04.02 and U05.02 — Return registers

| Check | Result |
|---|---|
| Web/desktop sales returns | PASS: `GET /reports/sales/returns` |
| Web/desktop purchase returns | PASS: `GET /reports/purchases/returns` |
| Mocked browser tests | PASS: 7/7 across Reports Center, cash flow, invoice registers and return registers |
| Web production build | PASS |
| Desktop production build | PASS |
| Live API acceptance | NOT RUN |
| Report exports | NOT AVAILABLE in published sales/purchase report contracts |

## Consolidated checkout checkpoint

- NOT_RUN - Web TypeScript
- PASS - Desktop TypeScript with `pnpm exec tsc --noEmit --incremental false`
- NOT_RUN - Shared UI TypeScript
- NOT_RUN - Web production build
- NOT_RUN - Desktop production build
- PASS - Web Cash Flow browser regression, 1/1 with mocked API. Verified the challenge, invalid-code recovery, normal session preservation, applied date filters and CSV download.
- NOT_RUN - Live PostgreSQL API acceptance

## 2026-12-22 transaction register finalization

- PASS - Web TypeScript, `pnpm exec tsc --noEmit -p apps/web/tsconfig.json`.
- PASS - Desktop TypeScript, `pnpm exec tsc --noEmit -p apps/desktop/tsconfig.json`.
- PASS - Mobile TypeScript and reporting contract assertions (27 report definitions, including seven voucher-register routes and exports).
- PASS - Focused Web mocked browser test for the Unposted Voucher Register (1/1): read-only voucher link, status context, and no posted debit/credit summary.
- PASS - Shared Day Book server-search browser regression (1/1) after aligning its assertions with immediate advanced-filter search and the row/link accessibility wrapper.
- FAIL - Existing Reports Center search/favorites browser test did not navigate to Dashboard after clicking its menu item. This is independent of the new register route and remains open.
- NOT RUN - Authenticated live API and native Mobile acceptance.
## 2026-12-18 continuation

- Ledger book and Day Book search now submits to the report API on Web and Desktop. Exports reuse the applied search, while Mobile reuses it for pagination and server PDF. Voucher reversal links are available in the report views.
- Mobile TypeScript passed for the continuation. Native execution is pending. The Pixel 9 Pro Android virtual device is configured and was idle during this checkpoint.
- Recheck the new browser and accounting scenarios before marking the cross-client report matrix verified.

## Reporting search follow-up

- Desktop Day Book server-search browser test: PASS, 1/1.
- Web Day Book search and protected-export browser cases: both passed in focused attempts. The combined rerun remained unstable with the reused Next dev server aborting a navigation; rerun together against a clean server before closing the gate.
- Web TypeScript check: PASS. Live API and native-client acceptance remain outstanding.
