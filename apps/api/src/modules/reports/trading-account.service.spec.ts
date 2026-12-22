import { Prisma } from "@prisma/client";
import { TradingAccountService } from "./trading-account.service";
import { ReportsService } from "./reports.service";

type ProfitLoss = Awaited<ReturnType<ReportsService["profitAndLoss"]>>;

function statement(options: {
  rows: ProfitLoss["rows"];
  revenue: number;
  costOfSales: number;
  comparisonPeriod?: ProfitLoss["comparisonPeriod"];
}): ProfitLoss {
  const totalRevenue = new Prisma.Decimal(options.revenue);
  const costOfSales = new Prisma.Decimal(options.costOfSales);
  const grossProfit = totalRevenue.sub(costOfSales);
  const zero = new Prisma.Decimal(0);
  return {
    companyName: "Example Company",
    currency: "NPR",
    reportingFramework: "NFRS",
    period: { from: new Date("2026-07-01"), to: new Date("2026-07-31") },
    comparisonPeriod: options.comparisonPeriod ?? null,
    rows: options.rows,
    income: options.rows.filter((row) => row.type === "income"),
    expense: options.rows.filter((row) => row.type === "expense"),
    totalIncome: totalRevenue,
    totalExpense: costOfSales,
    totalRevenue,
    costOfSales,
    grossProfit,
    operatingExpenses: zero,
    operatingProfit: grossProfit,
    otherIncome: zero,
    financeCosts: zero,
    profitBeforeTax: grossProfit,
    incomeTax: zero,
    netProfit: grossProfit
  };
}

function rows(): ProfitLoss["rows"] {
  return [
    {
      accountId: "sales", accountCode: "4000", name: "Sales", type: "income", section: "income",
      isContra: false, amount: new Prisma.Decimal(100), label: "4000 Sales"
    },
    {
      accountId: "returns", accountCode: "4130", name: "Sales Returns", type: "income", section: "income",
      kind: "sales-return", isContra: true, amount: new Prisma.Decimal(-10), label: "4130 Sales Returns"
    },
    {
      accountId: "discount", accountCode: "4120", name: "Sales Discount", type: "income", section: "income",
      isContra: true, amount: new Prisma.Decimal(-5), label: "4120 Sales Discount"
    },
    {
      accountId: "cogs", accountCode: "5100", name: "Cost of Sales", type: "expense", section: "cogs",
      isContra: false, amount: new Prisma.Decimal(40), label: "5100 Cost of Sales"
    }
  ];
}

describe("TradingAccountService", () => {
  it("separates gross sales, returns, adjustments, cost of sales and gross margin", async () => {
    const report = statement({ rows: rows(), revenue: 85, costOfSales: 40 });
    const reports = { profitAndLoss: jest.fn().mockResolvedValue(report) };
    const service = new TradingAccountService(reports as unknown as ReportsService);

    const result = await service.statement("company-1", {});

    expect(result.totals.grossSales.toFixed(2)).toBe("100.00");
    expect(result.totals.salesReturns.toFixed(2)).toBe("10.00");
    expect(result.totals.salesAdjustments.toFixed(2)).toBe("5.00");
    expect(result.totals.netSales.toFixed(2)).toBe("85.00");
    expect(result.totals.grossSales.sub(result.totals.salesReturns).sub(result.totals.salesAdjustments).toFixed(2)).toBe(
      result.totals.netSales.toFixed(2)
    );
    expect(result.totals.costOfSales.toFixed(2)).toBe("40.00");
    expect(result.totals.grossProfit.toFixed(2)).toBe("45.00");
    expect(result.totals.grossMarginPercent?.toFixed(2)).toBe("52.94");
    expect(result.reportingFramework).toBe("NFRS");
    expect(reports.profitAndLoss).toHaveBeenCalledTimes(1);
  });

  it("compares the prior period and exports the selected totals", async () => {
    const comparisonPeriod = { from: new Date("2026-06-01"), to: new Date("2026-06-30") };
    const current = statement({ rows: rows(), revenue: 85, costOfSales: 40, comparisonPeriod });
    const prior = statement({ rows: [], revenue: 0, costOfSales: 0 });
    const reports = {
      profitAndLoss: jest.fn().mockResolvedValueOnce(current).mockResolvedValueOnce(prior).mockResolvedValue(current)
    };
    const service = new TradingAccountService(reports as unknown as ReportsService);

    const report = await service.statement("company-1", { compare: true });
    const exported = await service.export("company-1", { compare: true }, "csv");

    expect(report.comparison?.totals.grossProfit.toFixed(2)).toBe("0.00");
    expect(reports.profitAndLoss).toHaveBeenNthCalledWith(2, "company-1", {
      from: comparisonPeriod.from, to: comparisonPeriod.to
    });
    const exportText = Buffer.from(exported.contentBase64, "base64").toString("utf8");
    expect(exportText).toContain("Gross profit");
    expect(exportText).toContain("Reporting framework");
    expect(exportText).toContain("Comparison");
  });
});
