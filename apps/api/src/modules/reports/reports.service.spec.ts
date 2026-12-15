import { Prisma } from "@prisma/client";
import * as XLSX from "xlsx";
import { ReportsService } from "./reports.service";

describe("ReportsService export", () => {
  let service: ReportsService;
  let prisma: any;
  let partyAging: { aging: jest.Mock };

  beforeEach(() => {
    prisma = {
      voucherLine: {
        findMany: jest.fn(),
        aggregate: jest.fn()
      },
      company: {
        findUnique: jest.fn()
      },
      chartOfAccount: {
        findMany: jest.fn().mockResolvedValue([])
      },
      party: { findMany: jest.fn() }
    };
    prisma.company.findUnique.mockResolvedValue({ id: "company-1", fiscalYearStartMonth: 4 });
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
    expect(decoded).toContain("accountCode,accountName,debit,credit");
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
    expect(rows[0]).toEqual({ Code: "1000", Account: "Cash", Debit: 125, Credit: 0 });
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
      { id: "income-root", parentId: null, name: "Income", code: "4000", level: 0 },
      { id: "revenue", parentId: "income-root", name: "Revenue from Operations", code: "4100", level: 1 },
      { id: "other-income", parentId: "income-root", name: "Other Income", code: "4200", level: 1 },
      { id: "expense-root", parentId: null, name: "Expenses", code: "5000", level: 0 },
      { id: "cost-of-sales", parentId: "expense-root", name: "Cost of Sales", code: "5100", level: 1 },
      { id: "operating-expenses", parentId: "expense-root", name: "Operating Expenses", code: "5200", level: 1 },
      { id: "finance-costs", parentId: "expense-root", name: "Finance Costs", code: "5300", level: 1 },
      { id: "tax-expenses", parentId: "expense-root", name: "Tax Expenses", code: "5400", level: 1 }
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
      where: expect.objectContaining({ voucher: expect.objectContaining({ status: "posted" }) })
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

  it("computes party aging buckets", async () => {
    const asOf = new Date("2026-01-31T00:00:00.000Z");
    const emptySide = () => ({
      documents: [],
      totals: { current: new Prisma.Decimal(0), "1_30": new Prisma.Decimal(0), "31_60": new Prisma.Decimal(0), "61_90": new Prisma.Decimal(0), over_90: new Prisma.Decimal(0), undated: new Prisma.Decimal(0) },
      unagedOpeningBalance: new Prisma.Decimal(0),
      controlBalance: new Prisma.Decimal(0)
    });
    prisma.party.findMany.mockResolvedValue([{ id: "party-1", name: "Alpha" }, { id: "party-2", name: "Beta" }]);
    partyAging.aging.mockImplementation(async (_user, id) => {
      const receivable = emptySide();
      const payable = emptySide();
      if (id === "party-1") {
        receivable.totals["1_30"] = new Prisma.Decimal(100);
        payable.totals["31_60"] = new Prisma.Decimal(50);
        receivable.controlBalance = new Prisma.Decimal(100);
        payable.controlBalance = new Prisma.Decimal(50);
      } else {
        receivable.totals.over_90 = new Prisma.Decimal(200);
        receivable.controlBalance = new Prisma.Decimal(200);
      }
      return { asOf, receivable, payable };
    });

    const result = await service.partyAging("company-1", { asOf });

    expect(result.rows).toHaveLength(2);
    const alpha = result.rows.find((row) => row.partyId === "party-1");
    const beta = result.rows.find((row) => row.partyId === "party-2");
    expect(alpha?.buckets["0-30"].toString()).toBe("100");
    expect(alpha?.buckets["31-60"].toString()).toBe("-50");
    expect(beta?.buckets["91+"].toString()).toBe("200");
    expect(result.receivable.totals.over_90.toString()).toBe("200");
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
});
