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
