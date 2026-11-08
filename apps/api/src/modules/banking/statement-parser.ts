import * as XLSX from "xlsx";
import { createWorker } from "tesseract.js";

export type ParsedStatementLine = {
  date?: string;
  description?: string;
  amount: number;
  debitCredit: "debit" | "credit";
  reference?: string;
  currency?: string;
};

function parseDate(value: unknown): string | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  const raw = String(value).trim();
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(raw);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  const dmy = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(raw);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString().slice(0, 10);
}

function parseAmount(value: unknown): number | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  const cleaned = String(value).replace(/[^0-9.-]/g, "");
  const amount = Number(cleaned);
  return Number.isFinite(amount) ? Math.abs(amount) : undefined;
}

function normalizeLine(row: unknown, index: number): { line?: ParsedStatementLine; error?: string } {
  const record = (row && typeof row === "object" ? row : {}) as Record<string, unknown>;
  const entries = Object.entries(record);
  const find = (names: string[]) => {
    for (const name of names) {
      const exact = record[name];
      if (exact !== undefined && exact !== "") return exact;
      const key = entries.find(([key]) => key.toLowerCase().replace(/[^a-z]/g, "").includes(name.toLowerCase().replace(/[^a-z]/g, "")));
      if (key) return key[1];
    }
    return undefined;
  };
  const dateValue = find(["date", "transaction date", "value date"]);
  const amountValue = find(["amount", "transaction amount", "debit", "credit"]);
  const debitValue = find(["debit", "withdrawal", "paid"]);
  const creditValue = find(["credit", "deposit", "received"]);
  const description = String(find(["description", "details", "narration", "particular"]) ?? "").trim() || undefined;
  const reference = String(find(["reference", "ref", "cheque", "transaction id"]) ?? "").trim() || undefined;
  const date = parseDate(dateValue);
  const debit = parseAmount(debitValue);
  const credit = parseAmount(creditValue);
  const amount = credit ?? debit ?? parseAmount(amountValue);
  if (!date) return { error: `Row ${index + 1}: invalid or missing date` };
  if (amount === undefined || amount <= 0) return { error: `Row ${index + 1}: invalid or missing amount` };
  return {
    line: {
      date,
      description,
      amount,
      debitCredit: debit !== undefined && credit === undefined ? "debit" : "credit",
      reference,
      currency: String(find(["currency", "ccy"]) ?? "NPR").trim().toUpperCase()
    }
  };
}

export function parseDelimited(text: string): { lines: ParsedStatementLine[]; errors: string[] } {
  const splitCsvRow = (row: string): string[] => {
    const values: string[] = [];
    let current = "";
    let quoted = false;
    for (let i = 0; i < row.length; i++) {
      const char = row[i];
      if (char === '"') quoted = !quoted;
      else if (char === "," && !quoted) { values.push(current.trim()); current = ""; }
      else current += char;
    }
    values.push(current.trim());
    return values;
  };
  const rawRows = text.split(/\r?\n/).filter(row => row.trim());
  const headers = rawRows.length ? splitCsvRow(rawRows[0]).map(header => header.trim()) : [];
  const rows = rawRows.slice(1).map(row => {
    const values = splitCsvRow(row);
    return headers.reduce<Record<string, unknown>>((record, header, index) => {
      record[header] = values[index] ?? "";
      return record;
    }, {});
  });
  const lines: ParsedStatementLine[] = [];
  const errors: string[] = [];
  rows.forEach((row, index) => {
    const parsed = normalizeLine(row, index);
    if (parsed.line) lines.push(parsed.line);
    if (parsed.error) errors.push(parsed.error);
  });
  return { lines, errors };
}

export function parseSpreadsheet(buffer: Buffer): { lines: ParsedStatementLine[]; errors: string[] } {
  const workbook = XLSX.read(buffer, { type: "buffer", cellDates: true });
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[workbook.SheetNames[0]]);
  const lines: ParsedStatementLine[] = [];
  const errors: string[] = [];
  rows.forEach((row, index) => {
    const parsed = normalizeLine(row, index);
    if (parsed.line) lines.push(parsed.line);
    if (parsed.error) errors.push(parsed.error);
  });
  return { lines, errors };
}

export function parseTextForStatement(text: string): { lines: ParsedStatementLine[]; errors: string[] } {
  const lines: ParsedStatementLine[] = [];
  const errors: string[] = [];
  for (const [index, raw] of text.split(/\r?\n/).entries()) {
    const match = raw.match(/((?:\d{4}[-/.]\d{1,2}[-/.]\d{1,2})|(?:\d{1,2}[-/.]\d{1,2}[-/.]\d{4}))\s+(.+?)\s+([+-]?\s*(?:\d{1,3}(?:,\d{3})*|\d+)(?:\.\d{1,2})?)/);
    if (!match) {
      if (raw.trim()) errors.push(`Row ${index + 1}: could not identify date, description, and amount`);
      continue;
    }
    const date = parseDate(match[1]);
    const amount = parseAmount(match[3]);
    if (!date || amount === undefined) {
      errors.push(`Row ${index + 1}: invalid date or amount`);
      continue;
    }
    lines.push({
      date,
      description: match[2].trim(),
      amount,
      debitCredit: match[3].trim().startsWith("-") ? "debit" : "credit"
    });
  }
  return { lines, errors };
}

export async function ocrImage(buffer: Buffer): Promise<string> {
  const worker = await createWorker("eng");
  try {
    const result = await worker.recognize(buffer);
    return result.data.text;
  } finally {
    await worker.terminate();
  }
}
