import { z } from "zod";

const AccountFields = z.object({
  code: z.string().trim().min(2).max(16).optional(),
  name: z.string().trim().min(2).max(120),
  type: z.enum(["asset", "liability", "equity", "income", "expense"]).optional(),
  balanceSheetClass: z.enum(["current", "current_quick", "non_current"]).nullish(),
  controlPurpose: z.enum(["general", "general_asset", "general_liability", "general_income", "general_expense", "cash", "bank", "inventory", "fixed_asset", "trade_receivable", "trade_payable", "customer_advance", "supplier_advance"]).optional(),
  purposeOverride: z.boolean().optional(),
  parentId: z.string().uuid().nullish(),
  isGroup: z.boolean().optional(),
  isPostable: z.boolean().optional(),
  isActive: z.boolean().optional(),
  isContra: z.boolean().optional(),
  tdsApplicable: z.boolean().optional(),
  tdsRuleId: z.string().uuid().optional().nullable()
});

export const CreateAccountSchema = AccountFields.refine(
  account => account.isContra !== true || account.type === undefined || account.type === "income" || account.type === "expense",
  { message: "Contra accounts must be income or expense accounts", path: ["isContra"] }
);

export const UpdateAccountSchema = AccountFields.partial().refine(
  account => account.isContra !== true || account.type === undefined || account.type === "income" || account.type === "expense",
  { message: "Contra accounts must be income or expense accounts", path: ["isContra"] }
);

export const ListAccountQuerySchema = z.object({
  type: z.enum(["asset", "liability", "equity", "income", "expense"]).optional(),
  isActive: z.coerce.boolean().optional(),
  q: z.string().trim().max(120).optional(),
  skip: z.coerce.number().int().min(0).optional(),
  take: z.coerce.number().int().min(1).max(1000).optional(),
  includeBalance: z.coerce.boolean().optional()
});
