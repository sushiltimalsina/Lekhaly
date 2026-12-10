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

export const LedgerBookSchema = z.enum(["general", "account", "cash", "bank", "expense"]);
export const LedgerBookQuerySchema = ReportPageSchema.extend({
  accountId: z.uuid().optional(),
  partyId: z.uuid().optional()
});

export const RegisterSchema = z.enum(["all", "day-book", "journal", "payment", "receipt", "contra", "voided", "reversal", "unposted"]);
export const VoucherRegisterQuerySchema = ReportPageSchema.extend({ partyId: z.uuid().optional() });
export const AccountSummaryQuerySchema = ReportPageSchema.extend({ groupId: z.uuid().optional() });

export type ReportingPeriodQuery = z.infer<typeof ReportingPeriodSchema>;
export type ReportPageQuery = z.infer<typeof ReportPageSchema>;
export type LedgerBook = z.infer<typeof LedgerBookSchema>;
export type LedgerBookQuery = z.infer<typeof LedgerBookQuerySchema>;
export type VoucherRegister = z.infer<typeof RegisterSchema>;
export type VoucherRegisterQuery = z.infer<typeof VoucherRegisterQuerySchema>;
export type AccountSummaryQuery = z.infer<typeof AccountSummaryQuerySchema>;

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
