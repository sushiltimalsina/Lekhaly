ALTER TABLE "FixedAsset" ADD COLUMN "taxDepreciationClass" TEXT;
ALTER TABLE "FixedAsset" ADD COLUMN "taxAccelerated" BOOLEAN NOT NULL DEFAULT false;