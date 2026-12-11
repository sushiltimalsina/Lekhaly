CREATE TABLE "PartyOpeningBalanceDetail" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "partyId" TEXT NOT NULL,
  "openingVoucherId" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "referenceNo" TEXT NOT NULL,
  "documentDate" TIMESTAMP(3) NOT NULL,
  "dueDate" TIMESTAMP(3) NOT NULL,
  "amount" DECIMAL(14,2) NOT NULL,
  "createdByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PartyOpeningBalanceDetail_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PartyOpeningBalanceDetail_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PartyOpeningBalanceDetail_partyId_fkey" FOREIGN KEY ("partyId") REFERENCES "Party"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PartyOpeningBalanceDetail_openingVoucherId_fkey" FOREIGN KEY ("openingVoucherId") REFERENCES "Voucher"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PartyOpeningBalanceDetail_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "ChartOfAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PartyOpeningBalanceDetail_amount_positive" CHECK ("amount" > 0),
  CONSTRAINT "PartyOpeningBalanceDetail_dueDate_valid" CHECK ("dueDate" >= "documentDate")
);

CREATE UNIQUE INDEX "PartyOpeningBalanceDetail_companyId_partyId_openingVoucherId_accountId_referenceNo_key"
  ON "PartyOpeningBalanceDetail"("companyId", "partyId", "openingVoucherId", "accountId", "referenceNo");
CREATE INDEX "PartyOpeningBalanceDetail_companyId_partyId_dueDate_idx"
  ON "PartyOpeningBalanceDetail"("companyId", "partyId", "dueDate");
CREATE INDEX "PartyOpeningBalanceDetail_companyId_openingVoucherId_accountId_idx"
  ON "PartyOpeningBalanceDetail"("companyId", "openingVoucherId", "accountId");

ALTER TABLE "VoucherSettlementAllocation"
  ADD COLUMN "openingDetailId" TEXT,
  ADD COLUMN "reversedAt" TIMESTAMP(3),
  ADD COLUMN "reversedByUserId" TEXT,
  ADD COLUMN "reversalReason" TEXT,
  ADD COLUMN "reassignmentOfAllocationId" TEXT;

ALTER TABLE "VoucherSettlementAllocation"
  ADD CONSTRAINT "VoucherSettlementAllocation_openingDetailId_fkey"
    FOREIGN KEY ("openingDetailId") REFERENCES "PartyOpeningBalanceDetail"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "VoucherSettlementAllocation_reassignmentOfAllocationId_fkey"
    FOREIGN KEY ("reassignmentOfAllocationId") REFERENCES "VoucherSettlementAllocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "VoucherSettlementAllocation_companyId_openingDetailId_reversedAt_idx"
  ON "VoucherSettlementAllocation"("companyId", "openingDetailId", "reversedAt");
CREATE INDEX "VoucherSettlementAllocation_companyId_reassignmentOfAllocationId_idx"
  ON "VoucherSettlementAllocation"("companyId", "reassignmentOfAllocationId");
