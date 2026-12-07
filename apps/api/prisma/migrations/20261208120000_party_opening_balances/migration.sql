ALTER TYPE "CoaControlPurpose" ADD VALUE IF NOT EXISTS 'customer_advance';
ALTER TYPE "CoaControlPurpose" ADD VALUE IF NOT EXISTS 'supplier_advance';

ALTER TABLE "Voucher"
  ADD COLUMN IF NOT EXISTS "documentExchangeRate" DECIMAL(18,8) NOT NULL DEFAULT 1;

ALTER TABLE "Party"
  ADD COLUMN IF NOT EXISTS "openingVoucherId" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Party_openingVoucherId_key'
  ) THEN
    ALTER TABLE "Party"
      ADD CONSTRAINT "Party_openingVoucherId_key" UNIQUE ("openingVoucherId");
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Party_openingVoucherId_fkey'
  ) THEN
    ALTER TABLE "Party"
      ADD CONSTRAINT "Party_openingVoucherId_fkey"
      FOREIGN KEY ("openingVoucherId") REFERENCES "Voucher"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
