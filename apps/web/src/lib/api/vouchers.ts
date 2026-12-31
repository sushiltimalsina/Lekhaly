// apps/web/src/lib/api/vouchers.ts
import { apiRequest } from "./client";

export type VoucherType =
  | "sales_invoice"
  | "sales_return"
  | "purchase"
  | "purchase_return"
  | "receipt"
  | "payment"
  | "journal"
  | "opening"
  | "reversal"
  | "contra";

export type VoucherRecord = {
  id: string;
  voucherNo: string;
  voucherType: VoucherType;
  voucherDate: string;
  voucherDateBs: string;
  dueDate?: string | null;
  dueDateBs?: string | null;
  invoice?: { id: string } | null;
  partyId?: string;
  memo?: string;
  additionalNote?: string;
  termsText?: string;
  amount: number;
  status: string;
};

export type VoucherLineInput = {
  originalLineId?: string;
  accountId?: string;
  partyId?: string;
  itemId?: string;
  description?: string;
  debit?: number;
  credit?: number;
  qty?: number;
  taxCodeId?: string;
  taxAmount?: number;
  inputVatCharged?: boolean;
  inputVatDocumentAmount?: number;
  inputVatRecoveryPercent?: number;
  warehouseId?: string | null;
  binId?: string | null;
  batchNo?: string | null;
  lotNo?: string | null;
  expiryDate?: string | null;
  expiryDateBs?: string | null;
  serialNumbers?: string[];
};

export type VoucherDraftInput = {
  voucherType: VoucherType;
  voucherDate?: string; // ISO
  voucherDateBs?: string; // BS
  dueDate?: string;
  dueDateBs?: string;
  partyId?: string;
  memo?: string;
  additionalNote?: string;
  termsText?: string;
  referenceNo?: string;
  originalPurchaseId?: string;
  returnReason?: string;
  returnStockMode?: "physical" | "financial_only";
  supplierCreditNoteNo?: string;
  supplierCreditNoteDate?: string;
  purchaseDocumentKind?: "supplier_invoice" | "alternative";
  purchaseSupplyType?: "domestic" | "import";
  customsDeclarationNo?: string | null;
  customsDeclarationDate?: string | null;
  goodsReceiptId?: string | null;
  vendorInvoiceNo?: string;
  vendorInvoiceDate?: string; // ISO
  purchaseType?: any;
  purchaseTypeId?: string;
  paymentMethod?: any;
  paymentMethodId?: string;
  saleType?: any;
  saleTypeId?: string;
  lines: VoucherLineInput[];
};

export async function createVoucherDraft(input: VoucherDraftInput, idempotencyKey?: string) {
  return apiRequest<any>({
    method: "POST",
    path: "/vouchers/draft",
    headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined,
    body: input,
    offlineQueue: { enabled: input.voucherType !== "purchase_return", resource: "voucher" },
  });
}

export async function updateVoucherDraft(id: string, input: VoucherDraftInput) {
  return apiRequest<any>({
    method: "PUT",
    path: `/vouchers/${id}/draft`,
    body: input,
    offlineQueue: { enabled: input.voucherType !== "purchase_return", resource: "voucher" },
  });
}

export async function deleteVoucherDraft(id: string) {
  return apiRequest<any>({ method: "DELETE", path: `/vouchers/${id}/draft` });
}

export async function getVoucher(id: string) {
  return apiRequest<any>({
    method: "GET",
    path: `/vouchers/${id}`,
  });
}

export async function listOpenVoucherBalances(partyId: string) {
  return apiRequest<{ data: Array<{ id: string; voucherNumber: string | null; voucherType: VoucherType; voucherDate: string; accountId: string; documentCurrency: string; balanceSide: "debit" | "credit"; balanceAmount: string; allocatedAmount: string; remainingAmount: string }> }>({
    method: "GET", path: "/vouchers/open-balances", query: { partyId }
  });
}

export async function allocateVoucherBalance(
  sourceVoucherId: string,
  targetVoucherId: string,
  amount: number,
  idempotencyKey: string,
  options?: {
    allocationMode?: "automatic" | "explicit" | "unaged";
    detailAllocations?: Array<{ detailId: string; amount: number }>;
    reassignmentOfAllocationId?: string;
  }
) {
  return apiRequest<any>({
    method: "POST", path: `/vouchers/${sourceVoucherId}/allocations`,
    headers: { "Idempotency-Key": idempotencyKey }, body: { targetVoucherId, amount, ...options }
  });
}

export async function listVoucherAllocations(voucherId: string) {
  return apiRequest<Array<{
    id: string;
    sourceVoucherId: string;
    targetVoucherId: string;
    amount: string | number;
    reversedAt: string | null;
    reversalReason: string | null;
    openingDetail?: { referenceNo: string } | null;
    sourceVoucher: { voucherNumber: string; voucherType: VoucherType };
    targetVoucher: { voucherNumber: string; voucherType: VoucherType };
  }>>({ method: "GET", path: `/vouchers/${voucherId}/allocations` });
}

export async function reverseVoucherAllocation(
  sourceVoucherId: string,
  allocationId: string,
  reason: string,
  idempotencyKey: string
) {
  return apiRequest<any>({
    method: "POST",
    path: `/vouchers/${sourceVoucherId}/allocations/${allocationId}/reverse`,
    headers: { "Idempotency-Key": idempotencyKey },
    body: { reason }
  });
}

export type PartyAdvanceApplicationInput = {
  partyId: string;
  partyRole?: "customer" | "supplier";
  advanceAccountId?: string;
  voucherDate?: string;
  allocations: Array<{
    targetVoucherId: string;
    openingDetailId?: string;
    amount: number;
  }>;
};

export type PartyAdvanceApplicationRecord = {
  id: string;
  partyId: string;
  applicationVoucherId: string;
  targetVoucherId: string;
  advanceAccountId: string;
  advanceAccount?: { controlPurpose: string | null };
  controlAccountId: string;
  openingDetailId: string | null;
  amount: string | number;
  reversedAt: string | null;
  reversalReason: string | null;
  reversalVoucherId: string | null;
  applicationVoucher: {
    id: string;
    voucherNumber: string | null;
    voucherDate: string;
    status: string;
  };
  targetVoucher: {
    id: string;
    voucherNumber: string | null;
    voucherType: VoucherType;
    voucherDate: string;
    dueDate: string | null;
  };
  openingDetail: {
    id: string;
    referenceNo: string;
    documentDate: string;
    dueDate: string;
  } | null;
};

export async function applyPartyAdvance(
  input: PartyAdvanceApplicationInput,
  idempotencyKey: string
) {
  return apiRequest<{
    id: string;
    applicationVoucher: { id: string; voucherNumber: string | null; voucherDate: string };
    allocations: Array<{ targetVoucherId: string; openingDetailId: string | null; amount: string | number }>;
    availableAdvanceAfter: string | number;
  }>({
    method: "POST",
    path: "/vouchers/advance-applications",
    headers: { "Idempotency-Key": idempotencyKey },
    body: input,
  });
}

export async function listPartyAdvanceApplications(partyId: string, asOf?: string) {
  return apiRequest<PartyAdvanceApplicationRecord[]>({
    method: "GET",
    path: "/vouchers/advance-applications",
    query: { partyId, asOf },
  });
}

export async function reversePartyAdvanceApplication(
  applicationVoucherId: string,
  reason: string,
  idempotencyKey: string
) {
  return apiRequest<{
    applicationVoucherId: string;
    reversalVoucherId: string;
    reason: string;
  }>({
    method: "POST",
    path: `/vouchers/advance-applications/${encodeURIComponent(applicationVoucherId)}/reverse`,
    headers: { "Idempotency-Key": idempotencyKey },
    body: { reason },
  });
}

export type VoucherListParams = {
  type?: VoucherType;
  q?: string;
  status?: "draft" | "pending_post" | "posted" | "void" | "unposted";
  from?: Date | string;
  to?: Date | string;
  skip?: number;
  take?: number
};

export async function listVouchers(params?: VoucherListParams) {
  const query: any = { ...params };
  if (query.type) {
    query.voucherType = query.type;
    delete query.type;
  }
  return apiRequest<any>({
    method: "GET",
    path: "/vouchers",
    query,
  });
}

export async function listAllVouchers(params?: Omit<VoucherListParams, "skip" | "take">) {
  const take = 100;
  const vouchers: any[] = [];
  let skip = 0;

  while (true) {
    const result = await listVouchers({ ...params, skip, take });
    const pageRows = Array.isArray(result) ? result : result?.data ?? result?.items;
    if (!Array.isArray(pageRows)) throw new Error("Voucher list response was invalid.");

    vouchers.push(...pageRows);
    const total = Number(result?.meta?.total);
    if (pageRows.length === 0 || (Number.isFinite(total) && vouchers.length >= total) || pageRows.length < take) {
      return vouchers;
    }

    skip += pageRows.length;
  }
}

export async function previewVoucher(id: string) {
  return apiRequest<any>({
    method: "GET",
    path: `/vouchers/${id}/preview`,
  });
}

export async function postVoucher(id: string, idempotencyKey?: string) {
  return apiRequest<any>({
    method: "POST",
    path: `/vouchers/${id}/post`,
    headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined,
  });
}

export async function voidVoucher(id: string) {
  return apiRequest<any>({
    method: "POST",
    path: `/vouchers/${id}/void`,
  });
}

/* Attachments */
export async function listVoucherAttachments(id: string) {
  return apiRequest<any>({
    method: "GET",
    path: `/vouchers/${id}/attachments`,
  });
}

export async function addVoucherAttachment(id: string, body: Record<string, unknown>) {
  return apiRequest<any>({
    method: "POST",
    path: `/vouchers/${id}/attachments`,
    body,
  });
}

export async function deleteVoucherAttachment(id: string, attachmentId: string) {
  return apiRequest<any>({
    method: "DELETE",
    path: `/vouchers/${id}/attachments/${attachmentId}`,
  });
}

export async function getVoucherAttachmentUrl(id: string, attachmentId: string) {
  return apiRequest<any>({
    method: "GET",
    path: `/vouchers/${id}/attachments/${attachmentId}/url`,
  });
}
