CREATE TYPE "BalanceSheetClass" AS ENUM ('current', 'current_quick', 'non_current');
CREATE TYPE "ReportingFramework" AS ENUM ('nfrs', 'nfrs_sme', 'nas_me', 'nas_npo');

ALTER TABLE "Company" ADD COLUMN "reportingFramework" "ReportingFramework";
ALTER TABLE "ChartOfAccount" ADD COLUMN "balanceSheetClass" "BalanceSheetClass";

-- Preserve the existing classifications explicitly named in the standard chart hierarchy.
UPDATE "ChartOfAccount" AS account
SET "balanceSheetClass" = defaults.classification::"BalanceSheetClass"
FROM (VALUES
  ('1100', 'Current Assets', 'asset', '1000', 'current', true),
  ('1200', 'Non-Current Assets', 'asset', '1000', 'non_current', true),
  ('1200', 'Fixed Assets', 'asset', '1000', 'non_current', true),
  ('3100', 'Current Liabilities', 'liability', '3000', 'current', true),
  ('3200', 'Long-Term Liabilities', 'liability', '3000', 'non_current', true),
  ('1110', 'Cash and Bank', 'asset', '1100', 'current_quick', true),
  ('1121', 'Accounts Receivable', 'asset', '1120', 'current_quick', false)
) AS defaults(code, name, type, parent_code, classification, is_group)
JOIN "ChartOfAccount" AS parent ON parent.code = defaults.parent_code AND parent."isGroup"
WHERE account."parentId" = parent.id AND account."companyId" = parent."companyId"
  AND account.code = defaults.code AND account.name = defaults.name AND account.type::text = defaults.type
  AND parent.type = account.type AND account."isGroup" = defaults.is_group;
