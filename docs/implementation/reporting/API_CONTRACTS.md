# Reporting API Contracts

## Cash Flow

- `GET /v1/reports/cash-flow`
- `POST /v1/reports/cash-flow/export`
- Permission: `reports.view`
- Export permission: `export.pdf` and sensitive step-up
- A normal export request that receives 403 with `Step-up required` can be retried with the `stepUpToken` from `POST /v1/auth/step-up` using `{ "code": "<authenticator code>" }`. Web and Desktop send the temporary token only on the export retry and use the last successfully loaded report query.

Query fields:

- `from`, `to`, `fromBs`, `toBs`
- `fiscalSessionId`
- `compareFrom`, `compareTo`, `compareFromBs`, `compareToBs`
- `operatingAccountIds`, `investingAccountIds`, `financingAccountIds` as comma-separated account UUIDs
- `page`, `pageSize`

The backend returns direct-method posted cash movements. It must not be replaced by P&L or percentage-derived frontend calculations.

Totals are authoritative backend values:

- `openingCash`
- `netMovement`
- `classifiedNetMovement`
- `closingCash`
- `reconciliationDifference`
- `totals.operating`
- `totals.investing`
- `totals.financing`
- `totals.unclassified`
- `totals.openingAdjustment`
