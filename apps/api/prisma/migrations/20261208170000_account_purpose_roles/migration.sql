ALTER TYPE "CoaControlPurpose" ADD VALUE IF NOT EXISTS 'general_asset';
ALTER TYPE "CoaControlPurpose" ADD VALUE IF NOT EXISTS 'general_liability';
ALTER TYPE "CoaControlPurpose" ADD VALUE IF NOT EXISTS 'general_income';
ALTER TYPE "CoaControlPurpose" ADD VALUE IF NOT EXISTS 'general_expense';
ALTER TYPE "CoaControlPurpose" ADD VALUE IF NOT EXISTS 'cash';
ALTER TYPE "CoaControlPurpose" ADD VALUE IF NOT EXISTS 'bank';
ALTER TYPE "CoaControlPurpose" ADD VALUE IF NOT EXISTS 'inventory';
ALTER TYPE "CoaControlPurpose" ADD VALUE IF NOT EXISTS 'fixed_asset';
ALTER TABLE "ChartOfAccount" ADD COLUMN IF NOT EXISTS "purposeOverride" BOOLEAN NOT NULL DEFAULT false;
-- Existing assigned control purposes are explicit accounting classifications.
UPDATE "ChartOfAccount" SET "purposeOverride" = true WHERE "controlPurpose" <> 'general';
