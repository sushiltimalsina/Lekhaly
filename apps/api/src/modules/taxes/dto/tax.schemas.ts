import { z } from "zod";

const TaxCodeFields = z.object({
  name: z.string().trim().min(2).max(100),
  rate: z.number().min(0).max(100),
  treatment: z.enum(["standard", "zero_rated", "exempt"]).default("standard"),
  legalReference: z.string().trim().max(240).optional().nullable(),
  isInclusive: z.boolean().optional(),
  isActive: z.boolean().optional(),
  inputTaxAccountId: z.string().uuid().optional().nullable(),
  outputTaxAccountId: z.string().uuid().optional().nullable()
});
export const TaxCodeSchema = TaxCodeFields.superRefine((value, context) => {
  if (value.treatment !== "standard" && value.rate !== 0) {
    context.addIssue({ code: "custom", path: ["rate"], message: "Zero-rated and exempt tax codes must have a 0% rate." });
  }
});
export const TaxCodeUpdateSchema = TaxCodeFields.partial().superRefine((value, context) => {
  if (value.treatment && value.treatment !== "standard" && value.rate !== undefined && value.rate !== 0) {
    context.addIssue({ code: "custom", path: ["rate"], message: "Zero-rated and exempt tax codes must have a 0% rate." });
  }
});

export const TaxListQuerySchema = z.object({
  isActive: z.coerce.boolean().optional(),
  q: z.string().trim().max(100).optional(),
  skip: z.coerce.number().int().min(0).optional(),
  take: z.coerce.number().int().min(1).max(1000).optional()
});

export const VatReportQuerySchema = z.object({
  from: z.coerce.date().optional(),
  fromBs: z.string().trim().max(20).optional(),
  to: z.coerce.date().optional(),
  toBs: z.string().trim().max(20).optional()
});
export const VatReportExportSchema = VatReportQuerySchema.extend({
  format: z.enum(["csv", "xlsx", "pdf"]),
  source: z.enum(["all", "sales", "purchase", "expense", "fixed_asset", "other"]).default("all"),
  q: z.string().trim().max(200).optional()
});

export const ReorderSchema = z.array(
  z.object({
    id: z.string().uuid(),
    sortOrder: z.number().int(),
  }),
);

export const WithholdingTaxRuleSchema = z.object({
  code: z.string().trim().min(1).max(32).transform((value) => value.toUpperCase()),
  name: z.string().trim().min(2).max(120),
  appliesTo: z.enum(["payment", "receipt", "both"]).default("payment"),
  direction: z.enum(["withheld_by_company", "withheld_from_company"]).default("withheld_by_company"),
  calculationBase: z.enum(["net_before_vat", "gross"]).default("net_before_vat"),
  triggerEvent: z.enum(["payment", "credit"]).default("payment"),
  legalReference: z.string().trim().max(240).optional().nullable(),
  applicableCategories: z.array(z.string().trim().min(1).max(80)).max(100).default([]),
  rate: z.number().min(0).max(100),
  threshold: z.number().min(0).default(0),
  effectiveFrom: z.coerce.date(),
  effectiveTo: z.coerce.date().optional().nullable(),
  payableAccountId: z.string().uuid().optional().nullable(),
  receivableAccountId: z.string().uuid().optional().nullable(),
  isActive: z.boolean().optional()
}).superRefine((value, context) => {
  if (value.effectiveTo && value.effectiveTo < value.effectiveFrom) {
    context.addIssue({ code: "custom", path: ["effectiveTo"], message: "End date must be on or after the start date." });
  }
  if (value.direction === "withheld_by_company" && !value.payableAccountId) {
    context.addIssue({ code: "custom", path: ["payableAccountId"], message: "Map a TDS payable account for tax withheld by the company." });
  }
  if (value.direction === "withheld_from_company" && !value.receivableAccountId) {
    context.addIssue({ code: "custom", path: ["receivableAccountId"], message: "Map a TDS receivable account for tax withheld from the company." });
  }
});

const positiveMoney = z.number().finite().positive().max(999999999999.99)
  .refine((value) => /^\d+(?:\.\d{1,2})?$/.test(String(value)), { message: "Use no more than two decimal places." });

export const CreateTdsRemittanceSchema = z.object({
  reference: z.string().trim().min(1).max(100),
  remittanceDate: z.coerce.date(),
  remittanceDateBs: z.string().trim().max(20).optional(),
  bankAccountId: z.string().uuid(),
  allocations: z.array(z.object({ withholdingVoucherLineId: z.string().uuid(), amount: positiveMoney })).min(1).max(500)
}).superRefine((value, context) => {
  if (new Set(value.allocations.map((entry) => entry.withholdingVoucherLineId)).size !== value.allocations.length) {
    context.addIssue({ code: "custom", path: ["allocations"], message: "A withholding entry can only be allocated once per remittance." });
  }
});

export const CreateTdsCertificateSchema = z.object({
  partyId: z.string().uuid(),
  reference: z.string().trim().min(1).max(100),
  certificateDate: z.coerce.date(),
  certificateDateBs: z.string().trim().max(20).optional(),
  direction: z.enum(["issued_to_supplier", "received_from_customer"]),
  amount: positiveMoney
});

export const MatchTdsCertificateSchema = z.object({
  withholdingVoucherLineId: z.string().uuid(),
  amount: positiveMoney
});
