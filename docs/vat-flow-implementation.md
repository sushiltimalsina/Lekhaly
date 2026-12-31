# VAT flow implementation log

Branch: `changesbysushil`  
Acceptance: partial. Posting scenarios and core persisted report checks pass. VAT and purchase export coverage is incomplete, and authenticated client acceptance remains open.

## Changes in this continuation

- Removed the legacy supplier fallback: a supplier with status `unknown` does not qualify for recoverable input VAT even when it has a stored VAT number. Supplier VAT recovery now requires explicit `vat_registered` status and the existing invoice evidence checks.
- Added a nullable company VAT effective-date snapshot to VAT register rows. New sales and purchase postings save it, and purchase reversals copy it. Existing posted snapshots are left untouched.
- Added VAT report explanation values to distinguish PAN-only standard-rated items, transactions before the VAT effective date, exempt items, and zero-rated items. Purchase rows also explain VAT charged as nonrecoverable.
- Import VAT register snapshots now prefer the customs declaration reference and date over the foreign supplier invoice reference and date.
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
| VAT Report, VAT Reconciliation, Tax Summary | The new persisted sales scenario checks VAT report row explanations and amounts, a matching output reconciliation entry, and 13.00 in sales VAT summary. Existing report integration fixtures separately verify VAT register/GL reconciliation including a reversal. |
| Sales and purchase registers | Sales Register tax amount and Purchase Imports recoverable amount are checked against persisted scenarios. Existing report integration tests also cover broader purchase totals. |
| CSV/XLSX/PDF exports | Sales Register CSV, XLSX, and PDF are generated from the persisted mixed sales scenario; CSV includes the 13.00 value and PDF has a valid PDF signature. VAT Register and Purchase Register exports are not verified against this same scenario set. |
| Export zero-rating eligibility | Still blocked by lack of current authoritative eligibility review and structured evidence workflow. The API and UI continue to fail closed. |
| Web/Desktop/Mobile forms | Web and Desktop production builds pass; Mobile typecheck passes. Authenticated client behavior is not accepted. No Android `adb` runtime is installed and no authenticated Mobile tenant/runtime is available. |

## Compatibility and client status

- Explicit supplier registration is now required for new recoverable VAT claims. Historical posted snapshots are preserved; this change does not backfill or recalculate old register lines.
- Web and Desktop purchase forms expose VAT shown by supplier/customs evidence and submit zero recovery when company registration/date makes recovery unavailable. Mobile purchase entry sends zero recovery when unavailable and requires a registered supplier invoice for supplier VAT charged.
- Web sales keeps item-assigned treatment choices for PAN-only companies and presents zero VAT before registration/effective date. Mobile sales choices remain constrained to item-assigned codes. Desktop has no corresponding sales tax-code selector in the inspected source.
- No authenticated Web, Desktop, or Mobile session was available to verify API/client interactions. Mobile runtime is blocked because `adb` is unavailable.

## Checks run

- API VAT and invoice-schema unit tests: 14 passed.
- API PostgreSQL posting suite: 29 passed.
- Focused persisted VAT posting scenarios: 2 passed after adding report/register checks.
- API PostgreSQL reporting suite: 25 passed, with `LEKHALY_REPORTING_TEST_DB=1` and the same disposable database.
- API build: passed.
- Web production build: passed.
- Desktop production build: passed; Vite reports existing chunk-size and Tauri dynamic-import warnings.
- Mobile typecheck: passed.
- `git diff --check`: passed before final documentation update; rerun before commit.

## Remaining blockers

- VAT Register and Purchase Register CSV/XLSX/PDF values have not been checked against the same posted scenario set. Existing report tests cover other persisted fixtures but do not close that acceptance.
- Tax Summary and VAT Reconciliation exports have not been verified against the same posted scenario set and underlying exported values.
- Authenticated Web, Desktop, and Mobile runtime behavior remains unverified. Mobile runtime is unavailable in this environment (`adb` is not installed).
- Export zero-rating remains fail-closed until applicable current legal criteria and the required structured evidence workflow are verified and modeled.

The work does not declare VAT acceptance complete. No Nepal VAT rate or legal interpretation was added or changed.
