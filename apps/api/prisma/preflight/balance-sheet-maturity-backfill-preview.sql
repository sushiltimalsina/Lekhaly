-- Read-only preview for the maturity classification backfill.
-- Only stable Lekhaly systemKey values are candidates. Non-null company values are shown as PRESERVE.
WITH defaults("systemKey", expected_class) AS (
  VALUES
    ('assets.current', 'current'),
    ('assets.non_current', 'non_current'),
    ('assets.cash_equivalents', 'current_quick'),
    ('assets.bank_accounts', 'current_quick'),
    ('assets.receivables', 'current_quick'),
    ('assets.inventory', 'current'),
    ('assets.supplier_advances', 'current'),
    ('assets.fixed_assets', 'non_current'),
    ('liabilities.current', 'current'),
    ('liabilities.trade_payables', 'current'),
    ('liabilities.customer_advances', 'current'),
    ('liabilities.non_current', 'non_current')
)
SELECT
  account."companyId",
  account.id AS "accountId",
  account.code,
  account.name,
  account."systemKey",
  account."balanceSheetClass" AS "currentClass",
  defaults.expected_class AS "expectedClass",
  CASE WHEN account."balanceSheetClass" IS NULL THEN 'BACKFILL' ELSE 'PRESERVE' END AS "plannedAction"
FROM "ChartOfAccount" account
JOIN defaults ON defaults."systemKey" = account."systemKey"
ORDER BY account."companyId", account.code;
