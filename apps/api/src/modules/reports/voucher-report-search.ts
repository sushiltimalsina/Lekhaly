import { VoucherStatus, VoucherType } from "@prisma/client";
import type { Prisma } from "@prisma/client";

export function reportTextSearch(query: string) {
  return { contains: query.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" } as const;
}

export function voucherReportSearch(companyId: string, query: string): Prisma.VoucherWhereInput {
  const text = reportTextSearch(query);
  const enumQuery = query.toLowerCase().replace(/\s+/g, "_");
  const types = Object.values(VoucherType).filter((type) => type.includes(enumQuery));
  const statuses = Object.values(VoucherStatus).filter((status) => status.includes(enumQuery));
  return {
    OR: [
      { voucherNumber: text }, { referenceNo: text }, { memo: text },
      { vendorInvoiceNo: text }, { voucherDateBs: text },
      { invoice: { companyId, invoiceNo: text } },
      { party: { companyId, name: text } },
      { reversalOfVoucher: { companyId, voucherNumber: text } },
      ...(types.length ? [{ voucherType: { in: types } }] : []),
      ...(statuses.length ? [{ status: { in: statuses } }] : [])
    ]
  };
}

export function voucherLineReportSearch(companyId: string, query: string): Prisma.VoucherLineWhereInput {
  const text = reportTextSearch(query);
  return {
    companyId,
    OR: [
      { description: text }, { party: { companyId, name: text } },
      { account: { companyId, OR: [{ code: text }, { name: text }] } }
    ]
  };
}

export function transactionRegisterSearch(companyId: string, query?: string): Prisma.VoucherWhereInput {
  if (!query) return {};
  const voucher = voucherReportSearch(companyId, query);
  return { OR: [voucher, { reversalOfVoucher: { companyId, ...voucher } }] };
}
