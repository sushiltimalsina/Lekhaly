import { BadRequestException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import {
  allocateReturnAmount, requireReturnReason, returnQuantity, sumDecimals, validateReturnSerials
} from "../../common/transactions/return-allocation";

export type PurchaseReturnDetails = {
  originalPurchaseId?: string | null;
  returnReason?: string | null;
  returnStockMode?: string | null;
  supplierCreditNoteNo?: string | null;
  supplierCreditNoteDate?: Date | null;
};

export function assertPhysicalReturnCarryingValue(supplierCredit: Prisma.Decimal, carryingValue: Prisma.Decimal) {
  if (!supplierCredit.equals(carryingValue)) {
    throw new BadRequestException(
      "Current inventory carrying value differs from the supplier return credit; an approved return variance treatment is required"
    );
  }
}

type RequestedLine = {
  originalLineId?: string | null;
  itemId?: string | null;
  qty?: number | Prisma.Decimal;
  adjustmentAmount?: number;
  warehouseId?: string | null;
  binId?: string | null;
  serialNumbers?: string[];
};

export async function calculatePurchaseReturn(
  tx: Prisma.TransactionClient,
  companyId: string,
  partyId: string | null | undefined,
  date: Date,
  details: PurchaseReturnDetails,
  requests: RequestedLine[]
) {
  if (!details.originalPurchaseId || !["physical", "financial_only"].includes(details.returnStockMode ?? "")) {
    throw new BadRequestException("Select the original purchase and a stock treatment");
  }
  requireReturnReason(details.returnReason);
  if (Boolean(details.supplierCreditNoteNo) !== Boolean(details.supplierCreditNoteDate)) {
    throw new BadRequestException("Enter both the supplier credit note number and date");
  }
  const source = await tx.voucher.findFirst({
    where: { id: details.originalPurchaseId, companyId, voucherType: "purchase", status: "posted" },
    include: {
      lines: { include: { item: { select: { id: true, type: true, trackInventory: true } } } },
      purchaseReturns: { where: { companyId, status: "posted" }, include: { lines: true } }
    }
  });
  if (!source?.partyId || source.partyId !== partyId) {
    throw new BadRequestException("Select a posted purchase belonging to this supplier");
  }
  if (date < source.voucherDate) throw new BadRequestException("Return date cannot precede the original purchase");
  const payableLines = source.lines.filter((line) => line.partyId === source.partyId && !line.itemId && line.debit.isZero());
  if (payableLines.length !== 1) throw new BadRequestException("The original purchase must have one supplier payable line");
  const payable = payableLines[0];
  const sourceItems = source.lines.filter((line) => line.itemId && line.qty.gt(0));
  const previous = source.purchaseReturns.flatMap((entry) => entry.lines);
  const previousItems = previous.filter((line) => line.itemId && line.originalLineId);
  const seen = new Set<string>();
  const items = requests.filter((request) => request.itemId).map((request) => {
    const original = sourceItems.find((line) => line.id === request.originalLineId);
    if (!original?.itemId || original.credit.gt(0) || seen.has(original.id)) {
      throw new BadRequestException("Each return line must identify a different item line on the original purchase");
    }
    seen.add(original.id);
    const prior = previousItems.filter((line) => line.originalLineId === original.id);
    const previousQty = sumDecimals(prior, (line) => line.qty);
    if (request.adjustmentAmount !== undefined) {
      if (details.returnStockMode !== "financial_only" || Number(request.qty ?? 0) !== 0) {
        throw new BadRequestException("Amount-based adjustments require financial-only treatment and zero quantity");
      }
      if (original.item?.type !== "services") {
        throw new BadRequestException("Purchase value adjustments are supported only for service lines until inventory valuation treatment is approved");
      }
      const amount = new Prisma.Decimal(request.adjustmentAmount);
      if (!amount.isFinite() || amount.lte(0) || amount.decimalPlaces() > 2) {
        throw new BadRequestException("Adjustment amount must be positive with at most two decimal places");
      }
      const previousAmount = sumDecimals(prior, (line) => line.credit);
      if (previousAmount.add(amount).gt(original.debit)) {
        throw new BadRequestException(`Adjustment exceeds the remaining line value ${Prisma.Decimal.max(original.debit.sub(previousAmount), 0).toFixed(2)}`);
      }
      const taxAmount = allocateReturnAmount(original.taxAmount, original.debit, previousAmount, amount,
        sumDecimals(prior, (line) => line.taxAmount));
      if (taxAmount.gt(0) && (!details.supplierCreditNoteNo || !details.supplierCreditNoteDate)) {
        throw new BadRequestException("Supplier credit note details are required for the input VAT adjustment");
      }
      if (taxAmount.gt(0) && !original.taxCodeId) throw new BadRequestException("Original input VAT code is missing");
      return {
        originalLineId: original.id,
        accountId: original.accountId,
        itemId: original.itemId,
        description: original.description ?? undefined,
        qty: 0,
        credit: amount.toDecimalPlaces(2).toNumber(),
        taxAmount: taxAmount.toNumber(),
        taxCodeId: original.taxCodeId ?? undefined,
        warehouseId: undefined,
        binId: undefined,
        serialNumbers: []
      };
    }
    const qty = returnQuantity(request.qty ?? 0, original.qty, previousQty);
    const credit = allocateReturnAmount(original.debit, original.qty, previousQty, qty, sumDecimals(prior, (line) => line.credit));
    const taxAmount = allocateReturnAmount(original.taxAmount, original.qty, previousQty, qty, sumDecimals(prior, (line) => line.taxAmount));
    const serialNumbers = details.returnStockMode === "physical" ? request.serialNumbers ?? [] : [];
    validateReturnSerials(original.serialNumbers, serialNumbers, prior.flatMap((line) => line.serialNumbers));
    if (taxAmount.gt(0) && (!details.supplierCreditNoteNo || !details.supplierCreditNoteDate)) {
      throw new BadRequestException("Supplier credit note details are required for the input VAT adjustment");
    }
    if (taxAmount.gt(0) && !original.taxCodeId) throw new BadRequestException("Original input VAT code is missing");
    return {
      originalLineId: original.id,
      accountId: original.accountId,
      itemId: original.itemId,
      description: original.description ?? (original.itemSnapshot && typeof original.itemSnapshot === "object" && "name" in original.itemSnapshot
        ? String((original.itemSnapshot as { name: unknown }).name) : undefined),
      qty: qty.toNumber(),
      credit: credit.toNumber(),
      taxAmount: taxAmount.toNumber(),
      taxCodeId: original.taxCodeId ?? undefined,
      warehouseId: request.warehouseId ?? original.warehouseId,
      binId: request.binId ?? original.binId,
      batchNo: original.batchNo ?? undefined,
      lotNo: original.lotNo ?? undefined,
      expiryDate: original.expiryDate,
      expiryDateBs: original.expiryDateBs,
      serialNumbers
    };
  });
  if (!items.length) throw new BadRequestException("Select at least one original purchase line");

  const useAmount = sourceItems.some((line) => line.debit.gt(0));
  const sourceWeight = sumDecimals(sourceItems, (line) => useAmount ? line.debit : line.qty);
  const priorWeight = sumDecimals(previousItems, (line) => useAmount ? line.credit : line.qty);
  const returnWeight = sumDecimals(items, (line) => new Prisma.Decimal(useAmount ? line.credit : line.qty));
  const adjustments = source.lines.filter((line) => !line.itemId && !line.partyId && !line.taxCodeId).map((line) => {
    const prior = previous.filter((entry) => entry.originalLineId === line.id);
    const isCharge = line.debit.gt(0);
    const amount = allocateReturnAmount(isCharge ? line.debit : line.credit, sourceWeight, priorWeight, returnWeight,
      sumDecimals(prior, (entry) => isCharge ? entry.credit : entry.debit));
    return {
      originalLineId: line.id,
      accountId: line.accountId,
      description: line.description ?? undefined,
      debit: isCharge ? 0 : amount.toNumber(),
      credit: isCharge ? amount.toNumber() : 0
    };
  });
  const total = sumDecimals(items, (line) => new Prisma.Decimal(line.credit).add(line.taxAmount))
    .add(sumDecimals(adjustments, (line) => new Prisma.Decimal(line.credit).sub(line.debit)));
  const previouslyCredited = sumDecimals(previous.filter((line) => line.partyId === source.partyId && !line.itemId), (line) => line.debit);
  if (total.lt(0) || previouslyCredited.add(total).gt(payable.credit)) {
    throw new BadRequestException("Return exceeds the remaining value of the original purchase");
  }
  return {
    source,
    lines: [...items, ...adjustments.filter((line) => line.debit || line.credit), {
      accountId: payable.accountId, partyId: source.partyId, debit: total.toNumber(), description: "Accounts Payable"
    }]
  };
}
