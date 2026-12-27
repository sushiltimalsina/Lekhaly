DO $$ BEGIN
  CREATE TYPE "CoaReportSection" AS ENUM (
    'operating_income', 'other_income', 'cost_of_sales', 'operating_expenses',
    'finance_costs', 'income_tax', 'sales_returns', 'sales_discounts'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "ChartOfAccount"
  ADD COLUMN IF NOT EXISTS "systemKey" TEXT,
  ADD COLUMN IF NOT EXISTS "reportSection" "CoaReportSection";

CREATE UNIQUE INDEX IF NOT EXISTS "ChartOfAccount_companyId_systemKey_key"
  ON "ChartOfAccount"("companyId", "systemKey");

-- Tag only exact Lekhaly defaults with the expected hierarchy. Existing custom
-- groups and any non-null company configuration remain untouched.
UPDATE "ChartOfAccount" a
SET "systemKey" = 'root.assets'
WHERE a."systemKey" IS NULL AND a."companyId" IS NOT NULL
  AND a.code = '1000' AND a.name = 'Assets' AND a.type = 'asset'
  AND a."isGroup" = true AND a."parentId" IS NULL;
UPDATE "ChartOfAccount" a
SET "systemKey" = 'root.equity'
WHERE a."systemKey" IS NULL AND a.code = '2000' AND a.name = 'Equity' AND a.type = 'equity'
  AND a."isGroup" = true AND a."parentId" IS NULL;
UPDATE "ChartOfAccount" a
SET "systemKey" = 'root.liabilities'
WHERE a."systemKey" IS NULL AND a.code = '3000' AND a.name = 'Liabilities' AND a.type = 'liability'
  AND a."isGroup" = true AND a."parentId" IS NULL;
UPDATE "ChartOfAccount" a
SET "systemKey" = 'root.income'
WHERE a."systemKey" IS NULL AND a.code = '4000' AND a.name = 'Income' AND a.type = 'income'
  AND a."isGroup" = true AND a."parentId" IS NULL;
UPDATE "ChartOfAccount" a
SET "systemKey" = 'root.expenses'
WHERE a."systemKey" IS NULL AND a.code = '5000' AND a.name = 'Expenses' AND a.type = 'expense'
  AND a."isGroup" = true AND a."parentId" IS NULL;

UPDATE "ChartOfAccount" a SET "systemKey" = 'assets.current'
FROM "ChartOfAccount" p
WHERE a."systemKey" IS NULL AND a.code = '1100' AND a.name = 'Current Assets' AND a.type = 'asset'
  AND a."isGroup" = true AND p.id = a."parentId" AND p.code = '1000' AND p."systemKey" = 'root.assets';
UPDATE "ChartOfAccount" a SET "systemKey" = 'assets.cash_equivalents'
FROM "ChartOfAccount" p
WHERE a."systemKey" IS NULL AND a.code = '1110' AND a.name = 'Cash and Cash Equivalents' AND a.type = 'asset'
  AND a."isGroup" = true AND p.id = a."parentId" AND p.code = '1100' AND p."systemKey" = 'assets.current';
UPDATE "ChartOfAccount" a SET "systemKey" = 'assets.bank_accounts'
FROM "ChartOfAccount" p
WHERE a."systemKey" IS NULL AND a.code = '1112' AND a.name = 'Bank Accounts' AND a.type = 'asset'
  AND a."isGroup" = true AND p.id = a."parentId" AND p.code = '1110' AND p."systemKey" = 'assets.cash_equivalents';
UPDATE "ChartOfAccount" a SET "systemKey" = 'assets.receivables'
FROM "ChartOfAccount" p
WHERE a."systemKey" IS NULL AND a.code = '1120' AND a.name = 'Trade Receivables' AND a.type = 'asset'
  AND a."isGroup" = true AND p.id = a."parentId" AND p.code = '1100' AND p."systemKey" = 'assets.current';
UPDATE "ChartOfAccount" a SET "systemKey" = 'assets.inventory'
FROM "ChartOfAccount" p
WHERE a."systemKey" IS NULL AND a.code = '1130' AND a.name = 'Inventory' AND a.type = 'asset'
  AND a."isGroup" = true AND p.id = a."parentId" AND p.code = '1100' AND p."systemKey" = 'assets.current';
UPDATE "ChartOfAccount" a SET "systemKey" = 'assets.supplier_advances'
FROM "ChartOfAccount" p
WHERE a."systemKey" IS NULL AND a.code = '1160' AND a.name = 'Supplier Advances' AND a.type = 'asset'
  AND a."isGroup" = true AND p.id = a."parentId" AND p.code = '1100' AND p."systemKey" = 'assets.current';
UPDATE "ChartOfAccount" a SET "systemKey" = 'assets.non_current'
FROM "ChartOfAccount" p
WHERE a."systemKey" IS NULL AND a.code = '1200' AND a.name = 'Non-Current Assets' AND a.type = 'asset'
  AND a."isGroup" = true AND p.id = a."parentId" AND p.code = '1000' AND p."systemKey" = 'root.assets';
UPDATE "ChartOfAccount" a SET "systemKey" = 'assets.fixed_assets'
FROM "ChartOfAccount" p
WHERE a."systemKey" IS NULL AND a.code = '1210' AND a.name = 'Fixed Assets' AND a.type = 'asset'
  AND a."isGroup" = true AND p.id = a."parentId" AND p.code = '1200' AND p."systemKey" = 'assets.non_current';
UPDATE "ChartOfAccount" a SET "systemKey" = 'liabilities.current'
FROM "ChartOfAccount" p
WHERE a."systemKey" IS NULL AND a.code = '3100' AND a.name = 'Current Liabilities' AND a.type = 'liability'
  AND a."isGroup" = true AND p.id = a."parentId" AND p.code = '3000' AND p."systemKey" = 'root.liabilities';
UPDATE "ChartOfAccount" a SET "systemKey" = 'liabilities.trade_payables'
FROM "ChartOfAccount" p
WHERE a."systemKey" IS NULL AND a.code = '3110' AND a.name = 'Trade Payables' AND a.type = 'liability'
  AND a."isGroup" = true AND p.id = a."parentId" AND p.code = '3100' AND p."systemKey" = 'liabilities.current';
UPDATE "ChartOfAccount" a SET "systemKey" = 'liabilities.customer_advances'
FROM "ChartOfAccount" p
WHERE a."systemKey" IS NULL AND a.code = '3140' AND a.name = 'Customer Advances' AND a.type = 'liability'
  AND a."isGroup" = true AND p.id = a."parentId" AND p.code = '3100' AND p."systemKey" = 'liabilities.current';
UPDATE "ChartOfAccount" a SET "systemKey" = 'income.operating'
FROM "ChartOfAccount" p
WHERE a."systemKey" IS NULL AND a.code = '4100' AND a.name = 'Revenue from Operations' AND a.type = 'income'
  AND a."isGroup" = true AND p.id = a."parentId" AND p.code = '4000' AND p."systemKey" = 'root.income';
UPDATE "ChartOfAccount" a SET "systemKey" = 'income.other'
FROM "ChartOfAccount" p
WHERE a."systemKey" IS NULL AND a.code = '4200' AND a.name = 'Other Income' AND a.type = 'income'
  AND a."isGroup" = true AND p.id = a."parentId" AND p.code = '4000' AND p."systemKey" = 'root.income';
UPDATE "ChartOfAccount" a SET "systemKey" = 'expenses.cost_of_sales', "reportSection" = COALESCE(a."reportSection", 'cost_of_sales')
FROM "ChartOfAccount" p
WHERE a."systemKey" IS NULL AND a.code = '5100' AND a.name = 'Cost of Sales' AND a.type = 'expense'
  AND a."isGroup" = true AND p.id = a."parentId" AND p.code = '5000' AND p."systemKey" = 'root.expenses';
UPDATE "ChartOfAccount" a SET "systemKey" = 'expenses.operating', "reportSection" = COALESCE(a."reportSection", 'operating_expenses')
FROM "ChartOfAccount" p
WHERE a."systemKey" IS NULL AND a.code = '5200' AND a.name = 'Operating Expenses' AND a.type = 'expense'
  AND a."isGroup" = true AND p.id = a."parentId" AND p.code = '5000' AND p."systemKey" = 'root.expenses';
UPDATE "ChartOfAccount" a SET "systemKey" = 'expenses.finance_costs', "reportSection" = COALESCE(a."reportSection", 'finance_costs')
FROM "ChartOfAccount" p
WHERE a."systemKey" IS NULL AND a.code = '5300' AND a.name = 'Finance Costs' AND a.type = 'expense'
  AND a."isGroup" = true AND p.id = a."parentId" AND p.code = '5000' AND p."systemKey" = 'root.expenses';
UPDATE "ChartOfAccount" a SET "systemKey" = 'expenses.income_tax', "reportSection" = COALESCE(a."reportSection", 'income_tax')
FROM "ChartOfAccount" p
WHERE a."systemKey" IS NULL AND a.code = '5400' AND a.name = 'Income Tax Expense' AND a.type = 'expense'
  AND a."isGroup" = true AND p.id = a."parentId" AND p.code = '5000' AND p."systemKey" = 'root.expenses';
UPDATE "ChartOfAccount" a SET "systemKey" = 'expenses.administrative'
FROM "ChartOfAccount" p
WHERE a."systemKey" IS NULL AND a.code = '5210' AND a.name = 'Administrative Expenses' AND a.type = 'expense'
  AND a."isGroup" = true AND p.id = a."parentId" AND p.code = '5200' AND p."systemKey" = 'expenses.operating';
UPDATE "ChartOfAccount" a SET "systemKey" = 'expenses.selling_distribution'
FROM "ChartOfAccount" p
WHERE a."systemKey" IS NULL AND a.code = '5220' AND a.name = 'Selling and Distribution Expenses' AND a.type = 'expense'
  AND a."isGroup" = true AND p.id = a."parentId" AND p.code = '5200' AND p."systemKey" = 'expenses.operating';

UPDATE "ChartOfAccount" SET "reportSection" = 'operating_income'
WHERE "reportSection" IS NULL AND code = '4100' AND name = 'Revenue from Operations' AND type = 'income' AND "isGroup" = true AND "systemKey" = 'income.operating';
UPDATE "ChartOfAccount" SET "reportSection" = 'other_income'
WHERE "reportSection" IS NULL AND code = '4200' AND name = 'Other Income' AND type = 'income' AND "isGroup" = true AND "systemKey" = 'income.other';
UPDATE "ChartOfAccount" SET "reportSection" = 'sales_returns'
WHERE "reportSection" IS NULL AND code = '4120' AND name = 'Sales Returns' AND type = 'income' AND "isContra" = true
  AND "parentId" IN (SELECT id FROM "ChartOfAccount" WHERE "systemKey" = 'income.operating');
UPDATE "ChartOfAccount" SET "reportSection" = 'sales_discounts'
WHERE "reportSection" IS NULL AND code = '4130' AND name = 'Sales Discounts' AND type = 'income' AND "isContra" = true
  AND "parentId" IN (SELECT id FROM "ChartOfAccount" WHERE "systemKey" = 'income.operating');

-- Tag the remaining standard roots/statement group only when their parent and
-- built-in identity match. These keys make them protected going forward.
UPDATE "ChartOfAccount" SET "systemKey" = 'assets.other_current'
WHERE "systemKey" IS NULL AND code = '1170' AND name = 'Other Current Assets' AND type = 'asset' AND "isGroup" = true
  AND "parentId" IN (SELECT id FROM "ChartOfAccount" WHERE "systemKey" = 'assets.current');
UPDATE "ChartOfAccount" SET "systemKey" = 'liabilities.non_current'
WHERE "systemKey" IS NULL AND code = '3200' AND name = 'Non-current Liabilities' AND type = 'liability' AND "isGroup" = true
  AND "parentId" IN (SELECT id FROM "ChartOfAccount" WHERE "systemKey" = 'root.liabilities');
UPDATE "ChartOfAccount" SET "systemKey" = 'liabilities.other_current'
WHERE "systemKey" IS NULL AND code = '3150' AND name = 'Other Current Liabilities' AND type = 'liability' AND "isGroup" = true
  AND "parentId" IN (SELECT id FROM "ChartOfAccount" WHERE "systemKey" = 'liabilities.current');

-- Carry the old default maturity presentation onto standard group metadata.
-- Only fill nulls so existing company classifications remain authoritative.
UPDATE "ChartOfAccount"
SET "balanceSheetClass" = CASE "systemKey"
  WHEN 'assets.cash_equivalents' THEN 'current_quick'::"BalanceSheetClass"
  WHEN 'assets.bank_accounts' THEN 'current_quick'::"BalanceSheetClass"
  WHEN 'assets.receivables' THEN 'current_quick'::"BalanceSheetClass"
  WHEN 'assets.inventory' THEN 'current'::"BalanceSheetClass"
  WHEN 'assets.supplier_advances' THEN 'current'::"BalanceSheetClass"
  WHEN 'assets.fixed_assets' THEN 'non_current'::"BalanceSheetClass"
  WHEN 'liabilities.current' THEN 'current'::"BalanceSheetClass"
  WHEN 'liabilities.trade_payables' THEN 'current'::"BalanceSheetClass"
  WHEN 'liabilities.customer_advances' THEN 'current'::"BalanceSheetClass"
  WHEN 'liabilities.non_current' THEN 'non_current'::"BalanceSheetClass"
END
WHERE "balanceSheetClass" IS NULL AND "systemKey" IN (
  'assets.cash_equivalents', 'assets.bank_accounts', 'assets.receivables',
  'assets.inventory', 'assets.supplier_advances', 'assets.fixed_assets',
  'liabilities.current', 'liabilities.trade_payables',
  'liabilities.customer_advances', 'liabilities.non_current'
);
