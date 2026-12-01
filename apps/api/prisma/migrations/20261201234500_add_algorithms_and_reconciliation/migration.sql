ALTER TABLE "BankStatementLine"
  ADD COLUMN "reference" TEXT,
  ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'NPR',
  ADD COLUMN "rawData" JSONB,
  ADD COLUMN "importHash" TEXT;
CREATE INDEX "BankStatementLine_companyId_importHash_idx" ON "BankStatementLine"("companyId", "importHash");

CREATE TYPE "ReconciliationStatus" AS ENUM ('draft','matching','review','completed','cancelled');
CREATE TYPE "ReconciliationMatchStatus" AS ENUM ('suggested','accepted','rejected','unmatched','exact','manual');
CREATE TYPE "IntegrityVerificationStatus" AS ENUM ('verified','failed','invalid_proof','missing_record','root_unavailable','could_not_complete');
CREATE TYPE "AnomalyReviewStatus" AS ENUM ('pending','legitimate','dismissed','escalated','resolved');

CREATE TABLE "ReconciliationSession" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "bankAccountId" TEXT NOT NULL,
  "statementId" TEXT,
  "status" "ReconciliationStatus" NOT NULL DEFAULT 'draft',
  "dateToleranceDays" INTEGER NOT NULL DEFAULT 7,
  "amountTolerancePercent" DECIMAL(8,4) NOT NULL DEFAULT 1,
  "matchThreshold" INTEGER NOT NULL DEFAULT 80,
  "autoThreshold" INTEGER NOT NULL DEFAULT 95,
  "createdByUserId" TEXT,
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ReconciliationSession_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ReconciliationMatch" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "sessionId" TEXT NOT NULL,
  "bankLineId" TEXT NOT NULL,
  "voucherId" TEXT NOT NULL,
  "voucherLineId" TEXT,
  "status" "ReconciliationMatchStatus" NOT NULL DEFAULT 'suggested',
  "similarityScore" DECIMAL(5,2) NOT NULL,
  "confidence" TEXT NOT NULL,
  "explanation" JSONB NOT NULL,
  "acceptedByUserId" TEXT,
  "rejectedByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ReconciliationMatch_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ReconciliationAuditEvent" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "sessionId" TEXT NOT NULL,
  "matchId" TEXT,
  "action" TEXT NOT NULL,
  "actorUserId" TEXT,
  "details" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ReconciliationAuditEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ReconciliationMatch_sessionId_bankLineId_key" ON "ReconciliationMatch"("sessionId","bankLineId");
CREATE UNIQUE INDEX "ReconciliationMatch_sessionId_voucherId_key" ON "ReconciliationMatch"("sessionId","voucherId");
CREATE INDEX "ReconciliationSession_companyId_bankAccountId_status_idx" ON "ReconciliationSession"("companyId","bankAccountId","status");
CREATE INDEX "ReconciliationMatch_companyId_status_idx" ON "ReconciliationMatch"("companyId","status");
CREATE INDEX "ReconciliationAuditEvent_companyId_sessionId_createdAt_idx" ON "ReconciliationAuditEvent"("companyId","sessionId","createdAt");

ALTER TABLE "ReconciliationSession" ADD CONSTRAINT "ReconciliationSession_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ReconciliationSession" ADD CONSTRAINT "ReconciliationSession_bankAccountId_fkey" FOREIGN KEY ("bankAccountId") REFERENCES "BankAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ReconciliationMatch" ADD CONSTRAINT "ReconciliationMatch_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ReconciliationMatch" ADD CONSTRAINT "ReconciliationMatch_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "ReconciliationSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReconciliationMatch" ADD CONSTRAINT "ReconciliationMatch_bankLineId_fkey" FOREIGN KEY ("bankLineId") REFERENCES "BankStatementLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ReconciliationMatch" ADD CONSTRAINT "ReconciliationMatch_voucherId_fkey" FOREIGN KEY ("voucherId") REFERENCES "Voucher"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ReconciliationMatch" ADD CONSTRAINT "ReconciliationMatch_voucherLineId_fkey" FOREIGN KEY ("voucherLineId") REFERENCES "VoucherLine"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ReconciliationAuditEvent" ADD CONSTRAINT "ReconciliationAuditEvent_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ReconciliationAuditEvent" ADD CONSTRAINT "ReconciliationAuditEvent_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "ReconciliationSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "IntegrityBatch" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "periodStart" TIMESTAMP(3) NOT NULL,
  "periodEnd" TIMESTAMP(3) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'open',
  "merkleRoot" TEXT,
  "treeFormat" TEXT NOT NULL DEFAULT 'sha256-domain-separated-v1',
  "recordCount" INTEGER NOT NULL DEFAULT 0,
  "finalizedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "IntegrityBatch_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "IntegrityProtectedRecord" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "batchId" TEXT NOT NULL,
  "voucherId" TEXT NOT NULL,
  "leafHash" TEXT NOT NULL,
  "leafPosition" INTEGER NOT NULL,
  "canonicalJson" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "IntegrityProtectedRecord_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "IntegrityVerification" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "batchId" TEXT,
  "voucherId" TEXT,
  "status" "IntegrityVerificationStatus" NOT NULL,
  "merkleRoot" TEXT,
  "proof" JSONB,
  "verifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "details" JSONB,
  CONSTRAINT "IntegrityVerification_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "IntegrityBatch_companyId_periodStart_periodEnd_key" ON "IntegrityBatch"("companyId","periodStart","periodEnd");
CREATE UNIQUE INDEX "IntegrityProtectedRecord_batchId_voucherId_key" ON "IntegrityProtectedRecord"("batchId","voucherId");
CREATE UNIQUE INDEX "IntegrityProtectedRecord_batchId_leafPosition_key" ON "IntegrityProtectedRecord"("batchId","leafPosition");
CREATE INDEX "IntegrityBatch_companyId_status_periodStart_idx" ON "IntegrityBatch"("companyId","status","periodStart");
ALTER TABLE "IntegrityBatch" ADD CONSTRAINT "IntegrityBatch_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "IntegrityProtectedRecord" ADD CONSTRAINT "IntegrityProtectedRecord_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "IntegrityProtectedRecord" ADD CONSTRAINT "IntegrityProtectedRecord_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "IntegrityBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "IntegrityProtectedRecord" ADD CONSTRAINT "IntegrityProtectedRecord_voucherId_fkey" FOREIGN KEY ("voucherId") REFERENCES "Voucher"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "IntegrityVerification" ADD CONSTRAINT "IntegrityVerification_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "IntegrityVerification" ADD CONSTRAINT "IntegrityVerification_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "IntegrityBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "IntegrityVerification" ADD CONSTRAINT "IntegrityVerification_voucherId_fkey" FOREIGN KEY ("voucherId") REFERENCES "Voucher"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "AnomalyModel" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'training',
  "algorithm" TEXT NOT NULL DEFAULT 'isolation_forest',
  "parameters" JSONB NOT NULL,
  "featureSchema" JSONB NOT NULL,
  "trainingPeriodStart" TIMESTAMP(3) NOT NULL,
  "trainingPeriodEnd" TIMESTAMP(3) NOT NULL,
  "trainingRows" INTEGER NOT NULL,
  "seed" INTEGER NOT NULL DEFAULT 42,
  "contamination" DECIMAL(5,4) NOT NULL,
  "activatedAt" TIMESTAMP(3),
  "deactivatedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AnomalyModel_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AnomalyAlert" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "voucherId" TEXT NOT NULL,
  "modelId" TEXT,
  "score" DECIMAL(8,6) NOT NULL,
  "severity" TEXT NOT NULL,
  "features" JSONB NOT NULL,
  "explanations" JSONB NOT NULL,
  "status" "AnomalyReviewStatus" NOT NULL DEFAULT 'pending',
  "detectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "resolvedAt" TIMESTAMP(3),
  CONSTRAINT "AnomalyAlert_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AnomalyReview" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "alertId" TEXT NOT NULL,
  "reviewerUserId" TEXT,
  "status" "AnomalyReviewStatus" NOT NULL,
  "notes" TEXT,
  "history" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AnomalyReview_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AnomalyModel_companyId_version_key" ON "AnomalyModel"("companyId","version");
CREATE UNIQUE INDEX "AnomalyAlert_voucherId_modelId_key" ON "AnomalyAlert"("voucherId","modelId");
CREATE UNIQUE INDEX "AnomalyReview_alertId_key" ON "AnomalyReview"("alertId");
ALTER TABLE "AnomalyModel" ADD CONSTRAINT "AnomalyModel_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AnomalyAlert" ADD CONSTRAINT "AnomalyAlert_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AnomalyAlert" ADD CONSTRAINT "AnomalyAlert_voucherId_fkey" FOREIGN KEY ("voucherId") REFERENCES "Voucher"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AnomalyReview" ADD CONSTRAINT "AnomalyReview_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AnomalyReview" ADD CONSTRAINT "AnomalyReview_alertId_fkey" FOREIGN KEY ("alertId") REFERENCES "AnomalyAlert"("id") ON DELETE CASCADE ON UPDATE CASCADE;
