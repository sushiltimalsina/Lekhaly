ALTER TABLE "Party"
  ADD COLUMN "tdsPayableRuleId" TEXT,
  ADD COLUMN "tdsReceivableRuleId" TEXT;

ALTER TABLE "ChartOfAccount"
  ADD COLUMN "tdsApplicable" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "tdsRuleId" TEXT;

CREATE INDEX "Party_tdsPayableRuleId_idx" ON "Party"("tdsPayableRuleId");
CREATE INDEX "Party_tdsReceivableRuleId_idx" ON "Party"("tdsReceivableRuleId");
CREATE INDEX "ChartOfAccount_tdsRuleId_idx" ON "ChartOfAccount"("tdsRuleId");

ALTER TABLE "Party" ADD CONSTRAINT "Party_tdsPayableRuleId_fkey"
  FOREIGN KEY ("tdsPayableRuleId") REFERENCES "WithholdingTaxRule"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Party" ADD CONSTRAINT "Party_tdsReceivableRuleId_fkey"
  FOREIGN KEY ("tdsReceivableRuleId") REFERENCES "WithholdingTaxRule"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ChartOfAccount" ADD CONSTRAINT "ChartOfAccount_tdsRuleId_fkey"
  FOREIGN KEY ("tdsRuleId") REFERENCES "WithholdingTaxRule"("id") ON DELETE SET NULL ON UPDATE CASCADE;
