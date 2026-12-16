import { z } from "zod";

export const ReportingFrameworkSchema = z.object({
  framework: z.enum(["nfrs", "nfrs_sme", "nas_me", "nas_npo"])
});

export const ReportQuerySchema = z.object({
  from: z.coerce.date().optional(),
  fromBs: z.string().trim().max(20).optional(),
  to: z.coerce.date().optional(),
  toBs: z.string().trim().max(20).optional(),
  fiscalPeriod: z.enum(["current", "previous"]).optional()
});

export const PartyAgingQuerySchema = ReportQuerySchema.extend({
  asOf: z.coerce.date().optional(),
  asOfBs: z.string().trim().max(20).optional()
});

export const ProfitLossQuerySchema = ReportQuerySchema.extend({
  fiscalPeriod: z.enum(["current", "previous"]).optional()
});

export const TradingAccountQuerySchema = ProfitLossQuerySchema.extend({
  compare: z.union([z.boolean(), z.stringbool()]).optional()
});
export type TradingAccountQuery = z.infer<typeof TradingAccountQuerySchema>;

export const TradingAccountExportSchema = TradingAccountQuerySchema.extend({
  format: z.enum(["csv", "xlsx", "pdf"])
});
export type TradingAccountExportQuery = z.infer<typeof TradingAccountExportSchema>;

export const BalanceSheetQuerySchema = ReportQuerySchema.pick({
  from: true,
  fromBs: true,
  to: true,
  toBs: true
}).extend({
  asOf: z.coerce.date().optional(),
  asOfBs: z.string().trim().max(20).optional(),
  compareAsOf: z.coerce.date().optional(),
  compareAsOfBs: z.string().trim().max(20).optional(),
  comparison: z.enum([
    "none",
    "previous-fiscal-year-end",
    "same-date-last-year",
    "previous-month-end",
    "custom"
  ]).optional(),
  search: z.string().trim().max(200).optional()
});

export const LedgerQuerySchema = z
  .object({
    accountId: z.string().uuid().optional(),
    partyId: z.string().uuid().optional(),
    from: z.coerce.date().optional(),
    fromBs: z.string().trim().max(20).optional(),
    to: z.coerce.date().optional(),
    toBs: z.string().trim().max(20).optional()
  })
  .refine((value) => !!value.accountId || !!value.partyId, {
    message: "Either accountId or partyId is required."
  });

const bsDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const CashFlowQuerySchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  fromBs: bsDate.optional(),
  toBs: bsDate.optional(),
  fiscalSessionId: z.string().uuid().optional(),
  compareFrom: z.coerce.date().optional(),
  compareTo: z.coerce.date().optional(),
  compareFromBs: bsDate.optional(),
  compareToBs: bsDate.optional(),
  operatingAccountIds: z.string().transform((value) => value.split(",").map((id) => id.trim())).pipe(z.array(z.string().uuid()).min(1).max(100)).optional(),
  investingAccountIds: z.string().transform((value) => value.split(",").map((id) => id.trim())).pipe(z.array(z.string().uuid()).min(1).max(100)).optional(),
  financingAccountIds: z.string().transform((value) => value.split(",").map((id) => id.trim())).pipe(z.array(z.string().uuid()).min(1).max(100)).optional(),
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50)
});
export type CashFlowQuery = z.infer<typeof CashFlowQuerySchema>;

export const CashFlowExportSchema = CashFlowQuerySchema.extend({
  format: z.enum(["csv", "xlsx", "pdf"])
});
export type CashFlowExportQuery = z.infer<typeof CashFlowExportSchema>;

export const ExportReportSchema = ProfitLossQuerySchema.extend({
  report: z.enum(["trial-balance", "profit-loss", "balance-sheet", "party-aging", "ledger"]),
  format: z.enum(["pdf", "csv", "xlsx"]).default("pdf"),
  asOf: z.coerce.date().optional(),
  asOfBs: z.string().trim().max(20).optional(),
  compareAsOf: z.coerce.date().optional(),
  compareAsOfBs: z.string().trim().max(20).optional(),
  comparison: z.enum([
    "none",
    "previous-fiscal-year-end",
    "same-date-last-year",
    "previous-month-end",
    "custom"
  ]).optional(),
  balanceView: z.enum(["opening", "movement", "closing"]).optional(),
  allColumns: z.boolean().optional(),
  accountType: z.enum(["asset", "liability", "equity", "income", "expense"]).optional(),
  search: z.string().trim().max(200).optional(),
  showZero: z.boolean().optional(),
  includeInactive: z.boolean().optional(),
  presentation: z.enum(["grouped", "flat"]).optional(),
  compare: z.boolean().optional(),
  partyId: z.string().uuid().optional(),
  accountId: z.string().uuid().optional()
}).refine((value) => value.report !== "ledger" || !!value.accountId || !!value.partyId, {
  message: "Either accountId or partyId is required for a ledger export."
});
