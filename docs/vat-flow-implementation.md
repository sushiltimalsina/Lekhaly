# VAT flow implementation log

Branch: `changesbysushil`  
Status: in progress; the API changes below are implemented, while several end-to-end checks remain open.

## Implemented in this work

- API output VAT now calculates only for a company explicitly marked `vat_registered`, on or after its configured VAT effective date, and only for `standard` treatment. Exempt and zero-rated treatments remain distinct and produce zero output VAT.
- PAN-only sales retain the item's assigned tax code and treatment snapshot while the API sets the VAT amount to zero and leaves the line total unchanged.
- New sales invoice line tax choices are checked against the item's assigned tax codes. There is no permission-controlled, reason-recorded override workflow in the current API, so unassigned line treatments are rejected.
- An `unknown` supplier classification plus a stored VAT number no longer counts as verified VAT registration for input VAT recovery. Supplier status and the required invoice evidence must pass the API checks.
- Added focused API unit coverage for company output VAT status, standard/zero-rated/exempt outcomes, supplier registration evidence, missing supplier VAT, and non-recoverable VAT for PAN-only buyers.

## Existing behavior confirmed during inspection

- Company tax status and VAT effective date fields already exist in company configuration. Output VAT and purchase recovery now check the company's status against the transaction date; missing dates on legacy VAT-registered companies retain status-based behavior for compatibility.
- Item tax codes already store `standard`, `zero_rated`, or `exempt` treatment, and posted invoice/VAT register records have fields for treatment and registration snapshots.
- Purchase posting already distinguishes VAT charged from recoverable VAT, requires vendor invoice or import customs references for VAT, and stores non-recoverable VAT separately.
- Import purchases already require customs reference/date and imported goods HS-code digits. Customs tax amount is recorded separately from any foreign supplier invoice VAT.
- Sales returns and voucher reversals already copy/negate VAT register snapshots in the API.
- VAT Report, VAT Reconciliation, and Tax Summary are separate report routes and API flows. Web, Desktop, and Mobile use the API for transaction posting.

## Scenario verification matrix

| Scenario | Result | Evidence / remaining work |
|---|---|---|
| PAN-only company, standard-rated sale | Unit logic passes: output VAT is `0.00`; invoice preview now keeps the item tax snapshot and total excludes VAT. | Not exercised against persisted invoice/register rows. |
| PAN-only company, exempt sale | Unit logic passes: output VAT is `0.00`; the exempt treatment is retained separately from standard-rated. | Persisted report row not exercised. |
| VAT-registered company, standard-rated sale | Unit logic passes for a 13% rate on 100.00 (`13.00`). | API posting and invoice display need an end-to-end database check. |
| VAT-registered company, exempt sale | Unit logic passes: output VAT is `0.00`. | Persisted report row not exercised. |
| VAT registration effective date | Unit logic passes: pre-effective-date invoice calculates zero VAT; transaction on the effective date is eligible. | Database-backed invoice and purchase cases not run. |
| VAT buyer purchasing from PAN-only supplier | Supplier without explicit VAT registration is not eligible for recovery; no VAT on a supplier document is represented as no input VAT. | Purchase-post integration case not run. |
| VAT buyer purchasing from VAT-registered supplier | Unit logic passes when a supplier invoice is evidenced; recovery eligibility is checked separately. | Purchase-post ledger entries need a database test. |
| PAN-only buyer receives a supplier invoice with VAT | Unit logic passes: the VAT amount is non-recoverable purchase cost. | Purchase-post ledger entries need a database test. |
| Mixed-treatment invoice lines | Standard and zero-output treatment calculations pass independently. | Mixed invoice total/snapshots need an API integration test. |
| Qualifying export | Not fully verified. Current API requires export evidence reference and zero-rated line treatment. | Eligibility/evidence is not validated beyond the reference; fail-closed legal and evidence criteria need a defined workflow. |
| Unsupported export | Not fully verified. | Export zero-rating currently lacks a structured qualification/evidence check. |
| Import VAT with customs evidence | Existing API requires customs reference/date, amount, and HS-code digits for imported goods. | No database scenario run; attached customs evidence and duties are not modeled as a complete evidence package. |
| Import VAT without required customs evidence | Existing API rejects import posting without customs reference/date and rejects VAT amounts without supporting evidence. | No database scenario run. |
| Returns, reversals, historical tax snapshots | Existing code copies snapshots and negates register amounts. | No database scenario run. |
| VAT register, reconciliation, Tax Summary, and exports | Separate API/report flows exist. | Database-backed totals, filters, and exports were not run in this environment. |

## Checks run

- `pnpm --filter lekhaly-api exec jest --runInBand src/common/transactions/vat-flow.spec.ts` — passed, 9 tests.
- `pnpm --filter lekhaly-api build` — completed successfully.
- No database-backed tests were run. No database connection was opened or modified.

## Remaining blockers

- Export zero-rating needs a supported evidence/qualification model and authoritative current legal criteria. The existing free-text reference alone is not proof of eligibility.
- Persisted API, report, export, and client acceptance scenarios need an explicitly authorized disposable database and Web/Desktop/Mobile runtime coverage.
- Confirm no legacy line override workflow needs a migration before enforcing item-assigned tax codes in new sales invoices.

No Nepal VAT rate or legal interpretation was added or changed in this work.
