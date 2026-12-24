ALTER TABLE "Company"
ADD COLUMN "tdsEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "tdsPayableAccountId" TEXT,
ADD COLUMN "tdsReceivableAccountId" TEXT;

ALTER TABLE "Company"
ADD CONSTRAINT "Company_tdsPayableAccountId_fkey"
FOREIGN KEY ("tdsPayableAccountId") REFERENCES "ChartOfAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
ADD CONSTRAINT "Company_tdsReceivableAccountId_fkey"
FOREIGN KEY ("tdsReceivableAccountId") REFERENCES "ChartOfAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "Company_tdsPayableAccountId_idx" ON "Company"("tdsPayableAccountId");
CREATE INDEX "Company_tdsReceivableAccountId_idx" ON "Company"("tdsReceivableAccountId");
