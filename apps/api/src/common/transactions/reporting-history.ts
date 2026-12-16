import type { Prisma } from "@prisma/client";

function originalPosting(companyId: string): Prisma.VoucherWhereInput {
  return {
    companyId,
    voucherType: { not: "reversal" },
    reversalOfVoucherId: null,
    OR: [{ status: "posted" }, { status: "void", postedAt: { not: null } }]
  };
}

export function postedVoucherWhere(companyId: string): Prisma.VoucherWhereInput {
  return {
    companyId,
    OR: [
      originalPosting(companyId),
      { voucherType: "reversal", status: "posted", reversalOfVoucher: originalPosting(companyId) }
    ]
  };
}
