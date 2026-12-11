import { z } from "zod";

const bsDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const ReportingPeriodSchema = z.object({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  fromBs: bsDate.optional(),
  toBs: bsDate.optional(),
  fiscalSessionId: z.uuid().optional()
});

export const ReportPageSchema = ReportingPeriodSchema.extend({
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50)
});
export const ReconciliationStatementQuerySchema = ReportPageSchema.pick({ page: true, pageSize: true });
export const StatementIdSchema = z.uuid();

export const LedgerBookSchema = z.enum(["general", "account", "cash", "bank", "expense"]);
export const LedgerBookQuerySchema = ReportPageSchema.extend({
  accountId: z.uuid().optional(),
  partyId: z.uuid().optional()
});

export const RegisterSchema = z.enum([
  "all", "day-book", "journal", "payment", "receipt", "contra", "voided", "reversal", "unposted",
  "foreign-currency", "exchange-rate-history"
]);
export const VoucherRegisterQuerySchema = ReportPageSchema.extend({
  partyId: z.uuid().optional()
});
export const AccountSummaryQuerySchema = ReportPageSchema.extend({ groupId: z.uuid().optional() });

export type ReportingPeriodQuery = z.infer<typeof ReportingPeriodSchema>;
export type ReportPageQuery = z.infer<typeof ReportPageSchema>;
export type LedgerBook = z.infer<typeof LedgerBookSchema>;
export type LedgerBookQuery = z.infer<typeof LedgerBookQuerySchema>;
export type VoucherRegister = z.infer<typeof RegisterSchema>;
export type VoucherRegisterQuery = z.infer<typeof VoucherRegisterQuerySchema>;
export type AccountSummaryQuery = z.infer<typeof AccountSummaryQuerySchema>;

export const SalesReportSchema = z.enum(["register", "returns", "by-customer", "by-product", "by-category", "monthly", "discounts", "profitability"]);
export const SalesReportQuerySchema = VoucherRegisterQuerySchema;
export type SalesReport = z.infer<typeof SalesReportSchema>;
export type SalesReportQuery = z.infer<typeof SalesReportQuerySchema>;
export const PurchaseReportSchema = z.enum([
  "register", "returns", "by-supplier", "by-product", "by-category", "price-analysis", "imports", "landed-cost"
]);
export type PurchaseReport = z.infer<typeof PurchaseReportSchema>;
export const StockReportSchema = z.enum(["summary", "ledger", "warehouse", "movement", "adjustments", "transfers"]);
export const StockReportQuerySchema = ReportPageSchema.extend({ itemId: z.uuid().optional(), warehouseId: z.uuid().optional() });
export type StockReport = z.infer<typeof StockReportSchema>;
export type StockReportQuery = z.infer<typeof StockReportQuerySchema>;
export const PartyReportQuerySchema = ReconciliationStatementQuerySchema.extend({
  asOf: z.iso.date().optional(), asOfBs: bsDate.optional()
});
export type PartyReportQuery = z.infer<typeof PartyReportQuerySchema>;
export const ControlReportSchema = z.enum(["number-gaps", "duplicate-references"]);
export type ControlReport = z.infer<typeof ControlReportSchema>;
export const AuditReportQuerySchema = ReportPageSchema.extend({ actorUserId: z.uuid().optional() });
export type AuditReportQuery = z.infer<typeof AuditReportQuerySchema>;

const accountIds = z.string().transform((value) => value.split(",").map((id) => id.trim())).pipe(z.array(z.uuid()).min(1).max(100));
export const CashFlowQuerySchema = ReportPageSchema.extend({
  compareFrom: z.iso.date().optional(),
  compareTo: z.iso.date().optional(),
  compareFromBs: bsDate.optional(),
  compareToBs: bsDate.optional(),
  operatingAccountIds: accountIds.optional(),
  investingAccountIds: accountIds.optional(),
  financingAccountIds: accountIds.optional()
});
export type CashFlowQuery = z.infer<typeof CashFlowQuerySchema>;

export const CashFlowExportSchema = CashFlowQuerySchema.extend({ format: z.enum(["csv", "xlsx", "pdf"]) });
export type CashFlowExportQuery = z.infer<typeof CashFlowExportSchema>;
