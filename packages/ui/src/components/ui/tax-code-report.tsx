import * as React from "react";
import { ChevronDown, Download, FileDigit, FileDown, FileSpreadsheet, Printer } from "lucide-react";
import { Button } from "./button";
import { Card, CardContent } from "./card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./dropdown-menu";
import { ReportsBackButton } from "../reports-back-button";
import { ReportPageIcon } from "../report-page-icon";
import { ReportLoadingSkeleton } from "./report-loading-skeleton";
import type { VatRegisterRow } from "./vat-register-report";

export type TaxCodeReportCode = {
  id: string;
  name: string;
  rate: string | number;
  treatment: string;
  inputTaxAccountId: string | null;
  outputTaxAccountId: string | null;
  inputTaxAccount: { id: string; code: string; name: string } | null;
  outputTaxAccount: { id: string; code: string; name: string } | null;
};
export type TaxCodeReportListItem = { id: string; name: string; rate: string | number };
export type TaxCodeReportData = { taxCodes: TaxCodeReportCode[]; rows: VatRegisterRow[] };
type Props = {
  data: TaxCodeReportData | null;
  filterBar: React.ReactNode;
  searchQuery: string;
  selectedTaxCodeId: string;
  currencySymbol: string;
  numberFormat: "en-IN" | "en-US";
  showCurrencySymbol: boolean;
  formatDate: (date: string) => string;
  loading: boolean;
  error: string | null;
  exportBusy?: boolean;
  onExport: (format: "csv" | "xlsx" | "pdf", rows: string[][]) => void | Promise<void>;
  onVoucherClick: (id: string) => void;
  onLedgerClick: (id: string) => void;
  onRetry: () => void;
  onBack: () => void;
  onDashboard: () => void;
};
const amount = (value: string | number | null | undefined) => Number(value ?? 0);
const cents = (value: string | number | null | undefined) => Math.round(amount(value) * 100);
const sourceName = (source: string) => source.replace(/_/g, " ").replace(/\b\w/g, (character: string) => character.toUpperCase());

export function TaxCodeReport({ data, filterBar, searchQuery, selectedTaxCodeId, currencySymbol, numberFormat, showCurrencySymbol, formatDate, loading, error, exportBusy = false, onExport, onVoucherClick, onLedgerClick, onRetry, onBack, onDashboard }: Props) {
  const taxCodes = data?.taxCodes ?? [];
  const rows = data?.rows ?? [];
  const query = searchQuery.trim().toLocaleLowerCase();
  const selectedCode = taxCodes.find((code) => code.id === selectedTaxCodeId) ?? null;
  const shownCodes = selectedCode ? [selectedCode] : [];
  const codeRows = rows.filter((row) => row.taxCodeId === selectedTaxCodeId && (!query || [row.documentNumber ?? "", row.voucherId, row.partyName ?? "", row.taxCodeName ?? "", row.mappedVatAccount?.name ?? "", row.mappedVatAccount?.code ?? "", sourceName(row.source)].some((item) => item.toLocaleLowerCase().includes(query))));
  const byCode = (code: TaxCodeReportCode) => codeRows.filter((row) => row.taxCodeId === code.id);
  const fmt = (value: number) => {
    const formatted = new Intl.NumberFormat(numberFormat, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
    return showCurrencySymbol && currencySymbol ? `${currencySymbol} ${formatted}` : formatted;
  };
  const reportTitle = `${selectedCode?.name ?? "Tax Code"} Report`;
  const exportData = [["Tax Code", "Date", "Voucher", "Party", "Source", "Treatment", "Taxable Amount", "Rate", "Tax Amount", "Mapped Tax Account"], ...codeRows.map((row) => [row.taxCodeName ?? "—", formatDate(row.date), row.documentNumber ?? row.voucherId, row.partyName ?? "—", sourceName(row.source), row.treatment ?? "—", fmt(amount(row.taxableAmount)), row.rate ? `${row.rate}%` : "—", fmt(amount(row.vatAmount)), row.mappedVatAccount ? `${row.mappedVatAccount.code} · ${row.mappedVatAccount.name}` : "Unmapped"] )];

  return <main className="space-y-5">
    <div className="space-y-4"><div className="print:hidden"><ReportsBackButton onBack={onBack} onDestination={onDashboard} reportCategory="Taxation and Compliance" /></div><header className="flex flex-wrap items-center justify-between gap-4 print:hidden"><div className="flex min-w-0 items-center gap-3"><ReportPageIcon icon={FileDigit} category="Taxation and Compliance" /><div><h1 className="text-2xl font-bold tracking-tight">{reportTitle}</h1><p className="mt-1 text-sm text-muted-foreground">Review vouchers using this tax code, its tax total, and the mapped tax ledgers.</p></div></div><div className="flex items-center gap-2"><Button type="button" variant="outline" disabled={loading} onClick={() => window.print()}><Printer className="mr-2 h-4 w-4" />Print</Button><DropdownMenu><DropdownMenuTrigger asChild><Button type="button" disabled={loading || exportBusy}>{exportBusy ? "Exporting..." : "Export"}<Download className="ml-2 h-4 w-4" /><ChevronDown className="ml-1 h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end" width={180}><DropdownMenuItem onClick={() => void onExport("pdf", exportData)}><FileDown className="mr-2 h-4 w-4" />PDF</DropdownMenuItem><DropdownMenuItem onClick={() => void onExport("xlsx", exportData)}><FileSpreadsheet className="mr-2 h-4 w-4" />Excel</DropdownMenuItem><DropdownMenuItem onClick={() => void onExport("csv", exportData)}><FileDown className="mr-2 h-4 w-4" />CSV</DropdownMenuItem></DropdownMenuContent></DropdownMenu></div></header></div>
    <div className="sticky top-16 z-40 print:hidden">{filterBar}</div>
    {error && <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"><span>{error}</span><Button type="button" variant="outline" onClick={onRetry}>Retry</Button></div>}
    {loading && !data ? <ReportLoadingSkeleton label="tax code report" columns={10} summaryCards={3} /> : <>
      {shownCodes.length === 0 ? <Card><CardContent className="p-8 text-center text-sm text-muted-foreground">This tax code is no longer active or is not available.</CardContent></Card> : <section aria-label={`${selectedCode!.name} totals`} className="grid gap-4">{shownCodes.map((code) => {
        const entries = byCode(code);
        const output = entries.filter((row) => row.type === "sales").reduce((sum, row) => sum + cents(row.vatAmount), 0);
        const input = entries.filter((row) => row.type === "purchase").reduce((sum, row) => sum + cents(row.vatAmount), 0);
        const net = output - input;
        const hasOutputMapping = Boolean(code.outputTaxAccountId || code.outputTaxAccount);
        const hasInputMapping = Boolean(code.inputTaxAccountId || code.inputTaxAccount);
        const mappedCount = Number(hasOutputMapping) + Number(hasInputMapping);
        return <Card key={code.id} className="border-orange-500/20 bg-orange-500/[0.025]"><CardContent className="space-y-4 p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-bold">{code.name}</h2><p className="mt-1 text-sm text-muted-foreground">{code.rate}% · {code.treatment} · {entries.length} voucher lines</p></div><span className="rounded-full border border-orange-500/20 bg-orange-500/5 px-3 py-1 text-sm font-semibold">{mappedCount ? `Net ${net >= 0 ? "Payable" : "Receivable"}: ${fmt(Math.abs(net / 100))}` : "No tax ledger mapping"}</span></div>{mappedCount > 0 ? <div className={`grid gap-3 ${mappedCount === 1 ? "grid-cols-1" : "sm:grid-cols-2"}`}>
          {hasOutputMapping && <div className="rounded-xl border bg-background/60 p-3"><div className="text-xs font-semibold uppercase text-muted-foreground">Output tax · sales</div><div className="mt-2 font-bold tabular-nums">{fmt(output / 100)}</div><div className="mt-2 text-xs text-muted-foreground">{code.outputTaxAccount ? <button type="button" onClick={() => onLedgerClick(code.outputTaxAccount!.id)} className="text-primary hover:underline">Mapped to {code.outputTaxAccount.code} · {code.outputTaxAccount.name}</button> : "Output tax ledger details unavailable"}</div></div>}
          {hasInputMapping && <div className="rounded-xl border bg-background/60 p-3"><div className="text-xs font-semibold uppercase text-muted-foreground">Input tax · purchases</div><div className="mt-2 font-bold tabular-nums">{fmt(input / 100)}</div><div className="mt-2 text-xs text-muted-foreground">{code.inputTaxAccount ? <button type="button" onClick={() => onLedgerClick(code.inputTaxAccount!.id)} className="text-primary hover:underline">Mapped to {code.inputTaxAccount.code} · {code.inputTaxAccount.name}</button> : "Input tax ledger details unavailable"}</div></div>}
        </div> : null}</CardContent></Card>;
      })}</section>}
      <section aria-label={`${selectedCode?.name ?? "Tax code"} vouchers`} className="overflow-hidden rounded-2xl border border-border/60 bg-card shadow-xl shadow-foreground/5"><div className="border-b border-border/60 px-5 py-4"><h2 className="font-semibold">{selectedCode?.name ?? "Tax Code"} Voucher Details</h2><p className="mt-1 text-sm text-muted-foreground">{codeRows.length} voucher tax lines</p></div>{codeRows.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">No voucher tax lines match these filters.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[1250px] text-left text-sm"><thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground"><tr>{["Date", "Voucher", "Party", "Tax Code", "Source", "Taxable Amount", "Rate", "Tax Amount", "Mapped Tax Account"].map((label) => <th key={label} className={`px-4 py-3 ${["Taxable Amount", "Rate", "Tax Amount"].includes(label) ? "text-right" : ""}`}>{label}</th>)}</tr></thead><tbody>{codeRows.map((row, index) => <tr key={row.id ?? `${row.voucherId}-${index}`} role="link" tabIndex={0} onClick={() => onVoucherClick(row.voucherId)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onVoucherClick(row.voucherId); } }} className="cursor-pointer border-t border-border hover:bg-muted/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"><td className="whitespace-nowrap px-4 py-3">{formatDate(row.date)}</td><td className="px-4 py-3 font-semibold text-primary">{row.documentNumber ?? row.voucherId}</td><td className="px-4 py-3">{row.partyName ?? "—"}</td><td className="px-4 py-3">{row.taxCodeName ?? "—"}</td><td className="px-4 py-3 capitalize">{sourceName(row.source)}</td><td className="px-4 py-3 text-right tabular-nums">{fmt(amount(row.taxableAmount))}</td><td className="px-4 py-3 text-right tabular-nums">{row.rate ? `${row.rate}%` : "—"}</td><td className="px-4 py-3 text-right font-semibold tabular-nums">{fmt(amount(row.vatAmount))}</td><td className="px-4 py-3">{row.mappedVatAccount ? <button type="button" onClick={(event) => { event.stopPropagation(); onLedgerClick(row.mappedVatAccount!.id); }} className="text-primary hover:underline">{row.mappedVatAccount.code} · {row.mappedVatAccount.name}</button> : <span className="text-muted-foreground">Unmapped</span>}</td></tr>)}</tbody></table></div>}</section>
      <p className="text-xs text-muted-foreground">Shows voucher tax detail recorded in Lekhaly for the selected period. Net position is this code's output tax less input tax.</p>
    </>}
  </main>;
}
