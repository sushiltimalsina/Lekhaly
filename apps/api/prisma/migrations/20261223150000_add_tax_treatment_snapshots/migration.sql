ALTER TABLE "TaxCode"
  ADD COLUMN "treatment" TEXT NOT NULL DEFAULT 'standard',
  ADD COLUMN "legalReference" TEXT;

ALTER TABLE "WithholdingTaxRule"
  ADD COLUMN "triggerEvent" TEXT NOT NULL DEFAULT 'payment',
  ADD COLUMN "legalReference" TEXT,
  ADD COLUMN "applicableCategories" JSONB;

ALTER TABLE "Invoice"
  ADD COLUMN "supplyType" TEXT NOT NULL DEFAULT 'domestic',
  ADD COLUMN "supplyEvidenceReference" TEXT;

ALTER TABLE "InvoiceItemTax"
  ADD COLUMN "rateSnapshot" DECIMAL(10,4) NOT NULL DEFAULT 0,
  ADD COLUMN "treatmentSnapshot" TEXT NOT NULL DEFAULT 'standard',
  ADD COLUMN "nameSnapshot" TEXT;

ALTER TABLE "VoucherLine"
  ADD COLUMN "withholdingRateSnapshot" DECIMAL(10,4),
  ADD COLUMN "withholdingCodeSnapshot" TEXT,
  ADD COLUMN "withholdingDirectionSnapshot" TEXT,
  ADD COLUMN "withholdingCalculationBaseSnapshot" TEXT,
  ADD COLUMN "withholdingNameSnapshot" TEXT,
  ADD COLUMN "withholdingLegalReferenceSnapshot" TEXT;

ALTER TABLE "VatRegisterLine"
  ADD COLUMN "rateSnapshot" DECIMAL(10,4),
  ADD COLUMN "treatmentSnapshot" TEXT,
  ADD COLUMN "taxCodeNameSnapshot" TEXT;

UPDATE "InvoiceItemTax" t
SET "rateSnapshot" = c."rate", "treatmentSnapshot" = c."treatment", "nameSnapshot" = c."name"
FROM "TaxCode" c WHERE c."id" = t."taxCodeId";

UPDATE "VatRegisterLine" v
SET "rateSnapshot" = c."rate", "treatmentSnapshot" = c."treatment", "taxCodeNameSnapshot" = c."name"
FROM "TaxCode" c WHERE c."id" = v."taxCodeId";

UPDATE "VoucherLine" l
SET "withholdingRateSnapshot" = r."rate", "withholdingCodeSnapshot" = r."code", "withholdingDirectionSnapshot" = r."direction",
    "withholdingCalculationBaseSnapshot" = r."calculationBase",
    "withholdingNameSnapshot" = r."name", "withholdingLegalReferenceSnapshot" = r."legalReference"
FROM "WithholdingTaxRule" r WHERE r."id" = l."withholdingRuleId";
