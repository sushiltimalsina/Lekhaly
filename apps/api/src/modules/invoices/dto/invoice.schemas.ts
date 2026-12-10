import { z } from "zod";
import { ReturnStockModeSchema } from "../../../common/transactions/return-allocation";

export const InvoiceItemSchema = z.object({
  originalLineId: z.string().uuid().optional(),
  itemId: z.string().uuid().optional(),
  description: z.string().trim().max(255).optional(),
  qty: z.number().nonnegative().default(0),
  rate: z.number().nonnegative(),
  adjustmentAmount: z.number().positive().refine((amount) => Math.round(amount * 100) === amount * 100, "Adjustment amount supports at most two decimal places").optional(),
  taxCodeId: z.string().uuid().optional(),
  taxCodeIds: z.array(z.string().uuid()).optional(),
  warehouseId: z.string().uuid().optional().nullable(),
  binId: z.string().uuid().optional().nullable(),
  batchNo: z.string().trim().max(120).optional(),
  lotNo: z.string().trim().max(120).optional(),
  expiryDate: z.coerce.date().optional(),
  expiryDateBs: z.string().trim().max(20).optional(),
  serialNumbers: z.array(z.string().trim().min(1).max(120)).optional()
});

export const CreateInvoiceDraftSchema = z.object({
  type: z.enum(["sales", "sales_return"]),
  partyId: z.string().uuid(),
  date: z.coerce.date().optional(),
  dateBs: z.string().trim().max(20).optional(),
  dueDate: z.coerce.date().optional(),
  dueDateBs: z.string().trim().max(20).optional(),
  referenceNo: z.string().trim().max(100).optional(),
  originalInvoiceId: z.string().uuid().optional(),
  stockDispatchId: z.string().uuid().optional(),
  returnReason: z.string().trim().max(500).optional(),
  returnStockMode: ReturnStockModeSchema.optional(),
  receivableAccountId: z.string().uuid(),
  memo: z.string().trim().max(500).optional(),
  additionalNote: z.string().trim().max(2000).optional(),
  termsText: z.string().trim().max(10000).optional(),
  paymentMethodId: z.string().uuid().optional().nullable(),
  saleTypeId: z.string().uuid().optional().nullable(),
  items: z.array(InvoiceItemSchema).min(1),
  sundries: z.array(z.object({
    billSundryId: z.string().uuid().optional(),
    name: z.string().min(1),
    type: z.enum(["add", "less"]),
    rate: z.number().optional().nullable(),
    amount: z.number()
  })).optional()
}).superRefine((data, ctx) => {
  if (!data.date && !data.dateBs) {
    ctx.addIssue({ code: "custom", message: "date or dateBs is required", path: ["date"] });
  }
  if (data.type === "sales") {
    data.items.forEach((item, index) => {
      if (item.qty <= 0 || item.adjustmentAmount !== undefined) {
        ctx.addIssue({ code: "custom", message: "Sales invoice quantities must be positive", path: ["items", index, "qty"] });
      }
      if (!item.itemId) {
        ctx.addIssue({ code: "custom", message: "Select an item or service", path: ["items", index, "itemId"] });
      }
    });
  } else {
    data.items.forEach((item, index) => {
      if (item.adjustmentAmount !== undefined) {
        if (data.returnStockMode !== "financial_only") {
          ctx.addIssue({ code: "custom", message: "Amount-based adjustments require financial-only treatment", path: ["returnStockMode"] });
        }
        if (item.qty !== 0 || item.rate !== 0) {
          ctx.addIssue({ code: "custom", message: "Amount-based adjustments must not include a physical quantity or unit rate", path: ["items", index, "qty"] });
        }
      } else if (item.qty <= 0) {
        ctx.addIssue({ code: "custom", message: "Return quantity must be positive unless an adjustment amount is supplied", path: ["items", index, "qty"] });
      }
    });
  }
  if (data.type === "sales_return" && data.returnStockMode !== "financial_only") {
    data.items.forEach((item, index) => {
      if (item.qty <= 0) ctx.addIssue({ code: "custom", message: "Return quantity is required", path: ["items", index, "qty"] });
    });
  }
  if (data.type === "sales_return" && data.returnStockMode === "financial_only") {
    data.items.forEach((item, index) => {
      if (item.adjustmentAmount == null && item.qty <= 0) ctx.addIssue({ code: "custom", message: "Adjustment amount is required for value adjustments", path: ["items", index, "adjustmentAmount"] });
    });
  }
});

const InvoiceDraftFields = z.object({
  type: z.enum(["sales", "sales_return"]),
  date: z.coerce.date().optional(),
  dateBs: z.string().max(20).optional()
}).passthrough();

export const SaveInvoiceDraftSchema = InvoiceDraftFields.superRefine((data, ctx) => {
  if (!data.date && !data.dateBs) {
    ctx.addIssue({ code: "custom", message: "date or dateBs is required", path: ["date"] });
  }
});

export const UpdateInvoiceDraftSchema = InvoiceDraftFields.partial();

export const InvoiceListQuerySchema = z.object({
  type: z.enum(["sales", "sales_return"]).optional(),
  partyId: z.string().uuid().optional(),
  q: z.string().trim().max(100).optional(),
  status: z.enum(["draft", "posted", "void"]).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  skip: z.coerce.number().int().min(0).optional(),
  take: z.coerce.number().int().min(1).max(200).optional()
});
