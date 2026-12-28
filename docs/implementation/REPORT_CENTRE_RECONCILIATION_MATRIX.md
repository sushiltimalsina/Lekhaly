# Report Centre Integration Audit

Audit date: 2026-12-28
Branch at start: `main`
Starting HEAD: `046f67fe6b1bf23831890149e9403ce459f18399`

This is a static source-contract audit plus focused Mobile contract verification. It is not live tenant, database, or browser acceptance. `packages/ui/src/lib/report-registry.ts` is the Web/Desktop listing (45 entries, each currently labeled `available`). Web App Router and Desktop React Router contain the corresponding destination for every registry path, including the depreciation view query on the fixed asset register. Mobile has a separate, smaller 33-entry `apps/mobile/src/reporting.ts` catalogue and does not expose all 45 Web/Desktop reports.

## Report-to-route inventory

The table records actual report destinations and API families. Web and Desktop use the same registry destinations; their concrete page files are under `apps/web/src/app/(app)` and `apps/desktop/src/pages` with route declarations in `apps/desktop/src/app.tsx`. Source table/detail notes following the table apply by family.

| Report Centre entry | Web/Desktop route | API endpoint / service family | Mobile |
|---|---|---|---|
| Trading Account | `/reports/trading-account` | `GET/POST /reports/trading-account[/export]` Â· `TradingAccountService` | Yes |
| Trial Balance | `/reports/trial-balance` | `GET /reports/trial-balance`; `POST /reports/export` Â· `ReportsService` | Yes |
| Profit & Loss | `/reports/pl` | `GET /reports/profit-loss`; `POST /reports/export` Â· `ReportsService` | Yes |
| Balance Sheet | `/reports/balance-sheet` | `GET /reports/balance-sheet`; `POST /reports/export` Â· `ReportsService` | Yes |
| Changes in Equity | `/reports/changes-in-equity` | `GET/POST /reports/changes-in-equity[/export]` Â· `ReportsService` | No |
| General Ledger | `/reports/general-ledger` | `GET/POST /reports/ledger-books/general[/export]` Â· `OperationsReportsService` | Yes |
| Account & Party Ledgers | `/reports/ledger` | `GET /reports/ledger`; `POST /reports/export` Â· `ReportsService` | Yes (same endpoint) |
| Day Book | `/reports/day-book` | `GET/POST /reports/voucher-registers/day-book[/export]` Â· `OperationsReportsService` | Yes |
| Cash Book | `/reports/cash-book` | `GET/POST /reports/ledger-books/cash[/export]` Â· `OperationsReportsService` | Yes |
| Bank Book | `/reports/bank-book` | `GET/POST /reports/ledger-books/bank[/export]` Â· `OperationsReportsService` | Yes |
| Cash and Bank Movement Summary | `/reports/cash-bank-movements` | `GET/POST /reports/cash-bank-movements[/export]` Â· `OperationsReportsService.accountSummary` | No |
| Opening & Closing Balance Report | `/reports/opening-balances` | `GET/POST /reports/opening-balances[/export]` Â· `OperationsReportsService.accountSummary` | No |
| Income & Expense Details | `/reports/expenses-details` | `GET /reports/profit-loss`; `POST /reports/expenses-details/export` Â· `ReportsService` | No |
| Sales Register | `/reports/sales-register` | `GET/POST /reports/sales/register[/export]` Â· `SalesReportsService` | Yes |
| Sales Return Register | `/reports/sales-return-register` | `GET/POST /reports/sales/returns[/export]` Â· `SalesReportsService` | Yes |
| Sales Order Register | `/reports/sales-orders` | `GET/POST /reports/orders/sales[/export]` Â· operations order-register service | Yes |
| Purchase Register | `/reports/purchase-register` | `GET/POST /reports/purchases/register[/export]` Â· `PurchaseReportsService` | Yes |
| Purchase Return Register | `/reports/purchase-return-register` | `GET/POST /reports/purchases/returns[/export]` Â· `PurchaseReportsService` | Yes |
| Purchase Order Register | `/reports/purchase-orders` | `GET/POST /reports/orders/purchase[/export]` Â· operations order-register service | Yes |
| Receipt Register | `/reports/voucher-registers/receipt` | `GET/POST /reports/voucher-registers/receipt[/export]` Â· `OperationsReportsService` | Yes |
| Payment Register | `/reports/voucher-registers/payment` | `GET/POST /reports/voucher-registers/payment[/export]` Â· `OperationsReportsService` | Yes |
| Contra Register | `/reports/voucher-registers/contra` | `GET/POST /reports/voucher-registers/contra[/export]` Â· `OperationsReportsService` | Yes |
| Journal Register | `/reports/voucher-registers/journal` | `GET/POST /reports/voucher-registers/journal[/export]` Â· `OperationsReportsService` | Yes |
| Reversal Register | `/reports/voucher-registers/reversal` | `GET/POST /reports/voucher-registers/reversal[/export]` Â· `OperationsReportsService` | Yes |
| Voided Vouchers | `/reports/voucher-registers/voided` | `GET/POST /reports/voucher-registers/voided[/export]` Â· `OperationsReportsService` | Yes |
| Unposted Vouchers | `/reports/voucher-registers/unposted` | `GET/POST /reports/voucher-registers/unposted[/export]` Â· `OperationsReportsService` | Yes |
| Party Aging | `/reports/party-aging` | `GET /reports/party-aging`; `POST /reports/export` Â· `ReportsService` | Yes |
| Receivable Summary | `/reports/receivable-summary` | `GET /reports/party-aging` Â· `ReportsService` | No |
| Payable Summary | `/reports/payable-summary` | `GET /reports/party-aging` Â· `ReportsService` | No |
| Stock Ledger | `/reports/stock-ledger` | `GET/POST /reports/stock/ledger[/export]` Â· `StockReportsService` | Yes |
| Stock Aging | `/reports/stock-aging` | inventory stock-aging API Â· inventory service | No |
| Stock Valuation | `/reports/stock-valuation` | `GET/POST /inventory/valuation[/export]` Â· inventory service | Yes |
| Stock Summary | `/reports/stock-summary` | `GET/POST /reports/stock/summary[/export]` Â· `StockReportsService` | Yes |
| VAT Report | `/reports/vat` | `GET /taxes/reports/vat` Â· `TaxesService` | Yes |
| VAT Reconciliation | `/reports/vat-reconciliation` | `GET/POST /reports/vat-reconciliation[/export]` Â· `VatReconciliationReportService` | No |
| Tax Summary | `/reports/tax-summary` | VAT summary, withholding summary, P&L, and company tax profile APIs | No |
| TDS Register | `/reports/tds-register` | `GET /taxes/reports/withholding/register` Â· `TaxesService` | Yes |
| Fixed Asset Register | `/reports/fixed-asset-register` | `GET/POST /reports/fixed-asset-register/...` Â· `OperationsReportsService` | No |
| Depreciation Schedule | `/reports/fixed-asset-register?view=depreciation-schedule` | same fixed-asset response, book and IRD schedule calculation Â· `OperationsReportsService` | No |
| Integrity Vault | `/integrity` | Integrity module report endpoints Â· integrity services | No |
| Anomaly Review | `/anomalies` | Anomaly module endpoints Â· anomaly services | No |
| Cash Flow Statement | `/reports/cash-flow` | `GET/POST /reports/cash-flow[/export]` Â· `CashFlowReportService` | Yes |
| Performance Ratios | `/reports/ratios` | composed `GET /reports/profit-loss` + `GET /reports/balance-sheet` | No |
| Sales Profitability | `/reports/sales-profitability` | `GET/POST /reports/sales/profitability[/export]` Â· `SalesReportsService` | No |
| Foreign Currency Reports | `/reports/foreign-currency` | `GET/POST /reports/voucher-registers/foreign-currency[/export]` Â· `OperationsReportsService` | No |

## Filters, dates, paging, and export behavior by report family

These rows enumerate the UI/API contract shared by the report entries in each family above. â€œVisibleâ€ means the current Web/Desktop page exposes the filter; it does not mean it was browser-tested.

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
| Sales Profitability | Period and text; API supports page/pageSize, UI currently requests first 100 | Accounting date; posted invoices, returns, and reversals; cost of sales comes from posted ledger lines; missing COGS stays incomplete | API paginates (max 200) and dedicated export loads pages; current preview has no visible pager and can omit rows after 100. Voucher/customer links exist only where rendered IDs permit |
| Foreign Currency Reports | Period and text; API supports page/pageSize, UI currently requests first 100 | Posted voucher/accounting date and stored document exchange rate; no period-end remeasurement | Voucher-register export is server-side; preview has no visible pager and can omit rows after 100. Voucher and party links; FX remeasurement is a recorded policy/data blocker |

## Shared backend and behavior

- Report controllers scope normal data access by `user.companyId`. Financial/report endpoints generally require `reports.view`; report export endpoints generally require `reports.view`, `export.pdf`, and sensitive step-up. The generic `POST /reports/export` instead explicitly requires `export.pdf` and step-up and accepts only Trial Balance, P&L, Balance Sheet, Party Aging, and Ledger.
- API date/filter schemas are not one universal contract. Financial ledgers use accounting date and AD/BS date inputs where supported; Balance Sheet and aging are point-in-time; fixed assets use `asOf`; inventory valuation/aging are point-in-time; transaction registers use reporting-period accounting dates; VAT register/reconciliation use tax/voucher dates. Page schemas default to 50 and cap at 200. Export schemas omit page controls and server export methods fetch all supported rows in pages where needed.
- Posted financial statements exclude drafts and voids. Posted reversals are represented through report-specific reversal-aware source logic. The unposted and voided voucher registers intentionally include those statuses as historical/operational views. Sales register queries include posted source documents and reversals; inventory reports use their stock ledger/source-document rules. Opening balances are report opening components or opening-ledger records according to the report; do not combine their semantics across reports.
- Source tables differ by family: financial statements and ledgers use chart accounts, vouchers, and voucher lines; subledger/aging reports also use parties, invoices, allocations, and opening details; sales/purchase registers use invoices, voucher history and snapshots; inventory uses stock ledger/layers and item/warehouse masters; tax reports use VAT register lines, tax-code snapshots, withholding voucher-line snapshots, mappings, and GL; fixed assets use posted acquisition lines plus asset register/activity and depreciation metadata.
- Core drilldowns are wired in the report components/pages to voucher detail, account/party ledger, item/stock ledger, or asset detail where source IDs are present. A static audit cannot verify that every row has a valid source record in a real tenant. Sales profitability and foreign-currency page requests currently fix the visible preview to page 1 at 100 rows; their export path is separate and can include all API rows. Their preview pagination/large-report completeness remains an acceptance gap.
- Web/Desktop report pages use the shared report view and the app's date/format helpers where available. Some pages export locally from currently loaded rows; some call authenticated export APIs. Performance Ratios is computed in the page from P&L and Balance Sheet and exports its displayed ratio table locally. Tax Summary also creates its exports locally from the values currently loaded. Those are not server-side report export routes.

## Mismatches fixed in this audit

1. Mobile Stock Summary advertised PDF while sending `/inventory/report/export`, which is a stock-data endpoint rather than the paginated report's file export. It now calls `/reports/stock/summary/export`, carries item/warehouse/date filters, and enables the same CSV/XLSX/PDF options for AD and BS dates.
2. Mobile VAT Summary advertised CSV/XLSX/PDF but sent its export request to VAT Reconciliation, which compares a different report source and response. The export formats are now correctly unavailable for that summary until a matching export endpoint exists. The report preview remains available.
3. Mobile Stock Valuation omitted selected as-of date, item, and search filters in its preview request. It now maps the selected date to `asOf`/`asOfBs` and carries item, warehouse, and query filters into preview and export.

## Completion and verification status

| Status | Count | Meaning |
|---|---:|---|
| Source-wired | 45 Web/Desktop registry entries | Registry destinations have client pages and source API/service contracts in source. This does not mean end-to-end acceptance passed. |
| Partially verified | 3 Mobile integration corrections | Mobile contract unit script covers route/filter/export construction; device, authenticated endpoint, and file-opening flows are not verified. |
| Blocked by policy/data | 1 known FX measurement scope | Foreign Currency Reports show recorded transaction-rate activity; period-end remeasurement/unrealized FX remains explicitly out of scope until rate and accounting policy are supplied. |
| End-to-end verified | 0 in this audit | No browser session or live tenant database was used in this pass. |

Outstanding acceptance includes all report calculation reconciliations against a disposable PostgreSQL scenario, permission/tenant tests for every export, date boundaries and AD/BS conversions, reversal/void/opening cases, very large result previews, all row drilldowns, print/PDF/XLSX/CSV content parity, tax and fixed-asset statutory boundaries, mobile native file sharing, and Web/Desktop browser flows. The registry currently labels all 45 Web/Desktop entries `available`; the source label is not evidence those acceptance gates passed. No report is described here as fully production-accepted.

### Mobile catalogue differences

Mobile defines 33 items separately. It has customer/supplier outstanding aliases that both use Party Aging; TDS reconciliation and VAT Summary without matching exports; and omits Web/Desktop-only Changes in Equity, Cash/Bank Movement, Opening/Closing Balances, Income/Expense Details, Stock Aging, VAT Reconciliation, Tax Summary, Fixed Asset/Depreciation, Integrity, Anomaly, Performance Ratios, Sales Profitability, and Foreign Currency. These are currently absent from the mobile centre rather than silently routed to another report. Mobile report previews use a page size of 50 for paged families (subject to the service schema); not all screen filters exist on every report.

No separate “VAT 13%” item exists in the registry. VAT Report exposes recorded rates/treatments from configured tax codes and posted tax data; a single fixed-rate statutory report is not inferred.

### Tests and verification evidence

- Existing API report suites: `reports.service.spec.ts`, `trading-account.service.spec.ts`, `reporting-period.spec.ts`, and `report-table-export.spec.ts`; 4 suites / 27 tests passed in this pass.
- Mobile `scripts/reporting-contract-check.mjs`: passed (29 required catalogue/routes plus AD/BS, filters, and export contract assertions). Mobile, Web, and Desktop TypeScript checks passed; API Nest build passed; `git diff --check` and `EXECUTION_STATE.json` parse passed.
- `operations-reports.postgres.spec.ts` exists but was not run; no disposable PostgreSQL instance was available/authorized in this task. No browser test or native Mobile runtime test was run.

## Safety and scope

No database was connected to or modified; `lekhaly_accounting` was not accessed. No migrations were applied. The existing uncommitted maturity-classification work was retained as pre-existing intended work for this session; unrelated ZIP files in the worktree are excluded from the commit. No live browser, mobile device/runtime, or database acceptance is claimed.
