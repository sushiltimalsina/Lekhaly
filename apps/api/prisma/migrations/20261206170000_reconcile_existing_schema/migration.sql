-- CreateEnum
DO $migration$
BEGIN
  CREATE TYPE "StockCountStatus" AS ENUM ('draft', 'in_progress', 'completed', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL;
END
$migration$;

-- AlterTable
ALTER TABLE "BillSundry" ADD COLUMN IF NOT EXISTS "sortOrder" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "GoodsReceipt" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "InventoryMovementApproval" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "InventoryPeriodClose" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "InventoryTrackedStockMaster" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN IF NOT EXISTS "paymentMethodId" TEXT,
ADD COLUMN IF NOT EXISTS "saleTypeId" TEXT;

-- AlterTable
ALTER TABLE "InvoiceItem" ADD COLUMN IF NOT EXISTS "landedCostAmount" DECIMAL(14,2);

-- AlterTable
ALTER TABLE "Item" ADD COLUMN IF NOT EXISTS "isKit" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS "isSerialized" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS "minStockLevel" DECIMAL(14,2),
ADD COLUMN IF NOT EXISTS "reorderQty" DECIMAL(14,2),
ADD COLUMN IF NOT EXISTS "trackInventory" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "ItemGroup" ADD COLUMN IF NOT EXISTS "sortOrder" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "PurchaseOrder" ADD COLUMN IF NOT EXISTS "purchaseTypeId" TEXT;

-- AlterTable
ALTER TABLE "Role" ADD COLUMN IF NOT EXISTS "sortOrder" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "StockDispatch" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "StockReservation" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "TaxCode" ADD COLUMN IF NOT EXISTS "sortOrder" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Unit" ADD COLUMN IF NOT EXISTS "sortOrder" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Warehouse" ADD COLUMN IF NOT EXISTS "sortOrder" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "WarehouseBin" ADD COLUMN IF NOT EXISTS "sortOrder" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE IF NOT EXISTS "ItemComponent" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "parentId" TEXT NOT NULL,
    "componentId" TEXT NOT NULL,
    "qty" DECIMAL(14,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ItemComponent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "SerialNumber" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "serialNo" TEXT NOT NULL,
    "warehouseId" TEXT,
    "binId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'available',
    "purchaseInvoiceId" TEXT,
    "salesInvoiceId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SerialNumber_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "PaymentMethod" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentMethod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "SaleType" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SaleType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "PurchaseType" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PurchaseType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "StockCount" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "reference" TEXT,
    "warehouseId" TEXT,
    "countDate" TIMESTAMP(3) NOT NULL,
    "countDateBs" TEXT,
    "status" "StockCountStatus" NOT NULL DEFAULT 'draft',
    "memo" TEXT,
    "createdByUserId" TEXT,
    "completedAt" TIMESTAMP(3),
    "adjustmentVoucherId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StockCount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "StockCountLine" (
    "id" TEXT NOT NULL,
    "stockCountId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "binId" TEXT,
    "systemQty" DECIMAL(14,2) NOT NULL,
    "countedQty" DECIMAL(14,2),
    "variance" DECIMAL(14,2),
    "batchNo" TEXT,
    "lotNo" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockCountLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "LandedCostAllocation" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "expenseVoucherId" TEXT NOT NULL,
    "purchaseVoucherLineId" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LandedCostAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ItemComponent_parentId_idx" ON "ItemComponent"("parentId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ItemComponent_componentId_idx" ON "ItemComponent"("componentId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "SerialNumber_companyId_status_idx" ON "SerialNumber"("companyId", "status");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "SerialNumber_itemId_serialNo_key" ON "SerialNumber"("itemId", "serialNo");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "PaymentMethod_companyId_name_key" ON "PaymentMethod"("companyId", "name");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "SaleType_companyId_name_key" ON "SaleType"("companyId", "name");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "PurchaseType_companyId_name_key" ON "PurchaseType"("companyId", "name");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "StockCount_companyId_status_idx" ON "StockCount"("companyId", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "StockCount_companyId_countDate_idx" ON "StockCount"("companyId", "countDate");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "StockCountLine_stockCountId_itemId_idx" ON "StockCountLine"("stockCountId", "itemId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "LandedCostAllocation_companyId_expenseVoucherId_idx" ON "LandedCostAllocation"("companyId", "expenseVoucherId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "LandedCostAllocation_purchaseVoucherLineId_idx" ON "LandedCostAllocation"("purchaseVoucherLineId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AnomalyAlert_companyId_status_detectedAt_idx" ON "AnomalyAlert"("companyId", "status", "detectedAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AnomalyAlert_companyId_severity_detectedAt_idx" ON "AnomalyAlert"("companyId", "severity", "detectedAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AnomalyModel_companyId_status_activatedAt_idx" ON "AnomalyModel"("companyId", "status", "activatedAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AnomalyReview_companyId_status_idx" ON "AnomalyReview"("companyId", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "IntegrityProtectedRecord_companyId_voucherId_idx" ON "IntegrityProtectedRecord"("companyId", "voucherId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "IntegrityVerification_companyId_verifiedAt_idx" ON "IntegrityVerification"("companyId", "verifiedAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "IntegrityVerification_batchId_verifiedAt_idx" ON "IntegrityVerification"("batchId", "verifiedAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "IntegrityVerification_voucherId_verifiedAt_idx" ON "IntegrityVerification"("voucherId", "verifiedAt");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Item_companyId_name_key" ON "Item"("companyId", "name");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ReconciliationMatch_sessionId_status_idx" ON "ReconciliationMatch"("sessionId", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ReconciliationSession_companyId_createdAt_idx" ON "ReconciliationSession"("companyId", "createdAt");

-- AddForeignKey
DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ItemComponent_companyId_fkey' AND conrelid = '"ItemComponent"'::regclass) THEN
    ALTER TABLE "ItemComponent" ADD CONSTRAINT "ItemComponent_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END
$migration$;

-- AddForeignKey
DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ItemComponent_parentId_fkey' AND conrelid = '"ItemComponent"'::regclass) THEN
    ALTER TABLE "ItemComponent" ADD CONSTRAINT "ItemComponent_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Item"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END
$migration$;

-- AddForeignKey
DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ItemComponent_componentId_fkey' AND conrelid = '"ItemComponent"'::regclass) THEN
    ALTER TABLE "ItemComponent" ADD CONSTRAINT "ItemComponent_componentId_fkey" FOREIGN KEY ("componentId") REFERENCES "Item"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END
$migration$;

-- AddForeignKey
DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SerialNumber_companyId_fkey' AND conrelid = '"SerialNumber"'::regclass) THEN
    ALTER TABLE "SerialNumber" ADD CONSTRAINT "SerialNumber_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END
$migration$;

-- AddForeignKey
DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SerialNumber_itemId_fkey' AND conrelid = '"SerialNumber"'::regclass) THEN
    ALTER TABLE "SerialNumber" ADD CONSTRAINT "SerialNumber_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END
$migration$;

-- AddForeignKey
DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SerialNumber_warehouseId_fkey' AND conrelid = '"SerialNumber"'::regclass) THEN
    ALTER TABLE "SerialNumber" ADD CONSTRAINT "SerialNumber_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END
$migration$;

-- AddForeignKey
DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SerialNumber_binId_fkey' AND conrelid = '"SerialNumber"'::regclass) THEN
    ALTER TABLE "SerialNumber" ADD CONSTRAINT "SerialNumber_binId_fkey" FOREIGN KEY ("binId") REFERENCES "WarehouseBin"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END
$migration$;

-- AddForeignKey
DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SerialNumber_purchaseInvoiceId_fkey' AND conrelid = '"SerialNumber"'::regclass) THEN
    ALTER TABLE "SerialNumber" ADD CONSTRAINT "SerialNumber_purchaseInvoiceId_fkey" FOREIGN KEY ("purchaseInvoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END
$migration$;

-- AddForeignKey
DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SerialNumber_salesInvoiceId_fkey' AND conrelid = '"SerialNumber"'::regclass) THEN
    ALTER TABLE "SerialNumber" ADD CONSTRAINT "SerialNumber_salesInvoiceId_fkey" FOREIGN KEY ("salesInvoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END
$migration$;

-- AddForeignKey
DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Invoice_paymentMethodId_fkey' AND conrelid = '"Invoice"'::regclass) THEN
    ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_paymentMethodId_fkey" FOREIGN KEY ("paymentMethodId") REFERENCES "PaymentMethod"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END
$migration$;

-- AddForeignKey
DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Invoice_saleTypeId_fkey' AND conrelid = '"Invoice"'::regclass) THEN
    ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_saleTypeId_fkey" FOREIGN KEY ("saleTypeId") REFERENCES "SaleType"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END
$migration$;

-- AddForeignKey
DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PurchaseOrder_purchaseTypeId_fkey' AND conrelid = '"PurchaseOrder"'::regclass) THEN
    ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_purchaseTypeId_fkey" FOREIGN KEY ("purchaseTypeId") REFERENCES "PurchaseType"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END
$migration$;

-- AddForeignKey
DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PaymentMethod_companyId_fkey' AND conrelid = '"PaymentMethod"'::regclass) THEN
    ALTER TABLE "PaymentMethod" ADD CONSTRAINT "PaymentMethod_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END
$migration$;

-- AddForeignKey
DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SaleType_companyId_fkey' AND conrelid = '"SaleType"'::regclass) THEN
    ALTER TABLE "SaleType" ADD CONSTRAINT "SaleType_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END
$migration$;

-- AddForeignKey
DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PurchaseType_companyId_fkey' AND conrelid = '"PurchaseType"'::regclass) THEN
    ALTER TABLE "PurchaseType" ADD CONSTRAINT "PurchaseType_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END
$migration$;

-- AddForeignKey
DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StockCount_companyId_fkey' AND conrelid = '"StockCount"'::regclass) THEN
    ALTER TABLE "StockCount" ADD CONSTRAINT "StockCount_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END
$migration$;

-- AddForeignKey
DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StockCount_warehouseId_fkey' AND conrelid = '"StockCount"'::regclass) THEN
    ALTER TABLE "StockCount" ADD CONSTRAINT "StockCount_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END
$migration$;

-- AddForeignKey
DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StockCount_createdByUserId_fkey' AND conrelid = '"StockCount"'::regclass) THEN
    ALTER TABLE "StockCount" ADD CONSTRAINT "StockCount_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END
$migration$;

-- AddForeignKey
DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StockCountLine_stockCountId_fkey' AND conrelid = '"StockCountLine"'::regclass) THEN
    ALTER TABLE "StockCountLine" ADD CONSTRAINT "StockCountLine_stockCountId_fkey" FOREIGN KEY ("stockCountId") REFERENCES "StockCount"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END
$migration$;

-- AddForeignKey
DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StockCountLine_itemId_fkey' AND conrelid = '"StockCountLine"'::regclass) THEN
    ALTER TABLE "StockCountLine" ADD CONSTRAINT "StockCountLine_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END
$migration$;

-- AddForeignKey
DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StockCountLine_binId_fkey' AND conrelid = '"StockCountLine"'::regclass) THEN
    ALTER TABLE "StockCountLine" ADD CONSTRAINT "StockCountLine_binId_fkey" FOREIGN KEY ("binId") REFERENCES "WarehouseBin"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END
$migration$;

-- AddForeignKey
DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'LandedCostAllocation_companyId_fkey' AND conrelid = '"LandedCostAllocation"'::regclass) THEN
    ALTER TABLE "LandedCostAllocation" ADD CONSTRAINT "LandedCostAllocation_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END
$migration$;

-- AddForeignKey
DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'LandedCostAllocation_expenseVoucherId_fkey' AND conrelid = '"LandedCostAllocation"'::regclass) THEN
    ALTER TABLE "LandedCostAllocation" ADD CONSTRAINT "LandedCostAllocation_expenseVoucherId_fkey" FOREIGN KEY ("expenseVoucherId") REFERENCES "Voucher"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END
$migration$;

-- AddForeignKey
DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'LandedCostAllocation_purchaseVoucherLineId_fkey' AND conrelid = '"LandedCostAllocation"'::regclass) THEN
    ALTER TABLE "LandedCostAllocation" ADD CONSTRAINT "LandedCostAllocation_purchaseVoucherLineId_fkey" FOREIGN KEY ("purchaseVoucherLineId") REFERENCES "VoucherLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END
$migration$;

-- RenameIndex
DO $migration$
BEGIN
  IF to_regclass('"InventoryTrackedStockMaster_companyId_batchNo_lotNo_expiryDate_"') IS NOT NULL AND to_regclass('"InventoryTrackedStockMaster_companyId_batchNo_lotNo_expiryD_idx"') IS NULL THEN
    ALTER INDEX "InventoryTrackedStockMaster_companyId_batchNo_lotNo_expiryDate_" RENAME TO "InventoryTrackedStockMaster_companyId_batchNo_lotNo_expiryD_idx";
  END IF;
END
$migration$;


