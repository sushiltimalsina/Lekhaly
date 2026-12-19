# Core reporting acceptance

Parent task F32 is `IN_PROGRESS`. A report can close only after its applicable accounting, API, client, export, reconciliation and regression checks pass. Record any policy, fixture or environment dependency in this matrix and the corresponding backlog.

| # | Report | Current implementation | Next acceptance work |
|---|---|---|---|
| 1 | Trading Account | Trading projection, comparisons, Web/Desktop account links and protected PDF/CSV/XLSX routes are present. Mobile has preview and PDF. | Verify the full client and export matrix, including agreement with P&L and native preview and sharing. |
| 2 | Profit & Loss Statement | Backend, Web, Desktop and Mobile use posted financial statement data. | Verify authenticated comparative reports and exports across clients. Resolve full posting-suite failures. |
| 3 | Balance Sheet | Backend, Web and Desktop support as-of and comparative views. Mobile uses the current rows and totals contract and the server PDF. | Verify mobile on device. Exercise effective-date and comparative parity across clients. |
| 4 | Trial Balance | Backend and all clients expose opening, movement and closing amounts. Web group rows safely fall back to row-level values if a subtotal is omitted; Mobile uses the full-column server PDF. | Verify mobile on device and reconcile all columns to ledger books and exports. |
| 5 | Cash Flow Statement | Direct ledger statement, Web/Desktop filters, print and authorized PDF/CSV/XLSX. Mocked browser acceptance passed. Mobile has direct-statement preview and server PDF. | Verify authenticated export, cross-client filter and reconciliation parity, and native Mobile execution. Indirect presentation awaits policy. |
| 6 | General Ledger | Web/Desktop use the paginated whole-company ledger API, with period totals, running balances, source links and protected exports. Mobile has paginated preview and server PDF. The continuation adds server search and matched debit/credit without changing period balances. | Verify running balances and source links in all clients and reconcile full-period totals to Trial Balance. |
| 7 | Cash Book | Dedicated cash ledger and exports across clients. The continuation adds whole-report search and keeps running balances based on all cash postings in scope. | Reconcile to cash control accounts and verify browser and native behavior. |
| 8 | Bank Book | Dedicated bank ledger and exports across clients. The continuation adds whole-report search and keeps running balances based on all bank postings in scope. | Reconcile to bank control accounts and verify browser and native behavior. |
| 9 | Day Book | Dedicated paginated register and protected exports. The continuation adds server search and uses the same search for pagination and exports. | Verify searched and unsearched totals against General Ledger and confirm browser and native drill-down. |
| 10 | Sales Register | Dedicated backend with integrated Web/Desktop views. Search filters matching source events; protected CSV/XLSX/PDF export includes report totals and source IDs. | Verify export contents, Mobile parity, permissions and reconciliation to ledger/tax totals. |
| 11 | Purchase Register | Dedicated backend with integrated Web/Desktop views. | Complete exports and Mobile. Verify with ledger, tax and stock. |
| 12 | Sales Return Register | Dedicated backend with integrated Web/Desktop views; protected CSV/XLSX/PDF export and server search are wired. | Verify export contents, Mobile parity, dated reversals and reconciliation. |
| 13 | Purchase Return Register | Dedicated backend with integrated Web/Desktop views. | Verify return modes, reversal, exports, Mobile and reconciliation. |
| 14 | Customer Outstanding | Backend returns separate gross receivables, overdue totals, unapplied credits, customer advances and control balances. Web/Desktop consume the receivable side and support an as-of date. | Verify both-role parties, historical allocations, export and Mobile. |
| 15 | Supplier Outstanding | Backend returns separate gross payables, overdue totals, unapplied credits, supplier advances and control balances. Web/Desktop consume the payable side and support an as-of date. | Verify both-role parties, historical allocations, export and Mobile. |
| 16 | Party Aging | Backend and all clients have separate receivable and payable sides. | Verify historical reruns, unapplied credits, date cutoffs, exports and Mobile on device. |
| 17 | Stock Summary | Current inventory path in Web/Desktop/Mobile. Dedicated reporting backend also available. | Route the standalone views with the authoritative contract and reconcile quantity movements. |
| 18 | Stock Ledger | Web/Desktop item drill-down with existing movement APIs. Dedicated historical ledger in reporting backend. | Connect historical ledger, Mobile, exports and source-level reconciliation. |
| 19 | Stock Valuation | Current valuation is displayed in all clients. The reporting backend has current layer-to-GL checks. | Wire working exports and verify current-cost agreement. Historical layer reconstruction remains open. |
| 20 | VAT Summary | Internal aggregate API, Web/Desktop views and Mobile preview are present. Browser mocks confirm the aggregate response. | Verify ledger reconciliation, exports and native execution. Statutory formats require applicable policy and evidence. |

## Checkpoints

- `ac49dc8a` U10 Web/Desktop Cash Flow authorization. Desktop TypeScript and focused Playwright passed.
- `e79f9953` Mobile financial statement contract alignment. Mobile TypeScript passed. Native execution remains open.
- Pre-integration API baseline using the disposable PostgreSQL database passed 215/220 tests. See the [implementation log](../IMPLEMENTATION_LOG.md) for failures.
- The reporting backend integration passed 62/62 focused checks. This verifies the existing operational endpoints on the consolidated schema. The next task integrates the existing Web and Desktop sales, purchase and return register screens.
- The post-integration full API regression passed 243/245 checks across 36 suites. Two transaction settlement scenarios exceeded the existing time limit and the test log recorded a serialization conflict. Settlement acceptance remains open.
- Integrated frontend report discovery, four document registers, VAT Summary and reconciliation, cash and bank movement and opening balances from `2f35307c`. Web and Desktop TypeScript passed. The first combined browser run passed 13/14 mocked scenarios; the focused Sales Return Register rerun and subsequent report-center suite passed.
- Latest regression checkpoint: all 74 migrations deployed to a fresh disposable PostgreSQL database; the full API suite passed 262/262 tests across 39 suites, including the guarded PostgreSQL suites. Posting/settlement passed 26/26 and the combined report-center browser suite passed 15/15. Subsequent focused E2E checks pass for outstanding summaries and Day Book page search on Web and Desktop (1/1 each per client), plus the Trial Balance missing-subtotal case. The report-specific changes still need authenticated live API acceptance.
- Customer and Supplier Outstanding now consume explicit receivable/payable aging sides instead of unsupported `type` filters or the legacy net total. API totals keep gross due, overdue, unapplied credits, advances and control balances separate; Web/Desktop offer as-of filtering. Targeted mocked browser tests pass on both clients. Authenticated API, export, historical reconciliation and Mobile remain open.
- Day Book and ledger-book exports now use full-result repeatable-read API queries and audited, step-up-protected CSV/XLSX/PDF endpoints. PostgreSQL reporting integration passed 22/22 and the full API regression passed 264/264 across 39 suites. Web/Desktop share export actions; Mobile uses the server PDF for save/share. Focused Web export/search browser tests passed 2/2; Web TypeScript, Desktop production build and Mobile typecheck passed. The PDF helper explicitly rejects over 3,000 lines; server-side search and cross-client ledger reconciliation remain open.

## 2026-12-18 continuation

- Branch `codex/core-reporting-continuation` starts from `d2edb39c`. A new disposable PostgreSQL database on loopback port 55432 received all 74 migrations. Prisma validation and client generation passed.
- The continuation implements server search for General Ledger, Cash Book, Bank Book and Day Book. The same search applies to subsequent pages and full exports. The ledger retains period balances and reports separate matched movements. Voucher reversal links are available on the report rows.
- Ledger-book and Day Book PDF exports use a multipage path for up to 20,000 matching data rows, subject to an 8 MiB input text bound. The 3,000-line guard remains for report endpoints that still use the default encoder limits.
- Sales Register and Sales Return Register backend work has started. The new export calculation and search are work in progress. Purchase counterparts and client wiring remain pending.
- See the [20-report acceptance record](REPORTING_FINAL_ACCEPTANCE.md) for the detailed gates. F32 remains `IN_PROGRESS`.
