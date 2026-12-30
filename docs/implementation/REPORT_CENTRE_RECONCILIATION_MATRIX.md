# Report Centre Integration Audit

Audit date: 2026-12-28
Branch at start: `main`
Starting HEAD: `0c7c13c935401e280302d1d99be2c7c8ebb0af41`

This is a static source-contract audit plus focused Mobile contract verification. It is not live tenant, database, or browser acceptance. `packages/ui/src/lib/report-registry.ts` is the Web/Desktop listing (45 entries, each currently labeled `available`). Web App Router and Desktop React Router contain the corresponding destination for every registry path, including the depreciation view query on the fixed asset register. Mobile has a separate, smaller 33-entry `apps/mobile/src/reporting.ts` catalogue and does not expose all 45 Web/Desktop reports.

## Report-to-route inventory

The table records actual report destinations and API families. Web and Desktop use the same registry destinations; their concrete page files are under `apps/web/src/app/(app)` and `apps/desktop/src/pages` with route declarations in `apps/desktop/src/app.tsx`. Source table/detail notes following the table apply by family.

| Report Centre entry | Web/Desktop route | API endpoint / service family | Mobile |
|---|---|---|---|
| Trading Account | `/reports/trading-account` | `GET/POST /reports/trading-account[/export]`  -  `TradingAccountService` | Yes |
| Trial Balance | `/reports/trial-balance` | `GET /reports/trial-balance`; `POST /reports/export`  -  `ReportsService` | Yes |
| Profit & Loss | `/reports/pl` | `GET /reports/profit-loss`; `POST /reports/export`  -  `ReportsService` | Yes |
| Balance Sheet | `/reports/balance-sheet` | `GET /reports/balance-sheet`; `POST /reports/export`  -  `ReportsService` | Yes |
| Changes in Equity | `/reports/changes-in-equity` | `GET/POST /reports/changes-in-equity[/export]`  -  `ReportsService` | No |
| General Ledger | `/reports/general-ledger` | `GET/POST /reports/ledger-books/general[/export]`  -  `OperationsReportsService` | Yes |
| Account & Party Ledgers | `/reports/ledger` | `GET /reports/ledger`; `POST /reports/export`  -  `ReportsService` | Yes (same endpoint) |
| Day Book | `/reports/day-book` | `GET/POST /reports/voucher-registers/day-book[/export]`  -  `OperationsReportsService` | Yes |
| Cash Book | `/reports/cash-book` | `GET/POST /reports/ledger-books/cash[/export]`  -  `OperationsReportsService` | Yes |
| Bank Book | `/reports/bank-book` | `GET/POST /reports/ledger-books/bank[/export]`  -  `OperationsReportsService` | Yes |
| Cash and Bank Movement Summary | `/reports/cash-bank-movements` | `GET/POST /reports/cash-bank-movements[/export]`  -  `OperationsReportsService.accountSummary` | No |
| Opening & Closing Balance Report | `/reports/opening-balances` | `GET/POST /reports/opening-balances[/export]`  -  `OperationsReportsService.accountSummary` | No |
| Income & Expense Details | `/reports/expenses-details` | `GET /reports/profit-loss`; `POST /reports/expenses-details/export`  -  `ReportsService` | No |
| Sales Register | `/reports/sales-register` | `GET/POST /reports/sales/register[/export]`  -  `SalesReportsService` | Yes |
| Sales Return Register | `/reports/sales-return-register` | `GET/POST /reports/sales/returns[/export]`  -  `SalesReportsService` | Yes |
| Sales Order Register | `/reports/sales-orders` | `GET/POST /reports/orders/sales[/export]`  -  operations order-register service | Yes |
| Purchase Register | `/reports/purchase-register` | `GET/POST /reports/purchases/register[/export]`  -  `PurchaseReportsService` | Yes |
| Purchase Return Register | `/reports/purchase-return-register` | `GET/POST /reports/purchases/returns[/export]`  -  `PurchaseReportsService` | Yes |
| Purchase Order Register | `/reports/purchase-orders` | `GET/POST /reports/orders/purchase[/export]`  -  operations order-register service | Yes |
| Receipt Register | `/reports/voucher-registers/receipt` | `GET/POST /reports/voucher-registers/receipt[/export]`  -  `OperationsReportsService` | Yes |
| Payment Register | `/reports/voucher-registers/payment` | `GET/POST /reports/voucher-registers/payment[/export]`  -  `OperationsReportsService` | Yes |
| Contra Register | `/reports/voucher-registers/contra` | `GET/POST /reports/voucher-registers/contra[/export]`  -  `OperationsReportsService` | Yes |
| Journal Register | `/reports/voucher-registers/journal` | `GET/POST /reports/voucher-registers/journal[/export]`  -  `OperationsReportsService` | Yes |
| Reversal Register | `/reports/voucher-registers/reversal` | `GET/POST /reports/voucher-registers/reversal[/export]`  -  `OperationsReportsService` | Yes |
| Voided Vouchers | `/reports/voucher-registers/voided` | `GET/POST /reports/voucher-registers/voided[/export]`  -  `OperationsReportsService` | Yes |
| Unposted Vouchers | `/reports/voucher-registers/unposted` | `GET/POST /reports/voucher-registers/unposted[/export]`  -  `OperationsReportsService` | Yes |
| Party Aging | `/reports/party-aging` | `GET /reports/party-aging`; `POST /reports/export`  -  `ReportsService` | Yes |
| Receivable Summary | `/reports/receivable-summary` | `GET /reports/party-aging`  -  `ReportsService` | No |
| Payable Summary | `/reports/payable-summary` | `GET /reports/party-aging`  -  `ReportsService` | No |
| Stock Ledger | `/reports/stock-ledger` | `GET/POST /reports/stock/ledger[/export]`  -  `StockReportsService` | Yes |
| Stock Aging | `/reports/stock-aging` | inventory stock-aging API  -  inventory service | No |
| Stock Valuation | `/reports/stock-valuation` | `GET/POST /inventory/valuation[/export]`  -  inventory service | Yes |
| Stock Summary | `/reports/stock-summary` | `GET/POST /reports/stock/summary[/export]`  -  `StockReportsService` | Yes |
| VAT Report | `/reports/vat` | `GET /taxes/reports/vat`  -  `TaxesService` | Yes |
| VAT Reconciliation | `/reports/vat-reconciliation` | `GET/POST /reports/vat-reconciliation[/export]`  -  `VatReconciliationReportService` | No |
| Tax Summary | `/reports/tax-summary` | VAT summary, withholding summary, P&L, and company tax profile APIs | No |
| TDS Register | `/reports/tds-register` | `GET /taxes/reports/withholding/register`  -  `TaxesService` | Yes |
| Fixed Asset Register | `/reports/fixed-asset-register` | `GET/POST /reports/fixed-asset-register/...`  -  `OperationsReportsService` | No |
| Depreciation Schedule | `/reports/fixed-asset-register?view=depreciation-schedule` | same fixed-asset response, book and IRD schedule calculation  -  `OperationsReportsService` | No |
| Integrity Vault | `/integrity` | Integrity module report endpoints  -  integrity services | No |
| Anomaly Review | `/anomalies` | Anomaly module endpoints  -  anomaly services | No |
| Cash Flow Statement | `/reports/cash-flow` | `GET/POST /reports/cash-flow[/export]`  -  `CashFlowReportService` | Yes |
| Performance Ratios | `/reports/ratios` | composed `GET /reports/profit-loss` + `GET /reports/balance-sheet` | No |
| Sales Profitability | `/reports/sales-profitability` | `GET/POST /reports/sales/profitability[/export]`  -  `SalesReportsService` | No |
| Foreign Currency Reports | `/reports/foreign-currency` | `GET/POST /reports/voucher-registers/foreign-currency[/export]`  -  `OperationsReportsService` | No |

## Filters, dates, paging, and export behavior by report family

These rows enumerate the UI/API contract shared by the report entries in each family above. "Visible" means the current Web/Desktop page exposes the filter; it does not mean it was browser-tested.

| Entries | Visible and API filters | Date basis and status behavior | Paging, totals, export, drilldown |
|---|---|---|---|
| Trading Account | Period, fiscal period, compare; `TradingAccountQuerySchema` accepts AD/BS period and compare | Accounting/reporting period; posted balances and reversal-aware P&L data | Statement response; dedicated CSV/XLSX/PDF API export; account rows link to ledger |
| Trial Balance | Period/fiscal period; report view/search/columns in screen and generic export | Accounting date; posted ledgers, opening balance included in opening/closing views, voids excluded | API statement response; PDF/CSV/XLSX generic export; row to account ledger |
| Profit & Loss; Income & Expense Details | Period/fiscal period; Income & Expense view can toggle both/income/expense; search is presentation-side | Accounting period; posted transactions and reversal effects; no draft/void contribution | Statement response; P&L generic export, Income & Expense endpoint export; account ledger drilldown |
| Balance Sheet | As-of AD/BS date, comparison mode/date, search, zero/inactive display; maturity exception links are permission-gated | As-of balance with posted history and opening balances; void excluded; date is a point-in-time, not a period | Statement response; generic PDF/CSV/XLSX; account or P&L drilldown; audit acceptance not run here |
| Changes in Equity | Period AD/BS/fiscal filters; no search | Posted period movements between opening and closing equity balances; reversals follow posted ledger activity | All equity rows in response; dedicated CSV/XLSX/PDF API export; ledger detail links |
| Account & Party Ledgers | Required accountId or partyId, from/to AD/BS | Accounting date; posted ledger entries, opening component and running balances | Ledger response; generic export needs selected account/party; source voucher and account/party navigation |
| General Ledger; Cash Book; Bank Book | Period, account/party, voucher type, status where supported, text, amount bounds, sort; server schemas also accept page/pageSize | Accounting date; default posted only; specific status filter supports operational status views | API page default 50, max 200; dedicated server export; running balance and voucher/account links |
| Day Book; Receipt/Payment/Contra/Journal/Reversal/Voided/Unposted registers | Period, party, status, text, amount bounds; some pages expose a subset of schema fields | Voucher/accounting date; posted registers exclude drafts and voids, reversal register includes posted reversals, Voided and Unposted explicitly show those records | Server paging defaults 50, max 200; dedicated export endpoints; voucher detail drilldown |
| Cash/Bank Movement Summary; Opening & Closing Balances | Period, search/page; groupId schema exists but these specific endpoints omit groupId | Accounting period movement plus opening/closing balances; not equivalent to Cash Flow Statement | Server paging; dedicated CSV/XLSX/PDF API exports; account link opens ledger |
| Sales and Sales Return Registers | Period, party, text/status and amount bounds (API schema); individual UI screens may expose fewer | Accounting date; posted invoices/returns plus linked posted reversals; drafts and voids excluded | Server paging; export endpoint gathers all rows; voucher/invoice and party navigation |
| Purchase and Purchase Return Registers | Period, party, text/status and amount bounds (API schema); individual UI screens may expose fewer | Accounting date; posted purchases/returns and reversals; drafts and voids excluded | Server paging; dedicated export; voucher/invoice and party navigation |
| Sales/Purchase Order Registers | Period, party, status, text, amount bounds | Order/document dates and order lifecycle status, not posted ledger activity; open/fulfilled/received/cancelled/draft are represented according to the endpoint | Server paging; export endpoints load result rows; order/party navigation |
| Party Aging; Receivable Summary; Payable Summary | As-of AD/BS date, text search where supplied, customer/supplier view | As-of open-document balances aged by due date; opening details/unaged amounts and allocations are handled by party reporting logic; receivables and payables remain separate | `ReportsService.partyAging`; response contains aggregates and party rows; generic export; party statement/ledger links |
| Stock Summary; Stock Ledger | Period, item, warehouse; page/pageSize; stock ledger also item/warehouse | Inventory movement date from stock ledger; posted source documents/reversals are respected, and non-voucher stock movements use their source records | API paging max 200 and totals; matching `/reports/stock/:report/export`; item/warehouse and source voucher links |
| Stock Valuation; Stock Aging | As-of date, item, warehouse; valuation additionally bin/group/search/include-zero | Point-in-time valuation/aging, not the accounting period flow; inventory layer/cost configuration is authoritative | Valuation export endpoint exists; Mobile preview/export now preserves as-of/item/warehouse/search. Stock Aging screen export/paging parity remains unverified |
| VAT Report; VAT Reconciliation; Tax Summary; TDS Register | Period; VAT register also source, tax code, search and visible columns; reconciliation account/status; tax summary reads company VAT/TDS switches; TDS register period/search | VAT data uses posted tax/voucher dates and tax snapshots; TDS uses posted withholding line snapshots and remittance allocations; tax summary is management output, not an IRD filing | VAT register and tax summary exports are currently generated locally from loaded rows/values; VAT reconciliation has dedicated server export; TDS register export availability varies by client. No statutory filing is produced by these reports |
| Fixed Asset Register; Depreciation Schedule | As-of date, search, asset class/category, linked account, location, status; schedule is a view of the same page | Asset-register as-of basis; posted acquisitions and stored asset events; book depreciation uses useful life/method/available-for-use/residual value; tax schedule uses configured IRD tax classes/rates and tax-year timing | Asset list/detail and linked vouchers/ledgers; register export is present. Preview schedule and tax calculation lack database-backed acceptance in this pass |
| Integrity Vault; Anomaly Review | Product-specific integrity checks / anomaly filters; exact route-level controls are outside the report controllers | Source-specific checks; not financial statement totals | Separate modules and permissions; not counted as the `/reports/*` family. Detail links and role matrix remain unverified |
| Cash Flow Statement | Period and compare range; direct/indirect/both presentation; account classification overrides where allowed | Selected accounting period; direct cash movement is from posted cash/bank counterpart lines; indirect reconciliation uses posted profit, non-cash and working-capital data; unresolved classification is surfaced | Service emits reconciliation and classified/unclassified activity; CSV/XLSX/PDF server export; source transaction/account links where identifiers exist |
| Performance Ratios | Period | P&L uses period; liquidity/leverage uses period-end Balance Sheet | Derived from P&L/BS responses. Local export covers displayed ratios and formulas; no separate API. Maturity incompleteness or zero denominator yields unavailable ratio, not a guessed value |
| Sales Profitability | Period and text; API supports page/pageSize; Web/Desktop request 100 rows per page with visible Previous/Next controls; filter changes return to page 1 | Accounting date; posted invoices, returns, and reversals; cost of sales comes from posted ledger lines; missing COGS stays incomplete | API paginates (max 200); visible preview pagination and server export use the same filters. Export contains the same seven columns as the preview and all matching rows. Mocked Web pagination and search preservation passed; source voucher navigation/live data remain unverified. |
| Foreign Currency Reports | Period and text; API supports page/pageSize; Web/Desktop request 100 rows per page with visible Previous/Next controls; filter changes return to page 1 | Posted voucher/accounting date and stored document exchange rate; no period-end remeasurement | Server export uses the same filters and visible columns and includes all matching rows. Mocked Web pagination and search preservation passed; source voucher navigation/live data remain unverified. FX remeasurement remains blocked on approved rate and accounting policy. |

## Shared backend and behavior

- Report controllers scope normal data access by `user.companyId`. Financial/report endpoints generally require `reports.view`; report export endpoints generally require `reports.view`, `export.pdf`, and sensitive step-up. The generic `POST /reports/export` instead explicitly requires `export.pdf` and step-up and accepts only Trial Balance, P&L, Balance Sheet, Party Aging, and Ledger.
- API date/filter schemas are not one universal contract. Financial ledgers use accounting date and AD/BS date inputs where supported; Balance Sheet and aging are point-in-time; fixed assets use `asOf`; inventory valuation/aging are point-in-time; transaction registers use reporting-period accounting dates; VAT register/reconciliation use tax/voucher dates. Page schemas default to 50 and cap at 200. Export schemas omit page controls and server export methods fetch all supported rows in pages where needed.
- Posted financial statements exclude drafts and voids. Posted reversals are represented through report-specific reversal-aware source logic. The unposted and voided voucher registers intentionally include those statuses as historical/operational views. Sales register queries include posted source documents and reversals; inventory reports use their stock ledger/source-document rules. Opening balances are report opening components or opening-ledger records according to the report; do not combine their semantics across reports.
- Source tables differ by family: financial statements and ledgers use chart accounts, vouchers, and voucher lines; subledger/aging reports also use parties, invoices, allocations, and opening details; sales/purchase registers use invoices, voucher history and snapshots; inventory uses stock ledger/layers and item/warehouse masters; tax reports use VAT register lines, tax-code snapshots, withholding voucher-line snapshots, mappings, and GL; fixed assets use posted acquisition lines plus asset register/activity and depreciation metadata.
- Core drilldowns are wired in the report components/pages to voucher detail, account/party ledger, item/stock ledger, or asset detail where source IDs are present. A static audit cannot verify that every row has a valid source record in a real tenant. Sales profitability and foreign-currency previews now expose page navigation at 100 rows per page; their exports include all API rows matching the same filters. Browser pagination and live source-record acceptance remain gaps.
- Web/Desktop report pages use the shared report view and the app's date/format helpers where available. Some pages export locally from currently loaded rows; some call authenticated export APIs. Performance Ratios is computed in the page from P&L and Balance Sheet and exports its displayed ratio table locally. Tax Summary also creates its exports locally from the values currently loaded. Those are not server-side report export routes.

## Mismatches fixed in this audit

1. Mobile Stock Summary advertised PDF while sending `/inventory/report/export`, which is a stock-data endpoint rather than the paginated report's file export. It now calls `/reports/stock/summary/export`, carries item/warehouse/date filters, and enables the same CSV/XLSX/PDF options for AD and BS dates.
2. Mobile VAT Summary advertised CSV/XLSX/PDF but sent its export request to VAT Reconciliation, which compares a different report source and response. The export formats are now correctly unavailable for that summary until a matching export endpoint exists. The report preview remains available.
3. Mobile Stock Valuation omitted selected as-of date, item, and search filters in its preview request. It now maps the selected date to `asOf`/`asOfBs` and carries item, warehouse, and query filters into preview and export.

## Follow-up status from commit `0c7c13c935401e280302d1d99be2c7c8ebb0af41`

Audit date: 2026-12-28. The changes in this follow-up are source-level implementation and focused checks. No browser, authenticated tenant, native device, or database flow was exercised. “Partially verified” means the listed source contract/tests passed; it does not mean the full report user flow passed.

### Per-report acceptance status

| Report | Web/Desktop | Mobile | Remaining acceptance gap |
|---|---|---|---|
| Trading Account | Not tested | Partially verified: static contract only | Browser route, filter/date behavior, data reconciliation, export permissions/content, and row drill-through. |
| Trial Balance | Not tested | Partially verified: static contract only | Same full-flow, permission, and export parity checks; balance reconciliation. |
| Profit & Loss | Not tested | Partially verified: static contract only | Same full-flow, permission, and export parity checks; statement reconciliation. |
| Balance Sheet | Partially verified: mocked Desktop browser checks cover refresh, type-filtered statement rows, comparison, and print/export UI; one reporting-settings flow still fails in the harness. | Partially verified: static contract only | Database reconciliation, authenticated export response/content, permission-denied behavior, real-account drill-through, and the reporting-settings route. |
| Changes in Equity | Partially verified: mocked Web browser check validates the default AD fiscal-year request, equity roll-forward row, and closing value. | Not in Mobile catalogue | Browser filter-change/export acceptance and opening/movement/closing reconciliation against live ledger data. |
| General Ledger | Not tested | Partially verified: static contract only | Browser flow, account/page filter behavior, running balances, export parity, and source links. |
| Account & Party Ledgers | Not tested | Partially verified: static contract only | Browser flow and selected-account/party ledger, opening, and running-balance parity. |
| Day Book | Not tested | Partially verified: static contract only | Browser flow, status/date boundaries, source links, and export parity. |
| Cash Book | Not tested | Partially verified: static contract only | Browser flow, account eligibility, running balance, and export parity. |
| Bank Book | Not tested | Partially verified: static contract only | Browser flow, account eligibility, running balance, and export parity. |
| Cash and Bank Movement Summary | Not tested | Not in Mobile catalogue | Browser flow and totals against cash/bank books. |
| Opening & Closing Balance Report | Not tested | Not in Mobile catalogue | Browser flow and opening/closing balances against GL. |
| Income & Expense Details | Partially verified: mocked Web browser check validates income/expense toggle visibility and ledger-link destinations. | Not in Mobile catalogue | Filter/date/export acceptance and live P&L source reconciliation. |
| Sales Register | Not tested | Partially verified: static contract only | Browser flow, posted/reversal cases, and filtered export parity. |
| Sales Return Register | Not tested | Partially verified: static contract only | Browser flow, posted/reversal cases, and filtered export parity. |
| Sales Order Register | Not tested | Partially verified: static contract only | Browser flow and order status/date/export parity. |
| Purchase Register | Not tested | Partially verified: static contract only | Browser flow, posted/reversal cases, and filtered export parity. |
| Purchase Return Register | Not tested | Partially verified: static contract only | Browser flow, posted/reversal cases, and filtered export parity. |
| Purchase Order Register | Not tested | Partially verified: static contract only | Browser flow and order status/date/export parity. |
| Receipt Register | Not tested | Partially verified: static contract only | Browser flow, status/date boundaries, export permissions/content, and voucher drill-through. |
| Payment Register | Not tested | Partially verified: static contract only | Same register flow, permission, export, and drill-through checks. |
| Contra Register | Not tested | Partially verified: static contract only | Same register flow, permission, export, and drill-through checks. |
| Journal Register | Not tested | Partially verified: static contract only | Same register flow, permission, export, and drill-through checks. |
| Reversal Register | Not tested | Partially verified: static contract only | Reversal/source linkage and filtered export acceptance. |
| Voided Vouchers | Not tested | Partially verified: static contract only | Voided-status access, date filtering, export, and voucher drill-through. |
| Unposted Vouchers | Not tested | Partially verified: static contract only | Draft/pending-post status access and permission/export acceptance. |
| Party Aging | Not tested | Partially verified: static contract only | Browser flow, aging/allocations, AD/BS dates, and party drill-through. |
| Receivable Summary | Partially verified: mocked Web and Desktop checks validate separate summary page, party values, advance label, total, and Web AD as-of query. | Not in Mobile catalogue | Live party/control-account reconciliation, export permissions/content, and real allocation/source drill-through. |
| Payable Summary | Partially verified: mocked Web and Desktop checks validate separate summary page, party values, advance label, total, and Web API request. | Not in Mobile catalogue | Live party/control-account reconciliation, export permissions/content, and real allocation/source drill-through. |
| Stock Ledger | Not tested | Partially verified: static contract only | Browser flow, inventory source rows, warehouse filters, export, and drill-through. |
| Stock Aging | Partially verified: mocked Web browser check validates the as-of snapshot request, rendered row, local search/empty state, and report page route. | Not in Mobile catalogue | Group/bucket/tracking filters, export content, real inventory layers/valuation reconciliation, and live permissions. |
| Stock Valuation | Not tested | Partially verified: static contract only | Browser/native file flow and reconciliation to inventory GL/layers. |
| Stock Summary | Not tested | Partially verified: static contract only | Browser/native file flow and reconciliation to stock ledger. |
| VAT Report | Not tested | Partially verified: static contract only | Authenticated tax report and export flow; reconciliation to VAT GL and statutory acceptance. |
| VAT Reconciliation | Not tested | Not in Mobile catalogue | Browser flow, account mappings, and export parity. |
| Tax Summary | Not tested | Not in Mobile catalogue | Tax policy/source-data decisions and statutory acceptance remain required. |
| TDS Register | Partially verified: mocked Web browser check validates register row, period total, party grouping/filter, and party URL navigation. | Partially verified: Mobile request contract covers its catalogued route and date/export mapping; native UI not exercised. | Live withholding register reconciliation, role/permission denial, authenticated exports, and native sharing. |
| Fixed Asset Register | Partially verified: mocked Web browser test opens an asset detail and follows its source voucher link. The check exposed and fixed a non-navigating voucher callback. | Not in Mobile catalogue | Real asset records, add/edit/activity API acceptance, ledger drill-through, filters, exports, and database reconciliation. |
| Depreciation Schedule | Partially verified: mocked Web browser check validates schedule route rendering and propagation of URL `asOf` to the fixed-asset API. This check caught and fixed ignored `asOf` URL state. | Not in Mobile catalogue | Database-backed book/tax calculation and IRD boundary acceptance, ledger links, and schedule export parity. |
| Integrity Vault | Partially verified: mocked Web browser check validates dashboard summary and voucher verification request. | Not in Mobile catalogue | Authenticated permission matrix, real verification against journal history, and source-record acceptance. |
| Anomaly Review | Partially verified: mocked Web browser check validates alert rendering and submits a human review status. | Not in Mobile catalogue | Authenticated permission matrix, persisted review workflow, and source-voucher acceptance. |
| Cash Flow Statement | Partially verified: mocked Web browser flow renders the statement, switches direct/indirect/both, applies a custom AD date range, and completes the step-up CSV export flow. | Partially verified: static contract only | Database-backed direct/indirect/cash reconciliation, real export permission enforcement/content, and source-account transaction acceptance. Individual voucher rows remain intentionally absent from this statement UI. |
| Performance Ratios | Partially verified: mocked Web browser check validates P&L and Balance Sheet requests plus representative gross-margin/current-ratio rendering. | Not in Mobile catalogue | Filter/date alignment, denominator edge cases, export parity, and live statement inputs. |
| Sales Profitability | Partially verified: mocked Web browser pagination check confirms page-2 row/range and search preservation; page source has voucher-ID buttons. API export regression test covers filter forwarding and CSV/XLSX/PDF headings/values. No tenant data. | Not in Mobile catalogue | Live API navigation, voucher route acceptance, all-format permission/content parity in browser, and sales/COGS reconciliation. |
| Foreign Currency Reports | Partially verified: mocked Web browser pagination check confirms page-2 row/range and search preservation; page source has voucher-ID buttons. API export regression test covers filter forwarding and CSV/XLSX/PDF headings/values. No tenant data. | Not in Mobile catalogue | Live API navigation, voucher route acceptance, all-format permission/content parity in browser. Period-end FX remeasurement remains blocked on approved rate and accounting policy. |
| TDS Reconciliation | Not in Web/Desktop catalogue | Partially verified: Mobile request contract now checks catalogued route, AD/BS date mapping, and no unsupported export. | Authenticated UI/API acceptance, withholding-to-GL reconciliation, permissions, and native sharing. |
| VAT Summary | Not in Web/Desktop catalogue | Partially verified: Mobile contract checks route, AD/BS date mapping, and that unsupported exports remain unavailable. | Native UI/API acceptance, matching export endpoint, tax reconciliation, and native sharing. |

## Continuation update — 2026-12-29

Starting repository state for this continuation: `main` at `f1ae2dc1f42d52f129d36c4ada370c5b546317cf`. The four untracked root ZIP files were preserved. The 45-entry Web/Desktop registry and 33-entry Mobile catalogue were re-read; the Mobile reporting contract script covers 29 keys. The older follow-up section above describes the earlier 2026-12-28 source audit and its test results; this section supersedes its Web “no browser test” notes for the reports listed below.

### Browser evidence added

| Report / surface | Result | Evidence and limit |
|---|---|---|
| Cash Flow Statement — Web | Partially verified | `apps/web/e2e/cash-flow-report.spec.ts`: 1 mocked-browser test passed. It rendered server-shaped figures, exercised direct/indirect/both presentation, selected an AD custom date range through the dual-calendar control, and completed invalid-code then successful step-up CSV export. No real API, tenant, database, or export permission service was called. The test fixture was updated to include required `activityLines` and `indirect` response fields and the mock handles CORS preflight. |
| Sales Profitability — Web | Partially verified | `apps/web/e2e/report-preview-pagination.spec.ts`: pagination test passed. Mocked page 1 and page 2, visible range, search-filter forwarding, and voucher button presence were checked. Voucher navigation itself is not covered. |
| Foreign Currency Reports — Web | Partially verified | Same pagination test passed for the foreign-currency register: mocked page 1/page 2, visible range, search-filter forwarding, and voucher button presence. Voucher navigation itself is not covered. Period-end remeasurement policy remains unapproved. |
| Balance Sheet — Desktop | Partially verified | `apps/web/e2e/balance-sheet-report.spec.ts` under `playwright.desktop.config.ts`: refresh and outage/reconnect flows passed in the four-test run; the comparative/filter flow passed when rerun after correcting its assertion to scope to the statement table while retaining the independent unclassified-maturity exception; the reporting-settings test failed because it could not find “Company Accounting Settings.” The full four-test set was not rerun after the assertion correction. |

### Current inventory status counts

Across 47 unique report entries in the union of the 45 Web/Desktop and 33 Mobile catalogues: **0 fully verified, 31 partially verified, 0 wholly blocked, and 16 not tested**. “Partially verified” includes Mobile static contract coverage for 29 entries, plus Web pagination/API-export coverage for Sales Profitability and Foreign Currency. The Web/Desktop client flows remain unverified for most reports. The FX remeasurement capability is blocked as a policy-dependent subfeature, not as the existing transaction-rate register. Database-backed accounting acceptance is blocked until an explicitly authorized disposable database is supplied; native Mobile sharing is blocked until a supported device/runtime is available.

### Checks in this continuation

- `pnpm --filter lekhaly-web exec playwright test --config playwright.config.ts --workers=1 --reporter=line e2e/cash-flow-report.spec.ts` — passed, 1 test. Mocked Web flow only.
- `pnpm --filter lekhaly-web exec playwright test --config playwright.config.ts --workers=1 --reporter=line e2e/report-preview-pagination.spec.ts` — passed, 2 tests. Mocked Web flow only; voucher links were rendered but not followed.
- `pnpm --filter lekhaly-web exec tsc --noEmit` — passed.
- `pnpm --filter lekhaly-mobile test:reporting` — passed: 29 report keys and AD/BS/export request assertions. Node emitted a non-fatal module-type warning.
- `pnpm --filter lekhaly-web exec playwright test --config playwright.desktop.config.ts --workers=1 --reporter=line e2e/balance-sheet-report.spec.ts` — 2 passed, 2 failed before the test assertion correction. The correction was then verified with `--grep 'keeps summary totals independent'` — passed, 1 test. The reporting-settings route failure remains unresolved and the full Desktop file has not been rerun after the test correction.
- A broader Web Playwright batch was interrupted after slow tests and timeout/assertion failures; it is not acceptance evidence. The focused Cash Flow and pagination specs above were then run separately.
- No database or authenticated tenant was used. No migrations were applied. Mobile native sharing and real API export permission checks were not run in this continuation. Prior API export unit tests/build and Mobile type/contract outcomes remain recorded in the 2026-12-28 section; they were not rerun here.

### Focused changes and evidence

- Sales Profitability and Foreign Currency Web/Desktop previews now request 100-row pages and display range, page count, Previous, and Next. Changing the search/date filter reloads page 1; navigation carries the same filter object. The server totals remain report-wide. API ordering is deterministic by accounting date plus voucher ID for foreign currency, and by the source query order for sales profitability.
- Both report exports now use the preview table columns and the same filter schema. Their handlers retrieve all matching rows independently of preview page. Voucher cells link to source voucher IDs where present. Focused tests parse CSV, XLSX, and PDF output and compare headings and representative row values.
- `apps/api/src/modules/reports/report-preview-export.spec.ts`: 2 focused tests check filter forwarding, visible columns, and representative values across CSV/XLSX/PDF for both reports. The tests use stubs and do not connect to PostgreSQL.
- `apps/mobile/scripts/reporting-contract-check.mjs` checks 29 Mobile report keys plus AD/BS query construction, filters, and export request construction. It does not run an Expo app, call authenticated APIs, or test native file sharing.
- The shared registry/source inventory above maps 45 Web/Desktop entries to page and API families. Route presence in source is not a browser route check. No route-by-route UI, loading/empty/error, permission, or real drill-through acceptance was performed in this follow-up.
- CSV/XLSX/PDF permission enforcement is present in controller decorators for the report export endpoints inspected (`reports.view`, `export.pdf`, sensitive step-up). Unauthorized/step-up-denied behavior and generated file opening/content in browser or native clients were not exercised.
- AD and BS date inputs are supported by the common API reporting schemas and the Mobile request builder contract. The Web/Desktop shared date control supports dual-calendar input and normalizes the chosen date before requests. This follow-up did not exhaustively exercise every reports AD/BS conversion or boundary dates.
- No authorized disposable database was supplied. `operations-reports.postgres.spec.ts` was not run. `lekhaly_accounting` and every other database were left untouched; no migrations were applied.
- Period-end foreign-currency remeasurement remains blocked: this report is a transaction-rate register and no closing-rate source or approved accounting policy was provided. No FX remeasurement or unrealized gain/loss rule is inferred.

### Checks run in this follow-up

| Check | Result |
|---|---|
| `pnpm --filter lekhaly-web exec tsc --noEmit` | Passed. |
| `pnpm --filter lekhaly-desktop build` | Passed after final shared UI changes; Vite emitted existing Tauri import and large-chunk warnings. |
| `pnpm --filter lekhaly-mobile typecheck` | Passed. |
| `pnpm --filter lekhaly-mobile test:reporting` | Passed: 29 required report keys and AD/BS/filter/export assertions. Node printed a non-fatal module-type warning. |
| Existing API report unit suites (`reports.service.spec.ts`, `trading-account.service.spec.ts`, `reporting-period.spec.ts`, `report-table-export.spec.ts`) | Passed: 4 suites, 27 tests. |
| `pnpm --filter lekhaly-api test -- --runInBand report-preview-export.spec.ts` | Passed: 1 suite, 2 tests; CSV, XLSX, and parsed PDF assertions for both reports. |
| `pnpm --filter lekhaly-api build` | Passed after report export changes. |
| Browser/E2E, native Mobile sharing, disposable PostgreSQL | Not run; no authenticated tenant/device/disposable database supplied. |

No report is marked fully accepted. The four untracked ZIP files at the repository root were preserved.

## Latest continuation evidence - 2026-12-29

This addendum supersedes the prior statements that Sales Profitability and Foreign Currency voucher navigation had not been exercised, and records a rerun of the legacy Web Report Centre suite. Repository branch remains `main`; intended changes from this continuation are not committed yet.

### Additional focused checks

| Surface | Result | Evidence and limit |
|---|---|---|
| Cash Flow Statement - Web retry | Passed, mocked browser | `apps/web/e2e/report-center.spec.ts` Cash Flow test now uses the current `activityLines` and `indirect` response contract, asserts the visible unclassified cash summary, and confirms individual voucher rows are not shown. The test passed after these fixture/assertion corrections. |
| Sales Profitability - Web paging and voucher drill-through | Passed, mocked browser | `apps/web/e2e/report-preview-pagination.spec.ts`: page 1 to page 2, 100-row page range, search filter retention, then click to `/vouchers/sales-voucher-2`. |
| Foreign Currency - Web paging and voucher drill-through | Passed, mocked browser | Same test file: page 1 to page 2, filter retention, then click to `/vouchers/fx-voucher-2`. This verifies stored voucher navigation only; period-end remeasurement remains blocked by policy/rate inputs. |
| Sales Profitability and Foreign Currency - API export | Passed, stubbed unit tests | `apps/api/src/modules/reports/report-preview-export.spec.ts`: CSV/XLSX/PDF filters, columns and representative values; no database or permission middleware integration. |
| Reports Center navigation/favorites - Web | Failed, mocked browser | `e2e/report-center.spec.ts` menu item `Go to Dashboard` remained at `/reports`; dashboard destination navigation is unresolved. Opening the menu with the explicit toggle did not change the result. |

### Legacy Web report suite rerun

`pnpm --filter lekhaly-web exec playwright test --config playwright.config.ts --workers=1 --reporter=line --timeout=30000 e2e/report-center.spec.ts` ran 16 tests: 2 passed and 14 failed. The passing tests were the legacy `/reports/other` redirect and Cash Flow retry. Failures were Reports Center dashboard navigation; Cash/Bank Movement and Opening/Closing report expected headings; Sales/Purchase/Sales Return/Purchase Return test rows or values; VAT Reconciliation and VAT Report expected copy/headings; Tax Summary loaded/error expectations; Trading Account and General Ledger row/value expectations; and Bank Book test metadata/row expectations. These failures establish that the legacy suite is not green; they are not classified as product defects without matching current API fixtures and UI contracts. The exact failing assertions are retained in `apps/web/test-results` for local review and are not committed.

The Playwright Web server is now configured with same-origin `NEXT_PUBLIC_API_BASE_URL` so route mocks can intercept API requests without cross-origin behavior. This is test-only configuration. It does not make the mocked tests authenticated integration acceptance.

### Current limits and gate

The report inventory remains **0 verified, 31 partially verified, 0 policy-blocked whole reports, and 16 not tested** across 47 union entries. The nonzero partial count includes Mobile contract-only checks, so it must not be read as end-to-end acceptance. No route-by-route review of loading/empty/error/permission states, export permissions, AD/BS boundaries, or data reconciliation was completed. The failed browser tests and unresolved dashboard destination prevent marking their flows accepted. No authorized disposable database or native Mobile runtime was available; no database was accessed and no migration was applied. FX remeasurement remains an unapproved policy-dependent feature.

### Checks run during this continuation

| Check | Result |
|---|---|
| `pnpm --filter lekhaly-web exec tsc --noEmit` | Passed. |
| `pnpm --filter lekhaly-desktop build` | Passed. Vite emitted existing Tauri mixed-import and large-chunk warnings. |
| `pnpm --filter lekhaly-mobile typecheck` | Passed. |
| `pnpm --filter lekhaly-mobile test:reporting` | Passed: 29 report keys and AD/BS/export request assertions. Node emitted a non-fatal module-type warning. |
| `pnpm --filter lekhaly-api test -- --runInBand report-preview-export.spec.ts` | Passed: 1 suite, 2 tests for CSV/XLSX/PDF export filters, columns, and values. Jest ran the requested file despite the package script forwarding an extra `--`. |
| `pnpm --filter lekhaly-api build` | Passed. |
| Cash Flow retry Web E2E | Passed: 1 mocked-browser test. |
| Sales Profitability and Foreign Currency Web E2E | Passed: 2 mocked-browser tests including pagination, retained search filters, and voucher navigation. |
| Full `e2e/report-center.spec.ts` Web suite | Failed: 2 passed, 14 failed, as itemized above. |
| `git diff --check` | Passed; Git printed only line-ending conversion notices for the new/modified Playwright files. |
| Database-backed report tests, authenticated export authorization, native Mobile sharing | Not run: no disposable database, authenticated tenant, or native device/runtime was supplied. |

## Report Centre continuation — 2026-12-29

This continuation investigated the prior 14 failures in `apps/web/e2e/report-center.spec.ts` against current Web components, API clients, and response fixtures. It did not complete the full cross-platform acceptance gate.

### Failure disposition and changes

| Prior failure area | Finding and action |
|---|---|
| Reports Center dashboard destination | Product defect reproduced: the destination callback did not leave `/reports`. The menu destination is now a real `/dashboard` link while retaining the callback. The mocked browser navigation/favorites case passed. |
| Reports Center favorite persistence | The control could accept clicks before saved preference loading completed. It is disabled until preferences are ready. The mocked browser navigation/favorites case passed. |
| Cash/Bank Movement and Opening/Closing titles, account cell, and date filters | Test expectations were stale: current headings use “Cash & Bank Movement Summary” and “Opening & Closing Balance Report”; account rows are ledger links; the shared date control uses “Custom Range” and “Apply Range”, with Enter committing the AD dates. Current test assertions/fixture were aligned. Cash/bank and opening balance focused checks passed on the correctly configured same-origin test server. |
| Sales/Purchase/return register rows and totals | Inspected current default visible columns, `SalesRegisterResponse`/`PurchaseRegisterResponse`, and dedicated register components. Updated fixtures with required purchase document totals and return amounts; updated labels and visible voucher expectations. Sales Register passed in the focused Web run. Purchase Register and both return registers were not all rerun to completion after the final edits. |
| VAT Reconciliation and VAT Report | The old reconciliation alert and disclaimer/heading expectations did not match the current UI. The report presents an exception count and row-level Mismatched status; VAT Report uses the document number and explicitly says it is not an official IRD filing. Updated the fixture to the service’s `basis`, `comparisons`, `accounts`, and `entries` response and assertions. VAT reconciliation passed in the complete suite run before that worker later exited. |
| Tax Summary | The current component makes no general “compliance verification” claim; it labels the income tax card as a planning estimate. Test now asserts absence of verification/filing claims. Retry fixture now waits for the actual API error before enabling success, avoiding a transient global alert or Strict Mode request race. Focused mocked browser retry and summary checks passed. |
| Trading Account | Its date filter is the shared dual-date range picker, not inline fiscal-period selects; comparison summary text is “Compared with”; account rows expand from their group. Updated the test to these controls and row layout. Focused mocked browser test passed, including final `from`, `to`, and `compare=true` query checks. |
| General Ledger | The first render omitted conditional Account and Running Balance columns because the generic report table initialized its internal column list before the API response added those columns. Passed the current controlled General Ledger columns explicitly to the table. Focused mocked browser check passed and verified account-ledger link and running-balance display. |
| Bank Book | The current UI uses Filter Settings with a bank-account selector and Posted Entry Type, not inline account/voucher selects. Test now exercises that dialog. It passed in the complete suite run before the later worker crash. |

### Checks and acceptance limits

| Check | Result |
|---|---|
| Focused Web browser run: Sales Register, Tax Summary error/retry, Trading Account, General Ledger | Passed: 4 tests, mocked responses; no live API or tenant. |
| Focused Web browser run: Opening & Closing Balance | Passed: 1 test, mocked response. |
| Latest full `e2e/report-center.spec.ts` rerun | Did not complete: the first test stalled without progress output and the run was stopped manually; it is not acceptance evidence. A separate five-test focused rerun also did not complete because the Playwright worker exited unexpectedly (`3221226505`) on Purchase Register. |
| `pnpm --filter lekhaly-web exec tsc --noEmit` after final General Ledger column change | Passed, exit code 0. |
| Database, authenticated export permission, Mobile native sharing | Not run: no authorized disposable database, authenticated tenant, or native runtime supplied. |

Report inventory remains **0 verified, 31 partially verified, 0 wholly blocked, and 16 not tested** across 47 unique Web/Desktop/Mobile entries. FX remeasurement remains blocked on approved accounting policy and closing-rate source. The completion gate is not passed.

## Continuation results — 2026-12-29

This addendum supersedes the prior statement that the main mocked Web suite was unfinished. The report-specific browser suites below now complete serially. These checks use mocked API responses and establish UI/request-contract behavior only; they do not establish live tenant, database, export-permission, or native-device acceptance.

### Failure investigation and fixes

| Area | Finding and change |
|---|---|
| Cash Flow initial error and retry | Slow Next.js hydration caused the test's 5-second alert assertion to run before the report request existed. The test now waits for the actual mocked `GET /v1/reports/cash-flow` 503 before checking the alert, then verifies retry and server-returned figures. The Cash Flow report itself needed no change. |
| Sales Register response timing | The test asserted values after only the heading appeared. It now waits for the actual mocked register response and confirms HTTP 200 before asserting server totals. |
| Balance Sheet maturity override and voucher review | Updated the test to the current advanced override flow: follow “Review maturity override,” save a direct classification, clear it, and confirm the report returns to unclassified. Voucher actions now render real links when the Web route supplies a URL builder; the test verifies the emitted destination. Full destination-page acceptance is still not established by this mocked test. |
| Report navigation and display settings | Updated stale test selectors to match current exact “Back”/“Show Back Options” controls, “Go to Dashboard” destination, and Trial Balance “Filter Settings” dialog. Configuration framework selection is a collapsed radio-card section, not a select input. |
| Test runner reliability | Kept the Next dev-server heap at 1536 MB and ran Playwright with one worker and a 768 MB test-runner heap. This avoided the observed dev-server self-restart and worker crash in the serial report runs. No runner exit occurred during the final report-suite runs. |

### Exact checks

| Check | Result |
|---|---|
| `apps/web/e2e/report-center.spec.ts` with `--workers=1 --timeout=120000` | Passed: 16/16 tests in 5.0 minutes. Includes Cash Flow retry, Cash/Bank Movement, Opening Balance, Sales Register, Purchase Register, Sales Return, Purchase Return, VAT Reconciliation, VAT Report, Tax Summary (normal and retry), Trading Account, General Ledger, Bank Book, and Reports Center navigation/favorites. |
| `cash-flow-report.spec.ts`, `balance-sheet-report.spec.ts`, `trial-balance-report.spec.ts`, `profit-loss-authoritative.spec.ts`, `report-preview-pagination.spec.ts`, `voucher-registers.spec.ts` with one worker | Passed: 12/12 tests in 6.5 minutes. Includes the Balance Sheet override/clear and read-only flow, Trial Balance display/drill-through, P&L sales-return presentation/drill-through, Sales Profitability and Foreign Currency pagination, and unposted voucher register. |
| Isolated Sales Register test after adding response synchronization | Passed: 1/1 in 47.5 seconds; mocked HTTP 200 and server totals. It was rerun before the final 16-test main suite, which also passed. |
| Web TypeScript: `pnpm --filter lekhaly-web exec tsc --noEmit` | Passed, exit code 0. |
| Mobile report contract: `pnpm --filter lekhaly-mobile test:reporting` | Passed: 29 required reports and AD/BS/export assertions. Static contract check only. |
| Mobile TypeScript: `pnpm --filter lekhaly-mobile typecheck` | Passed, exit code 0. |
| Desktop production build: `pnpm --filter lekhaly-desktop build` | Passed. Vite emitted existing dynamic/static import and large-chunk warnings; build exited 0. |

The inventory remains **0 verified, 31 partially verified, 0 wholly blocked, and 16 not tested** across 47 union entries. The 28 mocked Web browser tests do not upgrade reports to verified. The broader 45-entry Web/Desktop and 33-entry Mobile catalogues were not each exercised through their full route, permission, export, and drill-through flows. Desktop browser acceptance and native Mobile sharing were not run. No database or tenant was accessed; an explicitly authorized disposable database and authenticated test tenant remain required for database-backed reconciliation and real export authorization. FX remeasurement remains blocked until an accounting policy and closing-rate source are approved. Completion gate remains open.

## Report Centre continuation - 2026-12-29 (acceptance rerun)

This addendum records the current working-tree verification. It supersedes older statements that the Web report-center and Desktop Balance Sheet / Bank Book browser checks had not completed. All browser checks below use isolated mocked API fixtures; they are UI/request-contract acceptance, not authenticated API or accounting-data acceptance.

### Report-specific browser evidence

| Report | Status | Exact evidence and limit |
|---|---|---|
| Cash Flow Statement | Partially verified | Web `e2e/cash-flow-report.spec.ts` and `e2e/report-center.spec.ts`: direct/indirect/both views, AD date filter, retry, exception display, and step-up CSV interaction use mocked responses. No real step-up authorization, export endpoint, or cash reconciliation. |
| Cash & Bank Movement Summary | Partially verified | Web `e2e/report-center.spec.ts`: server-shaped totals, ledger link, custom AD range, and `from`/`to` query. No comparison to Cash/Bank Book or GL. |
| Opening & Closing Balance Report | Partially verified | Web `e2e/report-center.spec.ts`: opening-only response, correct opening column, total, and no invented movements. No GL reconciliation. |
| Sales Register; Purchase Register; Sales Return Register; Purchase Return Register | Partially verified | Web `e2e/report-center.spec.ts`: separate mocked endpoints/response fixtures and visible returned party/totals. Does not test posted/reversal accounting with real records or export authorization/parity. |
| VAT Reconciliation; VAT Report; Tax Summary | Partially verified | Web `e2e/report-center.spec.ts`: reconciliation exception state, VAT register totals/disclaimer, tax summary values/error/retry. No VAT GL reconciliation, statutory validation, or authenticated export. |
| Trading Account; General Ledger; Bank Book | Partially verified | Web `e2e/report-center.spec.ts`: Trading comparison/date filters and account expansion; GL voucher/account links and running balance; Bank Book account/voucher filters. No live ledger records or report-wide export parity. |
| Balance Sheet | Partially verified | Desktop `e2e/balance-sheet-report.spec.ts`: refresh, comparative/filter behavior, outage/reconnect, maturity override/clear, read-only state, and unposted-voucher navigation. All backend data is mocked. |
| Bank Book | Partially verified | Desktop `e2e-desktop/bank-book.spec.ts`: separate opening balance, posted-entry filter, API query, and voucher destination. Mocked response. |
| Trial Balance; Profit & Loss; Sales Profitability; Foreign Currency; Unposted Vouchers | Partially verified | Web focused report suite covers statement rendering/drill-through, comparison, sales-return presentation, preview paging/filter retention/voucher link, and unposted register behavior. Mocked responses. |

### Status-count reconciliation

At the start of this continuation, parsing the matrix's 47 per-report rows produced 30 partially verified and 17 not tested, while its prose headline said 31 and 16. This is a one-report discrepancy in the prior matrix summary. Four previously untested rows now have mocked Web route acceptance: Cash & Bank Movement Summary, Opening & Closing Balance Report, VAT Reconciliation, and Tax Summary. The row-based count is therefore **0 verified, 34 partially verified, 0 wholly blocked, and 13 not tested**. No report was upgraded to fully verified.

The 13 entries still without route-level UI acceptance are: Changes in Equity, Income & Expense Details, Receivable Summary, Payable Summary, Stock Aging, TDS Register, Fixed Asset Register, Depreciation Schedule, Integrity Vault, Anomaly Review, Performance Ratios, TDS Reconciliation, and VAT Summary. Integrity/Anomaly and Mobile-only reports also lack supported runtime/API acceptance here. This list does not include reports with mocked route tests above, even where earlier per-surface cells said Web "Not tested".

### Exact checks in this continuation

| Check | Result |
|---|---|
| `pnpm --filter lekhaly-web exec playwright test --config playwright.config.ts --workers=1 --reporter=line --timeout=120000 e2e/report-center.spec.ts` | Passed: 16/16. |
| Same Web config; `e2e/cash-flow-report.spec.ts e2e/balance-sheet-report.spec.ts e2e/trial-balance-report.spec.ts e2e/profit-loss-authoritative.spec.ts e2e/report-preview-pagination.spec.ts e2e/voucher-registers.spec.ts` | Passed: 12/12. |
| `pnpm --filter lekhaly-web exec playwright test --config playwright.desktop.config.ts --workers=1 --reporter=line --timeout=60000 e2e-desktop/bank-book.spec.ts e2e/balance-sheet-report.spec.ts` | Passed: 5/5. |
| `pnpm --filter lekhaly-web exec tsc --noEmit` | Passed. |
| `pnpm --filter lekhaly-mobile typecheck` | Passed. |
| `pnpm --filter lekhaly-mobile test:reporting` | Passed: 29 report keys plus AD/BS/export request assertions; static contract only. Node emitted a non-fatal module-type warning. |
| `pnpm --filter lekhaly-api test -- --runInBand report-preview-export.spec.ts` | Passed: 1 suite, 2 tests for CSV/XLSX/PDF columns, filters, and representative values; stubbed service, not authorization middleware or database. |
| `pnpm --filter lekhaly-api test -- --runInBand reports.service.spec.ts trading-account.service.spec.ts reporting-period.spec.ts report-table-export.spec.ts` | Passed: 4 suites, 27 tests. |
| `git diff --check` | Passed; only existing line-ending conversion notices for user-modified party files. |

The first full Web `report-center.spec.ts` attempt in this continuation returned 14/16: Trading Account and General Ledger timed out waiting for a mocked API response and navigation was aborted. Both tests passed in isolation (2/2), and the subsequent full rerun passed 16/16. This is recorded as transient runner/dev-server instability; its exact underlying cause was not established. The first Desktop run was 3/5 because two expectations were stale: Web-vs-Desktop unposted-voucher navigation element type and the Bank Book currency/link/filter controls. The tests now assert the implemented platform-specific button/link behavior, displayed balance, `/vouchers/view/:id` route, and Bank Book Filter Settings dialog; the full Desktop rerun passed 5/5.

### Remaining acceptance blockers

- No authenticated test tenant was available: real route permissions, export authorization/step-up denial, and downloaded file contents were not exercised.
- No explicitly authorized disposable database was supplied: report-to-GL, statement equality, tax-control, inventory valuation, fixed-asset, and cash-flow reconciliation were not run. No database, including `lekhaly_accounting`, was accessed and no migrations were applied.
- No native Mobile runtime was available (`adb`/emulator commands are absent): no screen flow, file save, share sheet, or native export acceptance was run.
- Four Mobile catalogue keys are outside the 29-key static contract check; only the catalogue-specific table above should be used for this matrix's exact remaining reports.
- FX remeasurement remains unapproved and blocked until accounting policy and a closing-rate source are supplied. Transaction-rate FX reporting remains a separate supported feature.

The completion gate remains open. The 13 not-tested rows and all real-tenant/database/native requirements remain unresolved.

### 2026-12-29 continuation — additional mocked Web routes

Nine reports that had been counted as not tested now have mocked Web UI-route evidence: Changes in Equity, Income & Expense Details, Receivable Summary, Payable Summary, Stock Aging, TDS Register, Fixed Asset Register, Depreciation Schedule, and Performance Ratios. Integrity Vault and Anomaly Review also now have mocked Web route/action checks. Mobile request contracts now cover all 33 catalogued reports, including TDS Register, TDS Reconciliation, and VAT Summary. This moves the union inventory to **0 fully verified, 47 partially verified, 0 wholly blocked, and 0 not tested** (47 unique entries). These remain partial because Web requests are intercepted, Mobile was checked at contract level only, and no authenticated tenant, database reconciliation, real export authorization/files, or native Mobile flows were exercised.

The Depreciation Schedule check found that the deep-link `asOf` query parameter was ignored. The Web route now initializes the report date from a valid ISO `asOf` query parameter; the focused route test verifies that exact value is sent to `GET /reports/fixed-asset-register`. The balance/calculation source was not changed.

| Report / check | Result and evidence | Still required |
|---|---|---|
| Changes in Equity | Web mocked-browser test passed: default FY AD `from`/`to`, row and closing roll-forward amount rendered. | Filter interaction, export, and reconciliation against real ledger balances. |
| Income & Expense Details | Web mocked-browser test passed in isolation: income/expense toggle, rows, and ledger-link hrefs. It failed once in a combined run while the page remained loading; isolated rerun passed. | Stable combined acceptance, filters/export, and live P&L-to-ledger reconciliation. |
| Receivable / Payable Summary | Web and Desktop mocked-browser tests passed. Web check validates the custom AD as-of request, rendered totals, and separate route; Desktop validates both summaries. | Live control-account reconciliation, real allocation/source drill-through, and authenticated export behavior. |
| Stock Aging | Web mocked-browser test passed: snapshot request includes the as-of timestamp and include-zero flag; row renders, search filters it, and empty state appears. | Group/bucket/tracking filter coverage, export parity, and inventory-layer/GL reconciliation. |
| TDS Register | Web mocked-browser test passed in isolation: withholding row and total render, party grouping/filter is available, and party URL is reached. It failed once in a combined run before the mocked row rendered. | Stable combined acceptance, real TDS-vs-GL/party reconciliation, permission-denied and authenticated export flows, native share. |
| Performance Ratios | Web mocked-browser test passed in isolation: P&L and Balance Sheet requests and representative ratio values. It failed once in a combined run before the ratio value rendered. | Stable combined acceptance, date/filter alignment, denominator cases, export parity, and live statement inputs. |
| Depreciation Schedule | Web mocked-browser test passed: schedule route renders and sends selected URL `asOf` to the register API. Fix applied for ignored URL `asOf`. | Real book/tax calculations, statutory timing boundary review, ledger links, and exports. |
| Fixed Asset Register | Web mocked-browser test passed: register route, row, asset detail dialog, and source voucher destination. The first assertion run showed the callback did not navigate; replacing `router.push` with browser navigation made the same assertion pass. | Real asset records, add/edit/activity API acceptance, ledger drill-through, filters, exports, and database reconciliation. |
| Integrity Vault; Anomaly Review | Web mocked-browser tests passed 2/2: summary and verification POST for Integrity Vault; alert rendering and review-status POST for Anomaly Review. | Authenticated permissions, durable data effects, and real journal/voucher integrity cannot be exercised without a test tenant/database. |

Exact checks run in this continuation:

| Command / check | Result |
|---|---|
| `pnpm --filter lekhaly-web exec playwright test --config playwright.config.ts --workers=1 --reporter=line --timeout=60000 e2e/report-uncovered-routes.spec.ts` | Passed 5/5 at that point (Changes in Equity, Income & Expense Details, TDS Register, Performance Ratios, Depreciation Schedule). |
| `pnpm --filter lekhaly-web exec playwright test --config playwright.config.ts --workers=1 --reporter=line --timeout=60000 e2e/report-uncovered-routes.spec.ts --grep "Stock Aging loads"` | Passed 1/1. |
| Same Web config and timeout; `e2e/outstanding-summary.spec.ts` | Passed 1/1. |
| `pnpm --filter lekhaly-web exec playwright test --config playwright.desktop.config.ts --workers=1 --reporter=line --timeout=60000 e2e-desktop/outstanding-summary.spec.ts` | Passed 1/1. |
| Combined Web command: `e2e/report-center.spec.ts e2e/report-uncovered-routes.spec.ts e2e/outstanding-summary.spec.ts` | Failed: 18 passed, 5 failed in 13.5 minutes. Failures: outstanding Web navigation/request count, Purchase Register fixture row missing, VAT Register response wait timed out, TDS Register row missing, and Performance Ratios value missing. During the run Next reported Fast Refresh full reload; isolated reruns passed for Income & Expense Details, and outstanding Web had already passed alone. Root cause of instability is not established. |
| Same Web config; `e2e/report-uncovered-routes.spec.ts --grep "Income and Expense Details"` | Passed 1/1 when rerun alone after the combined-run failure. |
| `pnpm --filter lekhaly-web exec playwright test --config playwright.config.ts --workers=1 --reporter=line --timeout=60000 e2e/report-center.spec.ts --grep "purchase register"` | Passed 1/1 after its combined-run failure. |
| Same Web config; `e2e/report-center.spec.ts --grep "VAT register presents"` | Passed 1/1 after its combined-run failure. |
| `pnpm --filter lekhaly-web exec playwright test --config playwright.config.ts --workers=1 --reporter=line --timeout=60000 e2e/report-uncovered-routes.spec.ts --grep "TDS Register|Performance Ratios"` | Passed 2/2 after both combined-run failures. |
| `pnpm --filter lekhaly-web exec playwright test --config playwright.config.ts --workers=1 --reporter=line --timeout=60000 e2e/report-uncovered-routes.spec.ts --grep "Fixed Asset Register opens"` | First run reached the detail dialog but failed because source voucher click left the URL unchanged. After fixing Web asset voucher and ledger navigation callbacks, rerun passed 1/1. |
| `pnpm --filter lekhaly-web exec playwright test --config playwright.config.ts --workers=1 --reporter=line --timeout=60000 e2e/report-uncovered-routes.spec.ts --grep "Integrity Vault|Anomaly Review"` | Passed 2/2: Integrity Vault dashboard/verification request; Anomaly Review alert rendering and submitted status. |
| `pnpm --filter lekhaly-web exec playwright test --config playwright.config.ts --workers=1 --reporter=line --timeout=60000 e2e/report-uncovered-routes.spec.ts` | Passed 9/9 after fixing Stock Aging test's hard-coded date and waiting for the report request before asserting the row. Covers Changes in Equity, Income & Expense Details, TDS Register, Performance Ratios, Depreciation Schedule, Stock Aging, Fixed Asset Register, Integrity Vault, and Anomaly Review. All API responses remain mocked. |
| `pnpm --filter lekhaly-mobile test:reporting` | Passed: contract assertions cover all 33 catalogue entries, including TDS/VAT routes, AD/BS date mapping, and unsupported export behavior. This is not native UI acceptance. |
| `pnpm --filter lekhaly-web exec playwright test --config playwright.desktop.config.ts --workers=1 --reporter=line --timeout=60000 e2e-desktop/bank-book.spec.ts e2e/balance-sheet-report.spec.ts e2e-desktop/outstanding-summary.spec.ts` | Passed 6/6 mocked Desktop browser tests. |

At this checkpoint there are no rows with zero source/contract/UI evidence, but **none of the 47 reports is fully verified**. Native Mobile UI/share acceptance and authenticated user/tenant acceptance remain unavailable. No explicitly authorized disposable database was supplied; repository configuration points to the forbidden `lekhaly_accounting` database, so no DB-backed check was attempted or performed. FX remeasurement remains blocked until its accounting policy and closing-rate source are approved. The completion gate remains open.

## 2026-12-30 continuation — isolated database and rerun evidence

This section supersedes the immediately preceding statement that no disposable database was available. A purpose-built disposable PostgreSQL service from `infra/docker/docker-compose.tx-test.yml` was used at `127.0.0.1:55432` with database `lekhaly_tx_reporting_verify`, database user `lekhaly_tx_test`, and a temporary filesystem-backed container. It was not `lekhaly_accounting` and no other database was contacted. The test DB was created for this run, migrations were applied there only, and report test fixtures clean up their tenant data. The repository's normal `.env` database URL was not used.

### Checks completed

| Check | Result | Scope / limitation |
|---|---|---|
| Clean Prisma migration chain against `lekhaly_tx_reporting_verify` | Passed: all 101 migrations applied. | Disposable local PostgreSQL only. The migration `20261214230000_add_company_industry` was made idempotent with `ADD COLUMN IF NOT EXISTS`, because an earlier migration in the current chain already creates that column. This preserves an existing column and does not alter any production schema. |
| `pnpm exec jest --config jest.config.js --runInBand src/modules/reports/operations-reports.postgres.spec.ts --verbose` with `LEKHALY_REPORTING_TEST_DB=1` and `LEKHALY_TX_TEST_DATABASE_NAME=lekhaly_tx_reporting_verify` | Passed: 25/25 PostgreSQL report integration tests. | Exercises actual API/service behavior against the isolated database, including tenant scoping, report permissions in the test fixture, date validation, Day Book and cash/bank exports, cash flow direct/indirect reconciliation, VAT register/GL matching and reversal, inventory, party, and FX voucher history. This is focused integration evidence, not reconciliation of a populated customer company. |
| `pnpm exec jest --config jest.config.js --runInBand src/modules/reports` from `apps/api` without the integration flag | Passed: 6 suites, 32 tests; 1 database suite skipped (25 tests). | The initial workspace-root invocation could not resolve Jest; an invocation through the package wrapper started workers and hit a Jest circular-error serialization crash. Running Jest serially from `apps/api` was reliable. |
| Web Day Book, `e2e/ledger-book-search.spec.ts` with Web Playwright config | Passed: 2/2 in 3.5 minutes. | Mocked browser fixtures; verifies search/pagination totals and step-up/download interaction. This does not authenticate against a real tenant. |
| Desktop Day Book, `e2e-desktop/ledger-book-search.spec.ts` with Desktop Playwright config | Passed: 1/1 in 22.3 seconds when run alone. | Mocked browser fixture. A simultaneous Web/Desktop run first timed out while navigating and waiting for the report response; the isolated rerun passed. |
| Web uncovered routes plus preview pagination, `e2e/report-uncovered-routes.spec.ts e2e/report-preview-pagination.spec.ts` | Passed: 11/11 in 4.8 minutes. | Mocked browser flows, including nine report routes and Sales Profitability / Foreign Currency preview pagination. |
| `pnpm --filter lekhaly-mobile test:reporting` | Passed: all 33 catalogued report contract and AD/BS/export assertions. | Static request-contract check only; no native screens, file save, or share sheet. |
| `pnpm --filter lekhaly-web exec tsc --noEmit` | Passed. | Type check only. |
| `pnpm --filter lekhaly-mobile typecheck` | Passed. | Type check only. |
| `pnpm --filter lekhaly-desktop build` | Passed; Vite production build exited 0. Existing dynamic/static import and large-chunk warnings were emitted. | Production build. |
| `pnpm --filter lekhaly-api exec nest build` | Passed; exited 0. | API production build. |
| `git diff --check` | Passed; Git printed line-ending normalization notices for unrelated modified party files. | No whitespace errors. |

### Current acceptance status and remaining work

The inventory remains **0 fully verified, 47 partially verified, 0 wholly blocked reports, and 0 not tested** across 47 unique Web/Desktop/Mobile entries, matching the latest per-report inventory. These targeted reruns strengthen evidence but do not upgrade a report to fully verified: most browser data remains mocked, there is no authenticated test tenant for real user permission and export authorization flows, and the disposable DB suite uses isolated test fixtures rather than a complete seeded company acceptance scenario. The attempted parallel Web/Desktop startup was unstable; the affected Desktop Day Book test passed alone. Do not count the failed concurrent attempt as a pass.

`adb` and `emulator` are unavailable in this environment, so native Mobile UI and share-sheet acceptance could not run. FX remeasurement remains blocked on an approved policy and closing-rate source. The full 45-entry Web/Desktop catalogue was not exercised as one complete authenticated end-to-end suite, and report-specific reconciliation beyond the PostgreSQL integration scenarios listed above remains unverified. Completion gate remains open.

## 2026-12-30 continuation — authenticated API and production-browser acceptance

This continuation records an isolated live acceptance run, a stable production-browser rerun, Desktop browser report checks, and the PostgreSQL reporting suite. The inventory remains **0 verified, 47 partially verified, 0 wholly blocked, and 0 not tested**. Evidence is stronger, but does not meet the full verification gate for each report.

### Authenticated live Web/API flow

An isolated Postgres service from `infra/docker/docker-compose.tx-test.yml` was used. Database `lekhaly_tx_report_browser_e2e` on `127.0.0.1:55432` received the current chain of 103 migrations; the disposable DB was initially created as `lekhaly_report_browser_e2e` and renamed to satisfy the integration suite's explicit `lekhaly_tx_` safety guard. API `4100` and Web `3120` used temporary test credentials. No production or unknown database was accessed. No customer data was used.

`apps/web/e2e/report-live-acceptance.spec.ts` passed **1/1** against the authenticated API and production Web server. It exercised anonymous Trial Balance authorization (401), user/company registration, VAT/TDS onboarding, TOTP setup, export denial before step-up (403), successful step-up, Cash Book CSV export (201, decoded contents include report heading and opening balance), and these **39 actual page routes** without a browser exception or API response >=400:

`/reports`, `/reports/trial-balance`, `/reports/balance-sheet`, `/reports/pl`, `/reports/trading-account`, `/reports/cash-flow`, `/reports/expenses-details`, `/reports/ratios`, `/reports/changes-in-equity`, `/reports/cash-bank-movements`, `/reports/opening-balances`, `/reports/cash-book`, `/reports/bank-book`, `/reports/general-ledger`, `/reports/ledger`, `/reports/day-book`, `/reports/sales-register`, `/reports/purchase-register`, `/reports/sales-return-register`, `/reports/purchase-return-register`, `/reports/foreign-currency`, `/reports/sales-profitability`, `/reports/vat-reconciliation`, `/reports/vat`, `/reports/tax-summary`, `/reports/tds-register`, `/reports/receivable-summary`, `/reports/payable-summary`, `/reports/party-aging`, `/reports/stock-aging`, `/reports/stock-summary`, `/reports/stock-ledger`, `/reports/stock-valuation`, `/reports/fixed-asset-register`, `/reports/fixed-asset-register?view=depreciation-schedule`, `/reports/sales-orders`, `/reports/purchase-orders`, `/reports/voucher-registers/unposted`, `/integrity`, `/anomalies`.

The same live test also passed **1/1** through the Desktop Vite renderer in 2.3 minutes, covering the same 39 route paths and authenticated API with no browser exceptions or API responses >=400. The Desktop run asserts route retention, the mounted `#root`, and a level-one page heading. The first attempt used the Web-specific `<main>` selector and failed at VAT Reconciliation; after using the Desktop shell's route/root/heading contract, the complete run passed. This tests the Desktop web renderer, not native Tauri packaging.

The initial live registration/onboarding attempt exposed an interactive-transaction timeout while creating default master data and saving VAT/TDS account mappings. `AuthService.register` and the tax-aware `updateCompany` transaction now set bounded Prisma `maxWait: 10_000` and `timeout: 30_000`. Registration and onboarding then completed in the live test. After removing an unnecessary timeout override from the short fiscal-session transaction, the full live flow passed again (1/1, 33.7 seconds). A separate initial live retry also caught the disposable DB missing the current Party website column; applying migration `20261230113000_add_party_website` to this disposable DB resolved schema drift. These acceptance-fixture findings do not alter production data.

### Focused regression results

| Check | Result | Scope and remaining limit |
|---|---|---|
| Production Web report E2E: `report-center.spec.ts`, `report-uncovered-routes.spec.ts`, `report-preview-pagination.spec.ts`, `cash-flow-report.spec.ts`, `balance-sheet-report.spec.ts`, `trial-balance-report.spec.ts`, `profit-loss-authoritative.spec.ts`, `voucher-registers.spec.ts` | Passed: **37/37**, 1 worker, production `next start`, 1.3 minutes. | Mocked API fixtures; focused rendering, selected filters, pagination, date requests, retry/error, links, and register behavior. Not full authenticated acceptance per report. |
| Authenticated Desktop live route E2E: `e2e/report-live-acceptance.spec.ts` with `playwright.desktop.config.ts` | Passed: **1/1**, 2.3 minutes; same 39 routes as the live Web flow. | Real disposable API/tenant and Desktop Vite renderer. Route, root, heading, browser exception, and API error smoke only; no populated report values or per-report filters/exports. |
| Desktop browser: `e2e-desktop/bank-book.spec.ts`, `e2e-desktop/outstanding-summary.spec.ts`, `e2e/balance-sheet-report.spec.ts` | Passed: **6/6**, 1 worker. | Uses the Desktop Vite renderer and mocked API data, not the native Tauri shell or all Desktop catalogue routes. |
| `operations-reports.postgres.spec.ts`, with `LEKHALY_REPORTING_TEST_DB=1` and database name `lekhaly_tx_report_browser_e2e` | Passed: **25/25** against the disposable PostgreSQL DB. | Exercises actual report service/API queries, tenant scoping, permission/step-up, cash-flow direct/indirect reconciliation, GL/VAT/inventory/party/report cases, and CSV/XLSX values covered by this suite. It is not populated-customer-company acceptance. |
| API unit report suite: `pnpm --filter lekhaly-api test -- --runInBand src/modules/reports` | Passed: **6 suites, 32 tests**; one PostgreSQL suite skipped in this run (25 tests). | Unit tests; the PostgreSQL suite was run separately as described above. |
| `pnpm --filter lekhaly-web build` | Passed. | Optimized production build, including type validation and static page generation. |
| `pnpm --filter lekhaly-desktop build` | Passed. | Existing Vite dynamic/static import and large-chunk warnings remain. |
| `pnpm --filter lekhaly-api exec nest build` | Passed. | API compile after the transaction timeout fix. |
| `pnpm --filter lekhaly-mobile test:reporting` | Passed: all **33** catalogued report contracts plus AD/BS/export assertions. | Static contract only; no native UI or share-sheet evidence. Node emitted a non-fatal module-type warning. |
| `pnpm --filter lekhaly-mobile typecheck` | Passed. | Type check only. |

The production Web E2E acceptance is the authoritative UI run. Two dev-server attempts were not passes: the full live route run timed out at 12 minutes with Chromium `ERR_NETWORK_IO_SUSPENDED` on Tax Summary, and a 37-test mocked run reproduced that dev-server failure at the same route. In the mocked run, two navigation assertions also failed during Fast Refresh reload. After rebuilding and using `next start`, the full 37-test Web suite passed, including both navigation flows and Tax Summary. No assertions were weakened.

### Remaining acceptance blockers

- **All 47 reports remain partially verified.** The actual live Web smoke covered routes and successful API responses for an empty newly registered tenant, not report-specific expected values, full filters, date modes, pagination, sorting, drill-through, or every export format for each route.
- **Per-report export parity is incomplete.** Live authorization and one Cash Book CSV were checked. Authenticated CSV/XLSX/PDF/print content parity, filters, columns, and totals are not exercised across every report.
- **Populated-company accounting reconciliation remains incomplete.** The PostgreSQL suite has focused fixtures, but no seeded end-to-end company was reconciled across Trial Balance, Balance Sheet, P&L, GL, cash/bank, customer/supplier controls, inventory/GL, VAT/tax GL, and every report export.
- **Desktop acceptance is partial.** The Desktop Vite browser passed the authenticated 39-route smoke and six focused cases; report-specific populated values, all report filters/exports, and native Tauri runtime were not exercised.
- **Mobile native acceptance is unavailable.** `adb` and `emulator` are not installed; the 33 contracts and typecheck do not verify native screen interactions, save-to-device, or sharing.
- **FX remeasurement stays blocked** until an approved accounting policy and closing-rate source are available.

The completion gate remains open. Do not interpret the production build, route smoke, focused suites, or database fixtures as full acceptance of all 47 reports.
