import { BadRequestException, Injectable, NotFoundException, UnprocessableEntityException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { CoaControlPurpose, VoucherType } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import type { ForecastQuery } from "./dto/operations-report.schemas";
import type { CashFlowQuery } from "./dto/report.schemas";
import { encodeReportPdf } from "./report-pdf-export";
import { encodeReportTable } from "./report-table-export";
import { forecastWindow, trailingMean } from "./reporting-forecast";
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
  accountName: string;
  accountCode: string | null;
  accountType: string;
  amount: Prisma.Decimal;
};

type CashFlowAllocation = {
  category: Category;
  amount: Prisma.Decimal;
  accountId?: string;
  accountName?: string;
  accountCode?: string | null;
  label?: string;
};

function directActivityLabel(counterpart: Counterpart): string {
  const inflow = counterpart.amount.isPositive();
  const name = counterpart.accountName.trim() || "other account";
  switch (counterpart.controlPurpose) {
    case "trade_receivable": return inflow ? "Cash received from customers" : "Customer refunds and settlements";
    case "trade_payable": return inflow ? "Supplier refunds and settlements" : "Cash paid to suppliers";
    case "fixed_asset": return inflow ? "Proceeds from sale of fixed assets" : "Purchase of property and equipment";
    case "customer_advance": return inflow ? "Customer advances received" : "Customer advances refunded";
    case "supplier_advance": return inflow ? "Supplier advances returned" : "Supplier advances paid";
    default:
      if (counterpart.accountType === "equity") return inflow ? "Capital contributions" : "Distributions to owners";
      if (counterpart.accountType === "expense") return inflow ? `Expense refunds received · ${name}` : `Cash paid for ${name}`;
      if (counterpart.accountType === "income") return inflow ? `Cash received from ${name}` : `Income refunds · ${name}`;
      if (/tax|vat|tds/i.test(name)) return inflow ? "Tax refunds received" : "Income tax paid";
      if (/loan|borrow|lease/i.test(name)) return inflow ? "Proceeds from borrowings" : "Repayment of loan principal";
      return `${inflow ? "Other cash received" : "Other cash paid"} · ${name}`;
  }
}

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
    amount: entry.amount,
    accountId: entry.accountId,
    accountName: entry.accountName,
    accountCode: entry.accountCode,
    label: directActivityLabel(entry)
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

  async forecast(companyId: string, query: ForecastQuery) {
    return this.prisma.$transaction(async (db) => {
      const company = await db.company.findUnique({ where: { id: companyId }, select: { timezone: true } });
      if (!company) throw new NotFoundException("Company not found");
      const window = forecastWindow(query, company.timezone);
      const period = await resolveReportingPeriod(db, companyId, { from: window.from, to: window.to });
      const report = await this.calculate(db, period, { page: 1, pageSize: 50 }, new Map(), true);
      const byMonth = new Map<string, { inflows: Prisma.Decimal; outflows: Prisma.Decimal; adjustments: Prisma.Decimal; activity: boolean }>();
      for (const row of report.rows) {
        const month = row.accountingDate.slice(0, 7);
        const totals = byMonth.get(month) ?? { inflows: zero, outflows: zero, adjustments: zero, activity: false };
        if (row.allocations.some((allocation) => allocation.category === "openingAdjustment")) {
          totals.adjustments = totals.adjustments.add(row.netCash);
        } else if (row.netCash.gt(0)) {
          totals.inflows = totals.inflows.add(row.netCash);
          totals.activity = true;
        } else if (row.netCash.lt(0)) {
          totals.outflows = totals.outflows.sub(row.netCash);
          totals.activity = true;
        }
        byMonth.set(month, totals);
      }
      let historicalCash = report.openingCash;
      const actuals = window.history.map(({ month }) => {
        const totals = byMonth.get(month);
        const movement = (totals?.inflows ?? zero).sub(totals?.outflows ?? zero);
        historicalCash = historicalCash.add(movement).add(totals?.adjustments ?? zero);
        return {
          month, kind: "actual", inflows: totals?.activity ? totals.inflows : null,
          outflows: totals?.activity ? totals.outflows : null, netMovement: totals?.activity ? movement : null,
          closingCash: historicalCash
        };
      });
      const inflows = trailingMean(actuals.map((row) => row.inflows));
      const outflows = trailingMean(actuals.map((row) => row.outflows));
      const reason = !report.reconciliationDifference.isZero() || !historicalCash.equals(report.closingCash)
        ? "Historical cash movements did not reconcile"
        : inflows === null || outflows === null ? "Every history month needs a recorded external cash movement" : null;
      let projectedCash = report.closingCash;
      const forecast = reason || inflows === null || outflows === null ? [] : window.projected.map((month) => {
        const netMovement = inflows.sub(outflows);
        projectedCash = projectedCash.add(netMovement);
        return { month, kind: "forecast", inflows, outflows, netMovement, closingCash: projectedCash };
      });
      return { metadata: report.metadata, method: "trailing-monthly-mean", available: reason === null, reason, actuals, forecast };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 20_000 });
  }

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
      const indirect = await this.calculateIndirect(db, period, current, exportAll);
      const hasComparison = query.compareFrom || query.compareTo || query.compareFromBs || query.compareToBs;
      const comparison = hasComparison
        ? await this.calculate(db, await resolveReportingPeriod(db, companyId, {
            from: query.compareFrom,
            to: query.compareTo,
            fromBs: query.compareFromBs,
            toBs: query.compareToBs
          }), query, accountMapping, exportAll)
        : null;
      return { method: "both", ...current, indirect, comparison };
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
      ["Direct method", "Particulars", "Account", "Account code", "Activity", "Amount"],
      ...report.activityLines.map((line) => ["Direct method", line.label, line.accountName, line.accountCode, line.category, line.amount]),
      ...( "indirect" in report ? [["Indirect method", "Particulars", "Amount"], ...report.indirect.lines.map((line) => ["Indirect method", line.label, line.amount])] : []),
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

    return {
      report: "cash-flow",
      format,
      fileName: `cash-flow-${result.metadata.to ?? "open-end"}.${format}`,
      metadata: result.metadata,
      ...encodeReportTable(format, table, "Cash Flow")
    };
  }

  private async calculateIndirect(db: Prisma.TransactionClient, period: ReportingPeriod, direct: Awaited<ReturnType<CashFlowReportService["calculate"]>>, exportAll: boolean) {
    const companyId = period.companyId;
    const posted = postedVoucherWhere(companyId);
    const dateWhere = accountingDateWhere(period);
    const [profitLines, accounts, openingBalances, closingBalances] = await Promise.all([
      db.voucherLine.findMany({
        where: { companyId, account: { companyId, isGroup: false, isPostable: true, type: { in: ["income", "expense"] } }, voucher: { AND: [posted, dateWhere] } },
        select: { debit: true, credit: true, account: { select: { type: true, name: true } } }
      }),
      db.chartOfAccount.findMany({ where: { companyId, isGroup: false, isPostable: true }, select: { id: true, name: true, type: true, controlPurpose: true, balanceSheetClass: true } }),
      db.voucherLine.groupBy({ by: ["accountId"], where: { companyId, voucher: { AND: [posted, accountingDateWhere(period, true)] } }, _sum: { debit: true, credit: true } }),
      db.voucherLine.groupBy({ by: ["accountId"], where: { companyId, voucher: { AND: [posted, dateWhere] } }, _sum: { debit: true, credit: true } })
    ]);
    const accountById = new Map(accounts.map((account) => [account.id, account]));
    const balanceAt = (rows: typeof openingBalances, account: (typeof accounts)[number]) => {
      const row = rows.find((entry) => entry.accountId === account.id);
      const debit = row?._sum.debit ?? zero;
      const credit = row?._sum.credit ?? zero;
      return account.type === "asset" || account.type === "expense" ? debit.sub(credit) : credit.sub(debit);
    };
    const profitAfterTax = profitLines.reduce((sum, line) => sum.add(line.account.type === "income" ? line.credit.sub(line.debit) : line.credit.sub(line.debit)), zero);
    const depreciation = profitLines.filter((line) => line.account.type === "expense" && /depreciation|amortization|amortisation/i.test(line.account.name))
      .reduce((sum, line) => sum.add(line.debit.sub(line.credit)), zero);
    const wc = { receivables: zero, inventory: zero, payables: zero, taxPayable: zero, otherCurrentAssets: zero, otherCurrentLiabilities: zero };
    for (const account of accounts) {
      const opening = balanceAt(openingBalances, account);
      const closing = opening.add(balanceAt(closingBalances, account));
      const change = closing.sub(opening);
      if (account.controlPurpose === "trade_receivable") wc.receivables = wc.receivables.sub(change);
      else if (account.controlPurpose === "customer_advance") wc.payables = wc.payables.add(change);
      else if (account.controlPurpose === "inventory") wc.inventory = wc.inventory.sub(change);
      else if (account.controlPurpose === "trade_payable") wc.payables = wc.payables.add(change);
      else if (account.controlPurpose === "supplier_advance") wc.otherCurrentAssets = wc.otherCurrentAssets.sub(change);
      else if (account.type === "liability" && /tax|vat|tds/i.test(account.name)) wc.taxPayable = wc.taxPayable.add(change);
      else if (account.balanceSheetClass === "current" && account.type === "asset" && !cashPurposes.includes(account.controlPurpose)) wc.otherCurrentAssets = wc.otherCurrentAssets.sub(change);
      else if (account.type === "liability" && account.balanceSheetClass === "current" && !/loan|borrow|lease/i.test(account.name)) wc.otherCurrentLiabilities = wc.otherCurrentLiabilities.add(change);
    }
    const operating = profitAfterTax.add(depreciation).add(wc.receivables).add(wc.inventory).add(wc.payables).add(wc.taxPayable).add(wc.otherCurrentAssets).add(wc.otherCurrentLiabilities);
    const totals = { ...direct.totals, operating };
    const netMovement = operating.add(totals.investing).add(totals.financing).add(totals.unclassified).add(totals.openingAdjustment);
    const lines = [
      { label: "Profit after tax", amount: profitAfterTax },
      { label: "Add: depreciation and amortisation", amount: depreciation },
      { label: "Change in trade receivables and advances", amount: wc.receivables },
      { label: "Change in inventory", amount: wc.inventory },
      { label: "Change in trade payables and advances", amount: wc.payables },
      { label: "Change in tax payable", amount: wc.taxPayable },
      { label: "Change in other current assets", amount: wc.otherCurrentAssets },
      { label: "Change in other current liabilities", amount: wc.otherCurrentLiabilities },
      { label: "Net cash from operating activities", amount: operating },
      { label: "Net cash from investing activities", amount: totals.investing },
      { label: "Net cash from financing activities", amount: totals.financing },
      { label: "Net change in cash", amount: netMovement },
      { label: "Cash at the beginning of the period", amount: direct.openingCash },
      { label: "Cash at the end of the period", amount: direct.closingCash }
    ];
    return { totals, profitAfterTax, adjustments: wc, depreciation, netMovement, reconciliationDifference: direct.closingCash.sub(direct.openingCash).sub(netMovement), lines };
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
            account: { select: { type: true, name: true, code: true, controlPurpose: true, isGroup: true, isPostable: true } }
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
    const activityLineTotals = new Map<string, { category: Category; label: string; accountId: string; accountName: string; accountCode: string | null; amount: Prisma.Decimal }>();
    for (const voucher of vouchers) {
      let cash = zero;
      const counterparts: Counterpart[] = [];
      for (const line of voucher.lines) {
        const { type, controlPurpose, isGroup, isPostable, name, code } = line.account;
        if (type === "asset" && isPostable && !isGroup && cashPurposes.includes(controlPurpose)) {
          cash = cash.add(line.debit).sub(line.credit);
        } else {
          counterparts.push({
            accountId: line.accountId,
            controlPurpose,
            accountName: name,
            accountCode: code,
            accountType: type,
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
      for (const allocation of allocations) {
        totals[allocation.category] = totals[allocation.category].add(allocation.amount);
        if (allocation.accountId && allocation.label && allocation.accountName !== undefined) {
          const key = `${allocation.category}:${allocation.accountId}:${allocation.label}`;
          const current = activityLineTotals.get(key);
          activityLineTotals.set(key, {
            category: allocation.category,
            label: allocation.label,
            accountId: allocation.accountId,
            accountName: allocation.accountName,
            accountCode: allocation.accountCode ?? null,
            amount: (current?.amount ?? zero).add(allocation.amount)
          });
        }
      }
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
      activityLines: [...activityLineTotals.values()].sort((left, right) => categories.indexOf(left.category) - categories.indexOf(right.category) || left.label.localeCompare(right.label)),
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
