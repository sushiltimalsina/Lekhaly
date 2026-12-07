-- Read-only deployment preflight for migration
-- 20260501093000_item_sku_unique_name_duplicate.
-- Run against the intended database before applying migrations. A non-empty
-- result means the unique company/SKU index cannot be created without a
-- deliberate data cleanup. This query makes no changes.
SELECT
  "companyId",
  "sku",
  COUNT(*) AS duplicate_count,
  ARRAY_AGG("id" ORDER BY "id") AS item_ids
FROM "Item"
WHERE "sku" IS NOT NULL
GROUP BY "companyId", "sku"
HAVING COUNT(*) > 1
ORDER BY "companyId", "sku";
