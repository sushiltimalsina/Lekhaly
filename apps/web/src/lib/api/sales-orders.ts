// apps/web/src/lib/api/sales-orders.ts
import { apiRequest } from "./client";

export type SalesOrderStatus = "draft" | "open" | "fulfilled" | "cancelled";

export type SalesOrderItemInput = {
    itemId?: string;
    description?: string;
    qty: number;
    rate: number;
    taxCodeId?: string;
    warehouseId?: string;
    binId?: string;
    batchNo?: string;
    lotNo?: string;
    expiryDate?: string;
    expiryDateBs?: string;
    serialNumbers?: string[];
};

export type SalesOrderInput = {
    status?: "draft" | "open";
    paymentMethodId?: string | null;
    saleTypeId?: string | null;
    partyId: string;
    orderDate?: string; // ISO
    orderDateBs?: string; // BS string
    dueDate?: string | null;
    dueDateBs?: string | null;
    expectedDelivery?: string; // ISO
    expectedDeliveryBs?: string; // BS string
    customerPoRef?: string;
    salesType?: "vat_13" | "exempt" | "export";
    memo?: string;
    notes?: string;
    terms?: string;
    items: SalesOrderItemInput[];
    sundries?: Array<{
        billSundryId?: string;
        name: string;
        type: "add" | "less";
        rate?: number | null;
        amount: number;
    }>;
};

export type SalesOrderLine = {
    id: string;
    itemId?: string;
    item?: { id: string; name?: string; unit?: string; hsCode?: string | null; productType?: string | null; size?: string | null; model?: string | null; brand?: string | null } | null;
    description?: string;
    qty: number;
    rate: number;
    amount: number;
    fulfilledQty?: number;
    taxCodeId?: string;
    taxAmount?: number;
};

export type SalesOrderParty = {
    id: string;
    name?: string;
};
export type SalesOrderRecord = {
    id: string;
    orderNo: string;
    partyId: string;
    partyName?: string;
    party?: SalesOrderParty | null;
    orderDate: string;
    orderDateBs: string;
    dueDate?: string | null;
    dueDateBs?: string | null;
    expectedDelivery?: string;
    expectedDeliveryBs?: string;
    customerPoRef?: string;
    status: SalesOrderStatus;
    total: number;
    fulfilledAmount?: number;
    memo?: string;
    createdAt: string;
    updatedAt: string;
    items?: SalesOrderLine[];
};

export async function createSalesOrder(input: SalesOrderInput, idempotencyKey?: string) {
    return apiRequest<any>({
        method: "POST",
        path: "/sales-orders",
        body: input,
        headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined,
    });
}

export async function updateSalesOrder(id: string, input: SalesOrderInput) {
    return apiRequest<any>({
        method: "PUT",
        path: `/sales-orders/${id}`,
        body: input,
    });
}

export async function getSalesOrder(id: string) {
    return apiRequest<any>({
        method: "GET",
        path: `/sales-orders/${id}`,
    });
}

export async function listSalesOrders(params?: {
    status?: SalesOrderStatus;
    q?: string;
    from?: Date | string;
    to?: Date | string;
    skip?: number;
    take?: number;
}) {
    return apiRequest<any>({
        method: "GET",
        path: "/sales-orders",
        query: params as any,
    });
}

export async function deleteSalesOrderDraft(id: string) {
    return apiRequest<any>({ method: "DELETE", path: `/sales-orders/${id}/draft` });
}

export async function cancelSalesOrder(id: string) {
    return apiRequest<any>({
        method: "POST",
        path: `/sales-orders/${id}/cancel`,
    });
}

export async function convertToInvoice(id: string) {
    return apiRequest<any>({
        method: "POST",
        path: `/sales-orders/${id}/convert-to-invoice`,
    });
}
