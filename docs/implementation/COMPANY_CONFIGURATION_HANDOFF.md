# Company Configuration API handoff

## Profile fields

GET /v1/auth/company requires `masters.read`; PATCH /v1/auth/company requires `masters.write`. The backward-compatible `/auth/company` aliases enforce the same permissions. POST /v1/auth/company/complete-onboarding remains available to the authenticated onboarding user and uses the existing company profile schema. Complete onboarding adds fiscalYearStartMonth and fiscalYearStartDateBs.

- Identity: name, tradeName, legalStructure, ownerName, businessActivity.
- Contact/address: phone, mobileNumber, email, website, country, address, province, district, localLevel, ward, tole.
- Tax: taxRegistrationStatus (unknown, vat_registered, pan_registered, pending, unregistered_business, unregistered_individual, foreign), panNumber, vatNumber, panVatNumber, panRegistrationDate, vatEffectiveDate, taxApplicationReference, taxOfficeCode, taxOfficeCategory, taxOfficeName.
- Legal registration: companyRegistrationNumber, businessRegistrationDate, registrationAuthority, foreignCountryOfIncorp, foreignRegistrationNumber, foreignTaxIdentifier.
- Existing fields such as baseCurrency, timezone, fiscal-year settings, document numbering, and printLogo remain available.

Dates are ISO date-time strings. Web/desktop date-only inputs are converted to midnight UTC. Website accepts HTTP or HTTPS. Existing tax statuses are preserved until explicitly changed.

## Additional registrations

Company profile responses include normalized registrations additively. The configured prefix defaults to /v1:

- GET /auth/company/registrations - masters.read.
- POST /auth/company/registrations - masters.write.
- PATCH /auth/company/registrations/:id - masters.write; partial update, type immutable.
- DELETE /auth/company/registrations/:id - masters.write; UI confirms removal.

Create accepts type, number, optional name, issuingAuthority, issuedAt, expiresAt. Update accepts a non-empty subset of name, number, issuingAuthority, issuedAt, expiresAt. Validation covers required/invalid values and expiry before issue date; duplicate type/number returns 409. The UI surfaces 400, 403, 404, and 409 behavior.

Extra registrations cannot be created atomically in initial onboarding: CompleteCompanyOnboardingSchema has no registrations array, and registration endpoints require authenticated company context. The UI enables these forms after onboarding completes.

Legacy localRegistrationNumber synchronizes with municipal_business; dftqcNumber synchronizes with dftqc on company profile updates. The backend updates the linked legacy row, creates it if absent, or removes it when the legacy value is cleared. The normalized form uses registration endpoints and does not also write legacy fields.

Official IRD office master data is not supplied, so Tax Office is manual. No official names or codes are fabricated.
