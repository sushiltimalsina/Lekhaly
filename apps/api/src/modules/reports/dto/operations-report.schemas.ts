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
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
  q: z.string().trim().max(200).optional()
});
export const ReconciliationStatementQuerySchema = ReportPageSchema.pick({ page: true, pageSize: true });
export const StatementIdSchema = z.uuid();

export const ReportSearchSchema = z.string().trim().max(200).optional();
const VoucherReportFiltersSchema = ReportingPeriodSchema.extend({
  partyId: z.uuid().optional(),
  status: z.enum(["draft", "pending_post", "posted", "void"]).optional(),
  q: ReportSearchSchema,
  minAmount: z.coerce.number().finite().min(0).optional(),
  maxAmount: z.coerce.number().finite().min(0).optional()
});
const LedgerReportFiltersSchema = VoucherReportFiltersSchema.extend({ accountId: z.uuid().optional() });
const LedgerBookFiltersSchema = LedgerReportFiltersSchema.extend({
  voucherType: z.enum(["sales_invoice", "sales_return", "purchase", "purchase_return", "receipt", "payment", "journal", "opening", "reversal", "contra"]).optional(),
  sortBy: z.enum(["narration", "entry", "voucher"]).optional(),
  sortDirection: z.enum(["asc", "desc"]).optional()
});

export const LedgerBookSchema = z.enum(["general", "account", "cash", "bank", "expense"]);
export const LedgerBookQuerySchema = ReportPageSchema.extend(LedgerBookFiltersSchema.shape);
export const LedgerBookExportSchema = LedgerBookFiltersSchema.extend({
  format: z.enum(["csv", "xlsx", "pdf"])
});

export const RegisterSchema = z.enum([
  "all", "day-book", "journal", "payment", "receipt", "contra", "voided", "reversal", "unposted",
  "foreign-currency", "exchange-rate-history"
]);
export const VoucherRegisterQuerySchema = ReportPageSchema.extend(VoucherReportFiltersSchema.shape);
export const VoucherRegisterExportSchema = VoucherReportFiltersSchema.extend({
  format: z.enum(["csv", "xlsx", "pdf"])
});
export const OrderRegisterSchema = z.enum(["sales", "purchase"]);
const OrderRegisterFiltersSchema = ReportingPeriodSchema.extend({
  partyId: z.uuid().optional(),
  status: z.enum(["draft", "open", "fulfilled", "received", "cancelled"]).optional(),
  q: ReportSearchSchema,
  minAmount: z.coerce.number().finite().min(0).optional(),
  maxAmount: z.coerce.number().finite().min(0).optional()
});
export const OrderRegisterQuerySchema = ReportPageSchema.extend(OrderRegisterFiltersSchema.shape);
export const OrderRegisterExportSchema = OrderRegisterFiltersSchema.extend({ format: z.enum(["csv", "xlsx", "pdf"]) });
export type OrderRegister = z.infer<typeof OrderRegisterSchema>;
export type OrderRegisterQuery = z.infer<typeof OrderRegisterQuerySchema>;
export type OrderRegisterExportQuery = z.infer<typeof OrderRegisterExportSchema>;
export const AccountSummaryQuerySchema = ReportPageSchema.extend({ groupId: z.uuid().optional() });
export const AccountSummaryExportSchema = ReportingPeriodSchema.extend({ format: z.enum(["csv", "xlsx", "pdf"]) });
export const FixedAssetRegisterQuerySchema = z.object({
  asOf: z.iso.date().optional(),
  q: z.string().trim().max(200).optional(),
  category: z.string().trim().max(120).optional(),
  accountId: z.uuid().optional(),
  location: z.string().trim().max(120).optional(),
  status: z.enum(["all", "active", "disposed"]).default("all")
});
export const FixedAssetCreateSchema = z.object({
  sourceLineId: z.uuid(), assetCode: z.string().trim().min(1).max(40).optional(), assetName: z.string().trim().max(200).optional(), assetTag: z.string().trim().max(80).optional(),
  vin: z.string().trim().max(100).optional(), assetClass: z.string().trim().max(120).optional(), availableForUseAt: z.iso.date().optional(),
  usefulLifeMonths: z.coerce.number().int().positive().max(1200).optional(), depreciationMethod: z.enum(["straight_line", "declining_balance"]).default("straight_line"),
  taxDepreciationClass: z.enum(["A", "B", "C", "D", "E"]).nullable().optional(), taxAccelerated: z.boolean().default(false),
  residualValue: z.coerce.number().nonnegative().default(0), location: z.string().trim().max(120).optional(), custodian: z.string().trim().max(120).optional()
}).strict();
export const FixedAssetUpdateSchema = FixedAssetCreateSchema.omit({ sourceLineId: true, assetCode: true }).partial().strict();
export const FixedAssetActivitySchema = z.object({
  activityType: z.enum(["transfer", "disposal", "impairment", "depreciation"]), effectiveDate: z.iso.date(), amount: z.coerce.number().nonnegative().default(0),
  toLocation: z.string().trim().max(120).optional(), custodian: z.string().trim().max(120).optional(), note: z.string().trim().max(1000).optional(), voucherId: z.uuid().optional(), voucherNumber: z.string().trim().max(80).optional()
}).strict();

export type ReportingPeriodQuery = z.infer<typeof ReportingPeriodSchema>;
export type ReportPageQuery = z.infer<typeof ReportPageSchema>;
export type LedgerBook = z.infer<typeof LedgerBookSchema>;
export type LedgerBookQuery = z.infer<typeof LedgerBookQuerySchema>;
export type LedgerBookExportQuery = z.infer<typeof LedgerBookExportSchema>;
export type VoucherRegister = z.infer<typeof RegisterSchema>;
export type VoucherRegisterQuery = z.infer<typeof VoucherRegisterQuerySchema>;
export type VoucherRegisterExportQuery = z.infer<typeof VoucherRegisterExportSchema>;
export type AccountSummaryQuery = z.infer<typeof AccountSummaryQuerySchema>;
export type AccountSummaryExportQuery = z.infer<typeof AccountSummaryExportSchema>;
export type FixedAssetRegisterQuery = z.infer<typeof FixedAssetRegisterQuerySchema>;
export type FixedAssetCreate = z.infer<typeof FixedAssetCreateSchema>;
export type FixedAssetUpdate = z.infer<typeof FixedAssetUpdateSchema>;
export type FixedAssetActivityInput = z.infer<typeof FixedAssetActivitySchema>;

export const SalesReportSchema = z.enum(["register", "returns", "by-customer", "by-product", "by-category", "monthly", "discounts", "profitability"]);
export const TransactionRegisterSchema = z.enum(["register", "returns"]);
export type TransactionRegister = z.infer<typeof TransactionRegisterSchema>;
export const SalesReportQuerySchema = VoucherRegisterQuerySchema;
export type SalesReport = z.infer<typeof SalesReportSchema>;
export type SalesReportQuery = z.infer<typeof SalesReportQuerySchema>;
export const ForecastQuerySchema = z.object({
  throughMonth: z.string().regex(/^[1-9]\d{3}-(?:0[1-9]|1[0-2])$/).optional(),
  historyMonths: z.coerce.number().int().min(3).max(24).default(6),
  forecastMonths: z.coerce.number().int().min(1).max(12).default(3)
}).strict();
export type ForecastQuery = z.infer<typeof ForecastQuerySchema>;
export const PurchaseReportSchema = z.enum([
  "register", "returns", "by-supplier", "by-product", "by-category", "price-analysis", "imports", "landed-cost"
]);
export type PurchaseReport = z.infer<typeof PurchaseReportSchema>;
export const StockReportSchema = z.enum(["summary", "ledger", "warehouse", "movement", "adjustments", "transfers"]);
export const StockReportQuerySchema = ReportPageSchema.extend({ itemId: z.uuid().optional(), warehouseId: z.uuid().optional() });
export type StockReport = z.infer<typeof StockReportSchema>;
export type StockReportQuery = z.infer<typeof StockReportQuerySchema>;
export const OperationsReportExportSchema = ReportingPeriodSchema.extend({
  format: z.enum(["csv", "xlsx", "pdf"]),
  q: ReportSearchSchema,
  partyId: z.uuid().optional(),
  minAmount: z.coerce.number().finite().min(0).optional(),
  maxAmount: z.coerce.number().finite().min(0).optional(),
  itemId: z.uuid().optional(),
  warehouseId: z.uuid().optional()
});
export type OperationsReportExportQuery = z.infer<typeof OperationsReportExportSchema>;
export const VatReconciliationExportSchema = ReportingPeriodSchema.extend({
  format: z.enum(["csv", "xlsx", "pdf"]),
  accountId: z.union([z.uuid(), z.enum(["all", "unmapped"])]).optional(),
  status: z.enum(["exceptions", "all", "matched", "mismatched", "register_only", "gl_only"]).optional(),
});
export type VatReconciliationExportQuery = z.infer<typeof VatReconciliationExportSchema>;
export const StockHealthReportSchema = z.enum(["low-stock", "overstock", "slow-moving", "dead-stock"]);
export const StockHealthQuerySchema = ReconciliationStatementQuerySchema.extend({
  asOf: z.iso.date().optional(),
  asOfBs: bsDate.optional(),
  itemId: z.uuid().optional(),
  warehouseId: z.uuid().optional(),
  maximumQuantity: z.coerce.number().positive().max(999999999999.99).optional(),
  slowDays: z.coerce.number().int().min(1).max(3_649).default(30),
  deadDays: z.coerce.number().int().min(2).max(3_650).default(90)
}).strict().refine((query) => query.slowDays < query.deadDays, {
  message: "Slow-moving days must be less than dead-stock days."
});
export type StockHealthReport = z.infer<typeof StockHealthReportSchema>;
export type StockHealthQuery = z.infer<typeof StockHealthQuerySchema>;
export const StockExpiryQuerySchema = ReconciliationStatementQuerySchema.extend({
  itemId: z.uuid().optional(),
  warehouseId: z.uuid().optional(),
  daysAhead: z.coerce.number().int().min(0).max(365).default(30),
  includeExpired: z.enum(["true", "false"]).default("true").transform((value) => value === "true")
}).strict();
export type StockExpiryQuery = z.infer<typeof StockExpiryQuerySchema>;
export const PartyReportQuerySchema = ReconciliationStatementQuerySchema.extend({
  asOf: z.iso.date().optional(), asOfBs: bsDate.optional()
});
export type PartyReportQuery = z.infer<typeof PartyReportQuerySchema>;
export const ControlReportSchema = z.enum(["number-gaps", "duplicate-references"]);
export type ControlReport = z.infer<typeof ControlReportSchema>;
export const AuditReportQuerySchema = ReportPageSchema.extend({ actorUserId: z.uuid().optional() });
export type AuditReportQuery = z.infer<typeof AuditReportQuerySchema>;
