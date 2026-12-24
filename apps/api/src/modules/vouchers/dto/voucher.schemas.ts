import { z } from "zod";
import { ReturnStockModeSchema } from "../../../common/transactions/return-allocation";

export const VoucherLineSchema = z.object({
  originalLineId: z.string().uuid().optional(),
  accountId: z.string().uuid().optional(),
  partyId: z.string().uuid().optional(),
  itemId: z.string().uuid().optional(),
  description: z.string().trim().max(255).optional(),
  debit: z.number().nonnegative().default(0),
  credit: z.number().nonnegative().default(0),
  qty: z.coerce.number().default(0),
  adjustmentAmount: z.number().finite().positive().max(999999999999.99)
    .refine((amount) => /^\d+(?:\.\d{1,2})?$/.test(String(amount)), {
      message: "Use no more than two decimal places."
    }).optional(),
  taxCodeId: z.string().uuid().optional(),
  taxAmount: z.number().nonnegative().default(0),
  withholdingRuleId: z.string().uuid().optional(),
  withholdingBaseAmount: z.number().nonnegative().optional(),
  withholdingConfirmed: z.boolean().optional(),
  withholdingCertificateReference: z.string().trim().max(120).optional(),
  inputVatRecoveryPercent: z.number().min(0).max(100).optional(),
  inputVatCharged: z.boolean().optional(),
  inputVatDocumentAmount: z.number().nonnegative().optional(),
  warehouseId: z.string().uuid().optional().nullable(),
  binId: z.string().uuid().optional().nullable(),
  batchNo: z.string().trim().max(120).optional(),
  lotNo: z.string().trim().max(120).optional(),
  expiryDate: z.coerce.date().optional(),
  expiryDateBs: z.string().trim().max(20).optional(),
  serialNumbers: z.array(z.string().trim().min(1).max(120)).optional()
});

const VoucherDraftBaseSchema = z.object({
  voucherType: z.enum([
    "sales_invoice",
    "sales_return",
    "purchase",
    "purchase_return",
    "receipt",
    "payment",
    "journal",
    "opening",
    "reversal",
    "contra"
  ]),
  voucherDate: z.coerce.date().optional(),
  voucherDateBs: z.string().trim().max(20).optional(),
  dueDate: z.coerce.date().optional().nullable(),
  dueDateBs: z.string().trim().max(20).optional().nullable(),
  referenceNo: z.string().trim().max(100).optional(),
  vendorInvoiceNo: z.string().trim().max(100).optional(),
  vendorInvoiceDate: z.coerce.date().optional(),
  purchaseDocumentKind: z.enum(["supplier_invoice", "alternative"]).optional(),
  customsDeclarationNo: z.string().trim().max(100).optional().nullable(),
  customsDeclarationDate: z.coerce.date().optional().nullable(),
  goodsReceiptId: z.string().uuid().nullable().optional(),
  originalPurchaseId: z.string().uuid().optional(),
  returnReason: z.string().trim().max(500).optional(),
  returnStockMode: ReturnStockModeSchema.exclude(["no_restock"]).optional(),
  supplierCreditNoteNo: z.string().trim().min(1).max(100).optional(),
  supplierCreditNoteDate: z.coerce.date().optional(),
  paymentMethod: z.string().trim().max(120).optional(),
  paymentMethodId: z.string().uuid().optional(),
  purchaseType: z.string().trim().max(120).optional(),
  purchaseTypeId: z.string().uuid().optional(),
  purchaseSupplyType: z.enum(["domestic", "import"]).optional(),
  partyId: z.string().uuid().optional(),
  memo: z.string().trim().max(500).optional(),
  additionalNote: z.string().trim().max(2000).optional(),
  termsText: z.string().trim().max(10000).optional(),
  documentCurrency: z.string().trim().regex(/^[A-Z]{3}$/).optional(),
  documentExchangeRate: z.number().finite().positive().max(999999999999.99999999).optional(),
  lines: z.array(VoucherLineSchema).min(1)
});

export const CreateVoucherDraftSchema = VoucherDraftBaseSchema.superRefine((data, ctx) => {
  if (!data.voucherDate && !data.voucherDateBs) {
    ctx.addIssue({ code: "custom", message: "voucherDate or voucherDateBs is required", path: ["voucherDate"] });
  }
  const requiresParty = ["sales_invoice", "sales_return", "purchase", "purchase_return"];
  const forbidsParty = ["journal", "opening", "reversal", "contra"];
  if (requiresParty.includes(data.voucherType) && !data.partyId) {
    ctx.addIssue({ code: "custom", message: "Party is required for this voucher type", path: ["partyId"] });
  }
  if (forbidsParty.includes(data.voucherType) && data.partyId) {
    ctx.addIssue({ code: "custom", message: "Party is not allowed for this voucher type", path: ["partyId"] });
  }
  data.lines.forEach((line, index) => {
    const partyAccountCanBeResolved = ["payment", "receipt", "purchase"].includes(data.voucherType) && Boolean(line.partyId) && !line.itemId;
    if (!line.accountId && !partyAccountCanBeResolved) {
      ctx.addIssue({
        code: "custom",
        message: "Account is required unless this line resolves to a party control account",
        path: ["lines", index, "accountId"]
      });
    }
    if (line.adjustmentAmount !== undefined && data.voucherType !== "purchase_return") {
      ctx.addIssue({ code: "custom", message: "Amount-based adjustments only apply to purchase returns", path: ["lines", index, "adjustmentAmount"] });
    }
    if (line.adjustmentAmount !== undefined && (data.returnStockMode !== "financial_only" || line.qty !== 0)) {
      ctx.addIssue({ code: "custom", message: "Amount-based adjustments require financial-only treatment and zero quantity", path: ["lines", index, "qty"] });
    }
  });
});

export const SaveVoucherDraftSchema = z.object({
  voucherType: z.enum([
    "sales_invoice", "sales_return", "purchase", "purchase_return",
    "receipt", "payment", "journal", "opening", "reversal", "contra"
  ]),
  voucherDate: z.coerce.date().optional(),
  voucherDateBs: z.string().max(20).optional()
}).passthrough().superRefine((data, ctx) => {
  if (!data.voucherDate && !data.voucherDateBs) {
    ctx.addIssue({ code: "custom", message: "voucherDate or voucherDateBs is required", path: ["voucherDate"] });
  }
});

export const UpdateVoucherDraftSchema = z.object({
  voucherType: z.enum([
    "sales_invoice", "sales_return", "purchase", "purchase_return",
    "receipt", "payment", "journal", "opening", "reversal", "contra"
  ]).optional(),
  voucherDate: z.coerce.date().optional(),
  voucherDateBs: z.string().max(20).optional()
}).passthrough();

const SettlementAmountSchema = z.number().finite().positive().max(999999999999.99)
  .refine((amount) => /^\d+(?:\.\d{1,2})?$/.test(String(amount)), {
    message: "Use no more than two decimal places."
  });

export const CreateVoucherSettlementAllocationSchema = z.object({
  targetVoucherId: z.string().uuid(),
  amount: SettlementAmountSchema,
  allocationMode: z.enum(["automatic", "explicit", "unaged"]).optional(),
  detailAllocations: z.array(z.object({
    detailId: z.string().uuid(),
    amount: SettlementAmountSchema
  })).max(500).optional(),
  reassignmentOfAllocationId: z.string().uuid().optional()
}).superRefine((input, ctx) => {
  if (input.allocationMode === "explicit" && !input.detailAllocations?.length) {
    ctx.addIssue({ code: "custom", message: "Select at least one invoice detail for explicit allocation.", path: ["detailAllocations"] });
  }
  if (input.allocationMode === "unaged" && input.detailAllocations?.length) {
    ctx.addIssue({ code: "custom", message: "An unaged allocation cannot include invoice details.", path: ["detailAllocations"] });
  }
  const detailIds = input.detailAllocations?.map((row) => row.detailId) ?? [];
  if (new Set(detailIds).size !== detailIds.length) {
    ctx.addIssue({ code: "custom", message: "An invoice detail can only be selected once.", path: ["detailAllocations"] });
  }
});

export const ReverseVoucherSettlementAllocationSchema = z.object({
  reason: z.string().trim().min(8).max(500),
  voucherDate: z.coerce.date().optional()
});

const AdvanceAmountSchema = z.number().finite().positive().max(999999999999.99)
  .refine((amount) => /^\d+(?:\.\d{1,2})?$/.test(String(amount)), {
    message: "Use no more than two decimal places."
  });

export const CreatePartyAdvanceApplicationSchema = z.object({
  partyId: z.string().uuid(),
  partyRole: z.enum(["customer", "supplier"]).optional(),
  advanceAccountId: z.string().uuid().optional(),
  voucherDate: z.coerce.date().optional(),
  allocations: z.array(z.object({
    targetVoucherId: z.string().uuid(),
    openingDetailId: z.string().uuid().optional(),
    amount: AdvanceAmountSchema
  })).min(1).max(500)
}).superRefine((input, ctx) => {
  const targets = input.allocations.map((entry) => `${entry.targetVoucherId}:${entry.openingDetailId ?? "unaged"}`);
  if (new Set(targets).size !== targets.length) {
    ctx.addIssue({ code: "custom", message: "An invoice or opening detail can only appear once.", path: ["allocations"] });
  }
});

export const ReversePartyAdvanceApplicationSchema = z.object({
  reason: z.string().trim().min(8).max(500),
  voucherDate: z.coerce.date().optional()
});

export const ListPartyAdvanceApplicationsSchema = z.object({
  partyId: z.string().uuid(),
  asOf: z.coerce.date().optional()
});

export const ListOpenVoucherBalancesSchema = z.object({ partyId: z.string().uuid() });

export const ListVoucherQuerySchema = z.object({
  status: z.enum(["draft", "pending_post", "posted", "void", "unposted"]).optional(),
  voucherType: z.enum([
    "sales_invoice",
    "sales_return",
    "purchase",
    "purchase_return",
    "receipt",
    "payment",
    "journal",
    "opening",
    "reversal",
    "contra"
  ]).optional(),
  partyId: z.string().uuid().optional(),
  createdByUserId: z.string().uuid().optional(),
  postedByUserId: z.string().uuid().optional(),
  voidedByUserId: z.string().uuid().optional(),
  voucherNumber: z.string().trim().max(64).optional(),
  memo: z.string().trim().max(200).optional(),
  q: z.string().trim().max(200).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  skip: z.coerce.number().int().min(0).optional(),
  take: z.coerce.number().int().min(1).max(100).optional()
});
