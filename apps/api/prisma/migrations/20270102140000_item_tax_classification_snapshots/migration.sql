ALTER TABLE "Item"
  ADD COLUMN "taxTreatment" TEXT NOT NULL DEFAULT 'unclassified';

-- Existing item tax-code assignments already express the item's classification.
UPDATE "Item" AS item
SET "taxTreatment" = tax."treatment"
FROM "TaxCode" AS tax
WHERE item."taxCodeId" = tax."id"
  AND tax."treatment" IN ('standard', 'exempt', 'zero_rated');

ALTER TABLE "InvoiceItem"
  ADD COLUMN "taxTreatmentSnapshot" TEXT NOT NULL DEFAULT 'unclassified';

-- Backfill only from the historical InvoiceItemTax snapshot, never from a
-- currently editable TaxCode row. Lines without a saved treatment stay unclassified.
UPDATE "InvoiceItem" AS item_line
SET "taxTreatmentSnapshot" = saved_tax."treatmentSnapshot"
FROM (
  SELECT DISTINCT ON ("invoiceItemId") "invoiceItemId", "treatmentSnapshot"
  FROM "InvoiceItemTax"
  WHERE "treatmentSnapshot" IN ('standard', 'exempt', 'zero_rated')
  ORDER BY "invoiceItemId", "taxCodeId"
) AS saved_tax
WHERE item_line."id" = saved_tax."invoiceItemId";

ALTER TABLE "VatRegisterLine"
  ADD COLUMN "supplyCategorySnapshot" TEXT;
ALTER TABLE "InvoiceItem" ADD COLUMN "supplyCategorySnapshot" TEXT;
