# Codex backend implementation log

## Current checkpoint

- Branch: `parallel/codex-backend`.
- Latest implementation commit: `6fce587d`.
- Previous actual HEAD: `f787809c`; latest backend checkpoint before this continuation: `6487cfc5`.
- Advance application and account-specific balance implementation is preserved. The Codex-owned branch does not contain Copilot source changes.
- No isolated PostgreSQL database is available. Docker is not available and no local PostgreSQL service or `psql` was found. Do not use `lekhaly_accounting`.

## POST idempotency contract

The following create endpoints require `Idempotency-Key` (trimmed, 1 to 200 characters) and retain their existing `voucher.draft.create` permission and request DTOs:

- `POST /quotations` (`quotation.create`). Body follows `CreateQuotationSchema`: party, quotation date, items, and optional expiry, notes, terms, and sundries. Returns the created quotation with items and sundries.
- `POST /sales-orders` (`sales-order.create`). Body follows `CreateSalesOrderSchema`: party, order date, items, and optional status, due/delivery dates, payment/sales type, terms, and sundries. Returns the created order with items and sundries.
- `POST /purchase-orders` (`purchase-order.create`). Body follows `CreatePurchaseOrderSchema`: party, order date, items, and optional status, due/delivery dates, payment/purchase type, terms, and sundries. Returns the created order with items and sundries.

Keys are scoped by company and endpoint action using the existing `ApiIdempotency` table from migration `20260116155707_add_api_idempotency`; no schema migration is needed. Canonical request hashes ignore JSON object key order and normalize dates. Identical retries return the stored response, including after an uncertain network outcome. A changed body with the same key returns HTTP 409. A missing or invalid key returns HTTP 400. The response and created document commit atomically. A PostgreSQL transaction advisory lock serializes requests sharing the tenant/action/key; the existing unique index remains the final guard. A new operation requires a new key. Tenant access and permission checks remain in the existing authenticated controller path.

### Backward-compatibility and Copilot handoff

- This is a deliberate strict contract for create operations: existing clients must send `Idempotency-Key`; calls without a key or with a key longer than 200 characters are no longer accepted.
- A stable key with the unchanged canonicalized request replays the stored created-document response. Changing JSON object key order or date representation does not change the request hash; changing business fields does.
- Reuse the same key only for an uncertain retry of the same operation. Generate a new key after confirmation or when the create payload changes.
- Keys are separate for `quotation.create`, `sales-order.create`, and `purchase-order.create`, scoped by company and authenticated tenant. The key is not interchangeable across endpoint actions or companies.
- Copilot must not add frontend-only financial posting or offline posting for these create operations. Quotation/order mobile or desktop retries should remain online and use the backend response replay contract.
- Client integration survey at this checkpoint found web, desktop, and mobile quotation/sales-order/purchase-order POST callers still omit the required header. This is a release integration dependency for Copilot: thread an operation key through each create call, retain it only for a retry of the same payload, and rotate it for a new create. No frontend-owned file was changed.

### Return accounting acceptance

- Sales Return `physical` restores inventory at the source invoice's cost and reverses the matching COGS; `financial_only` and `no_restock` create no stock movement. Purchase Return `financial_only` creates no stock movement; physical returns consume current inventory cost.
- Physical Purchase Return now fails closed when supplier credit differs from current carrying value, because no approved return variance account/treatment is documented. It does not post an unbalanced or silently forced inventory adjustment.
- Regression coverage asserts physical sales/purchase return movements at cost and quantity-neutral financial-only value adjustment. The guarded PostgreSQL scenario is authored but all 23 guarded scenarios were skipped in this environment.
- The UI label `Non-Saleable Return` currently maps to financial-only behavior; it does not model physical custody, quarantine, or inventory disposition. Complete F23 disposition after an approved recoverable-value/write-down policy is available. No zero-value assumption was added.

## Party aging contract

- `GET /parties/:id/aging?asOf=YYYY-MM-DD` (`reports.view`) uses the existing party invoice, opening balance, settlement, and advance reconciliation calculations.
- `GET /reports/party-aging?asOf=YYYY-MM-DD` (`reports.view`) aggregates that same per-party result and retains legacy `rows`, `buckets`, and `total` fields. Additive receivable and payable sections provide separate totals and documents.
- Documents age from actual invoice due dates. `current` means not overdue; `1_30`, `31_60`, `61_90`, and `over_90` are days overdue. Missing due dates stay `dueDate: null` and are reported in `undated`; the API does not invent a date.
- Opening details age separately from unaged opening balances. Partial settlement, advance applications, and allocated return credits reduce the relevant document balance. Unapplied return credits are reported separately. Reversal and history filters use accounting dates where the underlying operation has an accounting voucher.
- Receivable and payable control balances are returned independently from document aging totals, preserving gross AR/AP sides. The as-of boundary follows the company's local accounting day.
- CSV and XLSX exports retain the prior net columns and add separate AR/AP aging, undated and unaged balances, gross control balances, and unapplied credit totals.

## Advance API handoff

- `GET /parties/:id` (`masters.read`) adds `baseCurrency` and `advanceAccountBalances: [{accountId, accountCode, accountName, partyRole, controlPurpose, ledgerBalance, availableBalance}]`, calculated from existing ledger lines.
- `POST /vouchers/advance-applications` (`voucher.post`) requires `Idempotency-Key`; callers explicitly select invoice/opening-detail/unaged allocations. Base currency only. No automatic advance FIFO.
- `GET /vouchers/advance-applications` (`voucher.preview`) returns tenant-scoped history with company-local `asOf`.
- `POST /vouchers/advance-applications/:applicationVoucherId/reverse` (`voucher.post`) requires `Idempotency-Key`; body `{reason, voucherDate?}`. It posts a reversing journal.
- Ordinary receipt/payment settlement keeps its explicit-first, automatic due-date FIFO fallback, then unaged behavior. Active advances reduce remaining eligible invoice/opening balances so settlement cannot consume the same amount again.
- Copilot commit `471fab71` is compatible. Its current advance screen uses aggregate balances; integration should consume `advanceAccountBalances`. No frontend file was changed.
- Existing `POST /parties` duplicate response additively returns `duplicateWarnings`; duplicate matches remain warnings and never merge parties.

## Verification

- Full API Jest: 145 passed; 22 guarded PostgreSQL tests skipped (not passed), including the authored concurrent quotation/order idempotency scenario.
- Focused Jest: 36 passed across idempotency, party aging/reporting, and sales/purchase order service tests.
- Reporting export Jest after adding separate AR/AP columns: 9 passed.
- TypeScript: `pnpm --filter lekhaly-api exec tsc -p tsconfig.json --noEmit --incremental false` passed.
- API production build: `pnpm --filter lekhaly-api build` passed.
- Earlier advance checkpoint: Prisma validate/generate passed; account-specific advance, effective-date history, and PM18 unit review are recorded in commits `6487cfc5` and `f787809c`.
- Fresh continuation verification: full API Jest 151 passed, 23 guarded PostgreSQL tests skipped; 27 suites passed and 1 suite skipped. Focused order idempotency suites: 12 passed, including quotation replay/missing-key coverage and separate action namespaces. TypeScript passed. API production build passed on a clean retry after a transient EPERM removing `dist/src/common/idempotency`.
- This continuation's fresh focused run: 3 suites / 12 tests passed (purchase-return value guard, quotation idempotency replay and idempotency action namespace); API TypeScript passed; production build passed on retry. Guarded posting suite reported 23 skipped, not passed.
- PostgreSQL migrations and guarded tests were not run. No database was created or accessed; `lekhaly_accounting` was untouched.

## Remaining work

- Run the guarded scenarios only against a dedicated disposable database.
- PM18 historical COA and full AR/AP/advance reconciliation, F20-F23 database valuation/customs verification, remaining P0 acceptance, F32/F33 and other executable requirements remain in progress.
- Foreign currency settlement/revaluation remains blocked pending an approved FX rate source and date, realized settlement treatment, revaluation timing, and gain/loss accounts. No policy is inferred.
