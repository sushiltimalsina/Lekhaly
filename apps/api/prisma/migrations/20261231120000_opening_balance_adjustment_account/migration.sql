ALTER TYPE "CoaControlPurpose" ADD VALUE IF NOT EXISTS 'opening_balance_adjustment';

ALTER TABLE "Company"
  ADD COLUMN IF NOT EXISTS "openingBalanceAdjustmentAccountId" TEXT;

DO $$ BEGIN
  ALTER TABLE "Company"
    ADD CONSTRAINT "Company_openingBalanceAdjustmentAccountId_fkey"
    FOREIGN KEY ("openingBalanceAdjustmentAccountId") REFERENCES "ChartOfAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS "Company_openingBalanceAdjustmentAccountId_idx"
  ON "Company"("openingBalanceAdjustmentAccountId");
