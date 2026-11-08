import { parseDelimited, parseSpreadsheet, parseTextForStatement } from "./statement-parser";
import * as XLSX from "xlsx";

describe("bank statement parsing", () => {
  it("parses normalized CSV-style text", () => {
    const parsed = parseDelimited("Date,Description,Amount,Debit,Credit,Reference\n2026-11-03,Customer receipt,12500,,12500,JV-001");
    expect(parsed.errors).toEqual([]);
    expect(parsed.lines).toHaveLength(1);
    expect(parsed.lines[0]).toMatchObject({ date:"2026-11-03", amount:12500, debitCredit:"credit", reference:"JV-001" });
  });

  it("parses XLSX buffers", () => {
    const workbook = XLSX.utils.book_new();
    const sheet = XLSX.utils.json_to_sheet([{ Date:"2026-11-10", Description:"Vendor payment", Debit:4200, Credit:"", Reference:"PAY-010" }]);
    XLSX.utils.book_append_sheet(workbook,sheet,"Statement");
    const buffer = XLSX.write(workbook,{type:"buffer",bookType:"xlsx"}) as Buffer;
    const parsed = parseSpreadsheet(buffer);
    expect(parsed.errors).toEqual([]);
    expect(parsed.lines[0]).toMatchObject({ date:"2026-11-10", amount:4200, debitCredit:"debit", reference:"PAY-010" });
  });

  it("extracts text-based PDF-style rows and reports malformed rows", () => {
    const parsed = parseTextForStatement("2026-11-18 Bank transfer 8300\ninvalid row");
    expect(parsed.lines).toHaveLength(1);
    expect(parsed.errors).toHaveLength(1);
  });
});
