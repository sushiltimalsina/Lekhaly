-- Release the legacy type foreign keys before document references are moved.
ALTER TABLE "Invoice" DROP CONSTRAINT IF EXISTS "Invoice_saleTypeId_fkey";
ALTER TABLE "SalesOrder" DROP CONSTRAINT IF EXISTS "SalesOrder_saleTypeId_fkey";
ALTER TABLE "PurchaseOrder" DROP CONSTRAINT IF EXISTS "PurchaseOrder_purchaseTypeId_fkey";
ALTER TABLE "Voucher" DROP CONSTRAINT IF EXISTS "Voucher_purchaseTypeId_fkey";

CREATE TABLE IF NOT EXISTS "TradeType" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "appliesTo" TEXT NOT NULL DEFAULT 'both',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TradeType_pkey" PRIMARY KEY ("id")
);

-- Normalize old VAT labels to one VAT 13% record. Same-named sale and purchase
-- types become Both; types that existed on only one side keep that scope.
WITH raw_types AS (
    SELECT 'sales'::TEXT AS "side", s."id", s."companyId",
           CASE WHEN lower(s."name") = 'vat 13% sales' THEN 'VAT 13%' ELSE s."name" END AS "name",
           s."isActive", s."sortOrder", s."createdAt", s."updatedAt"
    FROM "SaleType" s
    UNION ALL
    SELECT 'purchases'::TEXT AS "side", p."id", p."companyId",
           CASE WHEN lower(p."name") = 'vat 13% purchase' THEN 'VAT 13%' ELSE p."name" END AS "name",
           p."isActive", p."sortOrder", p."createdAt", p."updatedAt"
    FROM "PurchaseType" p
), scoped_types AS (
    SELECT r.*,
           CASE
             WHEN r."name" = 'VAT 13%' THEN 'both'
             WHEN EXISTS (
               SELECT 1 FROM raw_types other_type
               WHERE other_type."companyId" = r."companyId"
                 AND other_type."name" = r."name"
                 AND other_type."side" <> r."side"
             ) THEN 'both'
             ELSE r."side"
           END AS "appliesTo"
    FROM raw_types r
), ranked_types AS (
    SELECT scoped_types.*,
           row_number() OVER (
             PARTITION BY "companyId", "name", "appliesTo"
             ORDER BY CASE WHEN "side" = 'sales' THEN 0 ELSE 1 END, "createdAt", "id"
           ) AS row_number
    FROM scoped_types
)
INSERT INTO "TradeType" ("id", "companyId", "name", "appliesTo", "isActive", "sortOrder", "createdAt", "updatedAt")
SELECT "id", "companyId", "name", "appliesTo", "isActive", "sortOrder", "createdAt", "updatedAt"
FROM ranked_types WHERE row_number = 1
ON CONFLICT DO NOTHING;

CREATE UNIQUE INDEX IF NOT EXISTS "TradeType_companyId_name_appliesTo_key" ON "TradeType"("companyId", "name", "appliesTo");

-- Keep every old document linked to the canonical row selected above.
WITH raw_types AS (
    SELECT 'sales'::TEXT AS "side", s."id", s."companyId",
           CASE WHEN lower(s."name") = 'vat 13% sales' THEN 'VAT 13%' ELSE s."name" END AS "name"
    FROM "SaleType" s
    UNION ALL
    SELECT 'purchases'::TEXT AS "side", p."id", p."companyId",
           CASE WHEN lower(p."name") = 'vat 13% purchase' THEN 'VAT 13%' ELSE p."name" END AS "name"
    FROM "PurchaseType" p
), scoped_types AS (
    SELECT r.*,
           CASE
             WHEN r."name" = 'VAT 13%' THEN 'both'
             WHEN EXISTS (
               SELECT 1 FROM raw_types other_type
               WHERE other_type."companyId" = r."companyId"
                 AND other_type."name" = r."name"
                 AND other_type."side" <> r."side"
             ) THEN 'both'
             ELSE r."side"
           END AS "appliesTo"
    FROM raw_types r
), type_map AS (
    SELECT source."side", source."id" AS "oldId", target."id" AS "newId"
    FROM scoped_types source
    JOIN "TradeType" target
      ON target."companyId" = source."companyId"
     AND target."name" = source."name"
     AND target."appliesTo" = source."appliesTo"
)
UPDATE "Invoice" invoice
SET "saleTypeId" = type_map."newId"
FROM type_map WHERE type_map."side" = 'sales' AND invoice."saleTypeId" = type_map."oldId";

WITH raw_types AS (
    SELECT 'sales'::TEXT AS "side", s."id", s."companyId",
           CASE WHEN lower(s."name") = 'vat 13% sales' THEN 'VAT 13%' ELSE s."name" END AS "name"
    FROM "SaleType" s
    UNION ALL
    SELECT 'purchases'::TEXT AS "side", p."id", p."companyId",
           CASE WHEN lower(p."name") = 'vat 13% purchase' THEN 'VAT 13%' ELSE p."name" END AS "name"
    FROM "PurchaseType" p
), scoped_types AS (
    SELECT r.*,
           CASE WHEN r."name" = 'VAT 13%' THEN 'both'
             WHEN EXISTS (SELECT 1 FROM raw_types x WHERE x."companyId" = r."companyId" AND x."name" = r."name" AND x."side" <> r."side") THEN 'both'
             ELSE r."side" END AS "appliesTo"
    FROM raw_types r
), type_map AS (
    SELECT source."side", source."id" AS "oldId", target."id" AS "newId"
    FROM scoped_types source JOIN "TradeType" target
      ON target."companyId" = source."companyId" AND target."name" = source."name" AND target."appliesTo" = source."appliesTo"
)
UPDATE "SalesOrder" order_row
SET "saleTypeId" = type_map."newId"
FROM type_map WHERE type_map."side" = 'sales' AND order_row."saleTypeId" = type_map."oldId";

WITH raw_types AS (
    SELECT 'sales'::TEXT AS "side", s."id", s."companyId",
           CASE WHEN lower(s."name") = 'vat 13% sales' THEN 'VAT 13%' ELSE s."name" END AS "name"
    FROM "SaleType" s
    UNION ALL
    SELECT 'purchases'::TEXT AS "side", p."id", p."companyId",
           CASE WHEN lower(p."name") = 'vat 13% purchase' THEN 'VAT 13%' ELSE p."name" END AS "name"
    FROM "PurchaseType" p
), scoped_types AS (
    SELECT r.*,
           CASE WHEN r."name" = 'VAT 13%' THEN 'both'
             WHEN EXISTS (SELECT 1 FROM raw_types x WHERE x."companyId" = r."companyId" AND x."name" = r."name" AND x."side" <> r."side") THEN 'both'
             ELSE r."side" END AS "appliesTo"
    FROM raw_types r
), type_map AS (
    SELECT source."side", source."id" AS "oldId", target."id" AS "newId"
    FROM scoped_types source JOIN "TradeType" target
      ON target."companyId" = source."companyId" AND target."name" = source."name" AND target."appliesTo" = source."appliesTo"
)
UPDATE "PurchaseOrder" order_row
SET "purchaseTypeId" = type_map."newId"
FROM type_map WHERE type_map."side" = 'purchases' AND order_row."purchaseTypeId" = type_map."oldId";

WITH raw_types AS (
    SELECT 'sales'::TEXT AS "side", s."id", s."companyId",
           CASE WHEN lower(s."name") = 'vat 13% sales' THEN 'VAT 13%' ELSE s."name" END AS "name"
    FROM "SaleType" s
    UNION ALL
    SELECT 'purchases'::TEXT AS "side", p."id", p."companyId",
           CASE WHEN lower(p."name") = 'vat 13% purchase' THEN 'VAT 13%' ELSE p."name" END AS "name"
    FROM "PurchaseType" p
), scoped_types AS (
    SELECT r.*,
           CASE WHEN r."name" = 'VAT 13%' THEN 'both'
             WHEN EXISTS (SELECT 1 FROM raw_types x WHERE x."companyId" = r."companyId" AND x."name" = r."name" AND x."side" <> r."side") THEN 'both'
             ELSE r."side" END AS "appliesTo"
    FROM raw_types r
), type_map AS (
    SELECT source."side", source."id" AS "oldId", target."id" AS "newId"
    FROM scoped_types source JOIN "TradeType" target
      ON target."companyId" = source."companyId" AND target."name" = source."name" AND target."appliesTo" = source."appliesTo"
)
UPDATE "Voucher" voucher
SET "purchaseTypeId" = type_map."newId"
FROM type_map WHERE type_map."side" = 'purchases' AND voucher."purchaseTypeId" = type_map."oldId";

-- Standard choices for every company already in the database. Idempotent for
-- companies whose trade types were seeded earlier.
INSERT INTO "TradeType" ("id", "companyId", "name", "appliesTo", "isActive", "sortOrder", "createdAt", "updatedAt")
SELECT 'trade-' || md5(company."id" || ':' || defaults."name" || ':' || defaults."appliesTo"), company."id", defaults."name", defaults."appliesTo", true, defaults."sortOrder", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Company" company
CROSS JOIN (VALUES
  ('VAT 13%', 'both', 0),
  ('Exempt Sales', 'sales', 1),
  ('Export Sales', 'sales', 2),
  ('Exempt Purchase', 'purchases', 3),
  ('Import Purchase', 'purchases', 4)
) AS defaults("name", "appliesTo", "sortOrder")
ON CONFLICT ("companyId", "name", "appliesTo") DO NOTHING;

CREATE INDEX IF NOT EXISTS "TradeType_companyId_appliesTo_isActive_idx" ON "TradeType"("companyId", "appliesTo", "isActive");

DROP TABLE IF EXISTS "SaleType";
DROP TABLE IF EXISTS "PurchaseType";
