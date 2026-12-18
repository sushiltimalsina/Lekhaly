# Reporting Reconciliation Matrix

## Current disposable-PostgreSQL evidence

- Reporting integration suite: 22/22 passed on `lekhaly_tx_reporting_final_verify`.
- Posting and settlement suite: 26/26 passed on the same disposable database.
- Cash flow, VAT, party aging, stock summary/valuation, ledger, reversal and FX scenarios were exercised.
- This evidence does not substitute for a full 20-report live acceptance dataset or export-content inspection.

| Relationship | Required evidence | Status |
|---|---|---|
| Trial Balance debits = credits | API totals and ledger rows | NOT_VERIFIED |
| Balance Sheet assets = liabilities + equity | API totals | NOT_VERIFIED |
| Trading gross profit = P&L gross profit | Live comparative API values | NOT_VERIFIED |
| P&L net profit = equity presentation | Accounting reconciliation | NOT_VERIFIED |
| GL closing = Trial Balance | Posted ledger and trial rows | NOT_VERIFIED |
| Cash Book = cash controls | Posted cash movements | NOT_VERIFIED |
| Bank Book = bank controls | Posted bank movements | NOT_VERIFIED |
| Cash Flow closing = balance-sheet cash | Live API totals | NOT_VERIFIED |
| Sales/purchase registers = underlying documents | Live transaction and register totals | NOT_VERIFIED |
| Return registers = reversals | Linked vouchers and reversal history | NOT_VERIFIED |
| Customer outstanding = receivable control | AR subledger/control reconciliation | NOT_VERIFIED |
| Supplier outstanding = payable control | AP subledger/control reconciliation | NOT_VERIFIED |
| Stock Ledger closing = Stock Summary | Live item and warehouse totals | NOT_VERIFIED |
| Stock Valuation = inventory control | Server valuation and GL | NOT_VERIFIED |
| VAT = tax accounts | Register and ledger VAT totals | NOT_VERIFIED |
| Preview = export | Document-content comparison | NOT_VERIFIED |
