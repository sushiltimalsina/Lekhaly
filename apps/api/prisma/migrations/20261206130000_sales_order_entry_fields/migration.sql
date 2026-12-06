ALTER TABLE "SalesOrder"
    ADD COLUMN "paymentMethodId" TEXT,
    ADD COLUMN "saleTypeId" TEXT;

ALTER TABLE "SalesOrderItem"
    ADD COLUMN "warehouseId" TEXT,
    ADD COLUMN "binId" TEXT,
    ADD COLUMN "batchNo" TEXT,
    ADD COLUMN "lotNo" TEXT,
    ADD COLUMN "expiryDate" TIMESTAMP(3),
    ADD COLUMN "expiryDateBs" TEXT,
    ADD COLUMN "serialNumbers" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
