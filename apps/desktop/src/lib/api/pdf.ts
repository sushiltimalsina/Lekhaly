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

export async function openTransactionPrint(kind: "invoice" | "voucher", id: string) {
  const preview = window.open("", "_blank");
  if (!preview) throw new Error("Allow pop-ups to open the print preview.");
  preview.opener = null;
  preview.document.title = "Preparing document";
  preview.document.body.textContent = "Preparing document?";
  try {
    const { html } = await apiRequest<{ html: string }>({ path: `/pdf/${kind}/${encodeURIComponent(id)}/print` });
    if (!preview.closed) {
      preview.document.open();
      preview.document.write(html);
      preview.document.close();
    }
  } catch (error) {
    preview.close();
    throw error;
  }
}
