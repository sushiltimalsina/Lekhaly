-- Guarantee at most one system reversal for an original voucher. PostgreSQL
-- permits multiple NULLs, so ordinary drafts and non-reversed vouchers remain
-- unaffected.
CREATE UNIQUE INDEX "Voucher_reversalOfVoucherId_key"
ON "Voucher"("reversalOfVoucherId");
