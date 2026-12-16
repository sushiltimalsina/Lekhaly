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
