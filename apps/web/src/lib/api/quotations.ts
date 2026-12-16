// apps/web/src/lib/api/quotations.ts
import { apiRequest } from "./client";

export type QuotationStatus = "draft" | "sent" | "accepted" | "declined" | "expired";

export type QuotationItemInput = {
    itemId: string;
    description?: string;
    qty: number;
    rate: number;
    taxCodeId?: string;
};

export type QuotationInput = {
    partyId: string;
    quotationDate?: string; // ISO
    quotationDateBs?: string; // BS string
    expiryDate?: string; // ISO
    expiryDateBs?: string; // BS string
    referenceNo?: string;
    salesType?: "vat_13" | "exempt" | "export";
    memo?: string;
    notes?: string;
    terms?: string;
    items: QuotationItemInput[];
    sundries?: Array<{
        billSundryId?: string;
        name: string;
        type: "add" | "less";
        rate?: number | null;
        amount: number;
    }>;
};

export type QuotationRecord = {
    id: string;
    quotationNo: string;
    partyId: string;
    partyName?: string;
    quotationDate: string;
    quotationDateBs: string;
    expiryDate?: string;
    expiryDateBs?: string;
    status: QuotationStatus;
    total: number;
    memo?: string;
    createdAt: string;
    updatedAt: string;
};

export async function createQuotation(input: QuotationInput, idempotencyKey?: string) {
    return apiRequest<any>({
        method: "POST",
        path: "/quotations",
        body: input,
        headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined,
    });
}

export async function updateQuotation(id: string, input: QuotationInput) {
    return apiRequest<any>({
        method: "POST",
        path: `/quotations/${id}/draft`,
        body: input,
    });
}

export async function updateQuotationStatus(id: string, status: QuotationStatus) {
    return apiRequest<any>({
        method: "PATCH",
        path: `/quotations/${id}/status`,
        body: { status },
    });
}

export async function getQuotation(id: string) {
    return apiRequest<any>({
        method: "GET",
        path: `/quotations/${id}`,
    });
}

export async function listQuotations(params?: {
    status?: QuotationStatus;
    q?: string;
    from?: Date | string;
    to?: Date | string;
    skip?: number;
    take?: number;
}) {
    return apiRequest<any>({
        method: "GET",
        path: "/quotations",
        query: params as any,
    });
}

export async function listAllQuotations(params?: Omit<NonNullable<Parameters<typeof listQuotations>[0]>, "skip" | "take">) {
    const take = 100;
    const quotations: any[] = [];
    let skip = 0;

    while (true) {
        const result = await listQuotations({ ...params, skip, take });
        const pageRows = Array.isArray(result) ? result : result?.data ?? result?.items;
        if (!Array.isArray(pageRows)) throw new Error("Quotation list response was invalid.");

        quotations.push(...pageRows);
        const total = Number(result?.meta?.total);
        if (pageRows.length === 0 || (Number.isFinite(total) && quotations.length >= total) || pageRows.length < take) return quotations;
        skip += pageRows.length;
    }
}

export async function deleteQuotationDraft(id: string) {
    return apiRequest<any>({ method: "DELETE", path: `/quotations/${id}/draft` });
}

export async function acceptQuotation(id: string) {
    return apiRequest<any>({
        method: "POST",
        path: `/quotations/${id}/accept`,
    });
}

export async function declineQuotation(id: string) {
    return apiRequest<any>({
        method: "POST",
        path: `/quotations/${id}/decline`,
    });
}

export async function convertToSalesOrder(id: string) {
    return apiRequest<any>({
        method: "POST",
        path: `/quotations/${id}/convert-to-sales-order`,
    });
}
