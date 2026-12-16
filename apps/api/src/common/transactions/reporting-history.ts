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

/** A document is financially open up to the effective date of any posted reversal. */
export function unreversedDocumentWhere(companyId: string, cutoff: Date): Prisma.VoucherWhereInput {
  return {
    ...originalPosting(companyId),
    voucherDate: { lt: cutoff },
    reversals: { none: { companyId, voucherType: "reversal", status: "posted", voucherDate: { lt: cutoff } } }
  };
}

/** A reassignment takes effect when its original allocation is reversed. */
export function settlementAsOf(companyId: string, cutoff: Date): Prisma.VoucherSettlementAllocationWhereInput {
  return {
    AND: [
      {
        OR: [
          { reversedAt: null },
          { reversalDate: { gte: cutoff } },
          { reversalDate: null, reversedAt: { gte: cutoff } }
        ]
      },
      { OR: [
        { reassignmentOfAllocationId: null },
        { reassignmentOfAllocation: { companyId, reversedAt: { lt: cutoff } } }
      ] }
    ]
  };
}
