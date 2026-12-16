# Reporting frontend API requests

No backend API response contracts are authored here. The backend-owned `API_CONTRACTS.md` was absent at this frontend worktree base HEAD and has since been read from the backend reporting worktree.

## Cash Flow Statement

`GET /reports/cash-flow` is published and integrated for web and desktop using its direct method and posted ledger result. `POST /reports/cash-flow/export` supports CSV, XLSX, and PDF, but requires `reports.view`, `export.pdf`, and a sensitive step-up token. The frontend still needs a supported step-up UI/token handoff before enabling these exports. It must not bypass or weaken that requirement.

Remaining frontend needs (not backend contract gaps):

- BS date and fiscal-year selector controls.
- Counterpart account selection for operating, investing, and financing classifications.
- Voucher detail navigation from report rows.
- Authenticated live API and export journey.

Do not derive cash flow with percentages, sales/expense proxies, or independently calculated balances.

## Sales and Purchase Registers

The published GET register endpoints are integrated. The current backend contract does not publish sales/purchase register export endpoints. Add company-scoped whole-filtered-result CSV/XLSX/PDF contracts (including period, filters, base/document currency semantics, totals and permission/step-up requirements) before the UI offers those exports.

## Performance Ratios

Either publish a documented ratio endpoint or publish exact financial-statement fields and classification contracts required by each ratio. The current UI reads `totalRevenue`, `totalCogs`, and `totalOperatingExpenses`, while the existing P&L service returns `totalIncome`, `totalExpense`, and `netProfit`; the existing Balance Sheet response does not itself define current assets/current liabilities. The UI must not substitute zeros or guessed fields.

## Reports Center permissions

The frontend does not receive the authenticated user's effective permission codes. Expose a supported current-user permission contract before hiding report destinations based on permissions. Server-side authorization remains authoritative regardless.

## VAT reports

The VAT register, summary, and reconciliation GET contracts are published and integrated for web and desktop. No additional backend contract is requested for this internal-reporting slice. Statutory formats and filing/submission support are not published or claimed.

## Consolidated checkout checkpoint

## Cash Flow

Required:

- `GET /v1/reports/cash-flow`
- `POST /v1/reports/cash-flow/export`
- AD/BS period parameters
- Optional comparison period
- Optional explicit operating/investing/financing account mappings
- Pagination

No frontend mock financial values may be used while the API is unavailable.
