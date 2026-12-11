# Transaction standardization

## Pre-implementation gap analysis

The starting point is the December 6, 2026 working tree, which includes
uncommitted sales, purchases, order-editor and order-conversion changes.

| Field or behavior | Sales invoice | Purchase invoice | Sales order | Purchase order | Sales return | Purchase return |
|---|---|---|---|---|---|---|
| Document number and date | Server sequence and BS/AD date; issue date implicit | Server sequence and BS/AD date; supplier reference separate | Server sequence and order date | Server sequence and order date | Server sequence and return date | Server sequence and return date |
| Party and identification | Customer required; live master data | Supplier required; live master data | Customer required; live master data | Supplier required; live master data | UI picks customer and source independently | UI picks supplier and source independently |
| Address and PAN/VAT | Historical snapshots missing | Historical snapshots missing | Optional display | Optional display | Source snapshot unavailable | Source snapshot unavailable |
| Item, description, quantity, unit | Item selection and quantity present; unit mostly display-only | Item selection and quantity present; unit mostly display-only | Item selection and quantity present | Item selection and quantity present | Duplicate item lines indistinguishable after copying | Duplicate item lines indistinguishable after copying |
| Price and discount | Item rate and sundries; incomplete discounts | Item rate and sundries; incomplete discounts | Rate and sundries | Rate and sundries | Copied rates and sundries editable | Copied rates and sundries editable |
| Tax category, code and VAT | Defaults from item; breakdown persisted | Client supplies VAT amounts; recoverability incomplete | Estimate from tax codes | Estimate from tax codes | Recomputed from current item/tax setup | Return could omit original VAT or post to output VAT |
| Gross, net, VAT and total | Server calculates; rounding split across paths | Client prepares voucher; server verifies balance | Estimates | Estimates | Source amounts and prior credits unverified | Source amounts and prior debits unverified |
| Currency and exchange rate | Company currency assumed | Company currency assumed | Missing | Missing | Source currency absent | Source currency absent |
| Settlement and due date | Payment selector and optional due date; receivable posted | Payment metadata; payable posted; no payable due date | Optional payment selector; expected delivery | Optional payment selector; expected delivery | Payment method incorrectly required by editor | No explicit refund choice |
| Location and tracking | Inventory settings and per-line scope | Inventory settings and per-line scope | Per-line scope; reservation integration incomplete | Per-line scope and receipt workflow | Copied scope; restored stock valued at sale price | Copied scope; physical movement assumed |
| HS code and import documentation | Live item HS code visible in detail | Item HS code exists; declaration and recoverability missing | Optional through item master | Optional through item master | Live item HS code | Live item HS code |
| Original invoice, reason and remaining quantity | Outside invoice workflow | Outside invoice workflow | Outside order workflow | Outside order workflow | UI requires source; API keeps free-text reference; reason and quantity cap missing | UI requires source; API keeps free-text reference; reason and quantity cap missing |
| Delivery, terms, notes and attachments | Notes, terms and due date; no structured delivery | Notes and terms; attachment infrastructure exists | Expected delivery and terms | Expected delivery and terms | Notes and terms; original date displayed in due-date field | Notes; supplier credit note fields absent |
| Accounting lifecycle | Draft and post; fiscal controls differ from voucher path | Draft and post; fiscal session and lock enforced | Order conversion creates draft | Order conversion creates draft | Draft and post; source remains unlinked | Draft and post; source remains unlinked |
| Fulfillment and conversion | Draft handoff can lose authoritative dispatch identity | Draft handoff can lose authoritative receipt identity | Source link is one invoice per order | Source link is one invoice per order | Stock restored even when adjustment is financial | Stock removed even when adjustment is financial |

Web and desktop each use shared sales/quotation and purchase editors within
their own application. Each has distinct return editors. Mobile exposes sales,
purchase and order creation, a sales-return form, and online order conversion.
Mobile sales can be saved as offline proformas. Mobile purchase returns are
absent.

## Regulatory basis reviewed

- Rule 17 and the applicable schedules establish the tax invoice format. The
  Nepali rule includes at least the first four harmonized-code digits for
  relevant imported goods. Rule 18 requires authorization for the abbreviated
  retail VAT invoice workflow. [IRD VAT Rules index](https://ird.gov.np/category/valueaddedtaxrules/)
  and [IRD Nepali Rules text](https://ird.gov.np/public/pdf/1511630950.pdf#page=10).
- Rule 20 specifies adjustment-note identity, issuance date, party details,
  the original invoice, reason, and value and tax adjustments. Rule 21
  addresses NPR presentation for qualifying foreign-currency consideration.
  Rule 23 concerns tax records. [IRD English translation](https://ird.gov.np/public/pdf/1670853212.pdf#page=13).
- The IRD publishes separate electronic-billing and CBMS notices and special
  invoice formats for certain 2083 charges. Those obligations depend on the
  taxpayer and transaction. [IRD electronic billing notice](https://ird.gov.np/content/13488/cbms-notice-01-04/)
  and [IRD 2083 invoice format notice](https://ird.gov.np/content/13577/public-notice-regarding-format-of-invoice/).
- Revenue recognition, inventory acquisition and cost, financial instruments,
  and foreign exchange are accounting requirements. Document UI fields such as
  order expected delivery, approvals and credit due dates are business controls.
  Framework applicability varies across full NFRS, SMEs and micro entities.
  [Accounting Standards Board](https://asbnepal.gov.np/) and [ICAN NFRS effective dates](https://en.ican.org.np/_browsable/file/resouces/Effective_date_of_NFRS%2C_NAS_and_NSAs_updated_29_September_2024_V_2.pdf).

## Implemented changes and verification

The work is on branch `codex/transaction-standardization`. The implementation
standardizes the six transaction workflows while keeping invoice/voucher,
order, inventory and tax posting in their existing services.

### Six transaction workflows

- **Sales invoice** uses the shared web/desktop editor for customer, date,
  payment metadata, item descriptions, unit, quantity, price, discount, active
  tax-code selection, tax totals, notes, terms and fulfillment location. The
  server calculates amounts, checks company scope and fiscal controls, stores
  issuer/party/item snapshots, and avoids a second stock movement when the
  invoice references a posted dispatch. Posted inventory sales use recorded
  inventory cost for cost of sales.
- **Purchase invoice** uses the shared web/desktop editor for supplier,
  internal voucher sequence, external supplier invoice number/date or an
  explicit alternative-document reference, payment metadata, item/account,
  discount, tax selection, VAT recovery percentage, and optional goods-receipt
  link. Server posting separates recoverable and non-recoverable VAT, validates
  duplicate supplier invoice references, and avoids repeating a linked receipt.
- **Sales order** and **purchase order** retain draft commercial status and do
  not post a ledger or tax entry. Their forms validate the party and line
  quantities, calculate tax estimates from active company tax codes, retain
  delivery/terms/location metadata, and show order fulfilment. Conversion links
  the invoice or receipt to the source order and checks remaining quantities.
- **Sales return** and **purchase return** inherit party, currency, line prices,
  discounts and tax treatment from a posted source invoice. Return quantity is
  capped against previously posted returns under a company-level posting lock.
  Reason, source line, return mode and return date are captured. Stock movement
  happens only for physical returns; financial-only adjustments have no stock
  entry. Sales credit notes reverse output VAT and restore stock at original
  cost where requested. Purchase returns require supplier credit-note evidence
  when a VAT adjustment is posted and reverse only the recoverable input VAT
  originally claimed.

Web and desktop return pages provide physical and financial-only workflows.
Mobile supports online sales invoices, orders and financial-only sales return
drafts. Mobile does not post returns or handle purchase returns. Offline mobile
return creation is disabled so a return cannot bypass the source and quantity
checks.

### Technical changes

- Prisma records source invoice/line links, return reasons and stock modes,
  dispatch/receipt links, supplier credit-note evidence, VAT recovery splits,
  currency code and historical party/issuer/item snapshots.
- Migrations add order links and entry fields and source-linked return fields.
  The return migration is additive and preserves existing transaction rows.
- Shared transaction helpers centralize return allocation, posting locks,
  fulfilled quantities, document snapshots and purchase VAT allocation.
- API routes expose invoice and voucher print views under the existing PDF
  export permission and step-up check. Web and desktop print actions use those
  routes. The print output includes adjustment-note identity, source invoice,
  reason, item/tax values and historical party details.
- API and OpenAPI schemas were updated for the new return and supplier evidence
  fields. The tax summary reads persisted VAT register lines for new records,
  including signed adjustment values.

### Verification results

- `pnpm --filter lekhaly-api exec tsc --noEmit` passed.
- Web, desktop and mobile TypeScript checks passed.
- `pnpm --filter lekhaly-web build` passed.
- `pnpm --filter lekhaly-desktop build` passed.
- The API Jest suite passed 90 tests across 22 suites. Four PostgreSQL tests
  are run separately and passed against an isolated local verification database.
  They cover balanced posting, serialized concurrent sales returns, fiscal
  locks, supplier VAT reversal, duplicate references and receipt/dispatch
  movement deduplication.
- Initial sandbox build attempts failed because Next.js and Vite could not
  spawn workers. Builds passed when run with process spawning enabled.
- Lint was not run because the repository's Next lint command opens an
  interactive first-run configuration prompt. No lint configuration was
  selected or written.

### Remaining limits and policy decisions

- Foreign currency code can be stored and inherited on returns, but this work
  does not implement exchange-rate conversion, realized/unrealized FX gains or
  losses, or NPR statutory presentation for foreign-currency consideration.
- This does not implement NFRS 15 performance obligations or deferred revenue,
  automatic advance-receipt application, exchange-rate accounting, landed-cost
  capitalization, customs declaration capture, or a full supplier/customer
  refund settlement workflow. Those require existing accounting policy and
  workflow decisions beyond the available transaction models.
- Batch, serial, expiry and condition capture for return lines is surfaced as
  available form context where supported by the existing inventory APIs, but
  serial-by-serial disposition and damaged/expired quarantine are not a complete
  end-to-end return workflow.
- Mobile purchase returns remain unsupported. Mobile sales returns are drafts
  only and require an online source invoice.
- The regulator's notices and the applicable NFRS/NAS framework depend on the
  taxpayer, transaction and entity eligibility. The implementation provides
  configurable business fields and records; it does not certify a user's
  statutory filing or invoice-format eligibility. CBMS transmission is outside
  this implementation.
- The test database was synchronized to the current Prisma model after the
  committed migration chain exposed unrelated pre-existing schema drift. The
  migration chain itself was deployed before the sync; production deployment
  must run the new migrations through the normal release process and verify
  the target database's existing migration history before posting transactions.
