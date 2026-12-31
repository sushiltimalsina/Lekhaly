# VAT flow implementation log

Branch: `changesbysushil`  
Acceptance: partial; required export, tax-summary, mobile, and authenticated client-runtime checks remain open.

## Implemented and verified in this continuation

- Sales output VAT is zero unless the company is explicitly VAT registered and the transaction date is on or after the configured effective date. Only `standard` treatment calculates VAT; `exempt` and `zero_rated` remain separate snapshots.
- PAN-only sales retain the assigned standard item treatment in `InvoiceItemTax` and the VAT register while posting no output VAT. A PostgreSQL test asserts invoice total, saved treatment and registration snapshots, and the report row.
- Purchase tax codes are allowed as treatment/documentation data for PAN-only companies. Supplier VAT charged is included in the purchase cost and saved as nonrecoverable when the buyer is PAN-only; a PostgreSQL test asserts saved debit, recoverable and nonrecoverable amounts, register row, and balanced voucher.
- Web and Desktop purchase forms now allow users to record VAT shown on a valid supplier invoice or import customs document for a PAN-only buyer. They send zero recovery for PAN-only companies. The API remains authoritative for date, registration, and evidence checks.
- Web and Desktop purchase forms now also compare the purchase date to the company VAT effective date before showing recovery as available. Mobile purchase entry passes company status/effective date, sends zero recovery when ineligible, and requires a VAT-registered supplier invoice before marking supplier VAT charged.
- Web sales entry preserves item-assigned tax classifications for PAN-only companies, keeps unassigned codes out of line choices, and shows zero VAT before registration or before the effective date.
- Mobile sales entry now limits treatment choices to codes assigned to the selected item. Mobile source typecheck is part of the checks below; mobile authenticated runtime behavior remains open.
- New sales invoice tax choices remain constrained to tax codes assigned to the item. Legacy supplier records with status `unknown` and a stored VAT number retain the prior compatibility behavior; explicit statuses are used for new and updated records. This fallback is covered by the existing validation helper.
- Export sales are blocked in the sales DTO and posting preview. Web disables creating a new export supply and explains that saved export drafts cannot be edited or posted yet. A free-text reference does not establish eligibility.
- The VAT report response and UI now carry the saved company registration status. A standard-rated row with zero VAT and a saved `pan_registered` status is labeled “No VAT charged · PAN-only company,” distinct from exempt and zero-rated treatments.

## Database and report checks

Only the explicitly disposable container from `infra/docker/docker-compose.tx-test.yml` was used: local PostgreSQL at `127.0.0.1:55432`, database `lekhaly_tx_verify`, test-only credentials, tmpfs storage. No other database was used. The container was initialized using repository migrations.

| Acceptance | Result and evidence |
|---|---|
| Sales and purchase posting persistence | `posting.postgres.spec.ts`: 27/27 passed. Includes a PAN-only standard sale, saved zero VAT and treatment/status snapshots, a PAN-only purchase with 13.00 supplier VAT saved as nonrecoverable cost, and existing recoverable purchase/return and sales return paths. |
| VAT report rows | The posting suite calls `TaxesService.vatReport` against the posted PAN-only sale and purchase, and checks standard treatment, `pan_registered`, and zero register VAT. |
| VAT reconciliation | `operations-reports.postgres.spec.ts`: 25/25 passed. Existing saved fixtures reconcile VAT register amounts to GL, including a subsequent reversal. |
| Sales and purchase registers | Existing PostgreSQL report tests passed for sales reversal register/export (CSV) and purchase import/recoverable/nonrecoverable report totals. These fixtures are independent persisted report fixtures, not the newly posted PAN-only scenarios. |
| CSV/XLSX/PDF | Existing reporting suite verified all three formats for the Cash Flow export. It did not verify the VAT reconciliation exports or all VAT-related report exports against the new posting fixtures. |
| Tax Summary | Not verified against the posting scenarios in this continuation. |
| Imports and HS evidence | Existing posting tests cover required imported-goods HS codes; reporting tests cover stored customs evidence and split VAT. No new end-to-end import VAT scenario was added here. |
| Historical snapshots and reversals | Existing posting and reporting tests exercise returns/reversals and historical sales values. The new PAN-only scenario verifies its own saved treatment/status row; a full mixed-treatment historical scenario remains open. |

## Compatibility and client review

- Sales invoice API validation rejects unassigned line tax choices because no permission-controlled, reason-recorded override flow exists. Web and Mobile source choices now follow item assignments. Desktop sales entry has no corresponding tax-code selector in the inspected source. Existing posted snapshots are not rewritten.
- Web, Desktop, and Mobile source flows were updated or inspected, but authenticated runtime and API contract acceptance were not run in any client.
- PAN-only, pre-effective-date, mixed-item, and zero-rated/exempt presentation across all three clients remains unaccepted. API unit coverage covers the core treatment/date calculations, but that is not a substitute for persisted client scenarios.

## Checks run

- `pnpm --filter lekhaly-api exec jest --runInBand src/common/transactions/vat-flow.spec.ts src/modules/invoices/dto/invoice.schemas.spec.ts` — 14 tests passed.
- `pnpm --filter lekhaly-api exec jest --runInBand src/common/transactions/posting.postgres.spec.ts` with the explicit disposable DB variables — 27 tests passed.
- `pnpm --filter lekhaly-api exec jest --runInBand src/modules/reports/operations-reports.postgres.spec.ts` with the same disposable DB and reporting flag — 25 tests passed.
- `pnpm --filter lekhaly-api build` — passed.
- `pnpm --filter lekhaly-desktop build` — passed (Vite reports existing chunk-size and Tauri dynamic-import warnings).
- `pnpm --filter lekhaly-web build` — passed.
- `pnpm --filter lekhaly-mobile typecheck` — passed. No mobile runtime session was available.

## Remaining blockers

- VAT Report, VAT Reconciliation, Tax Summary, sales/purchase registers, and CSV/XLSX/PDF exports still need a single persisted scenario acceptance set covering standard-rated PAN-only, exempt, zero-rated, recoverable and nonrecoverable purchase VAT, imports, returns, and reversals.
- Mobile authenticated client/runtime behavior is not verified, particularly purchase VAT evidence and company registration effective-date handling.
- No authoritative current export-eligibility criteria or structured evidence workflow exists. Export zero-rating stays fail-closed until both are supported and reviewed.
- Database tests do not yet cover every requested combination (effective-date boundary at posting, mixed standard/exempt/zero-rated lines, import VAT, and all historical/reversal snapshot assertions).

No Nepal VAT rate or legal interpretation was added or changed.
