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
| B00.05–06 | GET `/vouchers` and `/vouchers/:id` | `voucher.preview` | Operational listing/detail. Voucher service also has settlement and advance history. Voucher listing is distinct from historical inclusion in a GL period. |
| B00.07 | GET `/inventory/report`, `/inventory/stock-aging`, `/inventory/valuation`, `/inventory/batch-lots`, `/inventory/serials`, `/inventory/serial-movements`, `/inventory/reorder-suggestions`, `/inventory/tracked-stock` | `masters.read` | Existing inventory report surfaces. Current snapshots and reconstructed period results need separate acceptance before historical use. |
| B00.07 | GET `/inventory/goods-receipts`, `/inventory/dispatches`, `/inventory/reservations`, `/inventory/period-closes`, `/inventory/movement-approvals` | `masters.read` | Existing operational sources for physical inventory and period status. |
| B00.08 | GET `/taxes/reports/vat`, `/taxes/reports/vat/summary` | `reports.view` | Posted VAT records and aggregate totals. Separate regulatory layout and statutory cancellation acceptance remain open. |
| B00.09 | GET `/banking/statements`, `/banking/statements/:id`, `/banking/reconciliation/sessions/:id` | `masters.read` | Statements, lines and persisted reconciliation sessions/matches. |
| B00.10 | POST `/reports/export` | `export.pdf` and sensitive step | Body `report`, format `pdf\|csv\|xlsx`, AD dates, optional account/party filters. Returns `fileName`, `contentType`, `contentBase64`, `period`, data and an audit/outbox reference. Existing PDF output is plain text labelled as PDF. CSV formula handling and BS parity need work. |
| B00.10 | POST `/inventory/report/export`, POST `/pdf/ledger`, GET `/pdf/jobs/:id` | `export.pdf` where defined, with sensitive step on creation | Existing inventory and asynchronous PDF output. |
| B00.11 | GET `/audit`, `/audit/export`, `/anomalies/dashboard` | `settings.security` for audit, `reports.view` for anomalies | Existing activity and anomaly sources. Alerts require review. |
| B09 | Cash Flow Statement | GET `/reports/cash-flow`, POST `/reports/cash-flow/export` | Direct posted cash movements. Web and Desktop use these endpoints. |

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

An export challenged with 403 `Step-up required` can be retried with the `stepUpToken` from `POST /v1/auth/step-up` using `{ "code": "<authenticator code>" }`. Web and Desktop send that token only on the export retry. The retry uses the same applied filters as the displayed report.

## Revision 2 · Sales, purchase, stock and VAT reports

These GET endpoints use the Revision 1 period, pagination, tenancy and error conventions. They require `reports.view`. Decimal values are JSON strings. Exports are available only on the cash flow endpoint described below.

| Tasks | Endpoint | Values and optional filters |
| --- | --- | --- |
| B03.01/.02/.06–.11, B11.06 | `/reports/sales/:report` | `register`, `returns`, `by-customer`, `by-product`, `by-category`, `monthly`, `discounts`, `profitability`. Optional `partyId`. |
| B04.01/.02/.05–.07/.09, B04.11 supporting data | `/reports/purchases/:report` | `register`, `returns`, `by-supplier`, `by-product`, `by-category`, `price-analysis`, `imports`. Optional `partyId`. |
| B06.01/.02/.05–.08 | `/reports/stock/:report` | `summary`, `ledger`, `warehouse`, `movement`, `adjustments`, `transfers`. Optional `itemId` and `warehouseId`. |
| B07.10, B10.13 | `/reports/vat-reconciliation` | Period parameters only. Returns whole-period totals and account detail. |

Sales and purchase endpoints return `metadata`, `report`, `rows`, `pagination` and `incompleteDocuments`. A selection over 10,000 vouchers returns 422. A document's original posting appears on its accounting date, and a valid linked reversal shows a signed inverse on its accounting date with its original reference. Each register includes source IDs, numbers, accounting dates, nullable customer/supplier references and ledger status.

- Sales return `totalsByCurrency`, containing gross sales, returns, discounts, other deductions, additions, net sales excluding tax, recorded tax, billed total, base-currency posted income and posted COGS. Discounts use sundries mapped to a contra income account. Gross profit uses base-currency ledger amounts and is nullable when tracked sales documents lack a cost posting. Monthly grouping uses AD months. Item/category amounts exclude unallocated document sundries. Categories omit quantity totals across different units.
- Purchases return `totals` in the company's base currency over documented item lines. This includes net item cost, purchases, returns, recoverable and non-recoverable VAT, excluding separate landed cost allocations. The registers also expose source document currency and rate, supplier references, orders, goods receipts, return stock mode and item lines. Price analysis uses weighted posted item value per recorded quantity and returns nullable `averageUnitCost`. Imports expose recorded customs declarations and dates. Duty amounts require a separate persisted source.
- Stock returns exact recorded quantities. `summary` groups by item and `warehouse` groups by item and warehouse. Rows retain `openingQty`, `qtyIn`, `qtyOut` and `closingQty`. Movement rows include stored `rate`, `amount`, batch/lot/expiry, source document type/ID/line ID, voucher ID and warehouse/bin. The amount is the recorded movement amount. Quantity totals are returned for explicit item filters on movement views, with `totals: null` for multi-item aggregates. Source-tagged movements support adjustment and transfer filters.
- VAT reconciliation returns `sales` and `purchases` with `registerVat`, `ledgerVat`, `difference`, `registerRows`, `reversalRows` and `taxableAmountAcrossTaxCodes`. Account `rows` show sides, debits and credits. `reconciled` requires both differences to be zero and no ambiguous account. The method compares persisted VAT activity and its accounting reversals to movement on configured tax GL accounts. Unmapped activity, legacy vouchers without register rows, manual VAT adjustments and settlement entries may create differences. The taxable sum can contain a tax base for each configured tax code. This accounting report has no statutory filing or cancellation effect.

```json
{"report":"profitability","totalsByCurrency":[{"currency":"NPR","grossSales":"100","netSales":"100","tax":"13","billed":"113","postedRevenue":"100","postedCostOfSales":"55","grossProfit":"45"}]}
```

## Revision 2 · Bank statement reconciliation

`GET /reports/bank-reconciliation/:statementId` (B02.17) requires `reports.view` and `masters.read`. The UUID selects a company-owned statement, with 404 for a missing or out-of-company statement. `page` and `pageSize` apply to statement lines. Period and currency metadata follow the statement and company. `statement` and `ledger` provide opening, movement and closing amounts. Bank credits increase cash and bank debits decrease it. `closingDifference` is statement closing minus GL closing and is null when currency or direction prevents direct comparison, or when no statement lines identify the currency. `statementMovementByCurrency` exposes imported counts and amounts. Nullable match IDs link stored matches to the existing reconciliation workflow. A zero difference alone does not validate each line's match.

```json
{"statement":{"openingBalance":"0","movement":"13.5","closingBalance":"13.5","arithmeticDifference":"0"},"ledger":{"openingBalance":"0","movement":"13.5","closingBalance":"13.5"},"closingDifference":"0"}
```

## Revision 2 · Cash flow export

`POST /reports/cash-flow/export` (B09.13, B15) takes the same period, comparison and classification inputs as the GET report, plus required `format: "csv" | "xlsx"`. It requires `reports.view`, `export.pdf`, and a sensitive step-up token. It responds 201 with `report`, `format`, `fileName`, `metadata`, `contentType` and `contentBase64`. The export includes the entire selected periods up to the same voucher limits, independent of the pagination input. It includes company and currency, totals, reconciliation, exception counts and detail allocations. Currency values retain two decimal places. CSV text uses formula-prefix escaping. XLSX writes literal text cells, including exact decimal strings.

## Revision 2 · Historical party aging, recorded FX and anomaly counts

- Existing `GET /parties/:id/aging`, `/parties/:id/statement` and aggregate `/reports/party-aging` retain their response shape. Aging documents are evaluated up to the requested cutoff, and GL control/statement balances include original postings and effective reversals. For historic data, settlement allocation dating continues to follow the existing posting-date convention.
- `GET /reports/voucher-registers/foreign-currency` and `/exchange-rate-history` under the same voucher-register prefix use standard company and period filters (B14.01/.03). The foreign-currency register includes original events and their reversals with the source document currency and recorded rate. Rate history includes originals only. Debit/credit are posted base currency, and source-currency line amounts are not reconstructed.
- `GET /anomalies/dashboard` retains `reports.view` and adds nullable `model`. Counts match the active model, or the latest completed training model when no model is active. `totalAnalyzed` is the model's stored sample count, or null when only model-less alerts exist. Alert counts summarize the same scope as the returned alerts. Alerts are review indicators.

Verification results and commit references are maintained in [BACKEND_VERIFICATION.md](BACKEND_VERIFICATION.md) and [BACKEND_LOG.md](BACKEND_LOG.md).

## Revision 3 · Landed cost, party control and audit

- `GET /reports/purchases/landed-cost` (B04.10, B06.26) requires `reports.view`. It uses the shared AD/BS period, page filters and optional supplier `partyId`. Period dates apply to company-local allocation creation timestamps. Each row contains the allocation ID, amount and timestamp, expense voucher reference and target purchase line with its voucher reference. `totals.allocatedAmount` is the full filtered sum. The report describes persisted allocations and keeps them separate from posted purchase item cost.
- `GET /reports/party-reconciliation/:partyId` (B05.17/.19, B10.11) requires `reports.view`. Select an optional `asOf` or `asOfBs`; both must match if supplied. The default is today's company-local date. An out-of-company party returns 404. Each AR/AP side reports due buckets, document balance, unaged opening, unapplied document credit, subledger balance, GL control balance and their difference. `credit` combines the current configured limit with as-of positive AR exposure. A negative available credit indicates an exceeded limit. Unallocated receipts/payments and GL-only movements appear as differences. Separate AR/AP amounts remain visible for both-role parties.
- `GET /reports/related-parties` (B05.20) requires `reports.view`. It accepts the same as-of filters and page controls. The response includes `metadata`, `pagination` and party `rows`, with explicit relationship type and nullable effective dates. This is the configured relationship register.
- `GET /reports/voucher-controls/:report` (B10.07/.08) requires `reports.view`. Supported reports are `number-gaps` and `duplicate-references`, using shared period/pagination. Number gaps use observed sequence ranges in the same voucher type, fiscal session and recognizable number pattern. Rows identify the gap range and neighboring voucher IDs. Unsupported series are counted in `unrecognizedCount`. Duplicates group references case-insensitively within the same party, fiscal session and voucher type. They are candidates for review. More than 20,000 selected vouchers returns 422.
- `GET /reports/modified-draft-history` (B10.03) requires `reports.view` and `settings.security`. It accepts period, pagination, and optional UUID `actorUserId`. It returns IDs and hashes for the recorded before and after snapshots where both show a voucher draft. Unsnapshotted history cannot be reconstructed.
- `POST /reports/cash-flow/export` additionally accepts `format: "pdf"`. The PDF embeds the Noto Sans Devanagari font and includes the rendered totals and rows from the same report data. A report over 3,000 rendered input lines returns 422. The legacy `POST /reports/export` route also produces PDF bytes for its existing report selections. Its financial statement calculation contracts remain user-owned.

## Transaction register finalization

- `GET /reports/voucher-registers/:register` accepts the existing `receipt`, `payment`, `contra`, `journal`, `reversal`, `voided` and `unposted` register values, in addition to the pre-existing registers. It uses the shared reporting period, `partyId`, `q`, `page`, and `pageSize` filters and returns voucher rows with source references, party context, narration/notes, debit and credit. Totals are independent of page size. `unposted` returns `totals: null` so draft and pending-post entries cannot be presented as posted financial activity.
- `POST /reports/voucher-registers/:register/export` accepts the same period, party and search filters plus `format: "csv" | "xlsx" | "pdf"`. It requires `reports.view`, `export.pdf` and sensitive step-up verification, collects the full filtered result within the report export limit, and retains the existing tenant-scoped query. The specific legacy Day Book export route remains compatible.
- These routes are read-only. Web and Desktop source links use the existing voucher detail routes; Mobile uses the same API and export contracts. Receipt, Payment, Contra, Journal, Reversal, Voided and Unposted report routes are discoverable in Reports Center. Order report cards remain planned until reporting-grade fulfillment and totals are supported.

```json
{"receivable":{"documentBalance":"113","subledgerBalance":"113","controlBalance":"113","difference":"0"},"credit":{"configuredLimit":"150","receivableExposure":"113","availableCredit":"37"},"reconciled":true}
```

## Existing operational contracts to reuse

| Tasks | GET endpoint | Contract |
| --- | --- | --- |
| B03.03/.04 | `/sales-orders` | `voucher.preview`; optional `from`, `to`, `status`, `q`, `skip`, `take`. Pending view uses `status=open`. |
| B03.05 | `/quotations` | `voucher.preview`; current quotation list and status. Quotations are operational documents. |
| B04.03/.04 | `/purchase-orders` | `voucher.preview`; optional `from`, `to`, `status`, `q`, `skip`, `take`. Pending view uses `status=open`. |
| B04.08, B06.23/.24/.25/.27 | `/inventory/goods-receipts`, `/inventory/dispatches`, `/inventory/reservations`, `/inventory/period-closes` | `masters.read`; operational source lists and status filters. |
| B05.09/.10 | `/vouchers/advance-applications`, `/vouchers/:id/allocations` | Existing voucher history permissions. Application and settlement links preserve explicit amounts and reversal evidence. |
| B10.01/.02/.06/.10 | `/audit`, `/fiscal-sessions`, `/integrity/dashboard` | `settings.security` for audit, `masters.read` for fiscal sessions, `reports.view` for integrity dashboard. Audit can filter by `actorUserId`; fiscal records include lock state and metadata. |

## Revision 4 · Inventory controls and legacy export filters

`GET /reports/inventory-reconciliation` (B06.22, B10.12) requires `reports.view`. It accepts only `page` and `pageSize`, with pagination applied to quantity exceptions. It compares the value of remaining current cost layers to posted inventory GL balances in the company currency. Supported account mappings include inventory-purpose, seeded inventory and asset accounts assigned to tracked goods. The response contains `metadata`, `asOf`, `valuationSource`, nullable `costingMethod`, `layerValue`, `ledgerValue`, `difference`, `reconciled`, `reasons`, `futureMovements`, `accounts`, `quantityExceptions` and `pagination`. A failed quantity cross-check, missing account or future stock activity prevents the report from claiming reconciliation. This contract exposes the current cost-layer snapshot. Historical filters return 400.

```json
{"valuationSource":"remaining-cost-layers","layerValue":"140","ledgerValue":"142","difference":"2","reconciled":false,"quantityExceptions":[]}
```

`POST /reports/export` also accepts `fromBs` and `toBs` alongside the existing AD filters. Aging exports accept the same `asOf` and `asOfBs` as the aging read endpoint, and return the resolved cutoff under `period.asOf`. Ledger exports require an `accountId`, `partyId`, or both. CSV exports for reports and audit handle spreadsheet formula prefixes in text values. Existing export names, content envelope and permissions are preserved.

## Revision 5 · Stock thresholds, inactivity and sales forecast

`GET /reports/stock-health/:report` requires `reports.view` and accepts `low-stock`, `overstock`, `slow-moving` and `dead-stock` (B06.17–B06.20). Query fields are `asOf` or `asOfBs`, optional `itemId` and `warehouseId`, and standard page parameters. The default cutoff is the company's current local accounting date. Values report physical on-hand quantities before reservations. Low stock uses the greatest configured positive reorder, safety or minimum quantity. Overstock requires the selected item and `maximumQuantity` in that item's stock unit. A warehouse filter scopes quantities and activity to that warehouse. Low-stock thresholds still come from the item configuration.

Inactivity is measured in calendar days from the last recorded customer issue or the first in-scope movement when no customer issue is recorded. Positive on-hand stock is required. The slow-moving window starts at `slowDays` (default 30) and ends before `deadDays` (default 90). Dead stock starts at `deadDays`. Transfers and adjustments are excluded as evidence of customer demand. `unclassifiableItems` counts otherwise eligible items with unidentified outbound movement that prevents a reliable inactivity classification. Rows carry item identity and on-hand quantity, plus the threshold or inactivity evidence for the selected view.

`GET /reports/sales-forecast` (B11.14) requires `reports.view`. It accepts `throughMonth` in AD `YYYY-MM` (default last completed month), `historyMonths` from 3 to 24 (default 6), and `forecastMonths` from 1 to 12 (default 3). Historical net sales reuse monthly posted invoices and their effective reversals, in company base currency and excluding VAT. `actuals` carries observed monthly values and explicit nulls for missing observations. `forecast` uses the trailing mean rounded to two decimals. It labels every projected row and returns an empty array with a reason if a history month is missing or documents are incomplete. The method is a historical baseline without seasonal or forward-order assumptions.

```json
{"method":"trailing-monthly-mean","available":true,"reason":null,"forecast":[{"month":"2026-12","kind":"forecast","netSales":"66.67"}]}
```

## Revision 6 · Cash flow and expense forecasts

`GET /reports/cash-flow-forecast` (B11.13) and `GET /reports/expense-forecast` (B11.15) require `reports.view` and accept the same completed AD month, history and horizon inputs as the sales forecast. Each response includes `metadata`, `method`, `available`, nullable `reason`, `actuals`, and `forecast`. All amounts are base-currency decimal strings. Actuals and projections carry `kind` labels, and a month without a recorded source movement has null actual amounts. A missing month returns no projections.

- The cash forecast uses the reconciled direct cash flow report. Monthly inflows and outflows are based on signed external cash movement by voucher. Internal transfers and opening adjustments do not inform the means. Posted opening adjustments still affect the actual closing balance. Projected closing cash rolls forward from the final actual close using the rounded mean inflows and outflows. A reconciliation difference returns no projections.
- The expense forecast uses net debit less credit on postable company expense accounts, including effective reversals. Opening postings and their reversals are excluded. The resulting mean is based on historic ledger postings, including recorded cost of sales and other expense accounts.

```json
{"method":"trailing-monthly-mean","available":true,"reason":null,"forecast":[{"month":"2026-09","kind":"forecast","inflows":"17.75","outflows":"33.98","netMovement":"-16.23","closingCash":"35.07"}]}
```

## Revision 7 · Expired and near-expiry stock

`GET /reports/stock-expiry` (B06.13) requires `reports.view`. It accepts optional `itemId` and `warehouseId`, standard pagination, `daysAhead` from 0 to 365 (default 30), and `includeExpired=true|false` (default true). It reads current tracked layers with a recorded expiry and positive remaining quantity. Dates use the company's calendar date, and the forecast horizon is inclusive. Rows label `expired`, `expires-today` or `near-expiry` and expose item, location, batch, lot, expiry dates, remaining quantity and source ledger reference. Historical requests are outside the contract. The report reads expiry evidence without changing stock custody or valuation.
## Ledger book and Day Book search

The ledger book and voucher register GET queries accept an optional `q` of up to 200 characters. Search matches voucher numbers, recorded document references, parties and ledger descriptions or account names and codes. It also recognizes voucher types and statuses. Search terms are treated as literal text. Reversing entries can match their original voucher number.

`GET /reports/ledger-books/:book` returns a matching row count in `pagination.total` and optional `matchedTotals.debit` and `matchedTotals.credit`. Its period totals and running balances use all ledger entries in the date, account and party scope. `GET /reports/voucher-registers/day-book` totals the complete matching voucher set. Exports accept the same `q` and ignore page selection. Ledger books and Day Book support up to 20,000 export rows and reject larger requests without truncation. PDF uses automatic page breaks and an 8 MiB input text limit.

`GET /reports/sales/:report` and the protected `POST /reports/sales/:report/export` accept the same optional search term. Sales Register and Sales Return Register exports preserve report totals and source references; the 10,000-voucher service limit prevents partial output.
