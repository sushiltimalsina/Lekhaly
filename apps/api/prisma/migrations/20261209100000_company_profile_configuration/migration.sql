ALTER TYPE "TaxRegistrationStatus" ADD VALUE IF NOT EXISTS 'pending';

ALTER TABLE "Company"
  ADD COLUMN IF NOT EXISTS "legalStructure" TEXT,
  ADD COLUMN IF NOT EXISTS "businessActivity" TEXT,
  ADD COLUMN IF NOT EXISTS "businessRegistrationDate" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "registrationAuthority" TEXT,
  ADD COLUMN IF NOT EXISTS "foreignCountryOfIncorp" TEXT,
  ADD COLUMN IF NOT EXISTS "foreignRegistrationNumber" TEXT,
  ADD COLUMN IF NOT EXISTS "foreignTaxIdentifier" TEXT,
  ADD COLUMN IF NOT EXISTS "panRegistrationDate" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "vatEffectiveDate" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "taxApplicationReference" TEXT,
  ADD COLUMN IF NOT EXISTS "taxOfficeCode" TEXT,
  ADD COLUMN IF NOT EXISTS "taxOfficeCategory" TEXT,
  ADD COLUMN IF NOT EXISTS "taxOfficeName" TEXT;

CREATE TABLE "CompanyRegistration" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "name" TEXT,
  "number" TEXT NOT NULL,
  "issuingAuthority" TEXT,
  "issuedAt" TIMESTAMP(3),
  "expiresAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CompanyRegistration_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CompanyRegistration_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "CompanyRegistration_companyId_type_number_key" ON "CompanyRegistration"("companyId", "type", "number");
CREATE INDEX "CompanyRegistration_companyId_type_idx" ON "CompanyRegistration"("companyId", "type");

INSERT INTO "CompanyRegistration" ("id", "companyId", "type", "number", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, "id", 'municipal_business', "localRegistrationNumber", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Company" WHERE NULLIF(BTRIM("localRegistrationNumber"), '') IS NOT NULL
ON CONFLICT ("companyId", "type", "number") DO NOTHING;

INSERT INTO "CompanyRegistration" ("id", "companyId", "type", "number", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, "id", 'dftqc', "dftqcNumber", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Company" WHERE NULLIF(BTRIM("dftqcNumber"), '') IS NOT NULL
ON CONFLICT ("companyId", "type", "number") DO NOTHING;
