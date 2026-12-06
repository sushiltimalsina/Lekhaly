# Lekhaly Project Guide

This guide describes the repository as it exists in the current checkout. It is
based on the source, Prisma schema, package manifests, and the mobile gap notes;
it is not a claim that every feature is production-ready or enabled in every
client.

## 1. What Lekhaly is

Lekhaly is a Nepal-oriented business accounting and inventory system. It brings
together bookkeeping, sales and purchasing, stock, banking, reporting, and
company/user administration. It is delivered as a web application, a desktop
application, and a mobile companion, all backed by a shared REST API and a
PostgreSQL database.

Important product characteristics in the code include:

- Company-scoped records and access checks (multi-company/tenant data).
- Double-entry vouchers and chart-of-account ledgers.
- Nepal Bikram Sambat (BS) and Gregorian/AD dates, with NPR as the default
  currency.
- Sales/purchase tax fields, configurable tax codes, and VAT register records.
- Configurable inventory locations, stock movements, and approval settings.
- User roles, permissions, session handling, and optional TOTP authentication.
- Device-aware offline drafts and sync flows in the desktop and mobile clients.

## 2. System architecture

```text
                  ┌──────────────────────────────────────┐
                  │       PostgreSQL (Prisma schema)     │
                  └──────────────────▲───────────────────┘
                                     │
                     Prisma Client / PrismaService
                                     │
┌─────────────────────┐    HTTP     ┌┴────────────────────┐
│ Web: Next.js/React  │ ──────────► │ API: NestJS REST API │
└─────────────────────┘             └▲────────────────────┘
                                      │
┌─────────────────────┐    HTTP      │
│ Desktop: Tauri +    │ ─────────────┤
│ Vite + React        │              │
└─────────────────────┘              │
┌─────────────────────┐    HTTP      │
│ Mobile: Expo +      │ ─────────────┘
│ React Native        │
└─────────────────────┘
```

The repository is a pnpm workspace managed with Turborepo. The backend owns
business rules and persistence; clients call its versioned REST API. The
database schema is in
[schema.prisma](../apps/api/prisma/schema.prisma), and the NestJS module
composition is in [app.module.ts](../apps/api/src/app.module.ts).

### Main applications and packages

| Path | Technology | Responsibility |
|---|---|---|
| `apps/api` | NestJS 10, TypeScript, Prisma 7, PostgreSQL | Authentication, authorization, accounting/business rules, REST endpoints, reporting, and persistence |
| `apps/web` | Next.js 15.1, React 19, TypeScript, Tailwind CSS | Browser-based accounting and inventory workspace |
| `apps/desktop` | Tauri 2, Vite 6, React 19, React Router | Desktop client, native export-file dialog, and selected offline transaction queue |
| `apps/mobile` | Expo 58, React Native 0.88, TypeScript | Mobile dashboard and selected sales, inventory, customer, report, and transaction workflows |
| `packages/db` | Prisma Client and PostgreSQL adapter | Re-exports the generated Prisma Client |
| `packages/ui` | React, Radix UI, Tailwind helpers, Lucide | Shared UI primitives and Nepal-address/i18n utilities |
| `packages/core` | TypeScript package shell | No exported implementation is present in its current index file |
| `packages/schemas` | TypeScript package shell | No exported implementation is present in its current index file |
| `packages/utils` | TypeScript | Currently contains a logger utility |

The existence of a workspace package does not mean all apps use it for all
shared logic. For example, API Zod validation schemas also live alongside
individual API modules.

## 3. Technologies and libraries

### Server and data

- **Node.js and TypeScript**: repository engine is declared as Node.js
  `26.13.1`; TypeScript is used throughout.
- **NestJS**: modular server framework, controllers, injectable services, and
  dependency injection.
- **Prisma ORM / Prisma Client**: typed database access and schema-driven
  models.
- **PostgreSQL**: primary persistent database. Monetary and quantity columns
  use explicit `Decimal` precision in the Prisma schema.
- **Zod**: request validation in API modules.
- **JWT / Passport**: bearer-token authentication and refresh flows.
- **Argon2**: password hashing; `speakeasy` and `qrcode` support TOTP setup.
- **Multer**: multipart file upload handling.
- **Jest / Supertest**: API unit and HTTP testing dependencies.

### Web and desktop

- **Next.js App Router** and **React** for the web app.
- **Vite** and **React Router** for the desktop frontend.
- **Tailwind CSS**, **Radix UI**, `class-variance-authority`, and
  `tailwind-merge` for styling and UI primitives.
- **Recharts** for charts; **jsPDF** and **xlsx** are used by client-side
  document/export features.
- **Tauri 2 / Rust** wraps the desktop frontend. A native command in the
  current Rust entry point writes exported files using a Windows save-file
  dialog.

### Mobile

- **Expo / React Native** provides the iOS and Android client.
- Expo modules in the manifest include SQLite, SecureStore, Network,
  Notifications, Camera, Document Picker, Image Picker, Print, Sharing, and
  File System.
- The mobile client uses SQLite for cached data and selected offline drafts;
  SecureStore is used for tokens and device identifiers.

### Other server-side libraries present

- `bikram-sambat` and `nepali-date-converter` for BS/AD date handling.
- `xlsx` and `tesseract.js` for spreadsheet and image OCR bank-statement
  parsing.
- `pdf-parse` for PDF text parsing and `qrcode` for QR generation (including
  authentication setup flows).
- `rxjs` and NestJS throttling support.

Redis is present in the Docker Compose file and the root environment template,
but the current `AppModule` does not register a Redis client or Redis-backed
cache/queue. Do not assume Redis is required by the active API flow.

## 4. How a request works

1. A user signs in from a client. The client calls the API under `/v1`, stores
   the access/refresh tokens using the platform's storage, and attaches the
   access token as a bearer token to API calls.
2. NestJS routes the request to a module controller. Controllers use
   validation pipes and, where required, permission and sensitive-step
   decorators.
3. The authenticated request context contains user ID, company ID, permission
   codes, and step-up state. Services scope database reads and writes to that
   company.
4. Services apply domain checks and use Prisma to read or write PostgreSQL.
   Posting accounting documents links their detail lines to vouchers, ledgers,
   tax records, and/or stock movement records as appropriate.
5. API responses return JSON. Clients update their screens and may cache
   selected data locally. On supported clients/workflows, offline records are
   later replayed or converted into server documents.

The API sets a global `/v1` prefix, enables CORS from `CORS_ORIGINS` (with local
development defaults), applies a global throttler configured for 60 requests
per 60 seconds, and registers an audit interceptor. These settings are visible
in [main.ts](../apps/api/src/main.ts) and
[app.module.ts](../apps/api/src/app.module.ts).

## 5. Business workflows

### Company setup and access

- A company owns its users, accounts, parties, items, vouchers, tax codes,
  warehouses, and other operational records.
- Registration provisions the company and initial setup data through the
  auth and account/item seeders. The exact defaults are defined in the current
  registration and seed code, rather than guaranteed by this guide.
- Users can be assigned roles. Roles join to permission codes; the API
  constructs the user's permission set and checks it at protected endpoints.
- Company configuration includes base currency, timezone, fiscal-year start,
  document prefixes/counters, optional lock date, Nepal registration details,
  and print settings.

### Sales and receivables

The data model and UI support customer records, quotations, sales orders,
invoices, returns, taxes, and bill sundries (extra or deducted charges).
Invoices store line quantities/rates, tax details, totals, dates in AD and
optionally BS, party/account links, and inventory location/traceability fields.
Sales documents can ultimately affect customer balances, vouchers, VAT
records, and stock.

### Purchases and payables

Supplier parties, purchase orders, purchase vouchers, purchase returns,
payments, and receipt/payment vouchers form the purchasing and payable
workflows. Purchase order lines track received quantities. Goods receipts,
where configured, record received stock separately from purchase accounting.

### Double-entry accounting

The chart of accounts is hierarchical and categorized as asset, liability,
equity, income, or expense. Vouchers have a type and status, and contain
debit/credit lines associated with accounts and optionally parties, items,
taxes, and inventory locations. Voucher types include sales, purchase,
returns, receipt, payment, journal, opening, reversal, and contra.

Drafting, posting, voiding, and reversing are distinct operations in the API.
The ledger/reporting layer uses posted records; users should not treat an
unposted draft as a final accounting entry.

### Inventory

Items may be goods or services. Inventory records can track stock by
warehouse/bin and optionally batch, lot, expiry, or serial number. The schema
also includes units and conversions, kit/component definitions, reservations,
goods receipts, dispatches, stock counts, movement approvals, and period
closures. `InventorySettings` controls which tracking/workflow options are
enabled; its schema default costing method is `moving_average`.

The warehouse service scopes warehouse and bin CRUD to the user's company,
returns stock aggregates, and avoids deleting locations once referenced by
stock ledger rows (it deactivates them instead).

### Banking and reconciliation

Bank accounts link to asset accounts. Statements contain dated lines and
opening/closing balances. Lines can be matched to posted vouchers or voucher
lines, and the reconciliation models retain sessions, match statuses, and
audit events. The parser accepts delimited text and spreadsheet data, and can
OCR images with Tesseract; parsing errors are returned per row.

### Dates, tax, and reports

- Important transaction records can keep both an AD `DateTime` and a BS date
  string. The API overview documents BS input for vouchers, invoices, expenses,
  bank statements, bank lines, and stock adjustments.
- Company base currency defaults to NPR. Tax code rates and account mappings
  are configurable; the database does not hard-code that every company must
  use a specific tax rate.
- Explicit report endpoints include dashboard statistics/charts, trial
  balance, profit and loss, balance sheet, party aging, and ledger. Web report
  pages also cover cash flow, day book, sales/purchase registers, tax/VAT,
  stock, aging, and summary/ratio views.
- Report export is permission-protected and requires a sensitive step-up in
  the reports controller. The export request is audited.

### Audit, sync, and background processing

- `AuditLog` and `AuditSnapshot` record actor, entity, request metadata, and
  optional before/after snapshots.
- Device, change-log, sync-state, proforma, and idempotency records support
  client/device sync and duplicate-request protection in selected flows.
- The outbox worker polls pending events every five seconds, retries supported
  failures with a backoff, and marks exhausted events failed. In the current
  worker implementation, `report.export` is the recognized event type;
  unsupported event types fail rather than being silently handled.
- PDF jobs have a persisted status model and API endpoints. Actual file
  storage/download behavior depends on the configured deployment and should be
  validated before production use.

## 6. API modules

NestJS currently imports these feature modules:

| Module | Main responsibility |
|---|---|
| `auth` | Registration, login, refresh/logout, profile/company settings, OAuth, TOTP and step-up |
| `users`, `roles` | User administration, roles, and permission assignments |
| `accounts` | Chart of accounts and account seeding |
| `parties` | Customer/supplier master records and statements |
| `items`, `item-groups`, `units` | Item catalogue, groups, and units |
| `taxes`, `bill-sundries`, `sale-types`, `purchase-types`, `payment-methods` | Tax and transaction setup masters |
| `vouchers`, `invoices` | Accounting vouchers and sales invoice flows |
| `quotations`, `sales-orders`, `purchase-orders`, `proforma` | Estimate/order/offline-proforma workflows |
| `inventory`, `warehouses` | Stock operations, warehouse/bin management, counts and related controls |
| `banking` | Bank accounts/statements, parsing, and reconciliation |
| `expenses`, `fiscal-sessions` | Expenses and cash-session workflows |
| `reports` | Dashboard/report calculations and guarded exports |
| `devices`, `sync`, `outbox` | Device enrollment, synchronization, queued events |
| `audit`, `integrity`, `anomaly` | Audit history, journal integrity verification, anomaly alerts |
| `pdf`, `print-studio` | PDF job endpoints and document print configuration |
| `health` | Health endpoint |

The OpenAPI reference is
[openapi.yaml](../apps/api/openapi.yaml); the shorter endpoint reference is
[API_OVERVIEW.md](../apps/api/API_OVERVIEW.md). For exact request behavior,
controllers and DTO schemas are the source of truth.

## 7. Data models

The current Prisma schema contains **82 models and 18 enums**. The following
list explains their roles by domain; use the schema for exact fields,
constraints, indexes, and relations.

### Company, identity, and permissions

- `Company`: tenant profile, localization, fiscal settings, document
  numbering, and relations to company-owned records.
- `User`: company user, password/OAuth identity, status, and TOTP settings.
- `Role`, `Permission`, `RolePermission`, `UserRole`: reusable role-to-
  permission and user-to-role joins.
- `AuthSession`, `BackupCode`: refresh-session metadata and hashed recovery
  codes.

### Accounting, parties, and tax

- `Party`: customer/supplier/both identity and receivable/payable account
  links.
- `ChartOfAccount`: hierarchical account tree and posting/account type flags.
- `TaxCode`, `BillSundry`: tax rates/account mappings and configurable
  additions/deductions on documents.
- `Voucher`, `VoucherLine`, `VoucherAttachment`: accounting header, debit/
  credit lines, and attached-file metadata.
- `Invoice`, `InvoiceItem`, `InvoiceItemTax`, `InvoiceSundry`: invoice header,
  line items, tax breakdowns, and sundries.
- `Expense`: expense data and optional linked voucher/tax/vendor/attachment.
- `VatRegisterLine`: taxable amount and VAT detail by voucher/party/tax code.
- `FiscalSession`: cash drawer/session opening and closing records.
- `PaymentMethod`, `SaleType`, `PurchaseType`: company-specific transaction
  configuration.

### Sales and purchasing documents

- `Quotation`, `QuotationItem`, `QuotationSundry`: quote and its lines/charges.
- `SalesOrder`, `SalesOrderItem`, `SalesOrderSundry`: sales order,
  fulfillment quantities, and charges.
- `PurchaseOrder`, `PurchaseOrderItem`, `PurchaseOrderSundry`: supplier order,
  received quantities, and charges.
- Sales invoices can link to sales orders; purchase orders can link to a
  voucher. A quotation can be associated with sales orders.

### Items and inventory

- `Item`, `ItemGroup`, `Unit`, `ItemUomConversion`: catalogue, grouping, and
  base/alternate unit conversions.
- `ItemTaxCode`: many-to-many item tax-code assignment.
- `InventorySettings`: feature toggles and workflow/costing settings.
- `ItemComponent`: kit/BOM component quantities.
- `Warehouse`, `WarehouseBin`: stock locations.
- `StockLedger`: dated stock in/out movements, location, valuation, and source
  reference.
- `InventoryLayer`: incoming-cost/remaining-quantity layer records.
- `InventoryTrackedStockMaster`: current tracked stock by item/location/
  batch/lot/expiry scope.
- `SerialNumber`, `SerialNumberMovement`: serialized inventory status and
  movement history.
- `StockReservation`: reserved/released/fulfilled quantities, often associated
  with sales orders.
- `GoodsReceipt`, `GoodsReceiptLine`: inbound receiving workflow.
- `StockDispatch`, `StockDispatchLine`: outbound dispatch workflow.
- `InventoryMovementApproval`: approval status and payload for inventory
  movements.
- `InventoryPeriodClose`: period snapshot and close/reopen metadata.
- `StockCount`, `StockCountLine`: physical stock count header and item
  observations.
- `LandedCostAllocation`: extra cost allocation to purchase/inventory lines.

### Banking and reconciliation

- `BankAccount`: bank account mapped to a chart-of-account entry.
- `BankStatement`, `BankStatementLine`, `BankStatementDocument`: statement
  period, imported transactions, and uploaded-source metadata/OCR results.
- `ReconciliationSession`, `ReconciliationMatch`,
  `ReconciliationAuditEvent`: matching workflow, candidate/accepted match
  state, and event history.

### Devices, audit, and asynchronous work

- `Device`, `DeviceUserLink`: company devices and their linked users.
- `ChangeLog`, `SyncState`, `ProformaInvoice`: device change sequence,
  pull-position state, and local/offline draft numbering/conversion.
- `ApiIdempotency`: stored response keyed by company/action/request key.
- `OutboxEvent`: pending/processed/failed event records.
- `PdfJob`: document job state and result/error metadata.
- `AuditLog`, `AuditSnapshot`: actor/action/entity history and snapshots.

### Integrity and anomaly review

- `IntegrityBatch`, `IntegrityRootAnchor`, `IntegrityProtectedRecord`,
  `IntegrityVerification`: period batches, Merkle roots, protected voucher
  hashes/proofs, optional anchor metadata, and verification outcomes.
- `AnomalyModel`, `AnomalyAlert`, `AnomalyReview`: trained model artifacts,
  flagged transactions, and reviewer decisions/history.

### Enums

`UserStatus`, `PartyType`, `CoaType`, `VoucherType`, `VoucherStatus`,
`ItemType`, `AuditActorType`, `ChangeOp`, `OutboxStatus`,
`ReconciliationStatus`, `ReconciliationMatchStatus`,
`IntegrityVerificationStatus`, `AnomalyReviewStatus`, `PdfJobStatus`,
`QuotationStatus`, `SalesOrderStatus`, `PurchaseOrderStatus`, and
`StockCountStatus` provide constrained values for selected states and types.

## 8. Statistical/ML models and algorithms

The repository does not show a hosted LLM integration or a general-purpose AI
assistant. It does contain a few explicit algorithms:

### Transaction anomaly model: Isolation Forest

The API implements its own Isolation Forest in
[isolation-forest.ts](../apps/api/src/modules/anomaly/isolation-forest.ts).
Training in `AnomalyService` uses posted, non-reversal vouchers for one
company and period. It requires at least 20 rows and constructs five numeric
features:

1. `logAmount`: base-10 logarithm of summed voucher debit/credit amounts.
2. `direction`: a simple positive/negative transaction-type indicator.
3. `dayOfWeek`: weekday number from the voucher date.
4. `hourOfDay`: hour from the voucher date.
5. `partyPresent`: whether a party is attached.

The current service configures 200 estimators, up to 256 samples per tree,
seed `42`, and default contamination `0.05`. It persists the artifact and
threshold in `AnomalyModel`, creates alerts for scored transactions, and
allows model activation and alert review. Stored evaluation metadata explicitly
states that labeled evaluation is not used; alerts are decision-support signals,
not proof of fraud.

### Bank-line assignment: Hungarian algorithm

The banking module includes a rectangular minimum-cost Hungarian assignment
implementation (`hungarian.ts`) used by its matching workflow. It is an
optimization algorithm, not a learned model.

### Journal integrity: SHA-256 Merkle tree

The integrity module canonicalizes voucher snapshots, hashes leaves/nodes with
SHA-256, builds Merkle roots, and verifies record/batch proofs. It detects
changes relative to a previously finalized record set; it does not itself
provide an external blockchain or independent trust anchor.

### OCR and parsing

Bank statement image OCR uses the `eng` Tesseract.js language model, followed
by application parsing. CSV text and spreadsheet paths use parsing rules
rather than a trained ML model. OCR output and parsed rows should be reviewed
before importing financial records.

## 9. Client applications and current scope

### Web

The web app is organized around authenticated route groups and includes
dashboard, chart of accounts, customers/vendors, items, sales, returns,
quotations, sales and purchase orders, purchase records, vouchers, inventory
operations, banking, configuration, users, and reports. The route tree is
under `apps/web/src/app`; client API wrappers are under `apps/web/src/lib/api`.

The UI includes BS date inputs, filters, data tables, document editors, chart
components, command palette, theme settings, and unsaved-change handling.
The route tree is evidence that pages exist; it does not by itself prove every
page has complete backend or end-to-end coverage.

### Desktop

The desktop application reuses a React/Vite UI with React Router inside a Tauri
shell. Its API client can queue selected invoice and voucher POST requests in
IndexedDB when offline, then replay them when connectivity returns. Other
requests are not automatically offline-capable unless they opt into that
queue. Do not interpret desktop support as offline parity for every page.

### Mobile

The Expo app uses the shared REST API, stores tokens securely, caches selected
workspace/catalog/report data in SQLite, and supports a limited offline queue
for sales, receipts, and payments via device proformas. It also has selected
inventory, customer, reporting, scanning, and export/share flows.

Known mobile limitations are tracked in
[BACKEND_GAPS.md](../apps/mobile/BACKEND_GAPS.md). Examples include no
server-delivered push notification service, limited report/export coverage,
no mobile transaction attachment upload, and some purchase-return/conversion
workflows that still need parity work. Mobile should be treated as a companion
client, not a complete replacement for web/desktop.

## 10. Repository layout

```text
apps/
  api/          NestJS source, Prisma schema/migrations/seed, tests, OpenAPI
  web/          Next.js routes, components, API clients, date helpers
  desktop/      Vite/React UI, offline client, Tauri/Rust wrapper
  mobile/       Expo/React Native app, SQLite cache, offline sync
packages/
  core/         Shared core package shell
  db/           Prisma client package
  schemas/      Shared schema package shell
  ui/           Shared React component library
  utils/        Utilities
docs/           Product and implementation documentation
infra/docker/   PostgreSQL and Redis development Compose file
```

Useful starting points:

- [Root README](../README.md): high-level setup and scripts.
- [API overview](../apps/api/API_OVERVIEW.md): integration endpoint summary.
- [OpenAPI file](../apps/api/openapi.yaml): API schema reference.
- [Prisma schema](../apps/api/prisma/schema.prisma): database entities and
  relations.
- [Mobile backend gaps](../apps/mobile/BACKEND_GAPS.md): known client
  limitations.

## 11. Local development

### Prerequisites

- Node.js `26.13.1` as declared in the manifests.
- pnpm `10.28.1` (or compatible pnpm 10).
- PostgreSQL 15 or newer; the supplied Compose file uses PostgreSQL 16.
- Rust toolchain for building/running the Tauri desktop shell.
- Android Studio/Xcode as applicable for native mobile builds; Expo Go can be
  used for development where supported.

### Setup

1. Copy the root `.env.example` to `.env` and set a PostgreSQL connection URL
   and strong, separate JWT access/refresh secrets. Configure OAuth variables
   only if those providers are needed.
2. Start the development database if desired:

   ```sh
   docker compose -f .\infra\docker\docker-compose.yml up -d postgres
   ```

3. Install workspace packages and prepare the database:

   ```sh
   pnpm install
   pnpm --filter lekhaly-api exec prisma migrate dev
   pnpm --filter lekhaly-api exec prisma db seed
   ```

4. Run the API and web apps from the repository root in separate terminals:

   ```sh
   pnpm --filter lekhaly-api dev
   pnpm --filter lekhaly-web dev
   ```

   API: `http://localhost:4000/v1`
   Web: `http://localhost:3000`

5. For desktop, run the Vite UI with
   `pnpm --filter lekhaly-desktop dev`, or use the package's Tauri CLI script
   when working on the native shell.
6. For mobile, set `EXPO_PUBLIC_API_URL` in `apps/mobile/.env` to a URL
   reachable from the device (a physical phone cannot normally use its own
   `localhost` to reach the development computer), then run
   `pnpm --filter lekhaly-mobile dev`.

Use the root `pnpm dev` only if you intend to run all workspace packages that
expose a `dev` task. Confirm database migrations and environment settings
before using any seeded or local data.

### Useful commands

| Command | Purpose |
|---|---|
| `pnpm build` | Turborepo build pipeline |
| `pnpm lint` | Turborepo lint pipeline |
| `pnpm test` | Turborepo test pipeline |
| `pnpm --filter lekhaly-api test` | API Jest tests |
| `pnpm --filter lekhaly-api build` | Compile the NestJS API |
| `pnpm --filter lekhaly-mobile typecheck` | Type-check the mobile app |
| `pnpm --filter lekhaly-web build` | Build the Next.js application |
| `pnpm --filter lekhaly-desktop build` | Type-check and build the Vite UI |

The manifests do not define a test script for every frontend package. A
successful build/type-check is not equivalent to end-to-end verification.

## 12. Configuration and deployment notes

Common environment settings are documented in the root `.env.example`:

- `DATABASE_URL`, `API_PORT`, `CORS_ORIGINS`.
- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, with optional JWT issuer/audience.
- `NEXT_PUBLIC_API_BASE_URL`.
- Optional Google, LinkedIn, and Microsoft OAuth credentials/callback URLs.
- `EXPO_PUBLIC_API_URL` is documented separately in
  `apps/mobile/.env.example`.

Never commit real credentials. Use production-grade secrets and HTTPS, narrow
allowed CORS origins, database backups, monitored storage for uploaded files,
and validated migration/restore procedures before production deployment.
Review PDF job output storage and the native Windows export path for the target
deployment environment.

## 13. Implementation boundaries and cautions

- The root README and historical status reports describe broad intended
  functionality; live controllers, services, schemas, and current gap notes
  take precedence when assessing behavior.
- Backend routes and UI pages are not the same thing as complete workflow
  parity. Verify a feature end-to-end for each client.
- There is no single shared TypeScript business-logic implementation across all
  apps evident in the current `core` package.
- No general LLM integration appears in the application dependencies or API
  modules. The anomaly detector is the explicit ML component.
- The Redis container is available for local infrastructure, but no active
  Redis-backed API service is wired in the current module graph.
- Banking OCR, anomaly flags, and automatic match suggestions need human review.
- Tax settings, fiscal-year behavior, and statutory reporting should be
  validated with qualified local accounting/tax professionals before relying on
  the system for filings.
