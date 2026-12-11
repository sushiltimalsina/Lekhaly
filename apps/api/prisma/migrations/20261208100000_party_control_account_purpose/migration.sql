DO $$
BEGIN
  CREATE TYPE "CoaControlPurpose" AS ENUM ('general', 'trade_receivable', 'trade_payable');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "ChartOfAccount"
  ADD COLUMN IF NOT EXISTS "controlPurpose" "CoaControlPurpose" NOT NULL DEFAULT 'general';

UPDATE "ChartOfAccount" account
SET "controlPurpose" = 'trade_receivable'
WHERE account.type = 'asset'
  AND account."isGroup" = false
  AND (account.code = '1121' OR account.id IN (
    SELECT party."receivableAccountId" FROM "Party" party WHERE party."receivableAccountId" IS NOT NULL
  ));

UPDATE "ChartOfAccount" account
SET "controlPurpose" = 'trade_payable'
WHERE account.type = 'liability'
  AND account."isGroup" = false
  AND (account.code = '3111' OR account.id IN (
    SELECT party."payableAccountId" FROM "Party" party WHERE party."payableAccountId" IS NOT NULL
  ));

CREATE INDEX IF NOT EXISTS "ChartOfAccount_companyId_controlPurpose_idx"
  ON "ChartOfAccount"("companyId", "controlPurpose", "isActive", "isPostable");
