# Inventory batch and lot disposition API

## Read tracked stock

`GET /inventory/batch-lots` requires `masters.read`. It returns the company-scoped tracked batch/lot master rows, including `currentQty`, `value`, `expiryDate`, and `status`. Pass `includeZero=true` to retrieve retained zero-quantity quarantine records.

## Block or release a tracked scope

`POST /inventory/batch-lots/disposition` requires `masters.write`.

```json
{
  "itemId": "<company item UUID>",
  "warehouseId": "<warehouse UUID or null>",
  "binId": null,
  "batchNo": "BATCH-001",
  "lotNo": null,
  "expiryDate": "2026-12-31",
  "status": "blocked"
}
```

Every scope field is required so the update cannot accidentally affect another warehouse, bin, batch, lot, or expiry date. `status` accepts `blocked` (quarantined) or `active` (release request). Releasing a row derives the resulting state as `expired` or `active` from the company-local current accounting date. `expired` is system-derived and cannot be assigned by this endpoint.

The endpoint returns the updated tracked-stock master row. Missing tracking migrations return 400; a scope with no matching tracked row returns 404. Invalid identifiers or disposition status return 400. Tenant scope comes from the authenticated company context.

## Quarantine or release a serial number

`POST /inventory/serials/:id/disposition` requires `masters.write` and accepts:

```json
{ "status": "quarantined" }
```

`status` accepts `quarantined` or `available` (release). Only an available or already quarantined serial can change custody disposition; sold, returned, reserved, and damaged serials are rejected with 409. The response contains `{id, itemId, serialNo, status, warehouseId, binId}`. The service records a serial movement dated on the company-local current date, with no stock-ledger or voucher posting. Tenant scoping and a company posting lock protect concurrent issuance and disposition changes.

Blocking or releasing changes only the custody/saleability state. It does not post a voucher, change stock quantity, or change inventory value. Refreshes preserve blocked status, including zero-quantity rows. Sales invoice and dispatch costing reject blocked tracked layers; expiry-tracked issues also reject expired layers. The endpoint does not define non-saleable recoverable value, write-downs, supplier-credit variance, or physical-disposal accounting.

## Verification

Inventory service unit tests cover expiry eligibility, blocking, status preservation through master refresh, and no financial or stock-ledger side effects. PostgreSQL integration remains pending until the isolated database is available. No frontend files were changed.
