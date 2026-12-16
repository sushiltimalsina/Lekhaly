# Reporting frontend implementation log

## 2026-12-10 — U00 audit and U02 Reports Center

- Created an isolated `parallel/copilot-reporting-frontend` worktree from local HEAD `cf4ae238`; the active checkout and its unrelated edits were left untouched.
- Audited existing web/desktop report discovery pages and routes, API clients, date filters, and mobile report routes. No mobile reporting page was found.
- Replaced the two discovery pages with one responsive Reports Center on web and desktop using a shared registry. Added category navigation, global search, favorites, recent/frequent views, local preference persistence, inventory-feature checks, and availability labels.
- Kept `/reports/other` routable by rendering the consolidated center at that path. Sidebar and quick-action entry points now use `/reports`.
- Removed fabricated cash-flow figures and withheld unsupported financial ratios in both clients. Their URLs remain routable and explain why their values are unavailable.
- Added mocked Playwright acceptance for search, persisted favorites, the `/reports/other` compatibility path, and the cash-flow unavailable state; 3/3 passed. Web and desktop TypeScript checks passed. Initial cold-start browser runs timed out; using `domcontentloaded` navigation on a warmed compile passed.
- Narrowed the web Tailwind content glob to `packages/ui/src` so it includes shared components without scanning dependency directories.
- Preserved the user's Profit & Loss, Balance Sheet, and Trial Balance page implementations.
- Web and desktop production build commands did not produce completion results before their shells ended; builds are not claimed as passing. Live API and permission visibility are not verified. No report is marked verified by this entry.
- Implementation commit: `affded1f` (`feat(reporting): consolidate report center UI`).

## 2026-12-12 — U10 direct cash-flow integration

- Read the backend-owned `API_CONTRACTS.md` and `CashFlowReportService` response shape from the reporting backend worktree. The direct cash-flow endpoint is now published; the former unavailable-state page was stale.
- Added a shared responsive web/desktop statement view connected to `GET /reports/cash-flow`. It displays only server-returned amounts and classifications, including opening/closing cash, movement totals, reconciliation difference, exception/transfer counts, comparison results, and paginated voucher allocations.
- Added AD period and comparison filters, loading/empty/error/retry states, print/browser-PDF affordance, and a mocked retry/error/data browser journey. No authoritative financial amounts are derived in the browser.
- Updated the Reports Center registry to make the implemented endpoint openable.
- Verification: web production build passed (Google Fonts fetch retries logged `ECONNABORTED`, but compilation/type validation/static generation completed); desktop production build passed; Reports Center/cash-flow browser tests passed 3/3 mocked scenarios.
- Implementation commit: `c39a083a`.
- Remaining: no authenticated live API test, BS/fiscal selectors, account classification controls, voucher detail drill-down, or step-up-protected CSV/XLSX/PDF export. These are not claimed complete.
- Continued audit: sales and purchase register pages still use generic voucher lists, browser-summed visible rows, and inert export controls despite available authoritative reporting endpoints. They are the next frontend integration slice.

## 2026-12-12 — U04.01 and U05.01 invoice registers

- Replaced web and desktop sales and purchase invoice register pages with shared report-table UI backed by `GET /reports/sales/register` and `GET /reports/purchases/register`.
- Date filters and pagination are sent to the server. Summary totals now come from the report response rather than summing the current browser page. Purchase row amounts are explicitly labelled/rendered in base currency; sales totals remain separated by currency.
- Added loading, empty, retryable error and incomplete-document states. Removed inert download buttons because the published sales/purchase contracts do not expose corresponding report export endpoints; print remains available.
- Added mocked browser acceptance for server-returned sales gross profit, customer identity, purchase base-currency totals, and VAT amounts.
- Verification: web production build PASS; desktop production build PASS; focused browser scenarios PASS 5/5 mocked, including Reports Center, cash flow and both invoice registers. Live API acceptance NOT RUN.
- Implementation commit: `c00227c3`.
- Remaining: sales/purchase return-register routes are not integrated in this change; no live API verification or report export is claimed.

## 2026-12-12 — U04.02 and U05.02 return registers

- Connected web and desktop sales-return and purchase-return report routes to `GET /reports/sales/returns` and `GET /reports/purchases/returns`.
- Reused the contract-driven register table, server period filters, totals, pagination, incomplete-document notices, error/retry states, and print behavior. Sales return amounts retain their server signs; purchase return amounts are presented in base currency.
- Added mocked browser acceptance for sales credit notes and purchase supplier-credit return values.
- Verification: web production build PASS; desktop production build PASS; focused browser scenarios PASS 7/7 mocked.
- Implementation commit: `a35d47dc`.
- Live API acceptance and sales/purchase report exports remain unavailable/unverified.

## 2026-12-12 — U08 VAT reporting and tax summary

- Added shared web/desktop VAT Reconciliation screens using `GET /reports/vat-reconciliation`. The report shows backend-reported reconciliation status, differences, ambiguous tax accounts, and mapped account details and is explicitly identified as internal, not a statutory filing.
- Reworked the VAT report route into an internal VAT Register backed by `GET /taxes/reports/vat` and `/taxes/reports/vat/summary`. It renders the published response fields without claiming statutory filing support or inventing currency metadata.
- Corrected the existing Tax Summary pages to consume the published aggregate response (`totalSalesVat`, `totalPurchaseVat`, and `netVat`). Removed the unsupported row-grouping assumptions and hardcoded “Verified” compliance status.
- Added mocked browser acceptance for VAT reconciliation, VAT register, and aggregate tax summary, including API failure and retry; the full focused report-center spec passed 11/11.
- Verification: web production build PASS; desktop production build PASS; focused browser tests PASS 11/11 mocked; live API acceptance NOT RUN.
- Implementation commit: `24f14c8f`.
- The VAT reports are `IMPLEMENTED_UNVERIFIED`, not `VERIFIED`.
- Remaining: authenticated live API acceptance, statutory formats/filing support (not claimed), broader U08 reports, mobile coverage, and the rest of the reporting backlog.

## 2026-12-12 — U03.18 Cash and Bank Movement Summary

- Added the shared web/desktop report view for `GET /reports/cash-bank-movements`, using only backend-provided per-ledger balances and full-filtered totals.
- Added AD date filters, server pagination, loading/empty/error/retry states, print, registry discovery, and the desktop route.
- Added a mocked browser acceptance check verifying server-returned totals and date query parameters; focused test PASS 1/1.
- Web and desktop production builds PASS; live API acceptance NOT RUN.
- Status: `IMPLEMENTED_UNVERIFIED`; no report balance is calculated in the frontend.
- Implementation commit: `fc1cfb9a`.

## 2026-12-12 — U03.12 Opening Balance Report

- Added web and desktop routes backed by `GET /reports/opening-balances`.
- Reused the shared account-summary view with an opening-balance layout, server-provided postable-account values, period filter, pagination, loading/empty/error/retry states, and print.
- The UI displays only the opening amount and does not imply period debits/credits for this API mode.
- Web and desktop production builds PASS; focused mocked browser test PASS 1/1; complete report-center spec PASS 13/13 mocked.
- Status: `IMPLEMENTED_UNVERIFIED`; live API acceptance NOT RUN.
- Implementation commit: `63777979`.

## Consolidated checkout checkpoint

## 2026-12-16 · U10 Cash Flow export authorization

- Web and Desktop share the Cash Flow load and export flow. A sensitive export challenge opens an authenticator dialog, and the resulting token authorizes only the retry. The regular session remains in effect.
- Export and pagination use the last successful report query. Pending filter edits stay in the form until applied. Authenticator validation and download behavior are covered by the focused browser spec.
- The first browser attempt timed out starting Next.js while Tailwind scanned the UI package dependency tree. The Tailwind source glob now matches the reporting frontend branch's source-only glob.
- The full live-route export and PostgreSQL acceptance are tracked under F32 and remain open at this checkpoint.

## 2026-12-15 - Cash Flow implementation

- Removed the web and desktop mock Profit & Loss percentages, fixed investing/financing amounts, hardcoded cash balance, and fake liquidity score.
- Added a direct-method shared Cash Flow report view.
- Added web and desktop API clients for the authoritative cash-flow endpoint and export endpoint.
- Added backend route, service, period resolution, posted-voucher filtering, cash/cash-equivalent control-purpose selection, activity classification mappings, reconciliation warnings, pagination, comparison, and CSV/XLSX/PDF export.
- Verification could not run because the shell sandbox blocked local network access.
