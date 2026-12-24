ALTER TABLE "InvoiceItemTax" ADD COLUMN "inputTaxAccountIdSnapshot" TEXT;
ALTER TABLE "InvoiceItemTax" ADD COLUMN "outputTaxAccountIdSnapshot" TEXT;
ALTER TABLE "VatRegisterLine" ADD COLUMN "inputTaxAccountIdSnapshot" TEXT;
ALTER TABLE "VatRegisterLine" ADD COLUMN "outputTaxAccountIdSnapshot" TEXT;
