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
| U02.11-U02.15 | Preferences, responsive parity, compatible routes, unavailable handling | IMPLEMENTED_UNVERIFIED | Web/desktop pages share the center; `/reports/other` remains supported; incomplete and planned reports cannot be opened from the center. Browser checks cover favorite persistence, legacy routing, and cash-flow unavailable state. |
| U03-U18 | Report interfaces and acceptance | NOT_STARTED | Continue report-by-report against backend contracts; do not modify reserved statement implementations. |

`IMPLEMENTED_UNVERIFIED` is not a production verification claim.
