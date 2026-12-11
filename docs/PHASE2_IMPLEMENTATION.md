# Phase 2 implementation record

**Branch:** `codex/transaction-standardization`  
**Scope:** Phase 2 brief supplied in the Codex attachment  
**Status:** Critical registration, import-classification, credit-term, and schema-drift work is implemented. The full Phase 2 acceptance criteria are **not complete**; remaining high-priority accounting and mobile work is listed below.

This report is the `.md` deliverable requested alongside the code. It records the implementation performed in the current working tree and avoids treating planned or partially supported behavior as complete.

## Implemented

### P0 registration, tax, HS code, and credit terms

- Added explicit company and party registration states: unknown, VAT registered, PAN registered, unregistered business, unregistered individual, and foreign. PAN is not treated as proof of VAT registration.
- Added item origin classification (unknown, domestic, imported) and persisted it with item snapshots.
- Added centralized validation helpers for registration identifiers, recoverable purchase VAT evidence, imported-goods HS codes, and credit-term due-date derivation.
- Purchase posting now requires a VAT-registered company and supplier plus supplier invoice evidence when recovering input VAT. Imported goods require an HS code containing at least the first four numeric digits before posting, matching VAT Rules Rule 17; services and domestic goods do not trigger that rule.
- Sales posting uses explicit VAT registration state for output VAT behavior and validates imported-goods HS classification.
- Added optional product type, size, model and brand fields to item records and transaction snapshots; invoice/return print output and order detail print views include these values where recorded.
- Added party credit days and due-date persistence for invoices/vouchers. Invoice posting derives a due date from party terms when configured and validates dates. Sales and purchase editors display party identity/status/terms and set due dates from terms.
- Party and item create dialogs and full create pages now expose registration status/identifiers, credit terms, and item origin. The company configuration page supports separate PAN, VAT, and registration status.
- Fixed party forms to submit the PAN field using the API's `panNumber` name.

### Schema/migrations

- Added migration `20261206160000_phase2_registration_origin_due_dates` for registration state, item origin, party terms, due dates, and indexes.
- Added migration `20261206170000_reconcile_existing_schema` to reconcile pre-existing Prisma schema drift additively, including existing inventory/order models and indexes missing from migration history.
- Migration history was applied successfully to a fresh isolated PostgreSQL database. A schema-vs-migration-history diff was reported clean before final frontend/API-only refinements; it should be rerun as part of release verification.
- Added optional `SHADOW_DATABASE_URL` configuration for Prisma migration diff workflows.

## Field matrix status

Legend: **A** automatic; **R** required; **C** conditional; **O** optional; **Partial** means an implementation exists but does not satisfy every condition in the brief. This is a status matrix, not a claim that every row is fully implemented.

| Field | Sales invoice | Purchase invoice | Sales order | Purchase order | Purchase return | Sales return |
|---|---|---|---|---|---|---|
| Document number | A existing | A existing | A existing | A existing | A existing | A existing |
| Transaction date | R existing | R existing | R existing | R existing | R existing | R existing |
| Customer / supplier | R existing | R existing | R existing | R existing | R existing | R existing |
| Party address and tax identity | Partial; party identity/status surfaced, statutory per-document requirement not exhaustively enforced | Partial; VAT recovery evidence validated | Party master available; order-specific tax policy not enforced | Party master available; order-specific tax policy not enforced | Original party data available; statutory return snapshot conditions need final audit | Original party data available; statutory return snapshot conditions need final audit |
| Item/service, description, quantity, unit, price | Existing; all six forms not exhaustively field-audited in this pass | Existing; all six forms not exhaustively field-audited in this pass | Existing | Existing | Inherited/calculated from source lines | Inherited/calculated from source lines |
| Discount, tax, VAT, subtotal, total | Existing tax/posting architecture; new registration checks cover VAT eligibility; full matrix audit pending | Existing tax/posting architecture; recoverable VAT evidence now enforced | Existing estimates; order is not posted accounting | Existing estimates; order is not posted accounting | Existing source-line reversal logic; full scenario verification pending | Existing source-line reversal logic; full scenario verification pending |
| Currency / exchange rate | Partial; no Phase 2 foreign-currency accounting completion | Partial; no Phase 2 foreign-currency accounting completion | Existing fields may be present; no FX settlement accounting completion | Existing fields may be present; no FX settlement accounting completion | Inherits source treatment; FX return accounting incomplete | Inherits source treatment; FX return accounting incomplete |
| Payment method / settlement | Payment-method metadata exists; amount settlement integration incomplete | UI metadata exists; backend settlement integration incomplete | Optional metadata exists | Optional metadata exists | Return metadata exists; refund settlement incomplete | Return metadata exists; refund settlement incomplete |
| Warehouse / HS code | Imported-goods HS validation implemented at posting; full warehouse conditional matrix pending | Imported-goods HS validation implemented at posting; full warehouse conditional matrix pending | HS remains optional; no order-level imported HS enforcement | HS remains optional; no order-level imported HS enforcement | HS inherited from original line/snapshot; print validation pending | HS inherited from original line/snapshot; print validation pending |
| Original document / return reason | N/A | N/A | N/A | N/A | Existing backend requires original purchase and reason; advanced disposition incomplete | Existing backend requires original invoice and reason; advanced disposition incomplete |
| Due date | Credit-term derivation and persistence implemented | Credit-term derivation and persistence implemented | No new due-date behavior | No new due-date behavior | N/A | N/A |
| Delivery date / remarks | Existing fields vary by workflow; no complete six-page persistence/print audit | Existing fields vary by workflow; no complete six-page persistence/print audit | Existing order workflow; final matrix audit pending | Existing order workflow; final matrix audit pending | Remarks supported by existing return workflow | Remarks supported by existing return workflow |

## Reused functionality and remaining work

The repository already has linked sales and purchase returns, source-line quantities/value limits, physical and financial-only return modes, stock movement integration, serial tracking, landed-cost allocation, payment/receipt voucher systems, and customer/supplier ledgers. These systems were preserved. Their existence does not mean all requested Phase 2 scenarios are complete.

| Priority area | Current result |
|---|---|
| P0 mandatory/conditional fields | Partially implemented. Registration, VAT evidence, imported HS, and invoice credit terms were addressed; a full six-form field-by-field enforcement audit remains. |
| P0 payment and refunds | Partially implemented/existing metadata. Refund settlement, mixed/partial settlement, duplicate-refund guarantees, and payment-to-invoice integration remain. |
| P0 migration consistency | Additive reconciliation migration implemented and applied to fresh isolated PostgreSQL. Existing production data still needs preflight checks (especially duplicate company/SKU values before the new unique index). |
| P0 tax/posting integrity | VAT recovery evidence checks added; full statutory exception matrix and all tax posting scenarios remain to be verified. |
| P1 foreign currency | Not completed. Existing currency fields do not constitute conversion, realized FX gains/losses, settlement, or remeasurement accounting. |
| P1 advances | Not completed. No complete traceable advance allocation workflow was added. |
| P1 landed costs | Existing allocation subsystem reused; complete customs/freight/VAT treatment and late-cost scenarios were not revalidated in this pass. |
| P1 tracked returns | Existing physical returns and serial/batch tracking reused; damaged/expired/quarantine disposition and concurrent return verification remain. |
| P1 web/desktop consistency | Registration, origin, party context, and credit-term behaviors updated. Complete six-form parity and print-output audit remains. |
| P2 mobile parity | Not completed. Mobile currently has a sales return path defaulting to financial-only and lacks purchase return workflow; broad parity was not delivered. |
| P2 NFRS 15 | Not implemented. |
| P3 CBMS | Not implemented. No undocumented government endpoint or credential assumptions were introduced. |

## API and frontend files changed

- API schema/services: Prisma schema and migration history; auth/company settings; party and item DTOs/services; invoice and voucher DTOs/services; transaction snapshot and validation helpers; OpenAPI contract.
- Web and desktop: company configuration; customer/vendor/item creation pages and dialogs; shared sales and purchase document editors; API types and transaction date/tax helpers.
- Mobile: no Phase 2 implementation changes.

## Verification record

Final verification performed during this implementation session:

- API TypeScript check: passed.
- Web TypeScript check: passed.
- Mobile TypeScript check: passed; this only verifies the existing mobile code, since mobile received no Phase 2 feature changes.
- Desktop TypeScript check: passed after correcting a label-rendering compatibility issue found on the first run.
- API Jest suite: 22 suites passed, 1 suite skipped; 95 tests passed and 4 skipped (99 total).
- Isolated PostgreSQL migration chain: deployed successfully to a fresh database.
- `git diff --check`: passed (line-ending normalization warnings only).
- API/web/desktop production builds, lint, PostgreSQL feature integration tests, and full frontend end-to-end tests: not run.

These results do not cover all six workflows or the full Phase 2 test matrix. Refund settlement, FX accounting, advances, mobile purchase returns, NFRS 15, and CBMS are unverified or unimplemented.

## Deployment notes

- Apply migrations through the repository's normal Prisma migration deployment process after checking existing data for duplicate `(companyId, sku)` pairs; the new unique index will correctly fail rather than silently discard or merge duplicates.
- Configure `SHADOW_DATABASE_URL` only for workflows that need Prisma's migration shadow database. Runtime behavior does not require it.
- No commit or pull request is recorded in this report; these changes are in the working tree on `codex/transaction-standardization`.
