ALTER TABLE "ReconciliationMatch"
  ADD COLUMN "matchKind" TEXT NOT NULL DEFAULT 'one_to_one',
  ADD COLUMN "allocatedAmount" DECIMAL(14,2);

CREATE TABLE "BankStatementDocument" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "statementId" TEXT NOT NULL,
  "fileName" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  "sha256" TEXT NOT NULL,
  "storageKey" TEXT NOT NULL,
  "parsedText" TEXT,
  "parseStatus" TEXT NOT NULL DEFAULT 'pending',
  "parseError" TEXT,
  "extracted" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BankStatementDocument_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BankStatementDocument_companyId_sha256_key" ON "BankStatementDocument"("companyId","sha256");
CREATE INDEX "BankStatementDocument_companyId_statementId_createdAt_idx" ON "BankStatementDocument"("companyId","statementId","createdAt");
ALTER TABLE "BankStatementDocument" ADD CONSTRAINT "BankStatementDocument_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BankStatementDocument" ADD CONSTRAINT "BankStatementDocument_statementId_fkey" FOREIGN KEY ("statementId") REFERENCES "BankStatement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "IntegrityRootAnchor" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "batchId" TEXT NOT NULL,
  "mechanism" TEXT NOT NULL,
  "anchorRef" TEXT,
  "signedPayload" TEXT,
  "exportedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "IntegrityRootAnchor_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "IntegrityRootAnchor_companyId_batchId_exportedAt_idx" ON "IntegrityRootAnchor"("companyId","batchId","exportedAt");
ALTER TABLE "IntegrityRootAnchor" ADD CONSTRAINT "IntegrityRootAnchor_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "IntegrityRootAnchor" ADD CONSTRAINT "IntegrityRootAnchor_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "IntegrityBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AnomalyModel"
  ADD COLUMN "artifactJson" JSONB,
  ADD COLUMN "evaluationJson" JSONB;

DROP INDEX IF EXISTS "ReconciliationMatch_sessionId_voucherId_key";
