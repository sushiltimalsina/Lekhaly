CREATE TABLE "TdsRemittance" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "remittanceDate" TIMESTAMP(3) NOT NULL,
    "remittanceDateBs" TEXT,
    "bankAccountId" TEXT NOT NULL,
    "postingVoucherId" TEXT,
    "reversalVoucherId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "amount" DECIMAL(14,2) NOT NULL,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TdsRemittance_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TdsRemittanceAllocation" (
    "id" TEXT NOT NULL,
    "remittanceId" TEXT NOT NULL,
    "withholdingVoucherLineId" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TdsRemittanceAllocation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TdsCertificate" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "partyId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "certificateDate" TIMESTAMP(3) NOT NULL,
    "certificateDateBs" TEXT,
    "direction" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "matchingStatus" TEXT NOT NULL DEFAULT 'unmatched',
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TdsCertificate_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TdsCertificateMatch" (
    "id" TEXT NOT NULL,
    "certificateId" TEXT NOT NULL,
    "withholdingVoucherLineId" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TdsCertificateMatch_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TdsRemittance_postingVoucherId_key" ON "TdsRemittance"("postingVoucherId");
CREATE UNIQUE INDEX "TdsRemittance_reversalVoucherId_key" ON "TdsRemittance"("reversalVoucherId");
CREATE UNIQUE INDEX "TdsRemittance_companyId_reference_key" ON "TdsRemittance"("companyId", "reference");
CREATE INDEX "TdsRemittance_companyId_remittanceDate_status_idx" ON "TdsRemittance"("companyId", "remittanceDate", "status");
CREATE UNIQUE INDEX "TdsRemittanceAllocation_remittanceId_withholdingVoucherLineId_key" ON "TdsRemittanceAllocation"("remittanceId", "withholdingVoucherLineId");
CREATE INDEX "TdsRemittanceAllocation_withholdingVoucherLineId_idx" ON "TdsRemittanceAllocation"("withholdingVoucherLineId");
CREATE UNIQUE INDEX "TdsCertificate_companyId_direction_reference_key" ON "TdsCertificate"("companyId", "direction", "reference");
CREATE INDEX "TdsCertificate_companyId_partyId_certificateDate_idx" ON "TdsCertificate"("companyId", "partyId", "certificateDate");
CREATE UNIQUE INDEX "TdsCertificateMatch_certificateId_withholdingVoucherLineId_key" ON "TdsCertificateMatch"("certificateId", "withholdingVoucherLineId");
CREATE INDEX "TdsCertificateMatch_withholdingVoucherLineId_idx" ON "TdsCertificateMatch"("withholdingVoucherLineId");

ALTER TABLE "TdsRemittance" ADD CONSTRAINT "TdsRemittance_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TdsRemittanceAllocation" ADD CONSTRAINT "TdsRemittanceAllocation_remittanceId_fkey" FOREIGN KEY ("remittanceId") REFERENCES "TdsRemittance"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TdsCertificate" ADD CONSTRAINT "TdsCertificate_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TdsCertificateMatch" ADD CONSTRAINT "TdsCertificateMatch_certificateId_fkey" FOREIGN KEY ("certificateId") REFERENCES "TdsCertificate"("id") ON DELETE CASCADE ON UPDATE CASCADE;
