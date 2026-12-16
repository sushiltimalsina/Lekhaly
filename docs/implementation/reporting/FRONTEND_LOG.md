# Frontend Reporting Log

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
