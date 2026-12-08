ALTER TYPE "TaxRegistrationStatus" ADD VALUE IF NOT EXISTS 'pending';

ALTER TABLE "Company"
  ADD COLUMN "legalStructure" TEXT,
  ADD COLUMN "businessActivity" TEXT,
  ADD COLUMN "businessRegistrationDate" TIMESTAMP(3),
  ADD COLUMN "registrationAuthority" TEXT,
  ADD COLUMN "foreignCountryOfIncorp" TEXT,
  ADD COLUMN "foreignRegistrationNumber" TEXT,
  ADD COLUMN "foreignTaxIdentifier" TEXT,
  ADD COLUMN "panRegistrationDate" TIMESTAMP(3),
  ADD COLUMN "vatEffectiveDate" TIMESTAMP(3),
  ADD COLUMN "taxApplicationReference" TEXT,
  ADD COLUMN "taxOfficeCode" TEXT,
  ADD COLUMN "taxOfficeCategory" TEXT,
  ADD COLUMN "taxOfficeName" TEXT;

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
