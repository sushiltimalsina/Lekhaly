import { execFileSync } from "node:child_process";
import { Prisma } from "@prisma/client";
import * as XLSX from "xlsx";
import { OperationsReportsController } from "./operations-reports.controller";
import { OperationsReportsService } from "./operations-reports.service";
import { SalesReportsService } from "./sales-reports.service";

function exportedSheetValues(file: { contentBase64: string }) {
  const workbook = XLSX.read(Buffer.from(file.contentBase64, "base64"), { type: "buffer" });
  return Object.values(workbook.Sheets[workbook.SheetNames[0]]).map((cell) => cell?.v);
}

function exportedPdfText(file: { contentBase64: string }) {
  const script = [
    "const { PDFParse } = require(process.argv[1]);",
    "const parser = new PDFParse({ data: require('node:fs').readFileSync(0) });",
    "parser.getText().then(result => process.stdout.write(result.text)).finally(() => parser.destroy());"
  ].join("\n");
  return execFileSync(process.execPath, ["-e", script, require.resolve("pdf-parse")], {
    input: Buffer.from(file.contentBase64, "base64"), encoding: "utf8", timeout: 40_000
  });
}

describe("analysis report export columns", () => {
  it("exports all filtered sales profitability rows with the preview columns", async () => {
    const postedRevenue = new Prisma.Decimal("125");
    const postedCostOfSales = new Prisma.Decimal("75");
    const grossProfit = new Prisma.Decimal("50");
    const sales = { run: jest.fn().mockResolvedValue({
      rows: [{ accountingDate: "2026-07-01", voucherNumber: "SI-1", party: { name: "A Customer" }, currency: "NPR", postedRevenue, postedCostOfSales, grossProfit }],
      pagination: { page: 1, pageSize: 200, total: 1 }
    }) };
    const controller = new OperationsReportsController({} as never, {} as never, sales as unknown as SalesReportsService,
      {} as never, {} as never, {} as never, {} as never, {} as never, {} as never);

    const file = await controller.exportSalesReport({ companyId: "company-1" } as never, "profitability" as never,
      { from: "2026-07-01", to: "2026-07-31", q: "customer", format: "csv" } as never);
    const csv = Buffer.from(file.contentBase64, "base64").toString("utf8");

    expect(sales.run).toHaveBeenCalledWith("company-1", "profitability", { from: "2026-07-01", to: "2026-07-31", q: "customer", page: 1, pageSize: 200 });
    expect(csv).toContain('"Date","Voucher","Party","Currency","Posted revenue","Cost of sales","Gross profit"');
    expect(csv).toContain('"2026-07-01","SI-1","A Customer","NPR",125.00,75.00,50.00');

    const xlsx = await controller.exportSalesReport({ companyId: "company-1" } as never, "profitability" as never,
      { from: "2026-07-01", to: "2026-07-31", q: "customer", format: "xlsx" } as never);
    expect(exportedSheetValues(xlsx)).toEqual(expect.arrayContaining(["Date", "Voucher", "Gross profit", "2026-07-01", "SI-1", "A Customer", "125.00", "75.00", "50.00"]));
    const pdf = await controller.exportSalesReport({ companyId: "company-1" } as never, "profitability" as never,
      { from: "2026-07-01", to: "2026-07-31", q: "customer", format: "pdf" } as never);
    expect(exportedPdfText(pdf)).toContain("2026-07-01 | SI-1 | A Customer | NPR | 125.00 | 75.00 | 50.00");
  });

  it("exports foreign-currency vouchers using the displayed table columns and filters", async () => {
    const operations = new OperationsReportsService({} as never);
    const voucherRegister = jest.spyOn(operations, "voucherRegister").mockResolvedValue({
      metadata: { companyName: "Lekhaly", currency: "NPR", from: "2026-07-01", to: "2026-07-31" },
      rows: [{ accountingDate: "2026-07-02", voucherNumber: "RV-1", partyName: "A Customer", documentCurrency: "USD", documentExchangeRate: "133.25", debit: "100", credit: "0", memo: "Receipt" }]
    } as never);

    const file = await operations.exportVoucherRegister("company-1", "foreign-currency", { q: "customer" } as never, "csv");
    const csv = Buffer.from(file.contentBase64, "base64").toString("utf8");

    expect(voucherRegister).toHaveBeenCalledWith("company-1", "foreign-currency", { q: "customer", page: 1, pageSize: 50 }, true);
    expect(csv).toContain('"Accounting date","Voucher","Party","Document currency","Recorded rate","Base debit (NPR)","Base credit (NPR)","Memo"');
    expect(csv).toContain('"2026-07-02","RV-1","A Customer","USD","133.25","100","0","Receipt"');

    const xlsx = await operations.exportVoucherRegister("company-1", "foreign-currency", { q: "customer" } as never, "xlsx");
    expect(exportedSheetValues(xlsx)).toEqual(expect.arrayContaining(["Accounting date", "Voucher", "Document currency", "Base debit (NPR)", "2026-07-02", "RV-1", "USD", "133.25", "100", "Receipt"]));
    const pdf = await operations.exportVoucherRegister("company-1", "foreign-currency", { q: "customer" } as never, "pdf");
    expect(exportedPdfText(pdf)).toContain("2026-07-02 | RV-1 | A Customer | USD | 133.25 | 100 | 0 | Receipt");
  });
});
