ALTER TABLE "VoucherLine"
  ADD COLUMN "withholdingConfirmed" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "withholdingCertificateReference" VARCHAR(120);
