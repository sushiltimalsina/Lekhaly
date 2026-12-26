ALTER TABLE "FixedAssetActivity"
ADD CONSTRAINT "FixedAssetActivity_voucherId_fkey"
FOREIGN KEY ("voucherId") REFERENCES "Voucher"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
