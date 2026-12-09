// apps/web/src/lib/api/purchase-orders.ts
import { apiRequest } from "./client";

export type PurchaseOrderStatus = "draft" | "open" | "received" | "cancelled";

export type PurchaseOrderItemInput = {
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

export type PurchaseOrderInput = {
    status?: "draft" | "open";
    paymentMethodId?: string | null;
    purchaseTypeId?: string | null;
    partyId: string;
    orderDate?: string; // ISO
    orderDateBs?: string; // BS string
    dueDate?: string | null;
    dueDateBs?: string | null;
    expectedDelivery?: string; // ISO
    expectedDeliveryBs?: string; // BS string
    vendorRef?: string;
    purchaseType?: "vat_13" | "exempt" | "export";
    memo?: string;
    notes?: string;
    terms?: string;
    items: PurchaseOrderItemInput[];
    sundries?: Array<{
        billSundryId?: string;
        name: string;
        type: "add" | "less";
        rate?: number | null;
        amount: number;
    }>;
};

export type PurchaseOrderRecord = {
    id: string;
    orderNo: string;
    partyId: string;
    partyName?: string;
    orderDate: string;
    orderDateBs: string;
    dueDate?: string | null;
    dueDateBs?: string | null;
    expectedDelivery?: string;
    expectedDeliveryBs?: string;
    vendorRef?: string;
    status: PurchaseOrderStatus;
    total: number;
    fulfilledAmount?: number;
    memo?: string;
    createdAt: string;
    updatedAt: string;
};

export async function createPurchaseOrder(input: PurchaseOrderInput, idempotencyKey?: string) {
    return apiRequest<any>({
        method: "POST",
        path: "/purchase-orders",
        body: input,
        headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined,
    });
}

export async function updatePurchaseOrder(id: string, input: PurchaseOrderInput) {
    return apiRequest<any>({
        method: "PUT",
        path: `/purchase-orders/${id}`,
        body: input,
    });
}

export async function getPurchaseOrder(id: string) {
    return apiRequest<any>({
        method: "GET",
        path: `/purchase-orders/${id}`,
    });
}

export async function listPurchaseOrders(params?: {
    status?: PurchaseOrderStatus;
    q?: string;
    from?: Date | string;
    to?: Date | string;
    skip?: number;
    take?: number;
}) {
    return apiRequest<any>({
        method: "GET",
        path: "/purchase-orders",
        query: params as any,
    });
}

export async function deletePurchaseOrderDraft(id: string) {
    return apiRequest<any>({ method: "DELETE", path: `/purchase-orders/${id}/draft` });
}

export async function cancelPurchaseOrder(id: string) {
    return apiRequest<any>({
        method: "POST",
        path: `/purchase-orders/${id}/cancel`,
    });
}

export async function convertToPurchase(id: string) {
    return apiRequest<any>({
        method: "POST",
        path: `/purchase-orders/${id}/convert-to-purchase`,
    });
}
