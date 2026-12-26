CREATE TABLE "FixedAsset" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "sourceLineId" TEXT NOT NULL,
  "assetCode" TEXT NOT NULL,
  "assetTag" TEXT,
  "vin" TEXT,
  "assetClass" TEXT,
  "availableForUseAt" TIMESTAMP(3),
  "usefulLifeMonths" INTEGER,
  "depreciationMethod" TEXT NOT NULL DEFAULT 'straight_line',
  "residualValue" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "location" TEXT,
  "custodian" TEXT,
  "status" TEXT NOT NULL DEFAULT 'active',
  "disposedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FixedAsset_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "FixedAsset_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "FixedAsset_sourceLineId_fkey" FOREIGN KEY ("sourceLineId") REFERENCES "VoucherLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE TABLE "FixedAssetActivity" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "assetId" TEXT NOT NULL,
  "activityType" TEXT NOT NULL,
  "effectiveDate" TIMESTAMP(3) NOT NULL,
  "amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "fromLocation" TEXT,
  "toLocation" TEXT,
  "custodian" TEXT,
  "note" TEXT,
  "voucherId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FixedAssetActivity_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "FixedAssetActivity_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "FixedAssetActivity_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "FixedAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "FixedAsset_sourceLineId_key" ON "FixedAsset"("sourceLineId");
CREATE UNIQUE INDEX "FixedAsset_companyId_assetCode_key" ON "FixedAsset"("companyId", "assetCode");
CREATE INDEX "FixedAsset_companyId_status_idx" ON "FixedAsset"("companyId", "status");
CREATE INDEX "FixedAsset_companyId_location_idx" ON "FixedAsset"("companyId", "location");
CREATE INDEX "FixedAssetActivity_companyId_assetId_effectiveDate_idx" ON "FixedAssetActivity"("companyId", "assetId", "effectiveDate");
CREATE INDEX "FixedAssetActivity_companyId_activityType_effectiveDate_idx" ON "FixedAssetActivity"("companyId", "activityType", "effectiveDate");
