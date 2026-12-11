# Company profile and registration API handoff

Backend contract for Copilot's Company Configuration integration. These routes are additive; existing company profile fields and legacy identifiers remain available.

## Company profile

`GET /auth/company` returns the company fields below and an additive `registrations` array. `PATCH /auth/company` accepts the same editable fields as optional properties and returns the updated profile. Unknown fields, including a nested `registrations` property, are not a registration write contract.

Supported fields:

- Identity and base accounting: `id` (read only), `name`, `baseCurrency`, `timezone`, `fiscalYearStartMonth`, `lockDate`, `creditLimitAmount`.
- Document prefixes: `invoicePrefix`, `purchasePrefix`, `salesReturnPrefix`, `purchaseReturnPrefix`, `orderPrefix`, `quotationPrefix`, `purchaseOrderPrefix`, `receiptPrefix`, `paymentPrefix`, `journalPrefix`.
- Document suffixes: `invoiceSuffix`, `purchaseSuffix`, `salesReturnSuffix`, `purchaseReturnSuffix`, `orderSuffix`, `quotationSuffix`, `purchaseOrderSuffix`, `receiptSuffix`, `paymentSuffix`, `journalSuffix`.
- Next numbers: `nextInvoiceNumber`, `nextPurchaseNumber`, `nextSalesReturnNumber`, `nextPurchaseReturnNumber`, `nextOrderNumber`, `nextQuotationNumber`, `nextPurchaseOrderNumber`, `nextReceiptNumber`, `nextPaymentNumber`, `nextJournalNumber`. `printLogo` is also supported. `contraPrefix`, `contraSuffix`, and `nextContraNumber` are not returned or editable through this contract.
- Contact/address: `address`, `phone`, `mobileNumber`, `email`, `ownerName`, `tole`, `province`, `district`, `localLevel`, `ward`.
- Legal/business profile: `legalStructure`, `businessActivity`, `businessRegistrationDate`, `registrationAuthority`, `foreignCountryOfIncorp`, `foreignRegistrationNumber`, `foreignTaxIdentifier`.
- Tax: `panNumber`, `vatNumber`, `panVatNumber`, legacy input alias `panVat`, `taxRegistrationStatus` (`unknown`, `vat_registered`, `pan_registered`, `pending`, `unregistered_business`, `unregistered_individual`, `foreign`), `panRegistrationDate`, `vatEffectiveDate`, `taxApplicationReference`, `taxOfficeCode`, `taxOfficeCategory` (`IRO`, `TSO`, `LTO`, `MTO`), and `taxOfficeName`. If both `panVatNumber` and `panVat` are supplied, `panVatNumber` takes precedence. `panVat` is returned as `panVatNumber` only.
- Legacy registration identifiers: `companyRegistrationNumber`, `localRegistrationNumber`, `dftqcNumber`.
- `onboardingCompleted` is returned, not client-editable through the company patch schema.

Date fields use ISO date-time strings; nullable fields can be cleared with `null`. `baseCurrency` is three characters. Legal structure and activity are strings rather than server enums. Tax-office values are manual metadata; the API does not provide an official IRD office master list.

## Normalized registrations

Routes are authenticated and tenant-scoped through the signed-in user's company.

| Method and path | Permission | Contract |
|---|---|---|
| `GET /auth/company/registrations` | `masters.read` | Returns an array ordered by `type`, then `number`. |
| `POST /auth/company/registrations` | `masters.write` | Body requires `type`, `number`; optional `name`, `issuingAuthority`, `issuedAt`, `expiresAt`. Returns created record. |
| `PATCH /auth/company/registrations/:id` | `masters.write` | Partial update of `name`, `number`, `issuingAuthority`, `issuedAt`, or `expiresAt`; `type` is immutable. Returns updated record. |
| `DELETE /auth/company/registrations/:id` | `masters.write` | Deletes the tenant-owned record; returns `{id, deleted: true}`. |

`type` is a lowercase stable identifier matching `^[a-z][a-z0-9_]{1,49}$`; this permits company-specific identifiers without pretending to enumerate official registration categories. `number` is trimmed, nonempty, and at most 100 characters. Names are at most 120 characters; authorities at most 200. Dates are ISO date-time strings or null. Expiry cannot precede issue date. At least one field is required for PATCH.

The database unique key is `(companyId, type, number)`, so the same number may appear in a different category while an identical category/number pair in one company conflicts with HTTP 409. Invalid body/date order is HTTP 400. Missing or cross-company IDs return HTTP 404. Missing `masters.read`/`masters.write` returns HTTP 403. No `Idempotency-Key` is required; uniqueness makes duplicate category/number creation safe, and concurrent duplicates receive the same 409 conflict.

## Normalized and legacy synchronization

- Migration `20261209100000_company_profile_configuration` backfills a nonblank `localRegistrationNumber` as type `municipal_business` and a nonblank `dftqcNumber` as type `dftqc`.
- `PATCH /auth/company` changing either legacy scalar synchronizes the first normalized row of its mapped type (ordered by oldest `createdAt`) in the same database transaction: create if absent, update its number if present, or remove that first row when cleared. Other rows of the type are retained.
- Normalized registration CRUD does not write back to the legacy scalar fields. `GET /auth/company` returns both representations. Consumers supporting multiple registrations should treat `registrations` as authoritative; the legacy scalar is compatibility data and may not reflect later collection writes.
- `companyRegistrationNumber` remains a separate legacy company-profile scalar; it is not automatically mapped to a normalized type because no approved mapping was supplied.

## Onboarding boundary and contract gap

Public `POST /auth/register` accepts only `companyName`, `name`, `email`, and `password`. Authenticated `POST /auth/company/complete-onboarding` accepts `CompanySchema` plus required `fiscalYearStartMonth` and `fiscalYearStartDateBs`. The legacy `localRegistrationNumber` and `dftqcNumber` scalar inputs are normalized in the same transaction as that company update. The endpoint does not accept an initial registrations array, so additional registrations beyond those two legacy fields require an authenticated company context after account creation/onboarding, using the registration POST route.

If product requires registrations during initial onboarding, the contract needs an explicit registration array, validation/error semantics, and a company-plus-registrations transaction. This is an identified gap, not an implied feature. Copilot should keep onboarding compatible and create registrations after authentication until that contract is separately approved.
