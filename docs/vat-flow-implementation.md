# VAT flow implementation log

## Current continuation — 2027-01-02

The earlier acceptance notes below record prior VAT-register, purchase, and export work. This continuation adds item-level classification and turnover monitoring. It does **not** mark the complete VAT feature accepted.

### Implemented in this continuation

- Added an item `taxTreatment` field independent of tax-code rate calculation, with `standard`, `exempt`, `zero_rated`, and `unclassified` states. Existing unambiguous item tax-code assignments are backfilled. Conflicting/missing historical assignments stay unclassified; invoice-item treatments are backfilled only from saved `InvoiceItemTax` snapshots.
- Web and Desktop item forms let PAN companies edit classification only while tracking is enabled. Turning tracking off leaves existing treatment and tax-code assignments unchanged. VAT registered companies cannot turn tracking off through the existing company settings validation.
- Sales posting now derives line treatment from its item assignment or chosen tax code, rejects mismatched assigned treatments, and rejects unclassified lines for VAT registered companies. A standard-rated VAT registered line needs an active VAT code. PAN sales keep the saved classification but calculate no output VAT.
- Invoice items persist treatment snapshots. Sales VAT register rows now include classified lines with zero VAT, including lines with no tax code; the row keeps treatment, goods/services category, registration snapshots, and the amount. Sales returns preserve the original line classification and write signed zero-tax treatment rows as well. Exempt, zero-rated, unclassified, PAN-only standard-rated, and pre-effective-date standard-rated cases have distinct explanations.
- Web and Desktop VAT reports show a 12-month turnover monitor and an unclassified-item review panel for VAT registered companies. The panel links unresolved items to their existing edit forms. Mobile sales lines and VAT report rows show the saved treatment and VAT explanation; Mobile does not have an item-maintenance screen, so classification edits remain on Web/Desktop.
- Added a reports-scoped, company-scoped endpoint for unclassified items and audit logging on item create/edit classification changes.
- Added `20270102140000_item_tax_classification_snapshots` and `20270102150000_backfill_item_tax_treatment_links` migrations.

### Turnover monitoring limits and legal source

- The monitor uses the general NPR 5,000,000 goods and NPR 3,000,000 services/mixed thresholds, with the prior NPR 2,000,000 services/mixed amount for as-of dates before 2024-07-16. These values are based on the IRD consolidated VAT Rules, Rule 7; the IRD currently lists a consolidated version with the 27th amendment dated 18 Poush 2082. Sources: [IRD consolidated VAT Rules listing](https://ird.gov.np/category/valueaddedtaxrules/) and [IRD consolidated rules PDF](https://ird.gov.np/public/pdf/1365577538.pdf).
- The monitor is explicitly an advisory screen over **saved sales lines only**. It splits known goods/services taxable sales, reports exempt and unclassified sales separately, and never updates registration status. It does not include the full legal turnover basis, purchases, special mandatory-registration categories, projected activity, or an item-by-item legal taxability assessment. It must not be treated as a legal registration determination. Threshold compliance acceptance remains partial until those criteria and data sources are modeled against the current Act/Rules.
- Export zero-rating remains fail-closed. No eligibility is inferred from free text.

### Verification in this continuation

- `pnpm --filter lekhaly-api exec jest src/modules/taxes/taxes.service.spec.ts src/modules/invoices/invoices.service.spec.ts --runInBand`: 7/7 passed.
- `posting.postgres.spec.ts --runInBand`: 29/29 passed against the explicitly disposable `lekhaly_tx_verify` database at `127.0.0.1:55432`. This run covered existing sales/purchase posting, VAT date boundaries, mixed treatments, supplier recovery, customs evidence, returns/reversals, reports, and export assertions. Test export date bounds were widened to include reversals created on the current date.
- Applied the migration chain, including the new item snapshot migration, only to `lekhaly_tx_verify`; applied the subsequent item-link backfill migration to that same database. No production or unknown database was accessed.
- Final checks for this continuation: API Nest build passed; Web and Desktop production builds passed; Mobile TypeScript check passed; focused invoice/tax unit tests passed 7/7; PostgreSQL posting integration suite passed 29/29 after the complete migration chain; `git diff --check` passed (Git only printed line-ending normalization notices).
- No authenticated Web/Desktop/Mobile tenant acceptance has been run. Builds and typechecks are not client acceptance.

### Remaining acceptance

- Add client-runtime checks for PAN tracking on/off and VAT registration transition, including Mobile authenticated sales/purchase flows. No authenticated tenant/runtime is available in this workspace.
- Turnover monitoring is advisory-only until the full current statutory basis and exceptions are verified and represented. The current implementation must not be called a legal threshold determination.
- Mobile can display saved classification, but has no item maintenance workflow for changing a treatment.
- Authenticated historical-review usability and high-volume unclassified-item handling (the review endpoint currently returns at most 200 items) remain unaccepted.

---

Branch recorded by earlier work: `changesbysushil` (current working tree branch was not changed during this continuation).
Acceptance: partial. The final full posting suite passed 29/29 on the authorized disposable database. Authenticated client acceptance, Tax Summary generated-file runtime checks, and export zero-rating eligibility remain blocked.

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

- PostgreSQL posting suite: the current final rerun passed 29/29 on `lekhaly_tx_verify` after the full migration chain. An earlier run had transient Prisma transaction timeouts under workstation load; those results are superseded by the green final rerun.
- PostgreSQL reporting suite: 25 passed on `lekhaly_tx_verify`, with `LEKHALY_REPORTING_TEST_DB=1` and the same disposable database (run immediately before the final wording-only log edit).
- Focused VAT/service/export unit suites: 6 passed.
- After the final documentation update, the API build, Web production build, Desktop production build, and Mobile typecheck all passed. Desktop reported its existing Vite chunk-size and Tauri dynamic-import warnings.
- After the final documentation update, `git diff --check` passed. Git emitted only CRLF normalization notices for existing working-tree line endings.

## Remaining blockers

- Authenticated Web, Desktop, and Mobile purchase/sales behavior remains unverified because no authenticated tenant/runtime was available. Mobile device runtime is unavailable because `adb` is not installed.
- Tax Summary file serialization is client generated; persisted rows and totals are checked, but browser-generated files were not exercised in an authenticated client session.
- The final PostgreSQL posting suite is green (29/29). This supersedes the earlier timeout run documented in prior progress notes.
- Export zero-rating remains fail-closed until current authoritative legal criteria and a structured evidence workflow are verified and modeled.
- Export zero-rating remains fail-closed until applicable current legal criteria and the required structured evidence workflow are verified and modeled.

The work does not declare VAT acceptance complete. No Nepal VAT rate or legal interpretation was added or changed.
