ALTER TABLE "Device" ADD COLUMN "clientId" TEXT;
CREATE UNIQUE INDEX "Device_companyId_clientId_key" ON "Device"("companyId", "clientId");

ALTER TABLE "ProformaInvoice" ADD COLUMN "clientId" TEXT;
CREATE UNIQUE INDEX "ProformaInvoice_deviceId_clientId_key" ON "ProformaInvoice"("deviceId", "clientId");

ALTER TABLE "Invoice" ADD COLUMN "proformaId" TEXT;
CREATE UNIQUE INDEX "Invoice_proformaId_key" ON "Invoice"("proformaId");
