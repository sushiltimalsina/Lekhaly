-- Some existing installations were created before fiscal-session tracking was
-- added to Company. Keep this migration idempotent so login can initialize the
-- active session on both fresh and upgraded databases.
ALTER TABLE "Company"
  ADD COLUMN IF NOT EXISTS "activeFiscalSessionId" TEXT;
