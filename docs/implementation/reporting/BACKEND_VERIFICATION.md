# F32 reporting backend verification

2026-12-16 consolidated branch: all 73 migrations applied to the disposable `lekhaly_tx_core_reporting_20261216` database. Reporting API PostgreSQL, company dates, ReportsService and PartiesService passed 62/62 across four suites. The PDF text check uses a child Node process with a 40-second limit on this Windows host.

| Task | Verification result |
| --- | --- |
| B00.01–B00.15 | Source, diffs, history and worktrees inspected. GitHub advertised refs checked using `git ls-remote --heads origin`. |
| B01, B02.02/.03/.11/.15–.17 | Company-scoped AD and BS dates, explicit fiscal sessions, local boundaries, stable page totals, postable hierarchy, draft exclusion, original/reversal history and bank statements verified. |
| B03.01/.07/.10, B04.08–.10 | Posted invoice income excludes VAT, actual COGS drives profitability, and later reversal retains its own date. Purchase tests verify declaration references, separate VAT, posted unit cost, physical receipts and single allocation of landed cost across receipt layers. Other register/group variants share the implementation and await independent dataset acceptance. |
| B05.03–.06/.09–.11/.16/.17/.19/.20 | Guarded PostgreSQL includes dedicated and shared AR/AP accounting paths, unaged balances, historical reversal cutoffs, funding application and settlement. Reporting fixtures verify both-role exposure, related-party effective dates and separate AR/AP GL differences. |
| B06.01/.02/.05/.06/.08/.22, B10.12 | Stock opening quantities, both transfer legs, and current cost-layer/GL difference verified. Missing inventory account returns a reason. Historical cost-layer reconstruction remains open. |
| B07.10, B10.13 | Actual VAT register amounts reconcile to mapped GL accounts before and after a later accounting reversal. This was accounting acceptance. |
| B09.01–B09.13, B11.08 | Direct cash flow reconciles opening plus net movement to closing. Tested classifications include operating, investing, explicit financing, unknown activity, internal transfer and comparative reversal. CSV/XLSX contents and PDF extraction verified, including exact totals and Nepali company name. |
| B10.03/.07–.09 | Snapshot-backed draft edits, unsupported authorization, numbering gaps, duplicate references and model-scoped anomaly counts verified on PostgreSQL. |
| B14.01/.03 | Posted USD source rate and base-currency movements verified, with original source rate carried into reversals. Stored rates exclude reversal duplicates. |
| B15.01–B15.09 | Cash flow export checks permission plus step-up and uses whole-range figures. Formula text exports safely and signed decimal amounts remain numerical text in CSV. Legacy aging export verifies BS as-of filter parity. |
| B16 | Prisma validate and isolated client generation passed. All 71 migrations deployed to the disposable database. API Nest build passed and included the bundled PDF font. Frozen pnpm lockfile check passed. |
| B06.17–B06.20, B11.14 | Stock threshold, tenant scope, known customer issue, unidentified outbound movement and complete-month sales forecast checked against PostgreSQL. |
| B06.13 | PostgreSQL verifies expiry on the current local date, inclusive upcoming windows, positive layer quantity, tenant scope and stable pagination. |
| B11.13/.15 | PostgreSQL verifies that cash projections start at actual closing cash and exclude internal transfers and opening adjustments from the mean. The expense forecast includes posted debits, credits and effective reversals. Both report missing history. |

Verification used `lekhaly_tx_reporting_verify` on loopback port 55432. The Jest run enabled `LEKHALY_REPORTING_TEST_DB=1` and `LEKHALY_TX_TEST_DB=1`, with `LEKHALY_TX_TEST_DATABASE_NAME=lekhaly_tx_reporting_verify`, then ran the API Jest suite serially. A temporary Jest configuration used a filename match for the Windows worktree path. TypeScript and Nest output were directed to a temporary directory.

Earlier runs detected purchase-order conversion and dated split settlement defects. The guarded suite verifies those corrections. A PDF assertion uses the existing parser in a plain Node process to support its worker's dynamic import.

The full forecasting checkpoint ran 234 tests across 36 suites, including 45 PostgreSQL reporting and posting tests. After adding expiry, all 21 focused PostgreSQL reporting tests passed. The worktree generated its own Prisma client because the live checkout now uses a newer schema.

## Latest consolidated-checkout regression

The current checkout has 74 migration directories. A fresh disposable PostgreSQL database received all 74 migrations, and the full API suite passed 262/262 tests across 39 suites, including the guarded PostgreSQL suites. The posting/settlement suite passed 26/26, including the competing sales-return and advance-application scenarios. The combined report-center browser suite passed 15/15 mocked scenarios.

The subsequent Customer/Supplier Outstanding contract change was validated with 38/38 targeted PartiesService and ReportsService tests, a successful Nest build, and focused mocked browser tests on Web and Desktop (1/1 each). It adds server-calculated gross due and overdue values and separate customer/supplier advance balances while retaining the legacy net fields for compatibility. Live PostgreSQL acceptance for this latest change remains pending.

The PostgreSQL posting regression fixtures were made independent of unrelated historical activity: landed-cost assertions now use the allocation creation date; the taxable sales/return scenario has a dedicated customer and isolated June 2027 dates, with its VAT ledger aggregation restricted to that scenario period; Trading Account assertions use June 30, 2027 rather than a date shared with other fixtures. These are test-fixture changes, not posting-service behavior changes. The resulting fresh-database full API run passed 262/262 tests.

The Day Book and ledger-book export slice adds repeatable-read full-result queries and audited, step-up-protected POST routes for CSV/XLSX/PDF. The isolated PostgreSQL reporting suite passed 22/22, including unauthenticated/permission/step-up rejection, parsed CSV/XLSX row counts versus paginated API totals, and generated PDF signature checks. The full API regression then passed 264/264 across 39 suites. Web TypeScript, Desktop production build, Mobile TypeScript and the focused Web browser tests passed (2/2). Mobile ledger previews now use the same PDF endpoint for saving/sharing. The shared PDF encoder explicitly rejects over 3,000 lines; server-side search and cross-client reconciliation remain unverified.
## 2026-12-18 continuation

Prisma validation and isolated client generation passed. All 74 migrations applied successfully to a fresh disposable PostgreSQL database on loopback port 55432. The 264/264 API result above is the recorded `d2edb39c` baseline.

The continuation adds focused cases for full-dataset ledger search, period and matched totals, running balances, voucher reversals, tenant and permission checks, matching export rows and multipage PDF output over 3,000 rows. The [core reporting matrix](CORE_REPORTING_MATRIX.md) tracks the integration gates.

The search follow-up passed the API build and 25/25 focused reporting PostgreSQL and export-unit tests on an isolated database after all 74 migrations were applied. Full-suite release acceptance and cross-client accounting reconciliation remain separate gates.

## 2026-12-22 transaction register finalization

- PASS - Nest API build.
- PASS - 20 focused ReportsService and TradingAccountService unit tests.
- Added PostgreSQL assertions for voucher register filters, protected receipt export and null totals for unposted vouchers. NOT RUN because `LEKHALY_REPORTING_TEST_DB` was not enabled; no database connection was made.
- API source typecheck still reports four existing nullability errors in `src/common/transactions/posting.postgres.spec.ts`; the production Nest build succeeds.
