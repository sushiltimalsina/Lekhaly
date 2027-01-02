import * as React from "react";
import { ChevronDown, Download, FileDigit, FileDown, FileSpreadsheet, Printer } from "lucide-react";
import { Button } from "./button";
import { Card, CardContent } from "./card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./dropdown-menu";
import { ReportsBackButton } from "../reports-back-button";
import { ReportPageIcon } from "../report-page-icon";
import { ReportLoadingSkeleton } from "./report-loading-skeleton";

export type VatRegisterSource = "sales" | "purchase" | "expense" | "fixed_asset" | "other";
export type VatRegisterRow = {
  id?: string;
  voucherId: string;
  documentNumber: string | null;
  date: string;
  partyId: string | null;
  partyName: string | null;
  taxableAmount: string;
  vatAmount: string;
  type: "sales" | "purchase";
  source: VatRegisterSource;
  taxCodeId: string | null;
  taxCodeName: string | null;
  treatment: string | null;
  supplyCategory?: string | null;
  companyTaxRegistrationStatus?: string | null;
  companyVatEffectiveDate?: string | null;
  nonRecoverableVatAmount?: string | null;
  vatChargedAmount?: string | null;
  vatExplanation?: string | null;
  rate: string | null;
  mappedVatAccount: { id: string; code: string; name: string } | null;
};
export type VatRegisterSummary = { totalSalesVat: string; totalPurchaseVat: string; netVat: string };
export type VatRegisterColumn = "date" | "document" | "party" | "source" | "taxCode" | "taxableAmount" | "rate" | "vatAmount" | "account";
type Props = {
  rows: VatRegisterRow[];
  filterBar: React.ReactNode;
  searchQuery: string;
  sourceFilter: "all" | VatRegisterSource;
  visibleColumns: VatRegisterColumn[];
  currencySymbol: string;
  numberFormat: "en-IN" | "en-US";
  showCurrencySymbol: boolean;
  formatDate: (date: string) => string;
  loading: boolean;
  error: string | null;
  exportBusy?: boolean;
  onExport: (format: "csv" | "xlsx" | "pdf", rows: string[][]) => void | Promise<void>;
  onVoucherClick: (voucherId: string) => void;
  onLedgerClick: (accountId: string) => void;
  onRetry: () => void;
  onBack: () => void;
  onDashboard: () => void;
};

const sourceLabels: Record<VatRegisterSource, string> = { sales: "Sales", purchase: "Purchases", expense: "Expenses", fixed_asset: "Fixed Assets", other: "Other" };
const columnLabels: Record<VatRegisterColumn, string> = { date: "Date", document: "Document Number", party: "Party", source: "Source", taxCode: "Tax Code / Treatment", taxableAmount: "Taxable Amount", rate: "VAT Rate", vatAmount: "VAT Amount", account: "Mapped VAT Account" };
const value = (raw: string | number | null | undefined) => Number(raw ?? 0);
function money(raw: string | number, symbol: string, numberFormat: "en-IN" | "en-US", showCurrency: boolean) {
  const formatted = new Intl.NumberFormat(numberFormat, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value(raw));
  return showCurrency && symbol ? `${symbol} ${formatted}` : formatted;
}
function SummaryCard({ title, amount, color }: { title: string; amount: string; color: "blue" | "green" | "amber" }) {
  const tone = { blue: "border-blue-500/20 bg-blue-500/5", green: "border-emerald-500/20 bg-emerald-500/5", amber: "border-amber-500/20 bg-amber-500/5" }[color];
  return <Card className={tone}><CardContent className="p-4 sm:p-5"><div className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{title}</div><div className="mt-3 whitespace-nowrap text-xl font-black tabular-nums text-foreground">{amount}</div></CardContent></Card>;
}

export function VatRegisterReport({ rows, filterBar, searchQuery, sourceFilter, visibleColumns, currencySymbol, numberFormat, showCurrencySymbol, formatDate, loading, error, exportBusy = false, onExport, onVoucherClick, onLedgerClick, onRetry, onBack, onDashboard }: Props) {
  const query = searchQuery.trim().toLocaleLowerCase();
  const visibleRows = rows.filter((row) => (sourceFilter === "all" || row.source === sourceFilter) && (!query || [row.documentNumber ?? "", row.voucherId, row.partyName ?? "", row.taxCodeName ?? "", row.treatment ?? "", row.supplyCategory ?? "", row.mappedVatAccount?.code ?? "", row.mappedVatAccount?.name ?? "", sourceLabels[row.source]].some((text) => text.toLocaleLowerCase().includes(query))));
  const outputCents = visibleRows.filter((row) => row.type === "sales").reduce((sum, row) => sum + Math.round(value(row.vatAmount) * 100), 0);
  const inputCents = visibleRows.filter((row) => row.type === "purchase").reduce((sum, row) => sum + Math.round(value(row.vatAmount) * 100), 0);
  const outputVat = outputCents / 100;
  const inputVat = inputCents / 100;
  const netPosition = outputVat - inputVat;
  const formatMoney = (raw: string | number) => money(raw, currencySymbol, numberFormat, showCurrencySymbol);
  const shownColumns = visibleColumns.length ? visibleColumns : (Object.keys(columnLabels) as VatRegisterColumn[]);
  const exportColumns = Object.keys(columnLabels) as VatRegisterColumn[];
  const exportRows = [exportColumns.map((key) => columnLabels[key]), ...visibleRows.map((row) => exportColumns.map((key) => {
    if (key === "date") return formatDate(row.date);
    if (key === "document") return row.documentNumber ?? row.voucherId;
    if (key === "party") return row.partyName ?? "—";
    if (key === "source") return sourceLabels[row.source];
    if (key === "taxCode") return [row.taxCodeName, row.treatment, row.supplyCategory, row.vatExplanation].filter(Boolean).join(" · ") || "—";
    if (key === "taxableAmount") return formatMoney(row.taxableAmount);
    if (key === "rate") return row.rate ? `${row.rate}%` : "—";
    if (key === "vatAmount") return formatMoney(row.vatAmount);
    return row.mappedVatAccount ? `${row.mappedVatAccount.code} · ${row.mappedVatAccount.name}` : "Unmapped";
  }))];

  const renderCell = (key: VatRegisterColumn, row: VatRegisterRow) => {
    if (key === "date") return <td key={key} className="whitespace-nowrap px-4 py-3 tabular-nums">{formatDate(row.date)}</td>;
    if (key === "document") return <td key={key} className="px-4 py-3 font-semibold text-primary">{row.documentNumber ?? row.voucherId}</td>;
    if (key === "party") return <td key={key} className="px-4 py-3">{row.partyName ?? "—"}</td>;
    if (key === "source") return <td key={key} className="px-4 py-3">{sourceLabels[row.source]}</td>;
    if (key === "taxCode") return <td key={key} className="px-4 py-3"><div className="font-medium">{row.taxCodeName ?? "—"}</div><div className="text-xs text-muted-foreground">{[row.treatment ?? "Treatment unavailable", row.supplyCategory].filter(Boolean).join(" · ")}</div>{row.vatExplanation ? <div className="text-xs text-amber-700 dark:text-amber-300">{row.vatExplanation}</div> : null}</td>;
    if (key === "taxableAmount") return <td key={key} className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{formatMoney(row.taxableAmount)}</td>;
    if (key === "rate") return <td key={key} className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{row.rate ? `${row.rate}%` : "—"}</td>;
    if (key === "vatAmount") return <td key={key} className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums">{formatMoney(row.vatAmount)}</td>;
    return <td key={key} className="px-4 py-3">{row.mappedVatAccount ? <button type="button" onClick={(event) => { event.stopPropagation(); onLedgerClick(row.mappedVatAccount!.id); }} className="text-left text-primary hover:underline">{row.mappedVatAccount.code} · {row.mappedVatAccount.name}</button> : <span className="text-muted-foreground">Unmapped</span>}</td>;
  };

  return <main className="space-y-5">
    <div className="space-y-4"><div className="print:hidden"><ReportsBackButton onBack={onBack} onDestination={onDashboard} reportCategory="Taxation and Compliance" /></div><header className="flex flex-wrap items-center justify-between gap-4 print:hidden"><div className="flex min-w-0 items-center gap-3"><ReportPageIcon icon={FileDigit} reportId="vat-report" /><div><h1 className="text-2xl font-bold tracking-tight text-foreground">VAT Report</h1><p className="mt-1 text-sm text-muted-foreground">VAT recorded on posted documents, with the tax code and mapped VAT account.</p></div></div><div className="flex items-center gap-2"><Button type="button" variant="outline" disabled={loading} onClick={() => window.print()}><Printer className="mr-2 h-4 w-4" />Print</Button><DropdownMenu><DropdownMenuTrigger asChild><Button type="button" disabled={loading || exportBusy}>{exportBusy ? "Exporting..." : "Export"}<Download className="ml-2 h-4 w-4" /><ChevronDown className="ml-1 h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end" width={180}><DropdownMenuItem onClick={() => void onExport("pdf", exportRows)}><FileDown className="mr-2 h-4 w-4" />PDF</DropdownMenuItem><DropdownMenuItem onClick={() => void onExport("xlsx", exportRows)}><FileSpreadsheet className="mr-2 h-4 w-4" />Excel</DropdownMenuItem><DropdownMenuItem onClick={() => void onExport("csv", exportRows)}><FileDown className="mr-2 h-4 w-4" />CSV</DropdownMenuItem></DropdownMenuContent></DropdownMenu></div></header></div>
    <div className="sticky top-16 z-40 print:hidden">{filterBar}</div>
    {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"><span>{error}</span><Button type="button" variant="outline" disabled={loading} onClick={onRetry}>Retry</Button></div>}
    {loading && rows.length === 0 ? <ReportLoadingSkeleton label="VAT transaction register" columns={9} summaryCards={3} /> : null}
    {!loading || rows.length > 0 ? <>
      <section aria-label="VAT period totals" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"><SummaryCard title="Output VAT · Sales" amount={formatMoney(outputVat)} color="blue" /><SummaryCard title="Input VAT · Purchases" amount={formatMoney(inputVat)} color="green" /><SummaryCard title={netPosition >= 0 ? "Net VAT Payable · Period" : "Net VAT Receivable · Period"} amount={formatMoney(Math.abs(netPosition))} color="amber" /></section>
      <section aria-label="VAT transactions" className="overflow-hidden rounded-2xl border border-border/60 bg-card shadow-xl shadow-foreground/5"><div className="border-b border-border/60 px-5 py-4"><h2 className="font-semibold">VAT Transaction Register</h2><p className="mt-1 text-sm text-muted-foreground">{visibleRows.length} recorded VAT document lines · {showCurrencySymbol ? currencySymbol : ""}</p></div>{visibleRows.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">No VAT transactions match these filters.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[1250px] text-left text-sm"><thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground"><tr>{shownColumns.map((key) => <th key={key} className={`px-4 py-3 ${["taxableAmount", "rate", "vatAmount"].includes(key) ? "text-right" : ""}`}>{columnLabels[key]}</th>)}</tr></thead><tbody>{visibleRows.map((row, index) => <tr key={row.id ?? `${row.voucherId}-${index}`} role="link" tabIndex={0} onClick={() => onVoucherClick(row.voucherId)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onVoucherClick(row.voucherId); } }} className="cursor-pointer border-t border-border hover:bg-muted/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">{shownColumns.map((key) => renderCell(key, row))}</tr>)}</tbody></table></div>}</section>
      <p className="text-xs text-muted-foreground">This register reports VAT recorded in Lekhaly for the selected period. Confirm tax treatment and filing requirements against source documents and current statutory guidance; this is not an official IRD filing.</p>
    </> : null}
  </main>;
}
