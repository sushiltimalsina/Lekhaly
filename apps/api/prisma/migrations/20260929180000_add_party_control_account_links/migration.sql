ALTER TABLE "Party"
  ADD COLUMN "receivableAccountId" TEXT,
  ADD COLUMN "payableAccountId" TEXT;

ALTER TABLE "Party"
  ADD CONSTRAINT "Party_receivableAccountId_fkey"
  FOREIGN KEY ("receivableAccountId") REFERENCES "ChartOfAccount"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Party"
  ADD CONSTRAINT "Party_payableAccountId_fkey"
  FOREIGN KEY ("payableAccountId") REFERENCES "ChartOfAccount"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "Party_receivableAccountId_idx"
  ON "Party"("receivableAccountId");

CREATE INDEX "Party_payableAccountId_idx"
  ON "Party"("payableAccountId");
