CREATE TABLE "PartyAdvanceApplication" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "partyId" TEXT NOT NULL,
    "applicationVoucherId" TEXT NOT NULL,
    "targetVoucherId" TEXT NOT NULL,
    "openingDetailId" TEXT,
    "advanceAccountId" TEXT NOT NULL,
    "controlAccountId" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reversedAt" TIMESTAMP(3),
    "reversedByUserId" TEXT,
    "reversalReason" TEXT,
    "reversalVoucherId" TEXT,
    CONSTRAINT "PartyAdvanceApplication_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PartyAdvanceApplication_companyId_partyId_createdAt_idx"
    ON "PartyAdvanceApplication"("companyId", "partyId", "createdAt");
CREATE INDEX "PartyAdvanceApplication_companyId_applicationVoucherId_reversedAt_idx"
    ON "PartyAdvanceApplication"("companyId", "applicationVoucherId", "reversedAt");
CREATE INDEX "PartyAdvanceApplication_companyId_targetVoucherId_controlAccountId_reversedAt_idx"
    ON "PartyAdvanceApplication"("companyId", "targetVoucherId", "controlAccountId", "reversedAt");
CREATE INDEX "PartyAdvanceApplication_companyId_applicationVoucherId_targetVoucherId_idx"
    ON "PartyAdvanceApplication"("companyId", "applicationVoucherId", "targetVoucherId");

ALTER TABLE "PartyAdvanceApplication"
    ADD CONSTRAINT "PartyAdvanceApplication_companyId_fkey"
    FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PartyAdvanceApplication"
    ADD CONSTRAINT "PartyAdvanceApplication_partyId_fkey"
    FOREIGN KEY ("partyId") REFERENCES "Party"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PartyAdvanceApplication"
    ADD CONSTRAINT "PartyAdvanceApplication_applicationVoucherId_fkey"
    FOREIGN KEY ("applicationVoucherId") REFERENCES "Voucher"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PartyAdvanceApplication"
    ADD CONSTRAINT "PartyAdvanceApplication_targetVoucherId_fkey"
    FOREIGN KEY ("targetVoucherId") REFERENCES "Voucher"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PartyAdvanceApplication"
    ADD CONSTRAINT "PartyAdvanceApplication_advanceAccountId_fkey"
    FOREIGN KEY ("advanceAccountId") REFERENCES "ChartOfAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PartyAdvanceApplication"
    ADD CONSTRAINT "PartyAdvanceApplication_controlAccountId_fkey"
    FOREIGN KEY ("controlAccountId") REFERENCES "ChartOfAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PartyAdvanceApplication"
    ADD CONSTRAINT "PartyAdvanceApplication_reversalVoucherId_fkey"
    FOREIGN KEY ("reversalVoucherId") REFERENCES "Voucher"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PartyAdvanceApplication"
    ADD CONSTRAINT "PartyAdvanceApplication_openingDetailId_fkey"
    FOREIGN KEY ("openingDetailId") REFERENCES "PartyOpeningBalanceDetail"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
