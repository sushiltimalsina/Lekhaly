UPDATE "Party" AS party
SET "receivableAccountId" = account."id"
FROM "ChartOfAccount" AS account
WHERE party."companyId" = account."companyId"
  AND account."code" = '1121'
  AND account."type" = 'asset'
  AND account."isGroup" = false
  AND party."type" IN ('customer', 'both')
  AND party."receivableAccountId" IS NULL;

UPDATE "Party" AS party
SET "payableAccountId" = account."id"
FROM "ChartOfAccount" AS account
WHERE party."companyId" = account."companyId"
  AND account."code" = '3111'
  AND account."type" = 'liability'
  AND account."isGroup" = false
  AND party."type" IN ('supplier', 'both')
  AND party."payableAccountId" IS NULL;
