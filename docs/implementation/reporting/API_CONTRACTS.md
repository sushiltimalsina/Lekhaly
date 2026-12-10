# F32 reporting API contracts

All paths use the `/v1` prefix. Company scope comes from the authenticated JWT. Amounts returned by Prisma Decimal are JSON strings unless otherwise stated. Protected requests return 401 without authentication and 403 without the listed permission. Invalid Zod inputs return 400. Each contract revision below is dated 2026-12-10.

## B00 · Existing API inventory

| Task | Method and path | Permission | Filters and response |
| --- | --- | --- | --- |
| B00.01–04 | GET `/reports/dashboard/stats`, `/reports/dashboard/charts` | `reports.view` | Stats accepts `calendar=AD\|BS`. Stats and chart metrics return numbers. Dashboard currently uses current-status posting filters and contains a cash runway sentinel. |
| Reserved | GET `/reports/trial-balance`, `/reports/profit-loss`, `/reports/balance-sheet` | `reports.view` | Optional `from`, `to`, `fromBs`, `toBs`. Financial statement implementation owned by the user. |
| B00.05–06 | GET `/reports/ledger` | `reports.view` | `accountId` and/or `partyId`, optional AD/BS period. Returns `openingBalance`, `rows` and closing `balance`; dates, references, debit/credit and running balance per line. Unpaginated. |
| B00.06 | GET `/reports/party-aging` | `reports.view` | `asOf`/`asOfBs`, with `to`/`toBs` fallback. Returns `asOf`, party `rows`, aggregate `receivable` and `payable`; each side includes due-date buckets, unaged opening and control balance. Legacy net buckets are present. |
| B00.06 | GET `/parties/:id/statement`, `/parties/:id/aging` | `reports.view` | Existing party statement and separate AR/AP as-of engine. Use aging side data for exposure and undated/opening balances. |
| B00.05–06 | GET `/vouchers` and `/vouchers/:id` | `voucher.read` | Operational listing/detail. Voucher service also has settlement and advance history. Voucher listing is distinct from historical inclusion in a GL period. |
| B00.07 | GET `/inventory/report`, `/inventory/stock-aging`, `/inventory/valuation`, `/inventory/batch-lots`, `/inventory/serials`, `/inventory/serial-movements`, `/inventory/reorder-suggestions`, `/inventory/tracked-stock` | `masters.read` | Existing inventory report surfaces. Current snapshots and reconstructed period results need separate acceptance before historical use. |
| B00.07 | GET `/inventory/goods-receipts`, `/inventory/dispatches`, `/inventory/reservations`, `/inventory/period-closes`, `/inventory/movement-approvals` | `masters.read` | Existing operational sources for physical inventory and period status. |
| B00.08 | GET `/taxes/reports/vat`, `/taxes/reports/vat/summary` | `reports.view` | Posted VAT records and aggregate totals. Separate regulatory layout and statutory cancellation acceptance remain open. |
| B00.09 | GET `/banking/statements`, `/banking/statements/:id`, `/banking/reconciliation/sessions/:id` | `masters.read` | Statements, lines and persisted reconciliation sessions/matches. |
| B00.10 | POST `/reports/export` | `export.pdf` and sensitive step | Body `report`, format `pdf\|csv\|xlsx`, AD dates, optional account/party filters. Returns `fileName`, `contentType`, `contentBase64`, `period`, data and an audit/outbox reference. Existing PDF output is plain text labelled as PDF. CSV formula handling and BS parity need work. |
| B00.10 | POST `/inventory/report/export`, POST `/pdf/ledger`, GET `/pdf/jobs/:id` | `export.pdf` where defined, with sensitive step on creation | Existing inventory and asynchronous PDF output. |
| B00.11 | GET `/audit`, `/audit/export`, `/anomalies/dashboard` | `settings.security` for audit, `reports.view` for anomalies | Existing activity and anomaly sources. Alerts require review. |
| B00.12 | Cash Flow Statement | — | Backend endpoint absent. Desktop cash-flow UI contains hardcoded indirect-method adjustments and totals. Frontend integration belongs to Copilot. |

The inventory reflects source at `cf4ae238` with the local backend snapshot. Existing routes retain their established clients. B00 discovery is verified by source, with runtime verification recorded by individual task.

## Revision 1 · Company ledger and voucher reports

The following GET endpoints require `reports.view`. Base dates take `from`/`to` in AD or `fromBs`/`toBs` in BS (`YYYY-MM-DD`). If both representations are sent for the same boundary, they must agree. An optional company-owned `fiscalSessionId` supplies missing bounds and constrains the period. Without dates the service uses the session containing the current company-local date, with the configured BS fiscal start month as fallback. A single bound leaves the other open. Reports include both requested dates and resolve timed postings in the company timezone. A date saved at UTC midnight retains its stored date label.

- `GET /reports/ledger-books/:book` (B02.01/.02/.05/.06/.13) accepts `general|account|cash|bank|expense` and optional `accountId`, `partyId`. The `account` book requires `accountId`. Each row contains the posted line ID, line number, account, nullable description and party, debit, credit, running balance and source. Sources include voucher ID/number/type, original and reversing voucher IDs, invoice IDs/numbers when linked, and AD accounting date. Each book returns its opening, movement and closing amounts over the entire period.
- `GET /reports/account-groups` (B02.03) accepts optional `groupId` and returns the requested group's immediate children or root accounts. Group balances include descendant postable ledgers once. Each row contains `account`, `openingBalance`, `debit`, `credit` and `closingBalance`. Summing multiple hierarchy levels duplicates the displayed subtotals.
- `GET /reports/opening-balances` (B02.12) returns the opening GL amount per postable account immediately before the requested start. Period debit and credit are zero for this view. An unbounded start gives a zero opening base.
- `GET /reports/cash-bank-movements` (B02.18) gives opening, period debit/credit and closing amounts per configured cash/bank ledger.
- `GET /reports/voucher-registers/:register` (B02.04/.07–.11/.14–.16) accepts `all|day-book|journal|payment|receipt|contra|voided|reversal|unposted` and optional `partyId`. Each row contains the source fields above and its summed debit/credit. Day book and all are chronological historical voucher views. Voided vouchers are filtered by the original accounting date and include `voidedAt` as a separate timestamp. The reversal register uses reversal accounting dates. The unposted register uses draft/pending status and returns the stored draft lines' debit and credit.

The response contains `metadata` (`companyId`, `companyName`, `currency`, `timezone`, nullable `from`, `to`, `fiscalSessionId`), `rows`, `totals` and `pagination` (`page` default 1, `pageSize` default 50 and maximum 200, `total`). Row details sort by effective stored timestamp, then stable IDs and line sequence. All totals are over the full query. Books use debit minus credit as the balance sign. Report IDs outside the company return 404, and invalid ranges or missing required filters return 400. Posting queries preserve original posted vouchers after voiding and pick up valid linked reversals on their own dates. Drafts and void records without prior posting evidence are excluded from financial movement.

```json
{"book":"account","rows":[],"totals":{"openingBalance":"100","debit":"41.25","credit":"20","closingBalance":"121.25"},"pagination":{"page":3,"pageSize":1,"total":2}}
```

Export availability and tested contract status are in [BACKEND_VERIFICATION.md](BACKEND_VERIFICATION.md). Implementation commit will be recorded in [BACKEND_LOG.md](BACKEND_LOG.md).

## Revision 1 · Direct Cash Flow Statement

`GET /reports/cash-flow` (B09.01–12, B11.08) requires `reports.view` and accepts the shared period and pagination parameters. The optional `compareFrom`/`compareTo` or `compareFromBs`/`compareToBs` resolve an independent comparison period. Comma-separated `operatingAccountIds`, `investingAccountIds`, `financingAccountIds` provide explicit classifications for postable noncash accounts. IDs must belong to the authenticated company. Passing an account in multiple classifications returns 400.

The response includes `method: "direct"`, `metadata`, `openingCash`, `netMovement`, `classifiedNetMovement`, `closingCash`, `reconciliationDifference`, `exceptionCount`, `internalTransferCount`, `rows`, `pagination`, `totals` and nullable `comparison` with the same period result. Each row identifies the voucher, accounting date, net cash, nullable reversal link and exception, and signed activity allocations. Positive amounts increase cash. `totals` contains `operating`, `investing`, `financing`, `unclassified`, and `openingAdjustment`. Unclassified movements and opening adjustments reconcile separately. Transfers between configured cash/bank accounts and vouchers with zero cash legs are excluded from cash flows. A range with over 20,000 cash vouchers returns 422.

Cash accounts use the configured COA cash and bank purposes. Operational trading vouchers and trade/inventory/advance accounts default to operating, and fixed asset counterpart accounts default to investing. Explicit classifications take priority. Mixed-direction vouchers spanning several categories are returned as exceptions when cash cannot be attributed from the posted lines. The engine reports available ledger cash activity and exposes missing classifications for review.

```json
{"method":"direct","openingCash":"100","closingCash":"134.75","netMovement":"34.75","classifiedNetMovement":"25.75","reconciliationDifference":"0","totals":{"operating":"41.25","investing":"-15.5","financing":"0","unclassified":"9","openingAdjustment":"0"},"exceptionCount":1,"internalTransferCount":1,"comparison":null}
```

Frontend consumers should use these figures for the direct cash flow display. Backend tests and export availability are recorded in [BACKEND_VERIFICATION.md](BACKEND_VERIFICATION.md).
