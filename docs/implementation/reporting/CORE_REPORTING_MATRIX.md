# Core reporting acceptance

Parent task F32 is `IN_PROGRESS`. A report can close only after its applicable accounting, API, client, export, reconciliation and regression checks pass. Record any policy, fixture or environment dependency in this matrix and the corresponding backlog.

| # | Report | Current implementation | Next acceptance work |
|---|---|---|---|
| 1 | Trading Account | P&L provides the posted trading revenue and cost classifications. | Implement the trading projection, comparisons, drill-down and exports. Reconcile all totals to P&L. |
| 2 | Profit & Loss Statement | Backend, Web, Desktop and Mobile use posted financial statement data. | Verify authenticated comparative reports and exports across clients. Resolve full posting-suite failures. |
| 3 | Balance Sheet | Backend, Web and Desktop support as-of and comparative views. Mobile uses the current rows and totals contract and the server PDF. | Verify mobile on device. Exercise effective-date and comparative parity across clients. |
| 4 | Trial Balance | Backend and all clients expose opening, movement and closing amounts. Mobile uses the full-column server PDF. | Verify mobile on device and reconcile all columns to ledger books and exports. |
| 5 | Cash Flow Statement | Direct ledger statement, Web/Desktop filters, print and authorized PDF/CSV/XLSX. Mocked browser acceptance passed. | Check authenticated API recognition of export permissions, wire Mobile, and verify reconciliation and filter parity. Indirect presentation awaits policy. |
| 6 | General Ledger | Account and party report in all clients. Whole-company ledger is in the backend reporting integration. | Connect the whole-company report and verify totals, exports, source links and running balances. |
| 7 | Cash Book | Dedicated backend ledger book. | Add clients, export and cash-account reconciliation. |
| 8 | Bank Book | Dedicated backend ledger book. | Add clients, export and bank-account reconciliation. |
| 9 | Day Book | Dedicated backend register available through the reporting integration. | Replace the old invalid 1,000-row voucher request with the paginated report. Add Mobile, export and reconciliation. |
| 10 | Sales Register | Dedicated backend with integrated Web/Desktop views. | Complete exports and Mobile. Verify with ledger and tax totals. |
| 11 | Purchase Register | Dedicated backend with integrated Web/Desktop views. | Complete exports and Mobile. Verify with ledger, tax and stock. |
| 12 | Sales Return Register | Dedicated backend with integrated Web/Desktop views. | Rerun browser acceptance and verify reversal, exports, Mobile and reconciliation. |
| 13 | Purchase Return Register | Dedicated backend with integrated Web/Desktop views. | Verify return modes, reversal, exports, Mobile and reconciliation. |
| 14 | Customer Outstanding | Authoritative receivable side is available from aging and party reconciliation. | Correct the Web/Desktop net-balance contract. Verify both-role parties, allocations, credits, export and Mobile. |
| 15 | Supplier Outstanding | Authoritative payable side is available from aging and party reconciliation. | Correct the Web/Desktop net-balance contract. Verify both-role parties, allocations, credits, export and Mobile. |
| 16 | Party Aging | Backend and all clients have separate receivable and payable sides. | Verify historical reruns, unapplied credits, date cutoffs, exports and Mobile on device. |
| 17 | Stock Summary | Current inventory path in Web/Desktop/Mobile. Dedicated reporting backend also available. | Route the standalone views with the authoritative contract and reconcile quantity movements. |
| 18 | Stock Ledger | Web/Desktop item drill-down with existing movement APIs. Dedicated historical ledger in reporting backend. | Connect historical ledger, Mobile, exports and source-level reconciliation. |
| 19 | Stock Valuation | Current valuation is displayed in all clients. The reporting backend has current layer-to-GL checks. | Wire working exports and verify current-cost agreement. Historical layer reconstruction remains open. |
| 20 | VAT Summary | Internal aggregate API and Web/Desktop views are integrated. Browser mocks confirm the aggregate response. | Add Mobile and verify ledger reconciliation and exports. Statutory formats require applicable policy and evidence. |

## Checkpoints

- `ac49dc8a` U10 Web/Desktop Cash Flow authorization. Desktop TypeScript and focused Playwright passed.
- `e79f9953` Mobile financial statement contract alignment. Mobile TypeScript passed. Native execution remains open.
- Pre-integration API baseline using the disposable PostgreSQL database passed 215/220 tests. See the [implementation log](../IMPLEMENTATION_LOG.md) for failures.
- The reporting backend integration passed 62/62 focused checks. This verifies the existing operational endpoints on the consolidated schema. The next task integrates the existing Web and Desktop sales, purchase and return register screens.
- The post-integration full API regression passed 243/245 checks across 36 suites. Two transaction settlement scenarios exceeded the existing time limit and the test log recorded a serialization conflict. Settlement acceptance remains open.
- Integrated frontend report discovery, four document registers, VAT Summary and reconciliation, cash and bank movement and opening balances from `2f35307c`. Web and Desktop TypeScript passed. The first combined browser run passed 13/14 mocked scenarios. Sales Return Register timed out awaiting the mocked row and requires a focused rerun. The next slice is Day Book and the ledger books.
