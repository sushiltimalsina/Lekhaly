# Mobile Reporting API Requests

| Report | Required endpoint | Existing contract | Missing/incompatible behavior | Expected response | Verification | Status |
|---|---|---|---|---|---|---|
| Sales Register | GET `/reports/sales/register` | Read report with pagination | No export endpoint discovered | Existing paginated read payload | Mock and live page/filter test | Read path usable; export dependency |
| Sales Return Register | GET `/reports/sales/returns` | Read report with pagination | No export endpoint discovered | Existing paginated read payload | Mock and live return/reversal test | Read path usable; export dependency |
| Purchase Register | GET `/reports/purchases/register` | Read report with pagination | No export endpoint discovered | Existing paginated read payload | Mock and live page/filter test | Read path usable; export dependency |
| Purchase Return Register | GET `/reports/purchases/returns` | Read report with pagination | No export endpoint discovered | Existing paginated read payload | Mock and live return/reversal test | Read path usable; export dependency |
| Customer Outstanding | GET `/reports/party-aging` | Server as-of aging | Uses shared aging endpoint; separate export/filter contract not discovered | Receivable side with due buckets and advances | As-of live parity test | Read path corrected; export dependency |
| Supplier Outstanding | GET `/reports/party-aging` | Server as-of aging | Uses shared aging endpoint; separate export/filter contract not discovered | Payable side with due buckets and advances | As-of live parity test | Read path corrected; export dependency |
| Stock Ledger | GET `/reports/stock/ledger` | Read report with pagination | No export endpoint discovered | Paginated movements and totals | Item/warehouse/live pagination test | Read path usable; export dependency |
| Stock Valuation | `/inventory/valuation` | Valuation read response | Export contract and filter parity not verified | Server-valued rows and valuation metadata | Inventory/live consistency test | Preview usable; export dependency |
| VAT Summary | `/taxes/reports/vat/summary` | Read totals | No export endpoint discovered | Sales, purchase and net VAT | Registered VAT/live parity test | Read path usable; export dependency |
| Accounting books and paginated registers | Shared period/report endpoints | Page and pageSize pagination are documented | Server-wide `q`/search contract is not documented for complete-result search | Existing report rows filtered server-side by one authoritative query parameter | Live complete-result search test | Dependency |
| Stock Summary in BS calendar | `/reports/stock/summary` | AD/BS period conventions in shared report revisions | Mobile export is intentionally hidden for BS until AD/BS export parity is verified | PDF export with matching resolved AD period | Live BS-to-AD export parity test | Dependency |
