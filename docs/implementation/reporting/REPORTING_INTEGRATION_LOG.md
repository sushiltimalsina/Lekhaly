# Reporting Integration Log

## 2026-12-18

- Confirmed the isolated Mobile branch remains dedicated to `apps/mobile/` and Mobile reporting documentation.
- Confirmed historical source checkpoint `75aa33e5` and documentation checkpoint `cf2280ec`.
- Added finalization fixes for Customer/Supplier Outstanding routing and the Stock Valuation item filter.
- Expanded the reporting contract helper assertions for all 20 report routes.
- Did not access `lekhaly_accounting`.
- Created `codex/reporting-final-integration` and integrated `parallel/mobile-reporting-finalization`.
- Added server-side CSV/XLSX/PDF exports for sales, purchase, stock-ledger and VAT reconciliation report routes.
- API build passed; Mobile typecheck passed; Mobile reporting contract check passed.
- Financial report and reporting-calendar unit suites passed (24 tests).
- Added server-side `q` filtering to ledger books, voucher registers, sales, purchase and stock reporting queries.
- Added stock valuation CSV/XLSX/PDF export route and Mobile request mapping.
- API build passed.
- API Jest: 216 passed, 48 skipped, 37 suites passed, 2 suites skipped.
- Mobile typecheck passed.
- Mobile reporting contract check passed.
- Web production build passed.
- Desktop production build passed.
- No live API, PostgreSQL, emulator or iOS runtime verification was executed.
- Focused Web report Playwright: 23/23 passed serially.
- Desktop ledger search Playwright: 1/1 passed.
- Created disposable loopback PostgreSQL database `lekhaly_tx_reporting_final_verify` on port 55432.
- Applied all 74 migrations successfully.
- Reporting PostgreSQL suite: 22/22 passed.
- Posting and settlement PostgreSQL suite: 26/26 passed.
- PDF/transaction document unit suites passed: 3/3.
- Android clean and serialized builds reached native linking but failed on undefined NDK C++ runtime symbols for arm64-v8a and x86_64.
- iOS runtime is unavailable on this Windows host.
- Live authenticated party browser journey passed against an isolated API and PostgreSQL database.
- Fixed customer-directory party navigation with a direct party-profile anchor.
- Export PostgreSQL verification passed 22/22 on `lekhaly_tx_export_verify`; generated CSV, XLSX and PDF artifacts were decoded and formula/spreadsheet/text protections were exercised.
- Report export unit suites passed 20/20.
- No `lekhaly_accounting` database was accessed.
