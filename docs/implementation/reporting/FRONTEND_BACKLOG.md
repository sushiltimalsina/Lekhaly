# Reporting frontend backlog

Status records describe the frontend work in this worktree only. Backend report calculations and API contracts remain backend-owned.

| ID | Task | Status | Notes |
|---|---|---|---|
| U00.01-U00.15 | Frontend audit and inventory | VERIFIED | Found parallel Financial Reports and Other Reports pages, existing web/desktop report routes, no mobile report pages, inert export buttons on the discovery page, mocked cash-flow values, and incompatible ratio inputs. |
| U01.01-U01.32 | Shared report UI components | NOT_STARTED | Existing date filters and money/table components are available for reuse; additional common components remain to be audited. |
| U02.01 | Central report registry | IMPLEMENTED_UNVERIFIED | Shared typed registry created in `packages/ui`; web and desktop type-checks pass. |
| U02.02-U02.08 | Categories, search, favorites/recent/frequent views, descriptions, icons | IMPLEMENTED_UNVERIFIED | Shared Reports Center now uses one registry and browser-local preference storage; web browser tests pass 3/3. |
| U02.09 | Permission-based visibility | BLOCKED_DEPENDENCY | Frontend auth state does not expose the current user's permission codes; report APIs continue to enforce permissions server-side. |
| U02.10 | Feature-dependent availability | IMPLEMENTED_UNVERIFIED | Inventory reports depend on the tenant's inventory setting; status is checked before navigation. |
| U02.11-U02.15 | Preferences, responsive parity, compatible routes, unavailable handling | IMPLEMENTED_UNVERIFIED | Web/desktop pages share the center; `/reports/other` remains supported; incomplete and planned reports cannot be opened from the center. Browser checks cover favorite persistence, legacy routing, and opening the cash-flow report. |
| U10.01-U10.08 | Direct Cash Flow Statement API integration | IMPLEMENTED_UNVERIFIED | Web and desktop consume `GET /reports/cash-flow`, render server totals and exceptions without frontend balance calculations, support AD period/comparison filters, pagination, retry, empty state, and print. Mocked browser coverage and app builds pass. BS dates, fiscal-year/account classification selectors, voucher drill-down, and step-up-protected export remain. |
| U04.01, U05.01 | Sales/purchase invoice register API integration | IMPLEMENTED_UNVERIFIED | Web and desktop now use `/reports/sales/register` and `/reports/purchases/register`, including server totals, filters, pagination, empty/error states, and print. Mocked browser scenarios and builds pass. Register exports are not offered because no matching sales/purchase export contract is published. |
| U04.02, U05.02 | Sales/purchase return register API integration | IMPLEMENTED_UNVERIFIED | Web and desktop use the dedicated `/reports/sales/returns` and `/reports/purchases/returns` responses with server totals and paging. Mocked browser tests and builds pass. |
| U08.01, U08.02, U08.04-U08.05 | Internal VAT register and summary | IMPLEMENTED_UNVERIFIED | Web and desktop use `/taxes/reports/vat` and `/taxes/reports/vat/summary`; display only contract-returned rows/totals and clearly distinguish internal reporting from statutory support. |
| U08.10 | VAT reconciliation | IMPLEMENTED_UNVERIFIED | Web and desktop use `/reports/vat-reconciliation` and display backend reconciliation results and differences; no statutory filing claim. |
| U08.03 | Tax Summary aggregate view | IMPLEMENTED_UNVERIFIED | Replaced the unsupported row-grouping assumptions and hardcoded “Verified” compliance label with the published server aggregate values. |
| U03.18 | Cash and Bank Movement Summary | IMPLEMENTED_UNVERIFIED | Web and desktop use `GET /reports/cash-bank-movements`; display backend balances and totals, apply server date filters and pagination, and provide print. Builds and focused mocked browser test pass; live API acceptance remains pending. |
| U03.12 | Opening Balance Report | IMPLEMENTED_UNVERIFIED | Web and desktop use `GET /reports/opening-balances`; display the backend opening balance per postable account without presenting period movements. Builds and focused mocked browser test pass; live API acceptance remains pending. |
| U03.04 | Day Book and ledger books | IN_PROGRESS | Web/Desktop use paginated Day Book and General/Cash/Bank ledger APIs with date filters, totals, source links/running balances, print and page-local search. Audited, step-up-protected API exports return full requested datasets in CSV/XLSX/PDF using repeatable-read snapshots; Mobile uses server PDF save/share. API full regression passed 264/264; PostgreSQL reporting integration 22/22; focused Web E2E 2/2; Web/desktop builds and Mobile typecheck pass. PDF explicitly rejects over 3,000 lines. Server-side search and ledger reconciliation remain. |
| U14-U15 | Customer and Supplier Outstanding | IMPLEMENTED_UNVERIFIED | Web/Desktop use separate gross receivable/payable sides, overdue totals, unapplied credits, advances, unaged opening and control balances with as-of filters. Focused API tests/build and mocked browser tests pass; live PostgreSQL, export parity and Mobile acceptance remain open. |
| Remaining U03-U18 | Other report interfaces and acceptance | IN_PROGRESS | Continue report-by-report against backend contracts; exports, authenticated live acceptance and reconciliation remain open for the slices above. U10 cash-flow slice is tracked above. Do not modify reserved statement implementations. |

`IMPLEMENTED_UNVERIFIED` is not a production verification claim.

## Consolidated checkout checkpoint

- [IMPLEMENTED_UNVERIFIED] U10 Cash Flow web/desktop API integration
- [BLOCKED_DEPENDENCY] Full master reporting center consolidation
- [BLOCKED_DEPENDENCY] Backend-direct trading account
- [BLOCKED_DEPENDENCY] Complete accounting and ledger interface expansion
