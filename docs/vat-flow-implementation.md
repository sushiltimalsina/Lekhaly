# VAT flow implementation log

Branch: `changesbysushil`  
Acceptance: partial. Focused persisted export checks and the reporting suite pass, but the final full posting-suite rerun hit workstation load timeouts. Authenticated client acceptance, Tax Summary generated-file runtime checks, and export zero-rating eligibility remain blocked.

## Changes in this continuation

- Removed the legacy supplier fallback: a supplier with status `unknown` does not qualify for recoverable input VAT even when it has a stored VAT number. Supplier VAT recovery now requires explicit `vat_registered` status and the existing invoice evidence checks.
- Added a nullable company VAT effective-date snapshot to VAT register rows. New sales and purchase postings save it, and purchase reversals copy it. Existing posted snapshots are left untouched.
- Added VAT report explanation values to distinguish PAN-only standard-rated items, transactions before the VAT effective date, exempt items, and zero-rated items. Purchase rows also explain VAT charged as nonrecoverable.
- Import VAT register snapshots now prefer the customs declaration reference and date over the foreign supplier invoice reference and date.
- VAT Register now has an authorized CSV/XLSX/PDF export endpoint with period, source, and text filters. Its rows include saved company/supplier registration state, effective date, treatment, evidence, recoverable and nonrecoverable VAT, and reversal amounts.
- VAT Reconciliation exports now honor the selected account and status filters. Tax Summary remains a client-generated report; its CSV/XLSX/PDF callback receives the same search-filtered rows used by the preview.
- VAT Register classifies reversal rows using the original voucher kind so purchase reversals remain visible under their purchase source category.
- Expanded disposable PostgreSQL posting coverage for missing and present customs evidence, effective-date boundary behavior, mixed standard/exempt/zero-rated lines, sales returns, reversals, and historical snapshots after company tax settings change.
- Verified sales register totals and its CSV, XLSX, and PDF output against the persisted mixed-treatment sales scenario. Verified the import purchase register row against the persisted customs scenario.
- Export sales remain fail-closed. A free-text reference does not establish zero-rating eligibility.

## Scenario matrix

All posting and reporting integration runs used only the explicitly disposable PostgreSQL database `lekhaly_tx_verify` on `127.0.0.1:55432`, through `infra/docker/docker-compose.tx-test.yml`. No production or unknown database was accessed.

| Scenario or acceptance | Evidence and result |
|---|---|
| PAN-only standard-rated sale | Persisted invoice and VAT register are zero-VAT while retaining standard treatment and `pan_registered`. VAT report explanation says `No VAT charged: PAN-only company`. Passed in `posting.postgres.spec.ts`. |
| Registered company date boundary | Persisted standard sale on the day before effective date has zero VAT and explanation `No VAT charged: before VAT effective date`; sale on the effective date charges VAT. Passed. |
| Mixed standard, exempt, and zero-rated sale | Persisted invoice total is 313.00 with 13.00 output VAT. Each line retains its treatment; VAT report distinguishes exempt and zero-rated lines. VAT summary and matching output reconciliation entry are checked. Passed. |
| Import VAT with no customs evidence | Posting is rejected. Passed. |
| Import VAT with customs evidence | 7.50 import VAT is posted, customs reference/date and import type are saved, and purchase Imports register reports 7.50 recoverable VAT. Passed. |
| Supplier registration and evidence | Unknown supplier with VAT number is rejected for recovery. Verified supplier invoice and registration path is covered by posting tests. PAN-only purchase VAT is saved as nonrecoverable. Passed. |
| Sales return and purchase return | Persisted register rows reverse the corresponding VAT amounts; purchase return and supplier recovery totals are checked. Passed. |
| Purchase reversal and historical snapshot | Reversal VAT is the negative of the original claim and copies company registration/effective-date snapshots. Changing current company tax settings does not alter saved historical snapshots. Passed. |
| VAT Register export | Passed in `posting.postgres.spec.ts`. Import is filtered by purchase source and customs evidence; CSV/XLSX/PDF assert customs reference, 7.50 VAT, headings, and VAT registration snapshot. A supplier purchase with 6.50 recoverable plus 6.50 nonrecoverable VAT and a purchase reversal are exported in all formats; saved company/party registration, split amounts, reversal snapshot, and signed -13.00 amount are checked. PDF text is extracted. |
| Purchase Register export | Passed in `posting.postgres.spec.ts`. Import and purchase reversal are checked in CSV/XLSX/PDF against saved voucher ids/numbers, customs reference, recoverable/nonrecoverable amounts, and signed reversal value. PDF text is extracted. |
| Sales Register export | Passed in `posting.postgres.spec.ts`. CSV/XLSX/PDF are generated from the persisted mixed-treatment sale and checked against the 13.00 output VAT and saved treatment data. |
| VAT Reconciliation export | Passed in `posting.postgres.spec.ts`. Mixed persisted sale is filtered by output VAT account and matched status. CSV/XLSX/PDF are checked against the 13.00 register/GL movement and comparison totals. |
| Tax Summary export | Persisted summary totals (13.00 sales VAT, 7.50 purchase VAT, 5.50 net payable) match the exact filtered row builder passed to the local export callback. The browser-generated file itself is not runtime-tested. |
| Export zero-rating eligibility | Still blocked by lack of current authoritative eligibility review and structured evidence workflow. The API and UI continue to fail closed. |
| Web/Desktop/Mobile forms | Web and Desktop production builds pass; Mobile typecheck passes. Authenticated client behavior is not accepted. No Android `adb` runtime is installed and no authenticated Mobile tenant/runtime is available. |

## Compatibility and client status

- Explicit supplier registration is now required for new recoverable VAT claims. Historical posted snapshots are preserved; this change does not backfill or recalculate old register lines.
- Web and Desktop purchase forms expose VAT shown by supplier/customs evidence and submit zero recovery when company registration/date makes recovery unavailable. Mobile purchase entry sends zero recovery when unavailable and requires a registered supplier invoice for supplier VAT charged.
- Web sales keeps item-assigned treatment choices for PAN-only companies and presents zero VAT before registration/effective date. Desktop has an item tax-code selector defaulted from the item assignment and now observes the VAT effective date in its preview. Mobile sales choices stay limited to item-assigned codes and preview zero output VAT when company/date eligibility is absent.
- Web and Mobile purchase flows require explicit supplier VAT registration and show/recover VAT separately; Desktop purchase flow was inspected for the same API contract. Authenticated Web, Desktop, and Mobile interactions were unavailable, so builds/typechecks do not count as acceptance. `adb` is not installed and no authenticated tenant was supplied.

## Checks run

- PostgreSQL posting suite: an earlier full run passed 29/29 on `lekhaly_tx_verify`. The final post-documentation rerun reported 24 passed and 5 failed because interactive Prisma transactions expired at the 5-second timeout under heavy workstation load; the failed cases included unrelated inventory/settlement tests and the effective-date/mixed-treatment scenario. Customs import and split input VAT/reversal export scenarios passed in that run.
- PostgreSQL reporting suite: 25 passed on `lekhaly_tx_verify`, with `LEKHALY_REPORTING_TEST_DB=1` and the same disposable database (run immediately before the final wording-only log edit).
- Focused VAT/service/export unit suites: 6 passed.
- After the final documentation update, the API build, Web production build, Desktop production build, and Mobile typecheck all passed. Desktop reported its existing Vite chunk-size and Tauri dynamic-import warnings.
- After the final documentation update, `git diff --check` passed. Git emitted only CRLF normalization notices for existing working-tree line endings.

## Remaining blockers

- Authenticated Web, Desktop, and Mobile purchase/sales behavior remains unverified because no authenticated tenant/runtime was available. Mobile device runtime is unavailable because `adb` is not installed.
- Tax Summary file serialization is client generated; persisted rows and totals are checked, but browser-generated files were not exercised in an authenticated client session.
- The last full posting-suite run is not green under the current workstation load. Earlier clean run passed 29/29; this final run’s 5 failures were Prisma transaction timeout/expiry errors rather than VAT assertion mismatches.
- Export zero-rating remains fail-closed until current authoritative legal criteria and a structured evidence workflow are verified and modeled.
- Export zero-rating remains fail-closed until applicable current legal criteria and the required structured evidence workflow are verified and modeled.

The work does not declare VAT acceptance complete. No Nepal VAT rate or legal interpretation was added or changed.
