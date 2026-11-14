// apps/web/src/lib/api/pdf.ts
import { apiRequest } from "./client";

export async function generateInvoicePdf(invoiceId: string) {
  if (typeof window !== "undefined") return { id: "print-studio-preview" };
  return apiRequest<any>({
    method: "POST",
    path: `/pdf/invoice/${invoiceId}`,
  });
}

export async function generateVoucherPdf(voucherId: string) {
  if (typeof window !== "undefined") return { id: "print-studio-preview" };
  return apiRequest<any>({
    method: "POST",
    path: `/pdf/voucher/${voucherId}`,
  });
}

export async function generateLedgerPdf(body: Record<string, any>) {
  return apiRequest<any>({
    method: "POST",
    path: `/pdf/ledger`,
    body,
  });
}

export async function getPdfJob(id: string) {
  return apiRequest<any>({
    method: "GET",
    path: `/pdf/jobs/${id}`,
  });
}

export async function getPdfJobUrl(id: string) {
  if (id === "print-studio-preview" && typeof window !== "undefined") return { url: "print-studio-preview.pdf" };
  return apiRequest<any>({
    method: "GET",
    path: `/pdf/jobs/${id}/url`,
  });
}
