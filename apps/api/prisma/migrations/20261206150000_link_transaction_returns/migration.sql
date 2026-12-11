ALTER TABLE "Invoice"
  ADD COLUMN "originalInvoiceId" TEXT,
  ADD COLUMN "stockDispatchId" TEXT,
  ADD COLUMN "partySnapshot" JSONB,
  ADD COLUMN "issuerSnapshot" JSONB,
  ADD COLUMN "documentCurrency" TEXT,
  ADD COLUMN "returnReason" TEXT,
  ADD COLUMN "returnStockMode" TEXT;

ALTER TABLE "InvoiceItem" ADD COLUMN "originalLineId" TEXT, ADD COLUMN "itemSnapshot" JSONB;
ALTER TABLE "InvoiceSundry" ADD COLUMN "originalSundryId" TEXT;

ALTER TABLE "Voucher"
  ADD COLUMN "originalPurchaseId" TEXT,
  ADD COLUMN "goodsReceiptId" TEXT,
  ADD COLUMN "purchaseDocumentKind" TEXT,
  ADD COLUMN "partySnapshot" JSONB,
  ADD COLUMN "issuerSnapshot" JSONB,
  ADD COLUMN "documentCurrency" TEXT,
  ADD COLUMN "returnReason" TEXT,
  ADD COLUMN "returnStockMode" TEXT,
  ADD COLUMN "supplierCreditNoteNo" TEXT,
  ADD COLUMN "supplierCreditNoteDate" TIMESTAMP(3);

ALTER TABLE "VoucherLine"
  ADD COLUMN "originalLineId" TEXT,
  ADD COLUMN "itemSnapshot" JSONB,
  ADD COLUMN "inputVatRecoveryPercent" DECIMAL(5,2),
  ADD COLUMN "nonRecoverableVat" DECIMAL(14,2);
ALTER TABLE "StockLedger" ADD COLUMN "sourceDocumentLineId" TEXT;

CREATE INDEX "Invoice_companyId_originalInvoiceId_status_idx" ON "Invoice"("companyId", "originalInvoiceId", "status");
CREATE UNIQUE INDEX "Invoice_stockDispatchId_key" ON "Invoice"("stockDispatchId");
CREATE INDEX "InvoiceItem_originalLineId_idx" ON "InvoiceItem"("originalLineId");
CREATE INDEX "Voucher_companyId_originalPurchaseId_status_idx" ON "Voucher"("companyId", "originalPurchaseId", "status");
CREATE UNIQUE INDEX "Voucher_goodsReceiptId_key" ON "Voucher"("goodsReceiptId");
CREATE INDEX "Voucher_companyId_partyId_vendorInvoiceNo_idx" ON "Voucher"("companyId", "partyId", "vendorInvoiceNo");
CREATE INDEX "VoucherLine_originalLineId_idx" ON "VoucherLine"("originalLineId");

ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_originalInvoiceId_fkey"
  FOREIGN KEY ("originalInvoiceId") REFERENCES "Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_stockDispatchId_fkey"
  FOREIGN KEY ("stockDispatchId") REFERENCES "StockDispatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InvoiceItem" ADD CONSTRAINT "InvoiceItem_originalLineId_fkey"
  FOREIGN KEY ("originalLineId") REFERENCES "InvoiceItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Voucher" ADD CONSTRAINT "Voucher_originalPurchaseId_fkey"
  FOREIGN KEY ("originalPurchaseId") REFERENCES "Voucher"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Voucher" ADD CONSTRAINT "Voucher_goodsReceiptId_fkey"
  FOREIGN KEY ("goodsReceiptId") REFERENCES "GoodsReceipt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "VoucherLine" ADD CONSTRAINT "VoucherLine_originalLineId_fkey"
  FOREIGN KEY ("originalLineId") REFERENCES "VoucherLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
