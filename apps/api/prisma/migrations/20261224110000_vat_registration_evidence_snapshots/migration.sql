ALTER TABLE "VatRegisterLine"
  ADD COLUMN "companyTaxRegistrationStatusSnapshot" TEXT,
  ADD COLUMN "partyTaxRegistrationStatusSnapshot" TEXT,
  ADD COLUMN "companyPanNumberSnapshot" TEXT,
  ADD COLUMN "companyVatNumberSnapshot" TEXT,
  ADD COLUMN "partyPanNumberSnapshot" TEXT,
  ADD COLUMN "partyVatNumberSnapshot" TEXT,
  ADD COLUMN "transactionTypeSnapshot" TEXT,
  ADD COLUMN "evidenceReferenceSnapshot" TEXT,
  ADD COLUMN "evidenceDateSnapshot" TIMESTAMP(3),
  ADD COLUMN "inputVatCharged" BOOLEAN,
  ADD COLUMN "nonRecoverableVatAmount" DECIMAL(14,2);