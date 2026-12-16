# Reporting frontend blockers

## Current-user permissions

The inspected frontend exposes role-management APIs but no current-user permission-code state suitable for filtering report destinations. U02.09 remains blocked on a backend/authentication contract that returns the authenticated user's effective permission codes. Route-level authorization must remain authoritative.

## Backend report contract handoff

The backend-owned `API_CONTRACTS.md` is now available in the reporting backend worktree and has been read for the cash-flow integration. Continue checking the published contract before wiring further reports; do not invent response types or calculate authoritative report balances in the UI.

## Report-specific dependencies

- Cash Flow Statement: the GET contract is available and the direct report is connected. Remaining frontend blockers are the sensitive-step-up flow for CSV/XLSX/PDF export, explicit account-classification controls, BS/fiscal period selectors, voucher drill-down, and authenticated live API verification.
- Sales/Purchase invoice and return registers: GET endpoints are integrated, but published report contracts do not provide exports; no download control is shown. Live authenticated API verification remains outstanding.
- VAT Register, VAT Reconciliation, and Tax Summary: internal web/desktop views use published GET contracts and are covered by mocked tests. Live authenticated API verification remains outstanding. Statutory formats and filing support are not implemented or claimed.
- Performance Ratios: current report page expected fields not returned by the existing P&L/Balance Sheet service contracts; policy and denominator availability are not documented.
- User-scoped favorites/history: current frontend context does not expose a stable authenticated user ID. Current persistence is browser-profile local and should be migrated to user-scoped storage when such a preference contract is available.

## Consolidated checkout checkpoint

- Shell sandbox local network access is disabled, preventing Git, build, test, and local server commands.
- Indirect method and statutory classification policies remain pending policy decisions.
- Fixed assets and formal bank/cash-equivalent configuration require supported backend mappings.
