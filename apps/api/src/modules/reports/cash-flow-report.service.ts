import { BadRequestException, Injectable, NotFoundException, UnprocessableEntityException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { CoaControlPurpose, VoucherType } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import { encodeReportPdf } from "./report-pdf-export";
import * as XLSX from "xlsx";
import {
  accountingDateLabel,
  accountingDateWhere,
  postedVoucherWhere,
  reportingMetadata,
  resolveReportingPeriod
} from "./reporting-period";
import type { ReportingPeriod } from "./reporting-period";

const zero = new Prisma.Decimal(0);
const categories = ["operating", "investing", "financing", "unclassified", "openingAdjustment"] as const;
type Category = typeof categories[number];
type Activity = "operating" | "investing" | "financing";

type CashFlowQuery = {
  from?: string;
  to?: string;
  fromBs?: string;
  toBs?: string;
  fiscalSessionId?: string;
  compareFrom?: string;
  compareTo?: string;
  compareFromBs?: string;
  compareToBs?: string;
  operatingAccountIds?: string[];
  investingAccountIds?: string[];
  financingAccountIds?: string[];
  page: number;
  pageSize: number;
};

const cashPurposes: CoaControlPurpose[] = ["cash", "bank"];
const operatingPurposes: CoaControlPurpose[] = [
  "inventory",
  "trade_receivable",
  "trade_payable",
  "customer_advance",
  "supplier_advance"
];
const tradingVoucherTypes: VoucherType[] = ["sales_invoice", "sales_return", "purchase", "purchase_return"];

type Counterpart = {
  accountId: string;
  controlPurpose: CoaControlPurpose;
  amount: Prisma.Decimal;
};

type CashFlowAllocation = {
  category: Category;
  amount: Prisma.Decimal;
};

type CashFlowDetailRow = {
  voucherId: string;
  voucherNumber: string | null;
  voucherType: VoucherType;
  accountingDate: string;
  reversalOfVoucherId: string | null;
  netCash: Prisma.Decimal;
  allocations: CashFlowAllocation[];
  exception: string | null;
};

function classify(counterpart: Counterpart, voucherType: VoucherType, mapping: Map<string, Activity>): Category {
  const configured = mapping.get(counterpart.accountId);
  if (configured) return configured;
  if (counterpart.controlPurpose === "fixed_asset") return "investing";
  if (operatingPurposes.includes(counterpart.controlPurpose)) return "operating";
  if (tradingVoucherTypes.includes(voucherType)) return "operating";
  return "unclassified";
}

function classifyMovements(
  cash: Prisma.Decimal,
  counterparts: Counterpart[],
  voucherType: VoucherType,
  mapping: Map<string, Activity>
): { allocations: CashFlowAllocation[]; exception: string | null } {
  if (voucherType === "opening") {
    return { allocations: [{ category: "openingAdjustment" as Category, amount: cash }], exception: null };
  }
  const effective = counterparts.filter((entry) => !entry.amount.isZero());
  if (effective.length === 0 && cash.isZero()) return { allocations: [], exception: null };
  const offset = effective.reduce((sum, line) => sum.add(line.amount), zero);
  if (!offset.equals(cash)) {
    return {
      allocations: [{ category: "unclassified" as Category, amount: cash }],
      exception: "Cash and counterpart lines do not reconcile"
    };
  }
  const allocations = effective.map((entry) => ({
    category: classify(entry, voucherType, mapping),
    amount: entry.amount
  }));
  const tags = new Set(allocations.map((entry) => entry.category));
  if (tags.size > 1 && allocations.some((entry) => entry.amount.isPositive() !== cash.isPositive())) {
    return {
      allocations: [{ category: "unclassified" as Category, amount: cash }],
      exception: "Mixed counterpart directions require explicit allocation"
    };
  }
  return {
    allocations,
    exception: tags.has("unclassified") ? "One or more counterpart accounts lack an activity classification" : null
  };
}

@Injectable()
export class CashFlowReportService {
  constructor(private readonly prisma: PrismaService) {}

  async statement(companyId: string, query: CashFlowQuery, exportAll = false) {
    return this.prisma.$transaction(async (db) => {
      const period = await resolveReportingPeriod(db, companyId, query);
      const accountMapping = new Map<string, Activity>();
      const configured = [
        ["operating", query.operatingAccountIds],
        ["investing", query.investingAccountIds],
        ["financing", query.financingAccountIds]
      ] as const;
      for (const [category, ids] of configured) {
        for (const id of ids ?? []) {
          if (accountMapping.has(id)) throw new BadRequestException("A counterpart account may only belong to one cash flow activity");
          accountMapping.set(id, category);
        }
      }
      if (accountMapping.size) {
        const count = await db.chartOfAccount.count({
          where: {
            companyId,
            id: { in: [...accountMapping.keys()] },
            isGroup: false,
            isPostable: true,
            controlPurpose: { notIn: cashPurposes }
          }
        });
        if (count !== accountMapping.size) throw new NotFoundException("Cash flow counterpart account not found");
      }

      const current = await this.calculate(db, period, query, accountMapping, exportAll);
      const hasComparison = query.compareFrom || query.compareTo || query.compareFromBs || query.compareToBs;
      const comparison = hasComparison
        ? await this.calculate(db, await resolveReportingPeriod(db, companyId, {
            from: query.compareFrom,
            to: query.compareTo,
            fromBs: query.compareFromBs,
            toBs: query.compareToBs
          }), query, accountMapping, exportAll)
        : null;
      return { method: "direct", ...current, comparison };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 20_000 });
  }

  async export(companyId: string, query: CashFlowQuery, format: "csv" | "xlsx" | "pdf") {
    const result = await this.statement(companyId, query, true);
    const periods = result.comparison
      ? [["Current", result], ["Comparison", result.comparison]] as const
      : [["Current", result]] as const;
    const table: Array<Array<string | Prisma.Decimal | number | null>> = periods.flatMap(([periodName, report]) => [
      ["Period", periodName, "Company", report.metadata.companyName, "Currency", report.metadata.currency],
      ["Opening cash", report.openingCash],
      ...Object.entries(report.totals).map(([category, amount]) => [category, amount]),
      ["Net movement", report.netMovement],
      ["Closing cash", report.closingCash],
      ["Reconciliation difference", report.reconciliationDifference],
      ["Accounting date", "Voucher", "Voucher ID", "Type", "Reversal of", "Category", "Amount", "Exception"],
      ...report.rows.flatMap((row) => row.allocations.map((allocation) => [
        row.accountingDate,
        row.voucherNumber,
        row.voucherId,
        row.voucherType,
        row.reversalOfVoucherId,
        allocation.category,
        allocation.amount,
        row.exception
      ])),
      []
    ]);

    if (format === "pdf") {
      const lines = table.map((row) => row.map((cell) =>
        cell instanceof Prisma.Decimal ? cell.toFixed(2) : String(cell ?? "")
      ).join(" | "));
      return {
        report: "cash-flow",
        format,
        fileName: `cash-flow-${result.metadata.to ?? "open-end"}.pdf`,
        metadata: result.metadata,
        ...(await encodeReportPdf("Cash Flow Statement", lines, "landscape"))
      };
    }

    if (format === "csv") {
      const csv = table.map((row) => row.map((cell) => {
        if (cell === null) return '""';
        const text = cell instanceof Prisma.Decimal ? cell.toFixed(2) : String(cell);
        const protectedText = /^[=+@\t\r-]/.test(text) ? `'${text}` : text;
        return `"${protectedText.replace(/"/g, '""')}"`;
      }).join(",")).join("\r\n");
      return {
        report: "cash-flow",
        format,
        fileName: `cash-flow-${result.metadata.to ?? "open-end"}.csv`,
        metadata: result.metadata,
        contentType: "text/csv; charset=utf-8",
        contentBase64: Buffer.from(csv, "utf8").toString("base64")
      };
    }

    const workbook = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet(table.map((row) =>
      row.map((cell) => cell instanceof Prisma.Decimal ? cell.toFixed(2) : cell)));
    XLSX.utils.book_append_sheet(workbook, sheet, "Cash Flow");
    return {
      report: "cash-flow",
      format,
      fileName: `cash-flow-${result.metadata.to ?? "open-end"}.xlsx`,
      metadata: result.metadata,
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      contentBase64: XLSX.write(workbook, { type: "base64", bookType: "xlsx" }) as string
    };
  }

  private async calculate(
    db: Prisma.TransactionClient,
    period: ReportingPeriod,
    query: CashFlowQuery,
    mapping: Map<string, Activity>,
    exportAll: boolean
  ) {
    const companyId = period.companyId;
    const history = postedVoucherWhere(companyId);
    const accountScope: Prisma.VoucherLineWhereInput = {
      companyId,
      account: {
        companyId,
        controlPurpose: { in: cashPurposes },
        type: "asset",
        isGroup: false,
        isPostable: true
      }
    };
    const cashFilter: Prisma.VoucherWhereInput = { AND: [history, accountingDateWhere(period)] };
    const cashVouchers: Prisma.VoucherWhereInput = { AND: [cashFilter, { lines: { some: accountScope } }] };
    const [opening, voucherCount, cashMovements] = await Promise.all([
      period.start ? db.voucherLine.aggregate({
        where: { ...accountScope, voucher: { AND: [history, accountingDateWhere(period, true)] } },
        _sum: { debit: true, credit: true }
      }) : null,
      db.voucher.count({ where: cashVouchers }),
      db.voucherLine.aggregate({
        where: { ...accountScope, voucher: cashFilter },
        _sum: { debit: true, credit: true }
      })
    ]);
    if (voucherCount > 20_000) throw new UnprocessableEntityException("Cash flow exceeds 20,000 vouchers. Select a shorter period.");

    const vouchers = await db.voucher.findMany({
      where: cashVouchers,
      orderBy: [{ voucherDate: "asc" }, { id: "asc" }],
      select: {
        id: true,
        voucherNumber: true,
        voucherDate: true,
        voucherType: true,
        reversalOfVoucherId: true,
        reversalOfVoucher: { select: { companyId: true, voucherType: true } },
        lines: {
          where: { companyId, account: { companyId } },
          orderBy: [{ lineNo: "asc" }, { id: "asc" }],
          select: {
            accountId: true,
            debit: true,
            credit: true,
            account: { select: { type: true, controlPurpose: true, isGroup: true, isPostable: true } }
          }
        }
      }
    });

    const totals = {
      operating: zero,
      investing: zero,
      financing: zero,
      unclassified: zero,
      openingAdjustment: zero
    };
    let internalTransferCount = 0;
    let exceptionCount = 0;
    const detail: CashFlowDetailRow[] = [];
    for (const voucher of vouchers) {
      let cash = zero;
      const counterparts: Counterpart[] = [];
      for (const line of voucher.lines) {
        const { type, controlPurpose, isGroup, isPostable } = line.account;
        if (type === "asset" && isPostable && !isGroup && cashPurposes.includes(controlPurpose)) {
          cash = cash.add(line.debit).sub(line.credit);
        } else {
          counterparts.push({
            accountId: line.accountId,
            controlPurpose,
            amount: line.credit.sub(line.debit)
          });
        }
      }
      const effectiveType = voucher.reversalOfVoucher?.companyId === companyId
        ? voucher.reversalOfVoucher.voucherType
        : voucher.voucherType;
      const { allocations, exception } = classifyMovements(cash, counterparts, effectiveType, mapping);
      if (allocations.length === 0) {
        internalTransferCount++;
        continue;
      }
      if (exception) exceptionCount++;
      for (const allocation of allocations) totals[allocation.category] = totals[allocation.category].add(allocation.amount);
      detail.push({
        voucherId: voucher.id,
        voucherNumber: voucher.voucherNumber,
        voucherType: voucher.voucherType,
        accountingDate: accountingDateLabel(voucher.voucherDate, period.timezone),
        reversalOfVoucherId: voucher.reversalOfVoucherId,
        netCash: cash,
        allocations,
        exception
      });
    }

    const openingCash = opening
      ? (opening._sum?.debit ?? zero).sub(opening._sum?.credit ?? zero)
      : zero;
    const ledgerMovement = (cashMovements._sum?.debit ?? zero).sub(cashMovements._sum?.credit ?? zero);
    const netMovement = categories.reduce((sum, category) => sum.add(totals[category]), zero);
    const classifiedNetMovement = totals.operating.add(totals.investing).add(totals.financing);
    const offset = (query.page - 1) * query.pageSize;
    return {
      metadata: reportingMetadata(period),
      totals,
      openingCash,
      netMovement,
      classifiedNetMovement,
      closingCash: openingCash.add(ledgerMovement),
      reconciliationDifference: ledgerMovement.sub(netMovement),
      exceptionCount,
      internalTransferCount,
      rows: exportAll ? detail : detail.slice(offset, offset + query.pageSize),
      pagination: { page: query.page, pageSize: query.pageSize, total: detail.length }
    };
  }
}
