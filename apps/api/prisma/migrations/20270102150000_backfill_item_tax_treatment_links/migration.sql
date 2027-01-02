-- Older items may have classification assignments only in the join table.
-- Backfill only unambiguous treatment sets; conflicting assignments stay unclassified for review.
UPDATE "Item" AS item
SET "taxTreatment" = assigned."treatment"
FROM (
  SELECT link."itemId", MIN(tax."treatment") AS "treatment"
  FROM "ItemTaxCode" AS link
  JOIN "TaxCode" AS tax ON tax."id" = link."taxCodeId"
  WHERE tax."treatment" IN ('standard', 'exempt', 'zero_rated')
  GROUP BY link."itemId"
  HAVING COUNT(DISTINCT tax."treatment") = 1
) AS assigned
WHERE item."id" = assigned."itemId"
  AND item."taxTreatment" = 'unclassified';