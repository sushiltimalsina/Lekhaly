import { z } from "zod";
import { InvoiceItemSchema } from "../../invoices/dto/invoice.schemas";

export const SalesOrderItemSchema = InvoiceItemSchema.omit({ taxCodeIds: true, originalLineId: true }).extend({
    itemId: z.string().uuid()
});

export const CreateSalesOrderSchema = z.object({
    partyId: z.string().uuid(),
    status: z.enum(["draft", "open"]).optional(),
    paymentMethodId: z.string().uuid().optional().nullable(),
    saleTypeId: z.string().uuid().optional().nullable(),
    orderDate: z.coerce.date().optional(),
    orderDateBs: z.string().trim().max(20).optional(),
    dueDate: z.coerce.date().optional().nullable(),
    dueDateBs: z.string().trim().max(20).optional().nullable(),
    expectedDelivery: z.coerce.date().optional(),
    expectedDeliveryBs: z.string().trim().max(20).optional(),
    customerPoRef: z.string().trim().max(100).optional(),
    salesType: z.enum(["vat_13", "exempt", "export"]).optional(),
    memo: z.string().trim().max(500).optional(),
    notes: z.string().trim().max(2000).optional(),
    terms: z.string().trim().max(10000).optional(),
    items: z.array(SalesOrderItemSchema).min(1),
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

const SalesOrderDraftFields = z.object({
    status: z.enum(["draft", "open"]).optional(),
    orderDate: z.coerce.date().optional(),
    orderDateBs: z.string().max(20).optional()
}).passthrough();

export const SaveSalesOrderSchema = SalesOrderDraftFields.superRefine((data, ctx) => {
    if (!data.orderDate && !data.orderDateBs) {
        ctx.addIssue({ code: "custom", message: "orderDate or orderDateBs is required", path: ["orderDate"] });
    }
});

export const UpdateSalesOrderDraftSchema = SalesOrderDraftFields.partial();

export type SalesOrderInput = z.infer<typeof CreateSalesOrderSchema>;

export const SalesOrderListQuerySchema = z.object({
    status: z.enum(["draft", "open", "fulfilled", "cancelled"]).optional(),
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
    q: z.string().trim().max(200).optional(),
    skip: z.coerce.number().int().min(0).optional(),
    take: z.coerce.number().int().min(1).max(200).optional()
});
