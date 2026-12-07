# Lekhaly Phase 3 implementation report

**Branch:** `codex/transaction-standardization`  
**Implementation state:** This continuation adds mobile return workflows on top of the Phase 1 and Phase 2 working tree. The full Phase 2 and Phase 3 acceptance criteria are not complete. This report identifies the verified slice and keeps the outstanding work explicit.

## Completed in this continuation

### Mobile sales returns

- Kept the existing source-linked sales return form and online-only behavior.
- When the user has `voucher.post`, the app now posts the newly saved return draft through the existing `/invoices/:id/post` endpoint and reports the server-assigned credit note number.
- When the user may create drafts but cannot post, the app retains draft-only behavior. If posting fails after saving, it reports that the draft exists and can be retried.

### Mobile purchase returns

- Added a purchase return entry to the mobile transaction action sheet.
- Added a source selector that loads posted purchase vouchers and fetches the chosen original purchase with its remaining returnable quantities.
- The form requires an original posted purchase, return date, a meaningful reason, and at least one valid return quantity. The API remains authoritative for quantity/value limits and tenant ownership.
- The first mobile mode is explicitly financial-only. This avoids claiming physical stock was returned when the mobile form does not capture warehouse, batch, expiry, condition, or serial disposition.
- When selected return lines reverse VAT, the form collects supplier credit note number and date, as required by the existing backend VAT reversal validation.
- Drafts use the existing `/vouchers/draft` endpoint and an idempotency key. Users with posting permission also post using `/vouchers/:id/post`; users without it keep a reviewable draft.
- Updated mobile document detail labels to distinguish purchase and sales returns.

### Verification

- `apps/mobile`: `pnpm run typecheck` passed after these changes.
- No mobile end-to-end environment was run. API/database workflow and actual accounting/inventory outcomes were not integration-tested in this continuation.
- No API/backend files or database migrations were needed for this vertical slice; it reuses the existing source-linked return services and endpoints.

## Carried-forward Phase 2 requirements

The prior Phase 2 implementation record is [PHASE2_IMPLEMENTATION.md](./PHASE2_IMPLEMENTATION.md). The existing work adds registration classification, imported item origin and HS checks, VAT recovery evidence checks, and invoice credit-term due dates in backend and web/desktop flows. The latest recorded broad check had 95 API tests pass and four tests skipped, and API/web/desktop/mobile type checks pass. Those checks do not verify all acceptance criteria below.

| Requirement | Status | Exact remaining work |
|---|---|---|
| Full six-document field matrix | Partially implemented | Audit required/conditional/optional visibility, persistence, retrieval, printing, and backend enforcement across sales invoice, purchase invoice, both orders, and both returns; add tests for each condition. |
| PAN/VAT and address conditions | Partially implemented | Complete document-specific buyer/seller identification rules and historical return snapshots; verify statutory exceptions and print layouts. Current VAT evidence checks cover recoverable purchase VAT and VAT invoice issuance conditions, not the entire matrix. |
| HS code and item descriptors | Partially implemented | Imported goods require the first four numeric HS digits at posting; product type, size, model and brand persist and print from snapshots. Remaining work: declaration-number/source capture and final mobile/all-six-page audit. |
| Payment/settlement | Incomplete | Invoice payment metadata is not actual cash/bank settlement. Add invoice allocations linked to receipt/payment vouchers, partial and mixed tenders, outstanding balance calculation, duplicate/concurrent allocation constraints, and reconciled ledgers. |
| Due-date enforcement | Partially implemented | Credit terms and due-date derivation exist for invoices; verify draft/fully settled exceptions and enforce outstanding-balance policy consistently on purchases, orders, edits, and reporting. |
| Sales/purchase refund settlement | Incomplete | Returns create credit/adjustment accounting, but cash/bank refunds and customer/supplier credit balances are not an integrated settlement allocation workflow. Add transactional allocation and duplicate/excess prevention. |
| Currency and FX | Incomplete | Add base-currency conversion, exchange-rate validation, foreign-currency settlement, realized/unrealized FX, returns, ledger balancing, and NPR print presentation. |
| Customer/supplier advances | Incomplete | Add advance receipt/payment balances and controlled, traceable full/partial allocation, refunds, currency and tenant checks, and frontend integration. |
| Landed cost/import accounting | Existing subsystem, not fully verified | Reconcile recoverable VAT treatment, freight/customs allocation, late costs, already-sold inventory adjustments, import declaration capture, print visibility, and inventory/GL reconciliation. |
| Return condition/disposition | Partially implemented | Existing physical, financial-only, batch, serial, and stock flows remain. Add damaged/expired/quarantine disposition, return valuation and concurrency verification. The new mobile flow supports financial-only mode only. |
| Web/desktop six-form parity | Partially implemented | Phase 2 added party identity/origin/terms in common workflows; audit and complete all six forms, conditional sections, error presentation, retrieval/edit, and print output. |
| Mobile six-form parity | Partially implemented | Sales returns now support draft and authorized posting; purchase returns support financial-only draft/post. Mobile still lacks full invoice/order workflows, physical return handling, FX, advances, and settlement UI. |
| NFRS 15 | Not implemented | Define supported performance-obligation and recognition policy, contracts/performance schedules, posting/reversal rules, permissions, reports, tests, and frontend before adding recognition behavior. |
| IRD electronic billing / CBMS | Not implemented | Review official specifications and authorized access prerequisites; implement only supported local configuration, submission state, idempotency, retry, audit, and safe credential infrastructure. No live submission was attempted. |
| Production readiness | Incomplete | Run PostgreSQL feature integration tests, production builds, lint, end-to-end flows, existing-data migration preflight and migration deployment verification. Investigate the four previously skipped PostgreSQL tests. |

## Field matrix and platform status

The matrix uses **A** automatic, **R** required, **C** conditional, **O** optional, **N/A** not applicable, and **Partial** where only some required layers or conditions are implemented. It describes actual coverage, not a legal conclusion.

| Field | Sales invoice | Purchase invoice | Sales order | Purchase order | Purchase return | Sales return |
|---|---|---|---|---|---|---|
| Number/date/party | Number A; date and customer R, existing backend | Number A; date and supplier R, existing backend | Number A; date and customer R, existing backend | Number A; date and supplier R, existing backend | Number A; date, supplier, source purchase and reason R; existing backend and mobile source-linked workflow | Number A; date, customer, source invoice and reason R; existing backend and mobile source-linked workflow |
| Party address/tax identity | Partial; master/status surfaced, complete document rules/print audit pending | Partial; supplier VAT evidence checked for recoverable input VAT | Conditional policy/field audit pending | Conditional policy/field audit pending | Inherited source data; full statutory snapshot/print audit pending | Inherited source data; full statutory snapshot/print audit pending |
| Lines, units, descriptions, prices, discounts | Existing form/posting; full field-by-field condition audit pending | Existing form/posting; full field-by-field condition audit pending | Existing order form; fulfillment/field audit pending | Existing order form; receipt/field audit pending | Inherited source prices and tax; partial physical disposition | Inherited source prices and tax; partial physical disposition |
| Tax/VAT/totals | VAT registration checks and existing posting; full tax-point scenarios pending | Recoverable VAT evidence checks and existing posting; full freight/customs scenarios pending | Estimates only; ensure no ordinary posting | Estimates only; ensure no ordinary posting | Source-linked reversal and VAT credit note requirement exist | Source-linked reversal exists; complete refunds and reversal limits verification pending |
| Currency/exchange rate | Conditional in standard workflow; FX conversion/accounting not complete | Conditional in standard workflow; FX conversion/accounting not complete | Optional/conditional fields audit pending; no FX accounting | Optional/conditional fields audit pending; no FX accounting | Inherit source currency; FX return accounting incomplete | Inherit source currency; FX return accounting incomplete |
| Settlement/due date | Metadata and due date exist; actual settlements incomplete | Metadata and due date exist; actual settlements incomplete | Optional terms; full UI/backend audit pending | Optional terms; full UI/backend audit pending | Refund/credit allocation incomplete; mobile financial-only draft/post | Refund/credit allocation incomplete; mobile draft/post with permission |
| Warehouse/tracking/HS | Imported HS validation at posting; complete conditional UI/print audit pending | Imported HS validation at posting; complete conditional UI/import audit pending | Warehouse/reservation and HS audit pending | Receiving/fulfillment and HS audit pending | Web/desktop physical mode exists; new mobile mode is financial-only; damage/quarantine handling incomplete | Web/desktop physical mode exists; new mobile mode is financial-only; damage/quarantine handling incomplete |
| Printing | Existing invoice print; currency/statutory/HS field audit pending | Existing purchase print; statutory/import/currency audit pending | Existing order print; completeness audit pending | Existing order print; completeness audit pending | Existing adjustment output; credit note and disposition audit pending | Existing credit note output; tax/currency/HS audit pending |

| Platform | Sales invoice | Purchase invoice | Sales order | Purchase order | Purchase return | Sales return |
|---|---|---|---|---|---|---|
| Web | Existing | Existing | Existing | Existing | Existing | Existing |
| Desktop | Existing | Existing | Existing | Existing | Existing | Existing |
| Mobile | Existing sales draft/post path | Existing purchase bill flow, simplified | Existing order flow | Existing order flow | Added financial-only source-linked draft/post path | Source-linked draft; posts immediately when posting permission is held |
| API | Existing | Existing | Existing | Existing | Existing source-linked draft/post service | Existing source-linked draft/post service |

“Existing” means a workflow is present in the repository; it does not certify that every requested field, accounting scenario, print format, and test gate is complete.

## Financial functionality status

| Capability | Status |
|---|---|
| Cash/bank/credit settlement, partial and mixed payment | Incomplete as invoice-linked settlement allocation. Existing receipt/payment vouchers and payment method metadata remain. |
| Sales/purchase refunds and customer/supplier credits | Return adjustments exist; refund settlement and reusable credit allocation are incomplete. |
| Customer/supplier advances | Not implemented as a controlled allocation subsystem. |
| Foreign currency, realized and unrealized FX | Not implemented to the required accounting depth. |
| Landed costs | Existing allocation subsystem; Phase 3 accounting/import scenarios not fully verified. |
| Inventory return valuation | Existing original-cost and tracked movement behavior; disposition states and full concurrency tests remain. |
| NFRS 15 | Not implemented. |
| CBMS | Not implemented; official integration requirements and credentials are external prerequisites. |

## Technical changes in this continuation

- Modified `apps/mobile/src/App.tsx` to add purchase return lookup/form, online draft/post flow, permission-aware posting, VAT credit note input, and sales-return posting behavior.
- Reused `GET /vouchers`, `GET /vouchers/:id`, `POST /vouchers/draft`, `POST /vouchers/:id/post`, `POST /invoices/draft`, and `POST /invoices/:id/post`.
- No schema or migration change was required for this mobile integration.
- No separate automated feature test was added in this continuation; mobile typecheck is not a substitute for API/database integration testing.

## Git and delivery

- Branch: `codex/transaction-standardization`.
- No commit or pull request was created in this continuation.
- Existing generated files under `apps/api/dist` and `apps/web/tsconfig.tsbuildinfo` remain in the working tree from the previous implementation/build checks; do not include them in a feature commit without reviewing repository policy.
- Phase 2 migration names and `SHADOW_DATABASE_URL` guidance are recorded in [PHASE2_IMPLEMENTATION.md](./PHASE2_IMPLEMENTATION.md). Before deployment, preflight duplicate `(companyId, sku)` values before the unique index migration.

## Next implementation steps

1. Complete P0 invoice settlement and balance allocation using existing receipt/payment vouchers, with atomic allocations, duplicate/concurrency protection, and partial/mixed tender support.
2. Complete refund settlement and customer/supplier credit allocation against return credit notes.
3. Add integration tests against isolated PostgreSQL for those workflows and execute the previously skipped integration suite.
4. Finish all six web/desktop field and print audits, then complete mobile invoices/orders and tracked return fields.
5. Implement and test FX accounting, advances, landed-cost reconciliation, and return dispositions.
6. Define supported NFRS 15 policy and verify official IRD/CBMS specifications before implementing those integrations.
