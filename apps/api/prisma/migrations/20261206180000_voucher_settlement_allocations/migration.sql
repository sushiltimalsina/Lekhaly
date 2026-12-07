CREATE TABLE "VoucherSettlementAllocation" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "sourceVoucherId" TEXT NOT NULL,
  "targetVoucherId" TEXT NOT NULL,
  "partyId" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "amount" DECIMAL(14,2) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "VoucherSettlementAllocation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "VoucherSettlementAllocation_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "VoucherSettlementAllocation_sourceVoucherId_fkey" FOREIGN KEY ("sourceVoucherId") REFERENCES "Voucher"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "VoucherSettlementAllocation_targetVoucherId_fkey" FOREIGN KEY ("targetVoucherId") REFERENCES "Voucher"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "VoucherSettlementAllocation_partyId_fkey" FOREIGN KEY ("partyId") REFERENCES "Party"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "VoucherSettlementAllocation_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "ChartOfAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "VoucherSettlementAllocation_companyId_sourceVoucherId_idx" ON "VoucherSettlementAllocation"("companyId", "sourceVoucherId");
CREATE INDEX "VoucherSettlementAllocation_companyId_targetVoucherId_idx" ON "VoucherSettlementAllocation"("companyId", "targetVoucherId");
CREATE INDEX "VoucherSettlementAllocation_companyId_partyId_accountId_idx" ON "VoucherSettlementAllocation"("companyId", "partyId", "accountId");

ALTER TABLE "VoucherSettlementAllocation" ADD CONSTRAINT "VoucherSettlementAllocation_amount_positive" CHECK ("amount" > 0);
