# Reporting frontend blockers

## Current-user permissions

The inspected frontend exposes role-management APIs but no current-user permission-code state suitable for filtering report destinations. U02.09 remains blocked on a backend/authentication contract that returns the authenticated user's effective permission codes. Route-level authorization must remain authoritative.

## Backend report contract handoff

`docs/implementation/reporting/API_CONTRACTS.md` was not present at the frontend worktree base HEAD. Do not invent response types or calculate authoritative report balances in the UI.

## Report-specific dependencies

- Cash Flow Statement: no verified cash-flow endpoint/classification/reconciliation contract.
- Performance Ratios: current report page expected fields not returned by the existing P&L/Balance Sheet service contracts; policy and denominator availability are not documented.
- User-scoped favorites/history: current frontend context does not expose a stable authenticated user ID. Current persistence is browser-profile local and should be migrated to user-scoped storage when such a preference contract is available.
