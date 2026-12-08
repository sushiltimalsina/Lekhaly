# Codex backend implementation log

## 2026-12-08 — F01 read-only migration source audit

Reviewed the current 64-migration chain with a source scan for destructive DDL/DML. It found no `DROP TABLE`, `DROP COLUMN`, `TRUNCATE`, `DELETE FROM`, or column rename. The existing schema-reconciliation migration contains six `updatedAt DROP DEFAULT` clauses, which remove defaults without deleting stored data. The advance-application migration is additive: it creates its table, indexes, and restrictive foreign keys. This is a source review only; no migration was applied and no database was accessed. F01/F15 runtime preflight and migration verification remain pending an isolated PostgreSQL database.

## 2026-12-08 — F16 voucher currency rate validation

Latest implementation commit: `b0b735c5`.

F16 source audit found that a foreign-currency voucher could be drafted without an exchange rate and silently default to 1, or a company-base-currency voucher could use a non-1 rate. Draft creation now requires an explicit rate for foreign currency and rejects non-1 base-currency rates. Changing an existing draft to a foreign currency requires a rate; changing it back to the company base currency resets the rate to 1. This keeps journal and tax line conversion to base currency consistent at posting.

Verification: latest voucher service suite passed 23/23; the advance schema suite passed in the combined 26-test run. The broader backend run before the final currency-change regression passed 60 unit tests, with 21 guarded PostgreSQL cases skipped and not counted as passed. API TypeScript verification passed after the added regression, and production build passed after the F16 source change. Foreign-currency posting reconciliation remains pending PostgreSQL execution. F17 realized/unrealized gain-loss postings remain blocked pending an approved rate source/date, settlement treatment, revaluation timing, and gain/loss account mapping; none is inferred here.

## 2026-12-08 — Advance application subledger reconciliation

Latest implementation commit: `58459700`.

Closed PM10/API-handoff gaps: applied advances now reduce eligible invoice balances in `GET /vouchers/open-balances`, party profiles, invoice aging, opening-balance summaries, and opening-detail candidate amounts. Historical aging and summaries include only applications active on the requested company accounting date. Party statement date ranges now use company-local accounting day boundaries. Advance application remains an explicit allocation operation; this does not change receipt/payment FIFO behavior or create cash, bank, revenue, expense, purchase, or VAT postings.

Verification: focused party/voucher/date suites passed 40/40 before the opening-detail candidate correction. The latest broader run `pnpm --filter lekhaly-api exec jest --runInBand src/modules/parties/parties.service.spec.ts src/modules/parties/dto/party.schemas.spec.ts src/modules/accounts/accounts.service.spec.ts src/modules/vouchers/vouchers.service.spec.ts src/modules/vouchers/dto/advance-application.schemas.spec.ts src/modules/inventory/inventory.service.spec.ts src/common/date/company-date-boundary.spec.ts src/common/transactions/posting.postgres.spec.ts` passed 59 unit tests; the guarded PostgreSQL suite skipped 21 cases and is not counted as passed. `pnpm --filter lekhaly-api exec tsc -p tsconfig.json --noEmit --incremental false` and `pnpm --filter lekhaly-api build` passed after the correction. The company-local Los Angeles statement-boundary regression test passed. Docker and a local PostgreSQL service remain unavailable. No database was accessed.

The existing apply/list/reverse and balance-retrieval contracts below remain current. Integration readiness is code/unit verified and remains pending guarded PostgreSQL runtime evidence.

## 2026-12-08 — locked dependency restore and advance handoff check

Latest Codex implementation commit: `acb8d36f`.

The date-only accounting cutoff correction is committed as `e6537fcd`.

PM18 audit: account-purpose changes are blocked once a ledger has references. Added a regression test proving an existing receivable mapping cannot be changed to inventory after voucher posting; `pnpm --filter lekhaly-api exec jest --runInBand src/modules/accounts/accounts.service.spec.ts` passes 8/8. Full historical-mapping and permission reconciliation still requires isolated PostgreSQL evidence.

Verification of the final cutoff correction: `pnpm --filter lekhaly-api exec jest --runInBand src/common/date/company-date-boundary.spec.ts src/modules/vouchers/vouchers.service.spec.ts src/modules/parties/parties.service.spec.ts` — 39 passed; API TypeScript check and production build both passed after the correction.

Date-semantics correction from the PM18 audit: the `asOf` query value is date-only. The helper now preserves that requested accounting date and computes its next midnight in the company timezone; it does not reinterpret UTC midnight as the previous date in western timezones. Verification after this correction: date, voucher-service, and party-service suites pass 39/39; API TypeScript and production build pass.

Restored dependencies with `pnpm install --offline --frozen-lockfile`; the lockfile remained unchanged. Generated Prisma Client 7.2.0 and verified the current API schema. The Docker Desktop engine is unavailable, and this machine has no PostgreSQL service, listener on 5432/5433, or `psql` executable. No isolated database was provisioned and no guarded PostgreSQL scenario was run.

Added an additive `advanceAccountBalances` array to `GET /parties/:id` (`masters.read`) so clients can select among multiple eligible advance accounts. Rows contain `{ accountId, accountCode, accountName, partyRole, controlPurpose, ledgerBalance, availableBalance }`; `availableBalance` is the positive normal-side posted balance for that party/account, floored at zero. The existing aggregate customer/supplier advance fields remain unchanged. `POST /vouchers/advance-applications` accepts `advanceAccountId`; if more than one account has a positive available balance, the client must specify one. The response's `availableAdvanceAfter` is for the selected account.

Advance application allocations are explicit target/amount instructions and do not auto-select invoices or FIFO targets. An `openingDetailId` explicitly targets a dated opening invoice; omitting it targets only the unaged remainder. The separate receipt/payment settlement endpoint `POST /vouchers/:id/allocations` implements automatic due-date FIFO over dated opening details and sends the residual to unaged; its explicit mode applies caller-selected detail amounts and sends any request remainder to unaged, while `unaged` directly targets that portion. The account-specific availability behavior is unit-tested; the guarded concurrent/tenant/permission and accounting cases remain pending PostgreSQL.

Verification after the account-specific balance change:

- `pnpm --filter lekhaly-api exec prisma validate` — passed.
- `pnpm --filter lekhaly-api exec prisma generate` — passed; generated Prisma Client 7.2.0 without connecting to a database.
- `pnpm --filter lekhaly-api exec tsc -p tsconfig.json --noEmit --incremental false` — passed.
- `pnpm --filter lekhaly-api build` — passed.
- Focused Jest across advance/date, party, and inventory unit suites plus `posting.postgres.spec.ts` — 49 passed; 21 guarded PostgreSQL tests skipped (1 suite skipped). The skip count is not reported as a pass.
- Existing base F18/F19 request/response, permissions, idempotency, base-currency restrictions, validation/error behavior, reversal, migration, eligible document retrieval, and PM12 duplicateWarnings contracts remain documented below.

## 2026-12-08 — F18/F19/PM10 verification continuation

Latest Codex implementation commit for this continuation: `8aaf5033`.

Corrected the advance-history cutoff to use the company's accounting timezone: `asOf` selects the company-local calendar date and the query uses the exclusive UTC instant at the next local midnight. Added tests for Kathmandu, UTC, and a Los Angeles date crossing UTC midnight. The API contract below now describes the company-local cutoff, and the next-task section reflects that opening invoice details and unaged opening balances are already implemented; guarded PostgreSQL execution remains pending.

Added a guarded PostgreSQL scenario for two concurrent 70 applications against a 100 advance/100 invoice, cross-tenant service/API access, and missing `voucher.post` permission. It is authored but did not execute because the PostgreSQL guard was not enabled. Existing guarded scenarios cover customer/supplier applications, partial and multi-invoice applications, opening detail and unaged balances, over-allocation, idempotent duplicate requests, reversal, historical application listing, and GL balances. These remain unverified against PostgreSQL.

Frontend handoff details:

- `GET /parties/:id` (`masters.read`) includes aggregate `customerAdvanceBalance` and `supplierAdvanceBalance`, plus `advanceAccountBalances: [{ accountId, accountCode, accountName, partyRole, controlPurpose, ledgerBalance, availableBalance }]`. Each row is a same-party posted-ledger balance for an active, postable, correctly typed advance control account. `availableBalance` is the positive normal-side balance for that one account, floored at zero; use its `accountId` in the apply request. This is the account-specific available balance needed when multiple advance accounts exist.
- `GET /vouchers/open-balances?partyId=<uuid>` (`voucher.preview`) returns `{ "data": [{ "id", "voucherNumber", "voucherType", "voucherDate", "partyId", "accountId", "documentCurrency", "balanceSide", "balanceAmount", "allocatedAmount", "remainingAmount" }] }` for eligible posted open documents, including aggregate unaged opening balance.
- `GET /parties/:id/opening-details` (`masters.read`) returns opening-detail candidates and their amount/outstanding information; pass the selected detail's `id` as `openingDetailId`. Omit it to apply to unaged opening balance.
- All routes are mounted under the API `/v1` prefix. Amounts are base-currency amounts. Apply/reverse routes require `Idempotency-Key`; list/balance retrieval routes do not.
- Advance application allocations are explicit: the caller chooses target invoice/opening voucher, amount, and optional opening detail. This route does not auto-select invoices or apply FIFO. With `openingDetailId` omitted, the selected amount applies only to the unaged remainder of the linked opening balance. For ordinary receipt/payment settlement, the separate `POST /vouchers/:id/allocations` supports `allocationMode: "automatic"` (due-date FIFO across dated opening details, then remainder to unaged), `"explicit"` (caller-selected detail amounts, with any request remainder to unaged), or `"unaged"` (direct unaged allocation). No cash posting is created by advance application.

Verification on this continuation:

- Focused Jest: `pnpm --filter lekhaly-api exec jest --runInBand src/common/date/company-date-boundary.spec.ts src/modules/vouchers/vouchers.service.spec.ts src/modules/vouchers/dto/advance-application.schemas.spec.ts src/common/transactions/posting.postgres.spec.ts` — 27 passed, 21 PostgreSQL cases skipped by the opt-in guard; 1 suite skipped.
- No connection, migration, reset, or test was run against `lekhaly_accounting`.
- Isolated PostgreSQL provisioning remains blocked: Docker Desktop's service is stopped and its engine pipe is unavailable; the environment denied starting `com.docker.service`. No disposable database was created. Migration `20261208200000_party_advance_application` and full guarded PostgreSQL verification remain pending.
- The focused Jest checks passed, but typecheck/build could not be completed: this worktree's `apps/api/node_modules` lacks the API dependencies and generated Prisma client (`tsc` reports unresolved imports and `PrismaService` model members; `prisma` is not available). No dependency install or generation was performed. Commit `8aaf5033` contains this timezone correction, the guarded integration scenario, tests, and handoff log. The changes still require typecheck/build when the branch dependencies are restored.

## 2026-12-08 — F18/F19 / PM10 advance applications

Implemented an API for customer and supplier advances to be reclassified against posted invoices. The operation posts a balanced journal voucher and records one application row per invoice in a serializable transaction. Existing settlement allocation behavior and cash/bank posting are untouched. Both-role parties must explicitly select `customer` or `supplier`. Each role retains its own control accounts. Applications are limited to the company base currency while foreign-currency party settlement remains incomplete.

The service checks tenant ownership, party role, active postable advance and trade control accounts, posted invoice type/status, invoice party, available advance balance, outstanding amount after existing settlement/application records, invoice currency, idempotency key and active unlocked fiscal session/date. Company posting locks serialize applications with voucher posting and settlement allocation. Audited reversal posts an opposite journal in the current unlocked period, records user/reason/time/reversal voucher, and is idempotent. History supports an inclusive `asOf` day and retains rows that were active on the requested date.

### API handoff

**F18, F19, PM10 — apply an existing advance**

- `POST /vouchers/advance-applications`
- Permission: `voucher.post`
- Idempotency: `Idempotency-Key` header is required; reuse with a changed body returns conflict.
- Request: `{ "partyId": "uuid", "partyRole": "customer|supplier", "advanceAccountId": "uuid", "voucherDate": "ISO date", "allocations": [{ "targetVoucherId": "uuid", "openingDetailId": "uuid", "amount": 25.50 }] }`. `partyRole`, `advanceAccountId`, and `voucherDate` are optional except `partyRole` is required for a `both` party. `openingDetailId` applies only to a party's linked opening voucher; omit it to apply against the remaining unaged opening balance. Repeated invoice/detail targets are rejected.
- Validation: positive finite amounts, at most two decimal places; one to 500 distinct posted invoices, all within the party/company and selected role. Active postable purpose/type mappings are required. Amounts cannot exceed the selected advance account's available functional balance or each target invoice's remaining control balance. Invoice and advance must use company base currency. Date must be in the active unlocked fiscal session and after the company lock date.
- Response: `{ "id": "application-voucher-uuid", "applicationVoucher": <posted journal voucher with lines>, "allocations": [{ "targetVoucherId": "uuid", "controlAccountId": "uuid", "openingDetailId": "uuid|null", "amount": "decimal" }], "availableAdvanceAfter": "decimal" }`.
- Accounting: customer: debit customer-advance liability, credit trade receivable. Supplier: debit trade payable, credit supplier-advance asset. No cash/bank, revenue, expense, purchase, or VAT entry is created.
- Errors: validation 400; missing tenant records 404; reused idempotency key with changed body 409; unmapped account/no balance/excess allocation/locked period 400; permission rejection 403.
- Migration dependency: `20261208200000_party_advance_application` (after opening-detail migration).
- Compatibility: additive routes/schema; existing voucher and settlement contracts unchanged.
- Integration readiness: backend implementation exists; controlled frontend integration pending. FX applications remain outside this slice.

**F18, F19, PM10 — list application history**

- `GET /vouchers/advance-applications?partyId=uuid&asOf=ISO-date`
- Permission: `voucher.preview`.
- Response: tenant-scoped application rows with application voucher, target invoice/opening balance, optional opening detail, amount, accounts, created/reversed timestamps, reversal reason/user and reversal voucher ID. `asOf` is inclusive through the company-local accounting day and excludes applications/reversals after that cutoff.
- Currency: amounts are company base currency for this implementation.
- `asOf` uses the company's local calendar date; the inclusive date ends at the next local midnight, represented as a UTC exclusive cutoff.
- Compatibility/migration: same additive migration as apply route.

**F18, F19, PM10 — reverse an application**

- `POST /vouchers/advance-applications/:applicationVoucherId/reverse`
- Permission: `voucher.post`; headers include required `Idempotency-Key`; JSON body is `{ "reason": "..." }` with 8–500 trimmed characters.
- Response: `{ "id": "application-voucher-uuid", "applicationVoucherId": "uuid", "reversalVoucherId": "uuid", "reversalVoucher": <posted reversal voucher>, "reason": "..." }`.
- Accounting: posts inverse debit/credit lines in the active unlocked fiscal period; no prior posted voucher is edited. Application rows retain the reversal timestamp, actor, reason and voucher reference.
- Errors: 404 for missing company-scoped application; 409 if already reversed or idempotency key body conflicts; 400 if no active unlocked fiscal period/date; 403 for permission rejection.
- Compatibility: additive route; controlled frontend integration pending.

### Verification and limits

- `pnpm --filter lekhaly-api exec prisma validate` — passed.
- `pnpm --filter lekhaly-api exec prisma generate` — passed.
- `pnpm --filter lekhaly-api exec jest --runInBand src/modules/vouchers/dto/advance-application.schemas.spec.ts src/modules/vouchers/vouchers.service.spec.ts src/common/transactions/posting.postgres.spec.ts` — 25 unit tests passed; 19 PostgreSQL integration tests skipped by the existing opt-in guard. This includes new contract and service-key/history tests plus authored customer invoice/opening-detail/unaged/reversal/GL and supplier no-cash integration scenarios.
- `pnpm --filter lekhaly-api build` — passed.
- `pnpm --filter lekhaly-api exec tsc -p tsconfig.json --noEmit --incremental false` — passed, including the skipped PostgreSQL test source.
- `.env` and `apps/api/.env` both configure localhost database `lekhaly_accounting`. No PostgreSQL test was enabled and no DB connection or migration was attempted because the configured database is not the disposable isolated test DB required by the project guard.
- Workspace started on `codex/transaction-standardization` at `05aab8c0` (which includes `c02dd0c3` plus two local commits). The assigned `parallel/codex-backend` branch was created at that complete checkpoint after the sandbox approved the Git ref write. Commit `7151e419` contains only this backend slice, its tests/migration, and Codex-owned progress files. Two pre-existing API migration edits are BOM-only and were left unstaged and untouched.

### Next backend work

1. Opening-balance detail and unaged opening-balance applications are implemented and covered by authored guarded PostgreSQL scenarios; execution remains pending until an isolated DB is available.
2. Apply migrations and run authored PostgreSQL scenarios only against a disposable isolated database, including concurrency, tenant/permission, duplicate, reversal/as-of and GL reconciliation cases.
3. Continue remaining PM01–PM18 and F01–F35 backend acceptance, prioritizing executable P0 work and recording policy/external blockers without inventing rules.

## 2026-12-08 — F20 multi-receipt landed-cost acceptance

Added a guarded PostgreSQL integration case for one purchase-order-backed purchase invoice fulfilled by two separate goods receipts. The case capitalizes landed costs on the purchase line and asserts both receipt stock-ledger rows and inventory layers receive the proportional cost, while the adjustment journal debits inventory and credits the landed-cost expense exactly once. It exercises the existing implementation without changing its accounting behavior.

Verification:

- `pnpm --filter lekhaly-api exec jest --runInBand src/modules/inventory/inventory.service.spec.ts src/common/transactions/posting.postgres.spec.ts` — inventory unit suite passed 6/6; PostgreSQL suite skipped (20 cases) because its explicit opt-in flag was not enabled for the configured non-test DB.
- `pnpm --filter lekhaly-api exec tsc -p tsconfig.json --noEmit --incremental false` — passed, including the new integration test source.
- Migration, DB execution, and runtime verification remain pending on a disposable `lekhaly_tx_*`/`lekhaly_settlement_*` database.

## 2026-12-08 — PM12 create-time duplicate warnings

Party creation now searches for existing same-company parties with matching normalized name, PAN or VAT before creation and includes `duplicateWarnings` on the created party response. A duplicate remains a warning: creation proceeds, roles remain exactly as selected, and the service never merges parties. Both the existing `GET /parties/:id/duplicates` route and create-time results use the same warning calculation. The create route retains its existing `masters.write` permission; the directory and existing duplicate-read route retain `masters.read`.

### API handoff

- Task: PM12.
- Endpoint: `POST /parties` (existing route, additive response field).
- Request DTO: unchanged `CreatePartySchema` (`type`, `name`, registration identifiers, terms and eligible control-account mappings).
- Response: the existing created party fields plus `duplicateWarnings: [{ id, name, type, panNumber, vatNumber, isActive, reasons: ["name"|"PAN"|"VAT"] }]`.
- Validation/permissions: existing DTO validation and `masters.write` permission. Candidate query is scoped to authenticated `companyId`; exact normalized matches are reported, never blocked or merged.
- Accounting/currency: no accounting effects and no currency behavior.
- Errors: existing validation/registration/account errors unchanged; no duplicate-specific error.
- Migration/backward compatibility: no migration; response extension is additive and keeps the prior party fields at top level.
- Example response: `{ "id": "party-uuid", "type": "customer", "name": "Acme Traders", "duplicateWarnings": [{ "id": "existing-party-uuid", "type": "supplier", "reasons": ["name", "PAN"] }] }`.
- Integration readiness: backend available for frontend integration; existing post-create `GET /parties/:id/duplicates` remains supported.

Verification:

- `pnpm --filter lekhaly-api exec jest --runInBand src/modules/parties/parties.service.spec.ts src/modules/parties/dto/party.schemas.spec.ts` — 16 passed, including tenant-scope, warning-only, and role-preservation assertions.
- `pnpm --filter lekhaly-api exec tsc -p tsconfig.json --noEmit --incremental false` — passed.
- pnpm --filter lekhaly-api build — passed after PM12 create-response change.

## 2026-12-08 — Advance account availability and effective-date acceptance

The party detail response now includes `baseCurrency` and per-account `advanceAccountBalances`, with eligible customer/supplier control accounts, ledger balance, and available balance calculated from the existing ledger. When a party has more than one positive advance account for the selected role, the application endpoint requires `advanceAccountId`; the response reports the selected account's remaining availability. Application and reversal remain separate journal operations and retain the customer and supplier control balances independently.

The frontend at Copilot commit `471fab71` is compatible with the additive party fields and existing application/reversal request contracts. It currently displays aggregate advance balances and does not consume `advanceAccountBalances`; frontend integration should use these rows to distinguish role, eligible account, company currency, and selected-account availability. Copilot-owned files were not changed.

Allocation policy: advance application requests remain explicit and caller-selected under F18/F19/PM10. Automatic advance-application FIFO is not part of the approved F18 contract. The existing receipt/payment settlement endpoint has automatic due-date FIFO, then residual unaged allocation; its outstanding-capacity calculation now also subtracts active advance applications. Direct authorized unaged allocation remains available. FIFO ties remain deterministic by due date, invoice date, then stable identifier.

Historical activity now uses accounting-effective voucher dates: application voucher date, reversal voucher date, settlement source voucher date, and opening-detail document date. Reversal accepts optional `voucherDate` (existing `{reason}` callers remain valid); the date must satisfy company lock-date and active unlocked fiscal-session rules. The company-local inclusive `asOf` boundary is preserved. Regression coverage includes backdated application/reversal, fiscal locks, and preventing a subsequent settlement from reallocating amounts already applied by advances.

API addendum:

- `GET /parties/:id` (`masters.read`) adds `baseCurrency` and `advanceAccountBalances: [{accountId, accountCode, accountName, partyRole, controlPurpose, ledgerBalance, availableBalance}]`. These are base-currency values using the existing ledger calculation; use `partyRole` and account identity to select the applicable account. No new balance subsystem or migration is introduced.
- `POST /vouchers/advance-applications` continues to require `voucher.post` and `Idempotency-Key`. It accepts explicit invoice/opening-detail/unaged targets, optional `advanceAccountId`, `partyRole` where needed, and base-currency amounts. Automatic FIFO is not supported on this endpoint.
- `GET /vouchers/advance-applications` requires `voucher.preview`; history is tenant scoped and supports company-local `asOf`.
- `POST /vouchers/advance-applications/:applicationVoucherId/reverse` requires `voucher.post` and `Idempotency-Key`; request is `{reason, voucherDate?}`. Idempotency includes the effective date. It posts an inverse journal voucher and does not edit the original.
- `GET /vouchers/open-balances?partyId=...` (`voucher.preview`) and `GET /parties/:id/opening-details` (`masters.read`) supply eligible invoice and opening-detail balances. Omit `openingDetailId` only for the linked opening balance's unaged remainder.
- Advance application migration dependency: `20261208200000_party_advance_application`.
- Existing `POST /parties` duplicate contract remains additive: response includes `duplicateWarnings` with matching party id/name/type/PAN/VAT/active state and matching `reasons`; duplicates remain warnings.

Verification on this continuation:

- Full API Jest run: 139 passed; 21 guarded PostgreSQL tests skipped by the opt-in guard (one suite skipped). Skips are not passed evidence.
- API production build: passed.
- Prisma validation and client generation: passed during this continuation from the frozen workspace dependencies.
- TypeScript: `pnpm --filter lekhaly-api exec tsc -p tsconfig.json --noEmit --incremental false` passed after correcting a test type-narrowing issue.
- Docker/PostgreSQL: not retried. Prior inspection found Docker engine/service unavailable, start denied, and no local PostgreSQL service/listener/`psql`. No database was created or accessed. `lekhaly_accounting` remains untouched. All guarded PostgreSQL scenarios, including the 21 authored advance/landed-cost cases, remain unverified.
- Integration status remains `BACKEND_IN_PROGRESS`; do not mark ready until isolated PostgreSQL verification and frontend account-specific balance consumption are complete.

## PM18 continuation — executable reconciliation review

Reviewed the party profile/statement/open-balance calculations, advance control-purpose accounting, opening-detail links, and chart-of-account remapping guards against the PM18 reconciliation gate. The existing ledger remains the source of account-specific advance availability. Posted voucher lines preserve their account id, and referenced account-purpose/parent/contra changes are rejected; opening/detail and application journals remain tenant and party scoped. The unit coverage exercises separate AR/AP/customer-advance/supplier-advance balances, positive availability per account, negative balances shown with zero available, settlement/application-adjusted open invoices, and remapping protection.

Verification: `pnpm --filter lekhaly-api exec jest --runInBand src/modules/parties/parties.service.spec.ts src/modules/accounts/accounts.service.spec.ts` — 26 passed. This read-only reconciliation review found no additional code defect to change in this slice. PM18 is still IN_PROGRESS: historical mapping and multi-role/tenant/permission/duplicate-posting acceptance that depends on PostgreSQL remains unverified until the isolated database is available. No production database was accessed.
