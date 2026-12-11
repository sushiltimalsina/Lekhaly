ALTER TABLE "Voucher"
  ADD COLUMN IF NOT EXISTS "customsDeclarationNo" TEXT,
  ADD COLUMN IF NOT EXISTS "customsDeclarationDate" TIMESTAMP(3);
