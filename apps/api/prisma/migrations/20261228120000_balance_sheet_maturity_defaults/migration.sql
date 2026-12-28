-- Before deployment, review the read-only candidate report in
-- prisma/preflight/balance-sheet-maturity-backfill-preview.sql.
-- Fill only missing values on stable Lekhaly-owned standard groups. Existing
-- explicit company classifications and all transaction history are preserved.
WITH changed AS (
  UPDATE "ChartOfAccount" account
SET "balanceSheetClass" = defaults.expected_class::"BalanceSheetClass"
FROM (VALUES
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
) AS defaults(system_key, expected_class)
WHERE account."systemKey" = defaults.system_key
    AND account."balanceSheetClass" IS NULL
  RETURNING account."companyId", account.id
)
INSERT INTO "AuditLog" (id, "companyId", "actorType", action, "entityType", "entityId")
SELECT gen_random_uuid()::text, changed."companyId", 'system', 'balance_sheet_class_backfilled', 'ChartOfAccount', changed.id
FROM changed;
