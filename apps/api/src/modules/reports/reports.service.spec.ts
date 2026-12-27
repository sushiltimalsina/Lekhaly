import { Prisma } from "@prisma/client";
import * as XLSX from "xlsx";
import { ReportsService } from "./reports.service";

describe("ReportsService export", () => {
  let service: ReportsService;
  let prisma: any;
  let partyAging: { aging: jest.Mock };
  const sale = { voucherType: "sales_invoice", reversalOfVoucher: null };

  beforeEach(() => {
    prisma = {
      voucherLine: {
        findMany: jest.fn(),
        aggregate: jest.fn()
      },
      company: {
        findUnique: jest.fn()
      },
      fiscalSession: { findFirst: jest.fn().mockResolvedValue(null) },
      voucher: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
      chartOfAccount: {
        findMany: jest.fn().mockResolvedValue([])
      },
      party: { findMany: jest.fn() }
    };
    prisma.company.findUnique.mockResolvedValue({
      id: "company-1", name: "Reporting Test", baseCurrency: "NPR", fiscalYearStartMonth: 4
    });
    prisma.voucherLine.aggregate.mockResolvedValue({
      _sum: {
        debit: new Prisma.Decimal(0),
        credit: new Prisma.Decimal(0)
      }
    });
    partyAging = { aging: jest.fn() };
    service = new ReportsService(prisma, { enqueue: jest.fn().mockResolvedValue({ id: "export-1" }) } as any, partyAging as any);
  });

  it("exports trial balance as CSV", async () => {
    prisma.voucherLine.findMany.mockResolvedValue([
      {
        accountId: "acc-1",
        debit: new Prisma.Decimal(100),
        credit: new Prisma.Decimal(0),
        account: { code: "1000", name: "Cash", type: "asset" }
      },
      {
        accountId: "acc-2",
        debit: new Prisma.Decimal(0),
        credit: new Prisma.Decimal(100),
        account: { code: "4000", name: "Sales", type: "income" }
      }
    ]);

    const result = await service.exportPdf("company-1", {
      report: "trial-balance",
      format: "csv"
    }, "user-1");

    expect(result.format).toBe("csv");
    expect(result.contentType).toBe("text/csv");
    expect(result.fileName.endsWith(".csv")).toBe(true);

    const decoded = Buffer.from(result.contentBase64, "base64").toString("utf8");
    expect(decoded).toContain("company,period,currency,search,accountType,showZero,presentation,accountCode,accountName,closingDebit,closingCredit,openingBalanced,movementBalanced,closingBalanced");
    expect(decoded).toContain("1000,Cash,100.00,0.00");
    expect(decoded).toContain("4000,Sales,0.00,100.00");
  });

  it("exports trial balance as an Excel workbook", async () => {
    prisma.voucherLine.findMany.mockResolvedValue([
      {
        accountId: "acc-1",
        debit: new Prisma.Decimal(125),
        credit: new Prisma.Decimal(0),
        account: { code: "1000", name: "Cash", type: "asset" }
      }
    ]);

    const result = await service.exportPdf("company-1", { report: "trial-balance", format: "xlsx" }, "user-1");
    const workbook = XLSX.read(Buffer.from(result.contentBase64, "base64"), { type: "buffer" });
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets.Report);

    expect(result.contentType).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    expect(result.fileName.endsWith(".xlsx")).toBe(true);
    expect(rows[0]).toEqual({ Code: "1000", Account: "Cash", "Closing Debit": 125, "Closing Credit": 0 });
  });

  it("exports all six Trial Balance columns and reconciliation metadata", async () => {
    prisma.voucherLine.findMany.mockResolvedValue([
      {
        accountId: "acc-1",
        debit: new Prisma.Decimal(125),
        credit: new Prisma.Decimal(25),
        account: { code: "1000", name: "Cash", type: "asset" }
      }
    ]);

    const result = await service.exportPdf("company-1", {
      report: "trial-balance",
      format: "xlsx",
      allColumns: true
    }, "user-1");
    const workbook = XLSX.read(Buffer.from(result.contentBase64, "base64"), { type: "buffer" });
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets.Report);
    const details = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets["Statement details"], { header: 1 });

    expect(rows[0]).toEqual({
      Code: "1000",
      Account: "Cash",
      "Opening Debit": 0,
      "Opening Credit": 0,
      "Period Debit": 125,
      "Period Credit": 25,
      "Closing Debit": 100,
      "Closing Credit": 0
    });
    expect(details).toContainEqual(["Opening balanced", true]);
    expect(details).toContainEqual(["Period movement balanced", false]);
    expect(details).toContainEqual(["Closing balanced", false]);
  });

  it("reconciles gross sales, contra-revenue, and a legacy return across the Trial Balance and P&L", async () => {
    const accounts = [
      { id: "operations", code: "4100", name: "Revenue from Operations", type: "income", isGroup: true, level: 1, reportSection: "operating_income" },
      { id: "sales", code: "4110", name: "Sales", type: "income", parentId: "operations" },
      { id: "discounts", code: "4120", name: "Sales Discount Given", type: "income", parentId: "operations", isContra: true },
      { id: "returns", code: "4130", name: "Sales Returns", type: "income", parentId: "operations", isContra: true },
      { id: "vat", code: "3112", name: "VAT Payable", type: "liability" },
      { id: "receivable", code: "1121", name: "Accounts Receivable", type: "asset" }
    ].map((account) => ({ level: 2, parentId: null, isGroup: false, isPostable: !account.isGroup, isActive: true, isContra: false, ...account }));
    const period = { from: new Date("2026-08-01"), to: new Date("2026-08-31") };
    const posting = (accountId: string, debit: number, credit: number, voucherType: string) => ({
      accountId, account: accounts.find((account) => account.id === accountId),
      debit: new Prisma.Decimal(debit), credit: new Prisma.Decimal(credit),
      voucher: { voucherType, voucherDate: period.from }
    });
    const lines = [
      posting("sales", 0, 222134, "sales"), posting("discounts", 1000, 0, "sales"),
      posting("receivable", 221134, 0, "sales"),
      posting("sales", 10000, 0, "sales_return"), posting("vat", 1300, 0, "sales_return"),
      posting("receivable", 0, 11300, "sales_return"),
      posting("returns", 2000, 0, "sales_return"), posting("receivable", 0, 2000, "sales_return"),
      posting("sales", 50, 0, "journal"), posting("receivable", 0, 50, "journal")
    ];
    prisma.chartOfAccount.findMany.mockResolvedValue(accounts);
    prisma.voucherLine.findMany.mockResolvedValue(lines);

    const trial = await service.trialBalance("company-1", period);
    const row = (id: string) => trial.rows.find((entry) => entry.accountId === id);
    expect(row("operations")).toMatchObject({
      subtotal: { movementDebit: new Prisma.Decimal(13050), movementCredit: new Prisma.Decimal(222134) },
      revenueNet: { opening: new Prisma.Decimal(0), movement: new Prisma.Decimal(209084), closing: new Prisma.Decimal(209084) }
    });
    expect(row("sales")).toMatchObject({
      movementDebit: new Prisma.Decimal(10050), closingCredit: new Prisma.Decimal(212084),
      legacySalesReturns: { movementDebit: new Prisma.Decimal(10000), closingDebit: new Prisma.Decimal(10000) }
    });
    expect(row("returns")?.legacySalesReturns).toBeUndefined();
    expect(trial.reconciliation.movement.balanced && trial.reconciliation.closing.balanced).toBe(true);

    prisma.voucherLine.findMany.mockResolvedValueOnce(lines.filter((line) => line.account?.type === "income"));
    const profitLoss = await service.profitAndLoss("company-1", period);
    expect(profitLoss.rows).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "Sales Returns (Sales)", amount: new Prisma.Decimal(-10000) }),
      expect.objectContaining({ name: "Sales Returns", amount: new Prisma.Decimal(-2000) }),
      expect.objectContaining({ name: "Sales Discount Given", amount: new Prisma.Decimal(-1000) })
    ]));
    expect(profitLoss.totalRevenue).toEqual(row("operations")?.revenueNet?.movement);

    const filters = { report: "trial-balance", ...period, search: "sales returns", balanceView: "movement" } as const;
    const csvExport = await service.exportPdf("company-1", { ...filters, format: "csv" }, "user-1");
    const csv = Buffer.from(csvExport.contentBase64, "base64").toString("utf8");
    expect(csv).toContain("Includes sales returns posted to this ledger (10000.00 Dr)");
    expect(csv).toContain("Net period 209084.00 Cr");
    const excelExport = await service.exportPdf("company-1", { ...filters, format: "xlsx" }, "user-1");
    const workbook = XLSX.read(Buffer.from(excelExport.contentBase64, "base64"), { type: "buffer" });
    expect(XLSX.utils.sheet_to_json(workbook.Sheets.Report)).toEqual(expect.arrayContaining([
      expect.objectContaining({ Code: "4110", "Period Debit": 10050, Details: "Includes sales returns posted to this ledger (10000.00 Dr)" }),
      expect.objectContaining({ Code: "4130", "Period Debit": 2000 })
    ]));
  });

  it("applies account search to exports without changing company-wide totals", async () => {
    prisma.chartOfAccount.findMany.mockResolvedValue([
      { id: "assets", code: "1000", name: "Assets", type: "asset", parentId: null, isGroup: true, isPostable: false, isActive: true, level: 0 },
      { id: "cash", code: "1010", name: "Cash", type: "asset", parentId: "assets", isGroup: false, isPostable: true, isActive: true, level: 1 },
      { id: "capital", code: "3000", name: "Capital", type: "equity", parentId: null, isGroup: false, isPostable: true, isActive: true, level: 0 }
    ]);
    prisma.voucherLine.findMany.mockResolvedValue([
      { accountId: "cash", debit: new Prisma.Decimal(50), credit: new Prisma.Decimal(0), account: { code: "1010", name: "Cash", type: "asset" } },
      { accountId: "capital", debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(50), account: { code: "3000", name: "Capital", type: "equity" } }
    ]);

    const result = await service.exportPdf("company-1", {
      report: "trial-balance",
      format: "csv",
      search: "Cash",
      presentation: "grouped"
    }, "user-1");
    const csv = Buffer.from(result.contentBase64, "base64").toString("utf8");

    expect(csv).toContain("Assets");
    expect(csv).toContain("Cash");
    expect(csv).not.toContain("Capital");
    expect(csv).toContain("TOTAL,");
    expect(csv).toContain("50.00,50.00");
  });

  it("returns net opening and closing balances with gross period movements", async () => {
    const accounts = [
      { id: "assets", code: "1000", name: "Assets", type: "asset", parentId: null, isGroup: true, isPostable: false, isActive: true, level: 0 },
      { id: "cash", code: "1010", name: "Cash", type: "asset", parentId: "assets", isGroup: false, isPostable: true, isActive: true, level: 1 },
      { id: "equity", code: "3000", name: "Capital", type: "equity", parentId: null, isGroup: false, isPostable: true, isActive: true, level: 0 },
      { id: "sales", code: "4000", name: "Sales", type: "income", parentId: null, isGroup: false, isPostable: true, isActive: true, level: 0 },
      { id: "expense", code: "5000", name: "Expenses", type: "expense", parentId: null, isGroup: false, isPostable: true, isActive: true, level: 0 }
    ];
    const accountById = new Map(accounts.map((account) => [account.id, account]));
    prisma.chartOfAccount.findMany.mockResolvedValue(accounts);
    prisma.voucherLine.findMany.mockResolvedValue([
      { accountId: "cash", debit: new Prisma.Decimal(100), credit: new Prisma.Decimal(0), account: accountById.get("cash"), voucher: { voucherDate: new Date("2025-12-31T00:00:00.000Z") } },
      { accountId: "equity", debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(100), account: accountById.get("equity"), voucher: { voucherDate: new Date("2025-12-31T00:00:00.000Z") } },
      { accountId: "cash", debit: new Prisma.Decimal(40), credit: new Prisma.Decimal(0), account: accountById.get("cash"), voucher: { voucherDate: new Date("2026-01-15T00:00:00.000Z") } },
      { accountId: "sales", debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(40), account: accountById.get("sales"), voucher: { voucherDate: new Date("2026-01-15T00:00:00.000Z") } },
      { accountId: "expense", debit: new Prisma.Decimal(10), credit: new Prisma.Decimal(0), account: accountById.get("expense"), voucher: { voucherDate: new Date("2026-01-20T00:00:00.000Z") } },
      { accountId: "cash", debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(10), account: accountById.get("cash"), voucher: { voucherDate: new Date("2026-01-20T00:00:00.000Z") } }
    ]);

    const report = await service.trialBalance("company-1", {
      from: new Date("2026-01-01T00:00:00.000Z"),
      to: new Date("2026-01-31T23:59:59.999Z")
    });

    const cash = report.rows.find((row) => row.accountId === "cash");
    const assets = report.rows.find((row) => row.accountId === "assets");
    expect(cash?.openingDebit.toFixed(2)).toBe("100.00");
    expect(cash?.movementDebit.toFixed(2)).toBe("40.00");
    expect(cash?.movementCredit.toFixed(2)).toBe("10.00");
    expect(cash?.closingDebit.toFixed(2)).toBe("130.00");
    expect(assets?.subtotal.closingDebit.toFixed(2)).toBe("130.00");
    expect(assets?.subtotal.movementDebit.toFixed(2)).toBe("40.00");
    expect(report.totals.movementDebit.toFixed(2)).toBe("50.00");
    expect(report.totals.movementCredit.toFixed(2)).toBe("50.00");
    expect(report.reconciliation.opening.balanced).toBe(true);
    expect(report.reconciliation.movement.balanced).toBe(true);
    expect(report.reconciliation.closing.balanced).toBe(true);
    expect(prisma.voucherLine.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        companyId: "company-1",
        voucher: expect.objectContaining({
          companyId: "company-1",
          voucherDate: { lt: new Date("2026-01-31T23:59:59.999Z") },
          OR: expect.arrayContaining([
            { status: "posted" },
            {
              status: "void",
              reversals: { some: { companyId: "company-1", status: "posted" } }
            }
          ])
        })
      })
    }));
  });

  it("records the authenticated user with the export event", async () => {
    const enqueue = jest.fn().mockResolvedValue({ id: "export-42" });
    prisma.voucherLine.findMany.mockResolvedValue([]);
    service = new ReportsService(prisma, { enqueue } as any, partyAging as any);

    const result = await service.exportPdf("company-1", { report: "trial-balance", format: "pdf" }, "user-42");

    expect(result.exportId).toBe("export-42");
    expect(enqueue).toHaveBeenCalledWith("company-1", "report.export", expect.objectContaining({
      report: "trial-balance",
      actorUserId: "user-42"
    }));
  });

  it("exports profit and loss as CSV", async () => {
    prisma.voucherLine.findMany.mockResolvedValue([
      {
        accountId: "acc-3",
        voucher: sale,
        debit: new Prisma.Decimal(0),
        credit: new Prisma.Decimal(200),
        account: { code: "4001", name: "Services", type: "income" }
      },
      {
        accountId: "acc-4",
        debit: new Prisma.Decimal(50),
        credit: new Prisma.Decimal(0),
        account: { code: "5000", name: "Rent", type: "expense" }
      }
    ]);

    const result = await service.exportPdf("company-1", {
      report: "profit-loss",
      format: "csv"
    }, "user-1");

    expect(result.format).toBe("csv");
    expect(result.contentType).toBe("text/csv");

    const decoded = Buffer.from(result.contentBase64, "base64").toString("utf8");
    expect(decoded).toContain("section,group,label,amount");
    expect(decoded).toContain("income,,4001 Services,200.00");
    expect(decoded).toContain("expense,,5000 Rent,50.00");
  });

  it("treats contra-income as a deduction and contra-expense as a deduction in profit and loss", async () => {
    prisma.voucherLine.findMany.mockResolvedValue([
      {
        accountId: "acc-income",
        voucher: sale,
        debit: new Prisma.Decimal(0),
        credit: new Prisma.Decimal(1000),
        account: { code: "4001", name: "Sales", type: "income", isContra: false }
      },
      {
        accountId: "acc-sales-return",
        debit: new Prisma.Decimal(75),
        credit: new Prisma.Decimal(0),
        account: { code: "4002", name: "Sales Return", type: "income", isContra: true }
      },
      {
        accountId: "acc-expense",
        debit: new Prisma.Decimal(300),
        credit: new Prisma.Decimal(0),
        account: { code: "5001", name: "Rent", type: "expense", isContra: false }
      },
      {
        accountId: "acc-expense-rebate",
        debit: new Prisma.Decimal(0),
        credit: new Prisma.Decimal(40),
        account: { code: "5002", name: "Expense Rebate", type: "expense", isContra: true }
      }
    ]);

    const result = await service.profitAndLoss("company-1", {});

    expect(result.totalIncome.toString()).toBe("925");
    expect(result.totalExpense.toString()).toBe("260");
    expect(result.netProfit.toString()).toBe("665");

    expect(result.income.some((row) => row.label.includes("Sales Return") && row.amount.toString() === "-75")).toBe(true);
    expect(result.expense.some((row) => row.label.includes("Expense Rebate") && row.amount.toString() === "-40")).toBe(true);

    const csv = await service.exportPdf("company-1", { report: "profit-loss", format: "csv" }, "user-1");
    const decoded = Buffer.from(csv.contentBase64, "base64").toString("utf8");
    expect(decoded).toContain("Less: 4002 Sales Return");
    expect(decoded).toContain("Less: 5002 Expense Rebate");
  });

  it("returns posted profit and loss accounts classified by their COA group", async () => {
    prisma.voucherLine.findMany.mockResolvedValue([
      {
        accountId: "sales",
        voucher: sale,
        debit: new Prisma.Decimal(0),
        credit: new Prisma.Decimal(1000),
        account: { code: "4110", name: "Sales", type: "income", parentId: "revenue" }
      },
      {
        accountId: "cogs",
        debit: new Prisma.Decimal(300),
        credit: new Prisma.Decimal(0),
        account: { code: "5110", name: "Cost of Goods Sold", type: "expense", parentId: "cost-of-sales" }
      },
      {
        accountId: "rent",
        debit: new Prisma.Decimal(100),
        credit: new Prisma.Decimal(0),
        account: { code: "5211", name: "Rent", type: "expense", parentId: "operating-expenses" }
      },
      {
        accountId: "interest",
        voucher: { voucherType: "journal" },
        debit: new Prisma.Decimal(0),
        credit: new Prisma.Decimal(50),
        account: { code: "4210", name: "Interest Income", type: "income", parentId: "other-income" }
      },
      {
        accountId: "loan-interest",
        debit: new Prisma.Decimal(20),
        credit: new Prisma.Decimal(0),
        account: { code: "5301", name: "Loan Interest", type: "expense", parentId: "finance-costs" }
      },
      {
        accountId: "tax",
        debit: new Prisma.Decimal(70),
        credit: new Prisma.Decimal(0),
        account: { code: "5401", name: "Income Tax Expense", type: "expense", parentId: "tax-expenses" }
      }
    ]);
    prisma.chartOfAccount.findMany.mockResolvedValue([
      { id: "income-root", parentId: null, name: "Income", code: "4000", level: 0, type: "income", isGroup: true, reportSection: null },
      { id: "revenue", parentId: "income-root", name: "Revenue from Operations", code: "4100", level: 1, type: "income", isGroup: true, reportSection: "operating_income" },
      { id: "other-income", parentId: "income-root", name: "Other Income", code: "4200", level: 1, type: "income", isGroup: true, reportSection: "other_income" },
      { id: "expense-root", parentId: null, name: "Expenses", code: "5000", level: 0, type: "expense", isGroup: true, reportSection: null },
      { id: "cost-of-sales", parentId: "expense-root", name: "Cost of Sales", code: "5100", level: 1, type: "expense", isGroup: true, reportSection: "cost_of_sales" },
      { id: "operating-expenses", parentId: "expense-root", name: "Operating Expenses", code: "5200", level: 1, type: "expense", isGroup: true, reportSection: "operating_expenses" },
      { id: "finance-costs", parentId: "expense-root", name: "Finance Costs", code: "5300", level: 1, type: "expense", isGroup: true, reportSection: "finance_costs" },
      { id: "tax-expenses", parentId: "expense-root", name: "Tax Expenses", code: "5400", level: 1, type: "expense", isGroup: true, reportSection: "income_tax" }
    ]);

    const result = await service.profitAndLoss("company-1", {
      from: new Date("2026-01-01T00:00:00.000Z"),
      to: new Date("2026-12-31T23:59:59.999Z")
    });

    expect(result.rows).toEqual(expect.arrayContaining([
      expect.objectContaining({ accountId: "sales", section: "income", groupName: "Revenue from Operations", amount: new Prisma.Decimal(1000) }),
      expect.objectContaining({ accountId: "interest", section: "other-income", groupName: "Other Income", amount: new Prisma.Decimal(50) }),
      expect.objectContaining({ accountId: "cogs", section: "cogs", groupName: "Cost of Sales", amount: new Prisma.Decimal(300) }),
      expect.objectContaining({ accountId: "rent", section: "expense", groupName: "Operating Expenses", amount: new Prisma.Decimal(100) }),
      expect.objectContaining({ accountId: "loan-interest", section: "finance-costs", amount: new Prisma.Decimal(20) }),
      expect.objectContaining({ accountId: "tax", section: "tax", amount: new Prisma.Decimal(70) })
    ]));
    expect(result.totalIncome.toString()).toBe("1050");
    expect(result.totalExpense.toString()).toBe("490");
    expect(result.grossProfit.toString()).toBe("700");
    expect(result.operatingProfit.toString()).toBe("600");
    expect(result.profitBeforeTax.toString()).toBe("630");
    expect(result.netProfit.toString()).toBe("560");
    expect(prisma.voucherLine.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        voucher: expect.objectContaining({
          voucherDate: expect.objectContaining({ lte: new Date("2026-12-31T23:59:59.999Z") }),
          OR: [
            { status: "posted" },
            {
              status: "void",
              reversals: { some: { companyId: "company-1", status: "posted" } }
            }
          ]
        })
      })
    }));

    const workbookResult = await service.exportPdf("company-1", {
      report: "profit-loss",
      format: "xlsx",
      from: new Date("2026-01-01T00:00:00.000Z"),
      to: new Date("2026-12-31T23:59:59.999Z")
    }, "user-1");
    const workbook = XLSX.read(Buffer.from(workbookResult.contentBase64, "base64"), { type: "buffer" });
    const exportedRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets.Report);
    expect(exportedRows).toContainEqual(expect.objectContaining({
      Section: "finance-costs",
      Account: "5301 Loan Interest",
      Amount: 20
    }));
    expect(exportedRows).toContainEqual(expect.objectContaining({
      Section: "Summary",
      Account: "Net Profit",
      Amount: 560
    }));
  });

  it("uses inherited type and report section for stale ledgers and contra-sales groups", async () => {
    prisma.voucherLine.findMany.mockResolvedValue([
      { accountId: "sales", voucher: sale, debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(100), account: { code: "4111", name: "Sales ledger", type: "expense", parentId: "custom-sales" } },
      { accountId: "returns", voucher: sale, debit: new Prisma.Decimal(10), credit: new Prisma.Decimal(0), account: { code: "4121", name: "Return ledger", type: "expense", parentId: "returns-group" } },
      { accountId: "cogs", voucher: sale, debit: new Prisma.Decimal(30), credit: new Prisma.Decimal(0), account: { code: "5111", name: "COGS ledger", type: "income", parentId: "costs" } }
    ]);
    prisma.chartOfAccount.findMany.mockResolvedValue([
      { id: "income", parentId: null, name: "Income", code: "4000", type: "income", isGroup: true, reportSection: null },
      { id: "revenue", parentId: "income", name: "Revenue from Operations", code: "4100", type: "income", isGroup: true, reportSection: "operating_income" },
      { id: "custom-sales", parentId: "revenue", name: "Custom Sales", code: "4101", type: "expense", isGroup: true, reportSection: null },
      { id: "returns-group", parentId: "revenue", name: "Sales Returns", code: "4120", type: "income", isGroup: true, reportSection: "sales_returns" },
      { id: "expenses", parentId: null, name: "Expenses", code: "5000", type: "expense", isGroup: true, reportSection: null },
      { id: "costs", parentId: "expenses", name: "Cost of Sales", code: "5100", type: "expense", isGroup: true, reportSection: "cost_of_sales" }
    ]);

    const result = await service.profitAndLoss("company-1", {});
    expect(result.rows).toEqual(expect.arrayContaining([
      expect.objectContaining({ accountId: "sales", type: "income", section: "income", amount: new Prisma.Decimal(100) }),
      expect.objectContaining({ accountId: "returns", type: "income", isContra: true, kind: "sales-return", amount: new Prisma.Decimal(-10) }),
      expect.objectContaining({ accountId: "cogs", type: "expense", section: "cogs", amount: new Prisma.Decimal(30) })
    ]));
    expect(result.totalRevenue.toString()).toBe("90");
    expect(result.grossProfit.toString()).toBe("60");
  });

  it("shows sales returns separately from gross sales and deducts them once in CSV and Excel", async () => {
    const account = { code: "4110", name: "Sales", type: "income" };
    const salesReturn = { voucherType: "sales_return" };
    const reversal = { voucherType: "reversal", reversalOfVoucher: salesReturn };
    prisma.voucherLine.findMany.mockResolvedValue([
      { accountId: "sales", account, voucher: salesReturn, debit: new Prisma.Decimal(250), credit: new Prisma.Decimal(0) },
      { accountId: "sales", account, voucher: sale, debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(1000) },
      { accountId: "sales", account, voucher: reversal, debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(50) }
    ]);

    const result = await service.profitAndLoss("company-1", {});
    expect(result.rows).toMatchObject([
      { accountId: "sales", name: "Sales", amount: new Prisma.Decimal(1000) },
      { accountId: "sales", name: "Sales Returns (Sales)", kind: "sales-return", amount: new Prisma.Decimal(-200) }
    ]);
    expect(result.totalRevenue.toFixed(2)).toBe("800.00");
    expect(result.grossProfit.toFixed(2)).toBe("800.00");
    expect(result.netProfit.toFixed(2)).toBe("800.00");

    const csv = await service.exportPdf("company-1", { report: "profit-loss", format: "csv" }, "user-1");
    const csvText = Buffer.from(csv.contentBase64, "base64").toString("utf8");
    expect(csvText).toContain("income,,Less: 4110 Sales Returns (Sales),-200.00");
    expect(csvText).toContain("summary,,Net Revenue,800.00");

    const xlsx = await service.exportPdf("company-1", { report: "profit-loss", format: "xlsx" }, "user-1");
    const workbook = XLSX.read(Buffer.from(xlsx.contentBase64, "base64"), { type: "buffer" });
    expect(XLSX.utils.sheet_to_json(workbook.Sheets.Report)).toEqual(expect.arrayContaining([
      expect.objectContaining({ Account: "4110 Sales Returns (Sales)", Amount: -200 }),
      expect.objectContaining({ Account: "Net Revenue", Amount: 800 })
    ]));
  });

  it("uses the selected Nepali fiscal session, compares the previous session and exports a PDF", async () => {
    prisma.company.findUnique.mockResolvedValue({
      id: "company-1", name: "Reporting Test", baseCurrency: "NPR",
      timezone: "Asia/Kathmandu", activeFiscalSessionId: "current"
    });
    const current = { startDate: new Date("2026-07-17"), endDate: new Date("2027-07-16") };
    const previous = { startDate: new Date("2025-07-17"), endDate: new Date("2026-07-16") };
    prisma.fiscalSession.findFirst.mockImplementation(({ where }: any) =>
      where.id ? current : where.endDate?.lt ? previous : null);
    prisma.voucherLine.findMany.mockResolvedValue([]);

    const report = await service.profitAndLoss("company-1", {});
    expect(report.period).toEqual({ from: current.startDate, to: current.endDate });
    expect(report.comparisonPeriod).toEqual({ from: previous.startDate, to: previous.endDate });
    expect(prisma.voucherLine.findMany.mock.calls[0][0].where.voucher.voucherDate).toEqual({
      gte: new Date("2026-07-16T18:15:00.000Z"),
      lt: new Date("2027-07-16T18:15:00.000Z")
    });

    const workbookResult = await service.exportPdf("company-1", {
      report: "profit-loss", format: "xlsx", compare: true
    }, "user-1");
    const workbook = XLSX.read(Buffer.from(workbookResult.contentBase64, "base64"), { type: "buffer" });
    expect(workbook.SheetNames).toEqual(["Report", "Statement details", "Comparative period"]);
    const pdf = await service.exportPdf("company-1", { report: "profit-loss", format: "pdf", compare: true }, "user-1");
    expect(Buffer.from(pdf.contentBase64, "base64").subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.period).toEqual({
      from: current.startDate.toISOString(), to: current.endDate.toISOString()
    });
  });

  it("rejects a reversed reporting date range and keeps a date-only end inclusive", async () => {
    prisma.voucherLine.findMany.mockResolvedValue([]);
    await expect(service.profitAndLoss("company-1", {
      from: new Date("2026-12-02"), to: new Date("2026-12-01")
    })).rejects.toThrow("start date");
    await service.profitAndLoss("company-1", { from: new Date("2026-12-01"), to: new Date("2026-12-01") });
    expect(prisma.voucherLine.findMany.mock.calls[0][0].where.voucher.voucherDate).toEqual({
      gte: new Date("2026-11-30T18:15:00.000Z"),
      lt: new Date("2026-12-01T18:15:00.000Z")
    });
  });

  it("computes party aging buckets", async () => {
    const asOf = new Date("2026-01-31T00:00:00.000Z");
    const emptySide = () => ({
      documents: [],
      totals: { current: new Prisma.Decimal(0), "1_30": new Prisma.Decimal(0), "31_60": new Prisma.Decimal(0), "61_90": new Prisma.Decimal(0), over_90: new Prisma.Decimal(0), undated: new Prisma.Decimal(0) },
      unagedOpeningBalance: new Prisma.Decimal(0),
      controlBalance: new Prisma.Decimal(0),
      unappliedCredits: [] as Array<{ id: string; reference: string; outstanding: Prisma.Decimal }>,
      unappliedCreditTotal: new Prisma.Decimal(0)
    });
    prisma.party.findMany.mockResolvedValue([{ id: "party-1", name: "Alpha" }, { id: "party-2", name: "Beta" }]);
    partyAging.aging.mockImplementation(async (_user, id) => {
      const receivable = emptySide();
      const payable = emptySide();
      let customerAdvanceBalance = new Prisma.Decimal(0);
      let supplierAdvanceBalance = new Prisma.Decimal(0);
      if (id === "party-1") {
        receivable.totals["1_30"] = new Prisma.Decimal(100);
        payable.totals["31_60"] = new Prisma.Decimal(50);
        receivable.controlBalance = new Prisma.Decimal(100);
        payable.controlBalance = new Prisma.Decimal(50);
        customerAdvanceBalance = new Prisma.Decimal(25);
        supplierAdvanceBalance = new Prisma.Decimal(10);
        receivable.unappliedCredits = [{ id: "credit-1", reference: "SR-1", outstanding: new Prisma.Decimal(25) }];
        receivable.unappliedCreditTotal = new Prisma.Decimal(25);
      } else {
        receivable.totals.over_90 = new Prisma.Decimal(200);
        receivable.controlBalance = new Prisma.Decimal(200);
      }
      return { asOf, receivable, payable, customerAdvanceBalance, supplierAdvanceBalance };
    });

    const result = await service.partyAging("company-1", { asOf });

    expect(result.rows).toHaveLength(2);
    const alpha = result.rows.find((row) => row.partyId === "party-1");
    const beta = result.rows.find((row) => row.partyId === "party-2");
    expect(alpha?.buckets["0-30"].toString()).toBe("100");
    expect(alpha?.buckets["31-60"].toString()).toBe("-50");
    expect(alpha?.receivable.grossOutstanding.toString()).toBe("100");
    expect(alpha?.payable.grossOutstanding.toString()).toBe("50");
    expect(alpha?.customerAdvanceBalance.toString()).toBe("25");
    expect(alpha?.supplierAdvanceBalance.toString()).toBe("10");
    expect(beta?.buckets["91+"].toString()).toBe("200");
    expect(result.receivable.grossOutstanding.toString()).toBe("300");
    expect(result.payable.grossOutstanding.toString()).toBe("50");
    expect(result.advances.customer.toString()).toBe("25");
    expect(result.advances.supplier.toString()).toBe("10");
    expect(result.receivable.totals.over_90.toString()).toBe("200");
    expect(result.receivable.unappliedCreditTotal.toString()).toBe("25");
    expect(result.receivable.unappliedCredits).toEqual([
      { partyId: "party-1", partyName: "Alpha", id: "credit-1", reference: "SR-1", outstanding: new Prisma.Decimal(25) }
    ]);
    expect(result.payable.totals["31_60"].toString()).toBe("50");
    expect(partyAging.aging).toHaveBeenCalledTimes(2);
  });

  it("exports separate receivable and payable due-date aging columns while preserving legacy columns", async () => {
    const asOf = new Date("2025-04-14T00:00:00Z");
    const side = (controlBalance: number) => ({
      documents: [],
      totals: { current: new Prisma.Decimal(10), "1_30": new Prisma.Decimal(20), "31_60": new Prisma.Decimal(0), "61_90": new Prisma.Decimal(0), over_90: new Prisma.Decimal(0), undated: new Prisma.Decimal(0) },
      unagedOpeningBalance: new Prisma.Decimal(5),
      controlBalance: new Prisma.Decimal(controlBalance),
      unappliedCredits: [],
      unappliedCreditTotal: new Prisma.Decimal(0)
    });
    prisma.party.findMany.mockResolvedValue([{ id: "party-1", name: "Alpha" }, { id: "party-2", name: " =SUM(A1:A2)" }]);
    partyAging.aging.mockResolvedValue({ asOf, receivable: side(35), payable: side(0) });

    const result = await service.exportPdf("company-1", {
      report: "party-aging", format: "csv", asOfBs: "2082-01-01"
    }, "user-1");
    const csv = Buffer.from(result.contentBase64, "base64").toString("utf8");

    expect(csv).toContain("\"0-30\"");
    expect(csv).toContain("\"AR not due\"");
    expect(csv).toContain("\"AR control balance\"");
    expect(csv).toContain("\"AP unaged opening\"");
    expect(csv).toContain("\"Alpha\"");
    expect(csv).toContain("\"' =SUM(A1:A2)\"");
    expect(partyAging.aging).toHaveBeenCalledWith({ companyId: "company-1" }, "party-1", { asOf });
  });

  it("returns party ledger with running balance", async () => {
    prisma.voucherLine.findMany.mockResolvedValue([
      {
        partyId: "party-1",
        voucherId: "v-1",
        debit: new Prisma.Decimal(100),
        credit: new Prisma.Decimal(0),
        voucher: {
          voucherDate: new Date("2026-01-01"),
          voucherNumber: "JV-1",
          invoice: { invoiceNo: "SI-1" },
          vendorInvoiceNo: null
        },
        account: { code: "1000", name: "Cash" }
      },
      {
        partyId: "party-1",
        voucherId: "v-2",
        debit: new Prisma.Decimal(0),
        credit: new Prisma.Decimal(40),
        voucher: {
          voucherDate: new Date("2026-01-02"),
          voucherNumber: "PV-1",
          invoice: null,
          vendorInvoiceNo: "VEND-1"
        },
        account: { code: "2000", name: "AR" }
      }
    ]);

    const result = await service.partyLedger("company-1", { partyId: "party-1" });
    expect(result.rows).toHaveLength(2);
    expect(result.balance.toString()).toBe("60");
    expect(result.rows[0]).toMatchObject({ ref: "JV-1", invoiceNumber: "SI-1" });
    expect(result.rows[1]).toMatchObject({ ref: "PV-1", vendorInvoiceNo: "VEND-1" });
  });

  it("keeps AR and AP control-account rows tied to the party name and document numbers", async () => {
    prisma.voucherLine.findMany
      .mockResolvedValueOnce([
        {
          accountId: "acc-ar",
          partyId: "cust-1",
          voucherId: "v-ar",
          debit: new Prisma.Decimal(1500),
          credit: new Prisma.Decimal(0),
          party: { id: "cust-1", name: "Bhatta Traders" },
          voucher: {
            voucherDate: new Date("2026-02-01"),
            voucherNumber: "AR-102",
            memo: null,
            invoice: { id: "inv-1", invoiceNo: "INV-1001" },
            vendorInvoiceNo: null,
            party: { id: "cust-1", name: "Bhatta Traders" }
          },
          account: { code: "1121", name: "Accounts Receivable" }
        }
      ])
      .mockResolvedValueOnce([
        {
          accountId: "acc-ap",
          partyId: "vend-1",
          voucherId: "v-ap",
          debit: new Prisma.Decimal(0),
          credit: new Prisma.Decimal(2200),
          party: { id: "vend-1", name: "Nabil Suppliers" },
          voucher: {
            voucherDate: new Date("2026-02-02"),
            voucherNumber: "AP-204",
            memo: null,
            invoice: null,
            vendorInvoiceNo: "PO-991",
            party: { id: "vend-1", name: "Nabil Suppliers" }
          },
          account: { code: "3111", name: "Accounts Payable" }
        }
      ]);

    const ar = await service.partyLedger("company-1", { accountId: "acc-ar" });
    const ap = await service.partyLedger("company-1", { accountId: "acc-ap" });

    expect(ar.rows[0]).toMatchObject({
      partyName: "Bhatta Traders",
      invoiceNumber: "INV-1001",
      ref: "AR-102"
    });
    expect(ar.rows[0].memo).toContain("Bhatta Traders");

    expect(ap.rows[0]).toMatchObject({
      partyName: "Nabil Suppliers",
      vendorInvoiceNo: "PO-991",
      ref: "AP-204"
    });
    expect(ap.rows[0].memo).toContain("Nabil Suppliers");
  });

  it("calculates an as-of balance sheet from the selected fiscal session and reports unclassified maturity", async () => {
    prisma.company.findUnique.mockResolvedValue({
      id: "company-1",
      name: "Reporting Test",
      baseCurrency: "NPR",
      timezone: "UTC",
      activeFiscalSessionId: "current",
      fiscalYearStartMonth: 1
    });
    const currentSession = {
      id: "current",
      name: "FY 2026",
      startDate: new Date("2026-01-01T00:00:00.000Z"),
      endDate: new Date("2026-12-31T00:00:00.000Z")
    };
    const previousSession = {
      id: "previous",
      name: "FY 2025",
      startDate: new Date("2025-01-01T00:00:00.000Z"),
      endDate: new Date("2025-12-31T00:00:00.000Z")
    };
    prisma.fiscalSession.findFirst.mockImplementation(({ where }: any) => {
      if (where.startDate?.lt || where.startDate?.lte || where.startDate?.gte) return currentSession;
      if (where.endDate?.lt && !where.startDate) return previousSession;
      return null;
    });

    const accounts = [
      { id: "assets", code: "1000", name: "Assets", type: "asset", parentId: null, isGroup: true, isPostable: false, isActive: true, level: 0, isContra: false },
      { id: "cash", code: "1010", name: "Cash", type: "liability", parentId: "assets", isGroup: false, isPostable: true, isActive: true, level: 1, isContra: false, controlPurpose: "cash" },
      { id: "current-liabilities", code: "3100", name: "Current Liabilities", type: "liability", parentId: null, isGroup: true, isPostable: false, isActive: true, level: 0, isContra: false, balanceSheetClass: "current" },
      { id: "payable", code: "3111", name: "Payables", type: "liability", parentId: "current-liabilities", isGroup: false, isPostable: true, isActive: true, level: 1, isContra: false },
      { id: "capital", code: "3000", name: "Capital", type: "equity", parentId: null, isGroup: false, isPostable: true, isActive: true, level: 0, isContra: false },
      { id: "sales", type: "income" },
      { id: "rent", type: "expense" }
    ];
    prisma.chartOfAccount.findMany.mockResolvedValue(accounts);
    prisma.voucherLine.findMany.mockResolvedValue([
      {
        accountId: "cash",
        debit: new Prisma.Decimal(1000),
        credit: new Prisma.Decimal(0),
        account: { ...accounts[1] },
        voucher: { voucherType: "opening", reversalOfVoucher: null }
      },
      {
        accountId: "payable",
        debit: new Prisma.Decimal(0),
        credit: new Prisma.Decimal(200),
        account: { ...accounts[2] },
        voucher: { voucherType: "opening", reversalOfVoucher: null }
      },
      {
        accountId: "capital",
        debit: new Prisma.Decimal(0),
        credit: new Prisma.Decimal(720),
        account: { ...accounts[3] },
        voucher: { voucherType: "opening", reversalOfVoucher: null }
      },
      {
        accountId: "sales",
        debit: new Prisma.Decimal(0),
        credit: new Prisma.Decimal(100),
        account: { id: "sales", code: "4000", name: "Sales", type: "income", parentId: null, isContra: false },
        voucher: { voucherDate: new Date("2026-04-01T00:00:00Z") }
      },
      {
        accountId: "rent",
        debit: new Prisma.Decimal(20),
        credit: new Prisma.Decimal(0),
        account: { id: "rent", code: "5000", name: "Rent", type: "expense", parentId: null, isContra: false },
        voucher: { voucherDate: new Date("2025-12-15T00:00:00Z") }
      },
      {
        accountId: "cash",
        debit: new Prisma.Decimal(1000),
        credit: new Prisma.Decimal(0),
        voucher: {
          voucherType: "opening", voucherNumber: "OB-current", fiscalSessionId: "current",
          memo: "Opening balances carried forward from FY 2025"
        }
      }
    ]);

    const report = await service.balanceSheet("company-1", {
      asOf: new Date("2026-06-30T00:00:00.000Z")
    });

    expect(report.asOf).toEqual(new Date("2026-06-30T00:00:00.000Z"));
    expect(report.rows.find((row) => row.accountId === "assets")?.subtotal.toString()).toBe("1000");
    expect(report.rows.find((row) => row.accountId === "cash")?.type).toBe("asset");
    expect(report.totals.assets.toString()).toBe("1000");
    expect(report.totals.liabilities.toString()).toBe("200");
    expect(report.totals.equity.toString()).toBe("720");
    expect(report.totals.currentPeriodProfit.toString()).toBe("100");
    expect(report.totals.priorPeriodProfit.toString()).toBe("-20");
    expect(report.totals.balanceDifference.toString()).toBe("0");
    expect(report.totals.balanced).toBe(true);
    expect(report.classification.configured).toBe(false);
    expect(report.classification.unclassifiedAssetAccounts).toBe(1);

    const balanceSheetLines = prisma.voucherLine.findMany.mock.calls[0][0];
    expect(balanceSheetLines.where.voucher.fiscalSessionId).toBeUndefined();
    expect(balanceSheetLines.where.voucher.AND).toBeUndefined();
    expect(balanceSheetLines.where.voucher.voucherDate).toMatchObject({
      lt: new Date("2026-07-01T00:00:00.000Z")
    });
    expect(prisma.voucherLine.findMany).toHaveBeenCalledTimes(1);

    // A configured group takes precedence over the accounting purpose of a child ledger.
    Object.assign(accounts[0], { balanceSheetClass: "current_quick" });
    Object.assign(accounts[1], { controlPurpose: "fixed_asset" });
    Object.assign(accounts[2], { controlPurpose: "trade_payable" });
    const classified = await service.balanceSheet("company-1", { asOf: report.asOf });
    expect(classified.classification.configured).toBe(true);
    expect(classified.rows.find((row) => row.accountId === "cash")).toMatchObject({ classification: "current", quickAsset: true });
    expect(classified.ratios).toMatchObject({
      workingCapital: new Prisma.Decimal(800), currentRatio: new Prisma.Decimal(5), quickRatio: new Prisma.Decimal(5)
    });
    expect(classified.rows.find((row) => row.accountId === "payable")).toMatchObject({ classification: "current", quickAsset: false });

    Object.assign(accounts[1], { balanceSheetClass: "non_current" });
    const overridden = await service.balanceSheet("company-1", { asOf: report.asOf });
    expect(overridden.rows.find((row) => row.accountId === "cash")).toMatchObject({ classification: "non-current", quickAsset: false });
    expect(overridden.totals).toEqual(report.totals);
    Object.assign(accounts[1], { balanceSheetClass: null });

    const csvExport = await service.exportPdf("company-1", {
      report: "balance-sheet",
      format: "csv",
      asOf: new Date("2026-06-30T00:00:00.000Z"),
      search: "Cash",
      accountType: "asset"
    }, "user-1");
    const csv = Buffer.from(csvExport.contentBase64, "base64").toString("utf8");
    expect(csv).toContain("Cash");
    expect(csv).not.toContain("Payables");
    expect(csv).toContain("Total Liabilities");
    expect(csv).toContain("pendingVoucherCount");

    const workbookExport = await service.exportPdf("company-1", {
      report: "balance-sheet",
      format: "xlsx",
      asOf: new Date("2026-06-30T00:00:00.000Z")
    }, "user-1");
    const workbook = XLSX.read(Buffer.from(workbookExport.contentBase64, "base64"), { type: "buffer" });
    expect(workbook.SheetNames).toEqual(["Report", "Statement details"]);
    const exportedRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets.Report);
    expect(exportedRows).toContainEqual(expect.objectContaining({ Code: "1010", Account: "  Cash", Balance: 1000 }));
  });
});
