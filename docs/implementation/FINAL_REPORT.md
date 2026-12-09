# Integrated implementation checkpoint - 2026-12-09

This is a progress checkpoint, not project completion or release approval.

## Branch

- Unified branch: codex/unified-finalization
- Integration commit: 5b754f73
- Latest tested section-order commit: 17413ca5
- Registration editor fix commit: 29f7bea6
- Preserved source checkpoints: backend f886ea63; frontend 9da94752
- Main was not changed and no production deployment occurred.

## Company Configuration

Web and desktop retain the existing application layout and provide company profile fields, explicit tax-status classification, normalized additional registrations, manual tax-office entry, and the existing address selectors. Registration APIs are under /v1/auth/company/registrations and use masters.read / masters.write. Additional registrations require authenticated company context after onboarding; the initial onboarding schema does not accept a registration array. Legacy localRegistrationNumber and dftqcNumber remain supported and are synchronized by profile updates.

## Verification

- API Jest: 159 passed; 25 guarded DB tests skipped in the no-database run.
- Prisma validation, API/web/desktop/mobile TypeScript, and API/web/desktop production builds passed.
- Mocked Company Configuration E2E: web 2/2 and desktop 1/1, including normalized registration CRUD.
- Before/after screenshots are under docs/implementation/screenshots.
- PostgreSQL was unreachable in this session. The guarded attempt failed during connection setup before accounting assertions. Historical counts are not reported as fresh.

## Remaining work

The original F01-F35 and PM01-PM18 scope remains in progress. Priorities include PM18 historical reconciliation, executable P0 transactions, F20-F23 inventory/customs/disposition, F32 reporting, F33 security and tenant checks, F34 migration upgrade safety, and F35 regression. FX, NFRS 15, ECL, non-saleable valuation and supplier-return differences retain policy blockers. Live API, database, desktop runtime and mobile runtime acceptance are not established by mocked browser tests.

Company Configuration is integrated, but the full backend branch is not release-ready and the project is not complete.
