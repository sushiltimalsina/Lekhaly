# F32 reporting backend log

## 2026-12-16 · Operational reporting integration

Integrated the backend reporting branch into the consolidated checkout. The current Cash Flow routes, opening-reversal behavior, landscape PDF output and current P&L, Balance Sheet and Trial Balance calculations are retained. Operational ledger books, day book, sales and purchase registers, stock reports and reconciliation are now registered in the application. Cash Flow CSV uses the shared exporter for numeric cells and protected text.

The consolidated database schema applied all 73 migrations to the disposable reporting database. Focused PostgreSQL, report, period and party regression passed 62/62 across four suites. The focused tests exercise HTTP report permissions and step-up rules using injected user fixtures. They verify the accounting figures and actual three-format output. Authenticated browser-to-API verification and the broader integration gates remain open.

Next integration task is U04.01/U04.02/U05.01/U05.02. Bring in the existing Web and Desktop document registers against their dedicated endpoints, then wire U03.04 Day Book.

## B00.01–B00.15 · VERIFIED

Inspected the reports module, dashboard, DTOs, controllers, existing party and voucher posting paths, order and inventory operations, tax registers, banking, export code, audit, integrity and anomaly modules. The [contract inventory](API_CONTRACTS.md) records existing routes, permissions and gaps. Source inspection completed on local HEAD `cf4ae238`, including the uncommitted backend transaction-draft changes for verification. GitHub advertises `main` at `e0b575ec` and `codex/transaction-standardization` at `b05a58cd`. The reporting branch is `parallel/codex-reporting-backend`. Legacy behavior identified in source remains subject to focused acceptance.

## Accounting reports and export checkpoint

Commit `e3df83f5` publishes ledgers and registers, direct cash flow and exports, sales and purchase reporting, VAT and party reconciliation, stock reports, audit checks and recorded FX. The 228-test run included 39 PostgreSQL tests. The fixes linked each newly allocated portion of a split reassignment to its reversed predecessor and preserved purchase order linkage on converted drafts.

The next checkpoint adds current layer-to-GL reconciliation, stock thresholds and inactivity, sales forecasts, BS as-of export parity and shared CSV text escaping. The PostgreSQL fixtures cover unclassified stock activity and forecasts with incomplete history. The API contracts are recorded in Revisions 4 and 5.

The shared forecast window now supports cash flow and net expenses. Cash flows reconcile to the ledger close before projecting, and the expense basis uses posted expense amounts and their reversals. Revision 6 records the limits and response shapes.

Revision 7 publishes expiry from current positive cost-layer quantities. The test includes expired, expires-today, near-expiry, consumed and out-of-window layers plus tenant isolation.

Implementation checkpoint `7018e4fd` includes Revisions 4–7. The API build and the 21-test PostgreSQL reporting suite passed after the expiry change.
