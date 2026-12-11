ALTER TABLE "Invoice" ADD COLUMN "salesOrderId" TEXT;
ALTER TABLE "Voucher" ADD COLUMN "purchaseOrderId" TEXT, ADD COLUMN "termsText" TEXT;
ALTER TABLE "PurchaseOrder" ADD COLUMN "vendorRef" TEXT;

CREATE UNIQUE INDEX "Invoice_salesOrderId_key" ON "Invoice"("salesOrderId");
CREATE UNIQUE INDEX "Voucher_purchaseOrderId_key" ON "Voucher"("purchaseOrderId");

ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_salesOrderId_fkey"
    FOREIGN KEY ("salesOrderId") REFERENCES "SalesOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Voucher" ADD CONSTRAINT "Voucher_purchaseOrderId_fkey"
    FOREIGN KEY ("purchaseOrderId") REFERENCES "PurchaseOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;
