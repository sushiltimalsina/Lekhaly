-- Add the unified foreign keys after the data migration has committed its
-- document ID remapping. PostgreSQL rejects altering Voucher in the same
-- transaction that has pending row-trigger events from the remap updates.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'TradeType_companyId_fkey' AND conrelid = '"TradeType"'::regclass) THEN
    ALTER TABLE "TradeType" ADD CONSTRAINT "TradeType_companyId_fkey"
      FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Invoice_saleTypeId_fkey' AND conrelid = '"Invoice"'::regclass) THEN
    ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_saleTypeId_fkey"
      FOREIGN KEY ("saleTypeId") REFERENCES "TradeType"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SalesOrder_saleTypeId_fkey' AND conrelid = '"SalesOrder"'::regclass) THEN
    ALTER TABLE "SalesOrder" ADD CONSTRAINT "SalesOrder_saleTypeId_fkey"
      FOREIGN KEY ("saleTypeId") REFERENCES "TradeType"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PurchaseOrder_purchaseTypeId_fkey' AND conrelid = '"PurchaseOrder"'::regclass) THEN
    ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_purchaseTypeId_fkey"
      FOREIGN KEY ("purchaseTypeId") REFERENCES "TradeType"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Voucher_purchaseTypeId_fkey' AND conrelid = '"Voucher"'::regclass) THEN
    ALTER TABLE "Voucher" ADD CONSTRAINT "Voucher_purchaseTypeId_fkey"
      FOREIGN KEY ("purchaseTypeId") REFERENCES "TradeType"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
