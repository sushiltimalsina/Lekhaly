CREATE TABLE "WithholdingTaxRule" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "appliesTo" TEXT NOT NULL DEFAULT 'payment',
  "direction" TEXT NOT NULL DEFAULT 'withheld_by_company',
  "calculationBase" TEXT NOT NULL DEFAULT 'net_before_vat',
  "rate" DECIMAL(10,4) NOT NULL,
  "threshold" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "effectiveFrom" TIMESTAMP(3) NOT NULL,
  "effectiveTo" TIMESTAMP(3),
  "payableAccountId" TEXT,
  "receivableAccountId" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WithholdingTaxRule_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WithholdingTaxRule_companyId_code_key"
  ON "WithholdingTaxRule"("companyId", "code");
CREATE INDEX "WithholdingTaxRule_companyId_isActive_effectiveFrom_effectiveTo_idx"
  ON "WithholdingTaxRule"("companyId", "isActive", "effectiveFrom", "effectiveTo");

ALTER TABLE "WithholdingTaxRule"
  ADD CONSTRAINT "WithholdingTaxRule_companyId_fkey"
  FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WithholdingTaxRule"
  ADD CONSTRAINT "WithholdingTaxRule_payableAccountId_fkey"
  FOREIGN KEY ("payableAccountId") REFERENCES "ChartOfAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "WithholdingTaxRule"
  ADD CONSTRAINT "WithholdingTaxRule_receivableAccountId_fkey"
  FOREIGN KEY ("receivableAccountId") REFERENCES "ChartOfAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "VoucherLine"
  ADD COLUMN "withholdingRuleId" TEXT,
  ADD COLUMN "withholdingBaseAmount" DECIMAL(14,2);
CREATE INDEX "VoucherLine_withholdingRuleId_idx" ON "VoucherLine"("withholdingRuleId");
ALTER TABLE "VoucherLine"
  ADD CONSTRAINT "VoucherLine_withholdingRuleId_fkey"
  FOREIGN KEY ("withholdingRuleId") REFERENCES "WithholdingTaxRule"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
