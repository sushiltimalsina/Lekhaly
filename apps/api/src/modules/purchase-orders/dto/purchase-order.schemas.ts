import { z } from "zod";
import { InvoiceItemSchema } from "../../invoices/dto/invoice.schemas";

export const PurchaseOrderItemSchema = InvoiceItemSchema.omit({ taxCodeIds: true, originalLineId: true }).extend({
    itemId: z.string().uuid()
});

export const CreatePurchaseOrderSchema = z.object({
    partyId: z.string().uuid(),
    status: z.enum(["draft", "open"]).optional(),
    paymentMethodId: z.string().uuid().optional().nullable(),
    purchaseTypeId: z.string().uuid().optional().nullable(),
    orderDate: z.coerce.date().optional(),
    orderDateBs: z.string().trim().max(20).optional(),
    dueDate: z.coerce.date().optional().nullable(),
    dueDateBs: z.string().trim().max(20).optional().nullable(),
    expectedDelivery: z.coerce.date().optional(),
    expectedDeliveryBs: z.string().trim().max(20).optional(),
    vendorRef: z.string().trim().max(100).optional(),
    memo: z.string().trim().max(500).optional(),
    notes: z.string().trim().max(2000).optional(),
    terms: z.string().trim().max(10000).optional(),
    items: z.array(PurchaseOrderItemSchema).min(1),
    sundries: z.array(z.object({
        billSundryId: z.string().uuid().optional(),
        name: z.string().min(1),
        type: z.enum(["add", "less"]),
        rate: z.number().optional().nullable(),
        amount: z.number()
    })).optional()
}).superRefine((data, ctx) => {
    if (!data.orderDate && !data.orderDateBs) {
        ctx.addIssue({ code: "custom", message: "orderDate or orderDateBs is required", path: ["orderDate"] });
    }
});

const PurchaseOrderDraftFields = z.object({
    status: z.enum(["draft", "open"]).optional(),
    orderDate: z.coerce.date().optional(),
    orderDateBs: z.string().max(20).optional()
}).passthrough();

export const SavePurchaseOrderSchema = PurchaseOrderDraftFields.superRefine((data, ctx) => {
    if (!data.orderDate && !data.orderDateBs) {
        ctx.addIssue({ code: "custom", message: "orderDate or orderDateBs is required", path: ["orderDate"] });
    }
});

export const UpdatePurchaseOrderDraftSchema = PurchaseOrderDraftFields.partial();

export type PurchaseOrderInput = z.infer<typeof CreatePurchaseOrderSchema>;

export const PurchaseOrderListQuerySchema = z.object({
    status: z.enum(["draft", "open", "received", "cancelled"]).optional(),
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
    q: z.string().trim().max(200).optional(),
    skip: z.coerce.number().int().min(0).optional(),
    take: z.coerce.number().int().min(1).max(200).optional()
});
