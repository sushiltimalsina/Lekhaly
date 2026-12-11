CREATE TYPE "TaxRegistrationStatus" AS ENUM (
  'unknown',
  'vat_registered',
  'pan_registered',
  'unregistered_business',
  'unregistered_individual',
  'foreign'
);

CREATE TYPE "ItemOrigin" AS ENUM ('unknown', 'domestic', 'imported');

ALTER TABLE "Company"
  ADD COLUMN "taxRegistrationStatus" "TaxRegistrationStatus" NOT NULL DEFAULT 'unknown';
ALTER TABLE "Party"
  ADD COLUMN "taxRegistrationStatus" "TaxRegistrationStatus" NOT NULL DEFAULT 'unknown',
  ADD COLUMN "creditDays" INTEGER;
ALTER TABLE "Item"
  ADD COLUMN "origin" "ItemOrigin" NOT NULL DEFAULT 'unknown';
ALTER TABLE "Voucher"
  ADD COLUMN "dueDate" TIMESTAMP(3),
  ADD COLUMN "dueDateBs" TEXT;

-- Only explicit VAT-number fields are used to preserve legacy registration
-- status. PAN-only records remain unknown until a user classifies them.
UPDATE "Company"
SET "taxRegistrationStatus" = 'vat_registered'
WHERE NULLIF(BTRIM("vatNumber"), '') IS NOT NULL;
UPDATE "Party"
SET "taxRegistrationStatus" = 'vat_registered'
WHERE NULLIF(BTRIM("vatNumber"), '') IS NOT NULL;

CREATE INDEX "Party_companyId_taxRegistrationStatus_idx"
  ON "Party"("companyId", "taxRegistrationStatus");
CREATE INDEX "Item_companyId_origin_idx"
  ON "Item"("companyId", "origin");
