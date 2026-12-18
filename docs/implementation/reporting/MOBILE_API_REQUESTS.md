# Mobile Reporting API Requests

| Report | Required endpoint | Existing contract | Missing/incompatible behavior | Expected response | Verification | Status |
|---|---|---|---|---|---|---|
| Sales Register | GET `/reports/sales/register` | Read report with pagination | No export endpoint discovered | Existing paginated read payload | Mock and live page/filter test | Read path usable; export dependency |
| Sales Return Register | GET `/reports/sales/returns` | Read report with pagination | No export endpoint discovered | Existing paginated read payload | Mock and live return/reversal test | Read path usable; export dependency |
| Purchase Register | GET `/reports/purchases/register` | Read report with pagination | No export endpoint discovered | Existing paginated read payload | Mock and live page/filter test | Read path usable; export dependency |
| Purchase Return Register | GET `/reports/purchases/returns` | Read report with pagination | No export endpoint discovered | Existing paginated read payload | Mock and live return/reversal test | Read path usable; export dependency |
| Customer Outstanding | GET `/reports/party-aging` | Server as-of aging | Separate export/filter contract not discovered | Receivable side with due buckets and advances | As-of live parity test | Preview usable; export dependency |
| Supplier Outstanding | GET `/reports/party-aging` | Server as-of aging | Separate export/filter contract not discovered | Payable side with due buckets and advances | As-of live parity test | Preview usable; export dependency |
| Stock Ledger | GET `/reports/stock/ledger` | Read report with pagination | No export endpoint discovered | Paginated movements and totals | Item/warehouse/live pagination test | Read path usable; export dependency |
| Stock Valuation | `/inventory/valuation` | Valuation read response | Export contract and filter parity not verified | Server-valued rows and valuation metadata | Inventory/live consistency test | Preview usable; export dependency |
| VAT Summary | `/taxes/reports/vat/summary` | Read totals | No export endpoint discovered | Sales, purchase and net VAT | Registered VAT/live parity test | Read path usable; export dependency |
