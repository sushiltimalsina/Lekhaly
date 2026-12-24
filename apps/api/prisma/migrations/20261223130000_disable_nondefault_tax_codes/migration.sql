UPDATE "TaxCode" AS tax
SET "isActive" = CASE
  WHEN LOWER(BTRIM(tax."name")) = 'vat 13%'
   AND EXISTS (
     SELECT 1 FROM "Company" AS company
     WHERE company."id" = tax."companyId"
       AND company."taxRegistrationStatus" = 'vat_registered'
   )
  THEN TRUE
  ELSE FALSE
END
WHERE LOWER(BTRIM(tax."name")) IN (
  'vat 13%',
  'digital service tax (dst) 2%',
  'excise duty',
  'customs duty (import/export duties)',
  'other indirect taxes/fees'
);