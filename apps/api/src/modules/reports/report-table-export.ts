import { UnprocessableEntityException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import * as XLSX from "xlsx";
import { protectSpreadsheetText } from "../../common/exports/spreadsheet-csv";
import { encodeReportPdf } from "./report-pdf-export";

type Cell = string | number | Prisma.Decimal | null;
export type ReportExportFormat = "csv" | "xlsx" | "pdf";
export const reportExportRowLimit = 20_000;

export function assertReportExportRowLimit(count: number) {
  if (count > reportExportRowLimit) {
    throw new UnprocessableEntityException("Report export exceeds 20,000 rows. Select a narrower range.");
  }
}

function csvCell(value: Cell) {
  if (value instanceof Prisma.Decimal) return value.toFixed(2);
  if (typeof value === "number") return String(value);
  const text = protectSpreadsheetText(String(value ?? ""));
  return `"${text.replace(/"/g, '""')}"`;
}

export function encodeReportTable(format: "csv" | "xlsx", rows: Cell[][], sheetName = "Report") {
  if (format === "csv") return {
    contentType: "text/csv; charset=utf-8",
    contentBase64: Buffer.from(rows.map((row) => row.map(csvCell).join(",")).join("\r\n"), "utf8").toString("base64")
  };

  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet(rows.map((row) =>
    row.map((value) => value instanceof Prisma.Decimal ? value.toFixed(2) : value)));
  XLSX.utils.book_append_sheet(workbook, sheet, sheetName);
  return {
    contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    contentBase64: XLSX.write(workbook, { type: "base64", bookType: "xlsx" }) as string
  };
}

export function encodeLargeReport(format: ReportExportFormat, title: string, table: Cell[][], sheetName = title) {
  if (format !== "pdf") return encodeReportTable(format, table, sheetName);
  const lines = table.map((row) => row.map((cell) =>
    cell instanceof Prisma.Decimal ? cell.toFixed(2) : String(cell ?? "")
  ).join(" | "));
  return encodeReportPdf(title, lines, "landscape", reportExportRowLimit + 32);
}
