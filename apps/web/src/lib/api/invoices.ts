// apps/web/src/lib/api/invoices.ts
import { apiRequest } from "./client";

export type InvoiceItemInput = {
  originalLineId?: string;
  itemId: string;
  description?: string;
  qty: number;
  adjustmentAmount?: number;
  rate: number;
  taxCodeId?: string;
  taxCodeIds?: string[];
  warehouseId?: string | null;
  binId?: string | null;
  batchNo?: string | null;
  lotNo?: string | null;
  expiryDate?: string | null;
  expiryDateBs?: string | null;
  serialNumbers?: string[];
};

export type InvoiceDraftInput = {
  type: "sales" | "sales_return";
  partyId: string;
  originalInvoiceId?: string;
  stockDispatchId?: string;
  returnReason?: string;
  returnStockMode?: "physical" | "financial_only" | "no_restock";
  date?: string; // ISO
  dateBs?: string; // BS string
  dueDate?: string; // ISO
  dueDateBs?: string; // BS string
  receivableAccountId: string;
  memo?: string;
  additionalNote?: string;
  termsText?: string;
  items: InvoiceItemInput[];
  sundries?: Array<{
    billSundryId?: string;
    name: string;
    type: "add" | "less";
    rate?: number | null;
    amount: number;
  }>;
};

export async function createInvoiceDraft(input: InvoiceDraftInput, idempotencyKey?: string) {
  return apiRequest<any>({
    method: "POST",
    path: "/invoices/draft",
    headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined,
    body: input,
    offlineQueue: { enabled: input.type !== "sales_return", resource: "invoice" },
  });
}

export async function updateInvoiceDraft(id: string, input: InvoiceDraftInput) {
  return apiRequest<any>({
    method: "POST",
    path: `/invoices/${id}/draft`,
    body: input,
    offlineQueue: { enabled: input.type !== "sales_return", resource: "invoice" },
  });
}

export async function previewInvoice(input: InvoiceDraftInput) {
  return apiRequest<any>({
    method: "POST",
    path: "/invoices/preview",
    body: input,
  });
}

export async function postInvoice(id: string) {
  return apiRequest<any>({
    method: "POST",
    path: `/invoices/${id}/post`,
  });
}

export async function deleteInvoiceDraft(id: string) {
  return apiRequest<any>({ method: "DELETE", path: `/invoices/${id}/draft` });
}

export async function voidInvoice(id: string) {
  return apiRequest<any>({
    method: "POST",
    path: `/invoices/${id}/void`,
  });
}

export async function listInvoices(params?: {
  type?: string;
  status?: string;
  q?: string;
  from?: Date | string;
  to?: Date | string;
  skip?: number;
  take?: number
}) {
  return apiRequest<any>({
    method: "GET",
    path: "/invoices",
    query: params as any,
  });
}

export async function getInvoice(id: string) {
  return apiRequest<any>({
    method: "GET",
    path: `/invoices/${id}`,
  });
}
