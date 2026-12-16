# Frontend Reporting Log

## 2026-12-15 - Cash Flow implementation

- Removed the web and desktop mock Profit & Loss percentages, fixed investing/financing amounts, hardcoded cash balance, and fake liquidity score.
- Added a direct-method shared Cash Flow report view.
- Added web and desktop API clients for the authoritative cash-flow endpoint and export endpoint.
- Added backend route, service, period resolution, posted-voucher filtering, cash/cash-equivalent control-purpose selection, activity classification mappings, reconciliation warnings, pagination, comparison, and CSV/XLSX/PDF export.
- Verification could not run because the shell sandbox blocked local network access.
