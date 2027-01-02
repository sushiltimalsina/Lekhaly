ALTER TABLE "Company"
ADD COLUMN "trackTaxableExemptSales" BOOLEAN NOT NULL DEFAULT false;

UPDATE "Company"
SET "trackTaxableExemptSales" = true
WHERE "taxRegistrationStatus" = 'vat_registered';
