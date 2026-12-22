import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { ProfitLossFilters } from "./profit-loss-period";
import { encodeReportPdf } from "./report-pdf-export";
import { encodeReportTable } from "./report-table-export";
import { ReportsService } from "./reports.service";

type ProfitLoss = Awaited<ReturnType<ReportsService["profitAndLoss"]>>;
type TradingQuery = ProfitLossFilters & { compare?: boolean };
type ExportFormat = "csv" | "xlsx" | "pdf";

function tradingPeriod(statement: ProfitLoss) {
  const zero = new Prisma.Decimal(0);
  const totals = {
    grossSales: zero,
    salesReturns: zero,
    salesAdjustments: zero,
    netSales: statement.totalRevenue,
    costOfSales: statement.costOfSales,
    grossProfit: statement.grossProfit,
    grossMarginPercent: statement.totalRevenue.gt(0)
      ? statement.grossProfit.div(statement.totalRevenue).mul(100).toDecimalPlaces(2)
      : null
  };
  const rows = statement.rows.flatMap((row) => {
    if (row.section !== "income" && row.section !== "cogs") return [];
    const group = row.section === "cogs" ? "costOfSales"
      : row.kind === "sales-return" ? "salesReturns"
        : row.isContra ? "salesAdjustments" : "grossSales";
    const amount = group === "salesReturns" || group === "salesAdjustments" ? row.amount.negated() : row.amount;
    if (group !== "costOfSales") totals[group] = totals[group].add(amount);
    return [{ accountId: row.accountId, accountCode: row.accountCode, name: row.name, groupName: row.groupName, group, amount }];
  });
  return { period: statement.period, totals, rows };
}

@Injectable()
export class TradingAccountService {
  constructor(private readonly reports: ReportsService) {}

  async statement(companyId: string, query: TradingQuery) {
    const current = await this.reports.profitAndLoss(companyId, query);
    const prior = query.compare && current.comparisonPeriod
      ? await this.reports.profitAndLoss(companyId, {
          from: current.comparisonPeriod.from ?? undefined, to: current.comparisonPeriod.to ?? undefined
        })
      : null;
    return {
      companyName: current.companyName,
      currency: current.currency,
      reportingFramework: current.reportingFramework,
      ...tradingPeriod(current),
      comparison: prior ? tradingPeriod(prior) : null
    };
  }

  async export(companyId: string, query: TradingQuery, format: ExportFormat) {
    const report = await this.statement(companyId, query);
    const columns = [
      ["Gross sales", "grossSales"], ["Less: Sales returns", "salesReturns"],
      ["Less: Sales discounts and adjustments", "salesAdjustments"],
      ["Net sales", "netSales"], ["Cost of sales", "costOfSales"], ["Gross profit", "grossProfit"],
      ["Gross margin (%)", "grossMarginPercent"]
    ] as const;
    const periods = report.comparison ? [report, report.comparison] : [report];
    const table = [
      ["Company", report.companyName, "Currency", report.currency],
      ["Reporting framework", report.reportingFramework ?? "Not configured"],
      ...periods.flatMap((statement, index) => [
        [index === 0 ? "Current" : "Comparison", statement.period.from?.toISOString().slice(0, 10) ?? "",
          statement.period.to?.toISOString().slice(0, 10) ?? ""],
        ...columns.map(([label, key]) => [label, statement.totals[key]]),
        ["Account code", "Account", "Classification", "Amount"],
        ...statement.rows.map((row) => [
          row.accountCode, row.name, columns.find(([, key]) => key === row.group)?.[0] ?? row.group, row.amount
        ]),
        []
      ])
    ];
    const file = format === "pdf"
      ? await encodeReportPdf("Trading Account", table.map((row) =>
        row.map((cell) => cell instanceof Prisma.Decimal ? cell.toFixed(2) : cell ?? "").join(" | ")))
      : encodeReportTable(format, table, "Trading Account");
    return { ...file, report: "trading-account", format, fileName: `trading-account.${format}`, period: report.period };
  }
}
