# F32 reporting backend delivery

Status remains IN_PROGRESS. The verified backend checkpoint adds ledger and voucher reports, bank and party reconciliation, sales and purchase reporting, stock movement and inventory-to-GL reconciliation, VAT accounting reconciliation, cash flow, audit controls, and transaction-rate reporting.

Cash flow provides PDF, XLSX and CSV using the same direct-method engine. The original financial statement methods remain on the user's implementation, and the reporting branch carries the latest local checkpoint used for this work. The accounting database was excluded from verification.

Stock health exposes low and excess on-hand quantities and the evidence behind slow-moving or dead-stock classifications. Current cost layers support expiry reporting for stock still on hand. The sales, cash flow and expense forecasts separate completed-month actuals from projected values and report when history is insufficient.

The [frontend API contract](API_CONTRACTS.md) lists endpoints, permissions, filters, response shapes and examples. The [verification matrix](BACKEND_VERIFICATION.md) identifies verified behaviors. [Open accounting and integration dependencies](BACKEND_BLOCKERS.md) and [atomic status](BACKEND_STATE.json) cover the remaining scope.
