import { BadRequestException, Injectable, NotFoundException, UnprocessableEntityException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import type { PurchaseReport, VoucherRegisterQuery } from "./dto/operations-report.schemas";
import { accountingDateLabel, accountingDateWhere, postedVoucherWhere, reportingMetadata, resolveReportingPeriod } from "./reporting-period";
import type { ReportingPeriod } from "./reporting-period";

const zero = new Prisma.Decimal(0);
const purchaseDocument = {
  id: true, voucherNumber: true, voucherType: true, vendorInvoiceNo: true, vendorInvoiceDate: true,
  originalPurchaseId: true, supplierCreditNoteNo: true, supplierCreditNoteDate: true, purchaseDocumentKind: true,
  customsDeclarationNo: true, customsDeclarationDate: true, returnStockMode: true, goodsReceiptId: true,
  purchaseOrderId: true, documentCurrency: true, documentExchangeRate: true,
  party: { select: { id: true, name: true, companyId: true } },
  lines: {
    where: { OR: [{ itemId: { not: null } }, { itemId: null, account: { type: "expense" } }] },
    select: { companyId: true, id: true, itemId: true, debit: true, credit: true, qty: true, taxAmount: true,
      nonRecoverableVat: true, item: { select: { id: true, companyId: true, name: true, baseUnit: true, unit: true,
        group: { select: { id: true, companyId: true, name: true } } } },
      account: { select: { id: true, companyId: true, name: true, code: true, type: true } } }
  }
} satisfies Prisma.VoucherSelect;

function money() {
  return { purchases: zero, returns: zero, recoverableVat: zero, nonRecoverableVat: zero, documentTotal: zero };
}
type Amounts = ReturnType<typeof money>;
function add(total: Amounts, amount: Amounts): Amounts {
  return {
    purchases: total.purchases.add(amount.purchases), returns: total.returns.add(amount.returns),
    recoverableVat: total.recoverableVat.add(amount.recoverableVat),
    nonRecoverableVat: total.nonRecoverableVat.add(amount.nonRecoverableVat),
    documentTotal: total.documentTotal.add(amount.documentTotal)
  };
}

@Injectable()
export class PurchaseReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async run(companyId: string, report: PurchaseReport, query: VoucherRegisterQuery) {
    return this.prisma.$transaction(async (db) => {
      const period = await resolveReportingPeriod(db, companyId, query);
      if (query.minAmount !== undefined && query.maxAmount !== undefined && query.minAmount > query.maxAmount) {
        throw new BadRequestException("Minimum amount must not exceed maximum amount");
      }
      if (query.partyId && !await db.party.findFirst({ where: { companyId, id: query.partyId }, select: { id: true } })) {
        throw new NotFoundException("Supplier not found");
      }
      if (report === "landed-cost") return this.landedCosts(db, period, query);
      const types: ("purchase" | "purchase_return")[] = report === "returns" ? ["purchase_return"]
        : ["register", "imports", "price-analysis"].includes(report) ? ["purchase"] : ["purchase", "purchase_return"];
      const document: Prisma.VoucherWhereInput = {
        companyId, partyId: query.partyId, voucherType: { in: types },
        ...(report === "imports" ? { customsDeclarationNo: { not: null } } : {})
      };
      const where: Prisma.VoucherWhereInput = { AND: [
        postedVoucherWhere(companyId), accountingDateWhere(period),
        { OR: [document, { voucherType: "reversal", reversalOfVoucher: document }] },
        ...(query.q?.trim() ? [{ OR: [
          { voucherNumber: { contains: query.q.trim(), mode: "insensitive" as const } },
          { referenceNo: { contains: query.q.trim(), mode: "insensitive" as const } },
          { vendorInvoiceNo: { contains: query.q.trim(), mode: "insensitive" as const } },
          { party: { name: { contains: query.q.trim(), mode: "insensitive" as const } } }
        ] }] : [])
      ] };
      if (await db.voucher.count({ where }) > 10_000) {
        throw new UnprocessableEntityException("Purchase report exceeds 10,000 vouchers. Select a shorter period.");
      }
      const events = await db.voucher.findMany({
        where, orderBy: [{ voucherDate: "asc" }, { id: "asc" }],
        select: { ...purchaseDocument, status: true, voucherDate: true, reversalOfVoucher: { select: purchaseDocument } }
      });
      const documents = [];
      const groups = new Map<string, { id: string | null; name: string; amounts: Amounts; quantity: Prisma.Decimal;
        pricedCost: Prisma.Decimal; pricedQuantity: Prisma.Decimal }>();
      let totals = money();
      let incompleteDocuments = 0;

      for (const event of events) {
        const source = event.reversalOfVoucher ?? event;
        const isReturn = source.voucherType === "purchase_return";
        const sign = event.voucherType === "reversal" ? -1 : 1;
        const direction = isReturn ? -sign : sign;
        const party = source.party?.companyId === companyId ? { id: source.party.id, name: source.party.name } : null;
        const sourceLines = source.lines.filter((line) => line.companyId === companyId && (
          line.item?.companyId === companyId || (!line.itemId && line.account.companyId === companyId && line.account.type === "expense")
        ));
        let amounts = money();
        const lines = [];
        if (!sourceLines.length) incompleteDocuments++;
        for (const line of sourceLines) {
          const item = line.item?.companyId === companyId ? line.item : null;
          const category = item?.group?.companyId === companyId ? item.group : null;
          const unrecovered = line.nonRecoverableVat ?? zero;
          const taxableCost = (isReturn ? line.credit.sub(line.debit) : line.debit.sub(line.credit)).sub(unrecovered);
          const values = {
            purchases: isReturn ? zero : taxableCost.mul(sign), returns: isReturn ? taxableCost.mul(sign) : zero,
            recoverableVat: line.taxAmount.mul(direction), nonRecoverableVat: unrecovered.mul(direction),
            documentTotal: taxableCost.add(unrecovered).add(line.taxAmount).mul(direction)
          };
          amounts = add(amounts, values);
          lines.push({ lineId: line.id, itemId: item?.id ?? null, accountId: line.account.id, accountCode: line.account.code,
            name: item?.name ?? line.account.name, lineType: item ? "item" : "expense", qty: line.qty.mul(direction), ...values });
          if (!["by-supplier", "by-product", "by-category", "price-analysis"].includes(report)) continue;
          if (!item && report !== "by-supplier") continue;
          const grouping = report === "by-supplier" ? party : report === "by-category" ? category : item;
          const id = grouping?.id ?? null;
          const name = grouping?.name ?? (report === "by-supplier" ? "Unassigned supplier" : "Unassigned category");
          const key = id ?? "";
          const group = groups.get(key) ?? { id, name, amounts: money(), quantity: zero, pricedCost: zero, pricedQuantity: zero };
          group.amounts = add(group.amounts, values);
          group.quantity = group.quantity.add(line.qty.mul(direction));
          if (line.qty.gt(0)) {
            group.pricedCost = group.pricedCost.add(taxableCost.mul(direction));
            group.pricedQuantity = group.pricedQuantity.add(line.qty.mul(direction));
          }
          groups.set(key, group);
        }
        totals = add(totals, amounts);
        if (report === "register" || report === "returns" || report === "imports") {
          documents.push({
            voucherId: event.id, voucherNumber: event.voucherNumber, status: event.status, party,
            sourceVoucherId: source.id, sourceVoucherNumber: source.voucherNumber, kind: source.voucherType,
            vendorInvoiceNo: source.vendorInvoiceNo, vendorInvoiceDate: source.vendorInvoiceDate,
            originalPurchaseId: source.originalPurchaseId, supplierCreditNoteNo: source.supplierCreditNoteNo,
            supplierCreditNoteDate: source.supplierCreditNoteDate, purchaseDocumentKind: source.purchaseDocumentKind,
            customsDeclarationNo: source.customsDeclarationNo, customsDeclarationDate: source.customsDeclarationDate,
            returnStockMode: source.returnStockMode, goodsReceiptId: source.goodsReceiptId, purchaseOrderId: source.purchaseOrderId,
            documentCurrency: source.documentCurrency, documentExchangeRate: source.documentExchangeRate,
            accountingDate: accountingDateLabel(event.voucherDate, period.timezone),
            reversalOfVoucherId: event.voucherType === "reversal" ? source.id : null,
            ...amounts, amount: amounts.purchases.add(amounts.returns).abs(), lines
          });
        }
      }
      const rows = groups.size ? [...groups.values()].sort((a, b) =>
        a.name.localeCompare(b.name, "en") || (a.id ?? "").localeCompare(b.id ?? "")
      ).map(({ amounts, pricedCost, pricedQuantity, quantity, ...row }) => ({
        ...row, ...amounts,
        ...(report === "by-product" || report === "price-analysis" ? { quantity } : {}),
        ...(report === "price-analysis" ? {
          pricedQuantity, averageUnitCost: pricedQuantity.gt(0) ? pricedCost.div(pricedQuantity).toDecimalPlaces(4) : null
        } : {})
      })) : documents;
      const bounded = report === "register" || report === "returns"
        ? documents.filter((row) => (query.minAmount === undefined || row.amount.gte(query.minAmount)) &&
            (query.maxAmount === undefined || row.amount.lte(query.maxAmount)))
        : rows;
      const filteredTotals = report === "register" || report === "returns"
        ? (bounded as typeof documents).reduce((sum, row) => add(sum, row), money())
        : totals;
      const offset = (query.page - 1) * query.pageSize;
      return {
        metadata: reportingMetadata(period), report, incompleteDocuments, rows: bounded.slice(offset, offset + query.pageSize),
        totals: { ...filteredTotals, netItemCost: filteredTotals.purchases.sub(filteredTotals.returns) },
        pagination: { page: query.page, pageSize: query.pageSize, total: bounded.length }
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 20_000 });
  }

  private async landedCosts(db: Prisma.TransactionClient, period: ReportingPeriod, query: VoucherRegisterQuery) {
    const { companyId } = period;
    const where: Prisma.LandedCostAllocationWhereInput = {
      companyId, createdAt: { gte: period.start, lt: period.end },
      expenseVoucher: { companyId },
      purchaseVoucherLine: { companyId, voucher: { companyId, partyId: query.partyId } }
    };
    const [rows, total, aggregate] = await Promise.all([
      db.landedCostAllocation.findMany({
        where, orderBy: [{ createdAt: "asc" }, { id: "asc" }], skip: (query.page - 1) * query.pageSize, take: query.pageSize,
        select: {
          id: true, amount: true, createdAt: true,
          expenseVoucher: { select: { id: true, voucherNumber: true, voucherDate: true, status: true } },
          purchaseVoucherLine: { select: { id: true, description: true, itemId: true,
            voucher: { select: { id: true, voucherNumber: true, vendorInvoiceNo: true, voucherDate: true, status: true } } } }
        }
      }),
      db.landedCostAllocation.count({ where }),
      db.landedCostAllocation.aggregate({ where, _sum: { amount: true } })
    ]);
    return {
      metadata: reportingMetadata(period), report: "landed-cost", rows,
      totals: { allocatedAmount: aggregate._sum.amount ?? zero },
      pagination: { page: query.page, pageSize: query.pageSize, total }
    };
  }
}
