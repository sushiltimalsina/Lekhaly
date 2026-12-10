# Reporting frontend API requests

No backend API response contracts are authored here. The backend-owned `API_CONTRACTS.md` was absent at the frontend worktree base HEAD.

## Cash Flow Statement

Required before this interface can show values:

- A company-scoped, permission-protected endpoint based on actual posted cash/cash-equivalent ledger movements.
- Period opening and closing cash balances, operating/investing/financing sections, internal transfers and non-cash exclusions, classification exceptions, and a reconciliation showing opening balance plus net movement equals closing balance.
- Source voucher references and the endpoint's effective-date/date-range semantics.
- Explicit unavailable reasons where ledger classifications are insufficient.

Do not derive depreciation, working-capital changes, asset purchases/disposals, or financing flows from percentages or sales/expense proxies.

## Performance Ratios

Either publish a documented ratio endpoint or publish exact financial-statement fields and classification contracts required by each ratio. The current UI reads `totalRevenue`, `totalCogs`, and `totalOperatingExpenses`, while the existing P&L service returns `totalIncome`, `totalExpense`, and `netProfit`; the existing Balance Sheet response does not itself define current assets/current liabilities. The UI must not substitute zeros or guessed fields.
