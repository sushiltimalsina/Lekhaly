# Active blockers - 2026-12-09

## Isolated PostgreSQL runtime access

- Docker Desktop Linux-engine named-pipe access is denied in the current session. The disposable endpoint 127.0.0.1:55432 is unreachable.
- The guarded test attempt failed in database setup before scenario assertions. In the separate no-database Jest run, 25 guarded tests were skipped; none count as passed.
- Earlier reports of 24/24 scenarios and 65 migrations, and a later historical 67-migration unified deployment, require a fresh rerun.
- Never access, reset, migrate, or test against lekhaly_accounting.

## F17 - Foreign currency gains and losses

- Needed: approved rate source and effective date, realized settlement methodology, period-end revaluation timing, and gain/loss account mappings.
- Continue non-posting fields and validations; do not invent journal entries.

## F23 and supplier-return valuation

- Needed: recoverable-value and write-down policy for non-saleable inventory, plus carrying-cost / supplier-credit difference treatment for purchase returns.
- Continue custody, dispatch and status work that does not infer monetary valuation. Financial-only credits must not create stock movements.

## F29 - NFRS 15

- Needed: approved performance-obligation, recognition timing, contract modification, variable-consideration, and reversal policies.

## PM14 - Impairment and ECL

- Needed: approved NFRS 9 methodology, provision matrices, and authorized write-off/recovery rules.

## F30/F31 - IRD electronic billing and CBMS

- Needed: current official interface specifications, registration/approval, sandbox credentials, and explicit authorization for external submissions. No live submission has been made.

## Migration / release verification

- Prisma schema validation and production builds pass. Fresh empty-database migration and legacy-upgrade verification must be repeated when isolated PostgreSQL is accessible.
- No statutory compliance certification or external regulatory approval is claimed.
