CREATE TABLE "BalanceSheetRevision" (
  "companyId" TEXT PRIMARY KEY REFERENCES "Company"("id") ON DELETE CASCADE,
  "revision" TEXT NOT NULL
);

-- Defer invalidation until posting has acquired its normal locks. PostgreSQL
-- delivers the notification only after the transaction commits.
CREATE FUNCTION notify_balance_sheet_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  tenant TEXT;
  revision TEXT := pg_current_xact_id()::text;
BEGIN
  IF TG_TABLE_NAME = 'Company' THEN
    tenant := NEW.id;
  ELSIF TG_OP = 'DELETE' THEN
    tenant := OLD."companyId";
  ELSE
    tenant := NEW."companyId";
  END IF;

  INSERT INTO "BalanceSheetRevision" AS tracked ("companyId", "revision")
  SELECT id, revision FROM "Company" WHERE id = tenant
  ON CONFLICT ("companyId") DO UPDATE SET "revision" = EXCLUDED."revision"
  WHERE tracked."revision" <> EXCLUDED."revision";

  IF FOUND THEN
    PERFORM pg_notify('lekhaly_balance_sheet', tenant);
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER balance_sheet_accounts_changed AFTER INSERT OR UPDATE OR DELETE ON "ChartOfAccount"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION notify_balance_sheet_change();

CREATE CONSTRAINT TRIGGER balance_sheet_vouchers_changed AFTER INSERT OR UPDATE OR DELETE ON "Voucher"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION notify_balance_sheet_change();

CREATE CONSTRAINT TRIGGER balance_sheet_voucher_lines_changed AFTER INSERT OR UPDATE OR DELETE ON "VoucherLine"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION notify_balance_sheet_change();

CREATE CONSTRAINT TRIGGER balance_sheet_fiscal_sessions_changed AFTER INSERT OR UPDATE OR DELETE ON "FiscalSession"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION notify_balance_sheet_change();

CREATE CONSTRAINT TRIGGER balance_sheet_company_changed AFTER UPDATE OF "reportingFramework", "timezone", "fiscalYearStartMonth",
  "activeFiscalSessionId", "name", "baseCurrency", "tradeName", "ownerName", "legalStructure", "industry", "address", "country",
  "panNumber", "vatNumber", "companyRegistrationNumber" ON "Company"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION notify_balance_sheet_change();
