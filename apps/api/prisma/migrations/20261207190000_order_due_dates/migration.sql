ALTER TABLE "SalesOrder"
  ADD COLUMN "dueDate" TIMESTAMP(3),
  ADD COLUMN "dueDateBs" TEXT;

ALTER TABLE "PurchaseOrder"
  ADD COLUMN "dueDate" TIMESTAMP(3),
  ADD COLUMN "dueDateBs" TEXT;
