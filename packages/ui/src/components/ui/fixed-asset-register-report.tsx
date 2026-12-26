import * as React from "react";
import { Building2, ChevronDown, Download, FileDown, FileSpreadsheet, Printer } from "lucide-react";
import { Button } from "./button";
import { Card, CardContent } from "./card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./dropdown-menu";
import { ReportsBackButton } from "../reports-back-button";
import { ReportPageIcon } from "../report-page-icon";
import { ReportLoadingSkeleton } from "./report-loading-skeleton";

export type FixedAssetRegisterRecord = {
  id: string; name: string; purchaseDate: string; voucherId: string; voucherNumber?: string | null; partyName?: string | null;
  category: string; accountId: string; accountCode: string; accountName: string; location?: string | null; status: "active" | "disposed";
  disposalDate?: string | null; quantity: number; serialNumbers: string[]; cost: number; accumulatedDepreciation: number;
  netBookValue: number; depreciationAllocation: "matched" | "unallocated";
};
export type FixedAssetRegisterReportData = {
  asOf: string; rows: FixedAssetRegisterRecord[];
  totals: { grossCost: number; accumulatedDepreciation: number; netBookValue: number; unallocatedDepreciation: number };
  categories: string[]; locations: string[];
};
type Props = {
  data: FixedAssetRegisterReportData | null; filterBar: React.ReactNode; loading: boolean; error: string | null;
  currencySymbol: string; numberFormat: "en-IN" | "en-US"; showCurrencySymbol: boolean;
  formatDate: (value: string) => string; onPrint: () => void;
  onExport: (format: "csv" | "xlsx" | "pdf", rows: string[][]) => void | Promise<void>; exportBusy?: boolean;
  onVoucherClick: (id: string) => void; onLedgerClick: (id: string) => void; onRetry: () => void; onBack: () => void; onDashboard: () => void;
};

export function FixedAssetRegisterReport({ data, filterBar, loading, error, currencySymbol, numberFormat, showCurrencySymbol, formatDate, onPrint, onExport, exportBusy = false, onVoucherClick, onLedgerClick, onRetry, onBack, onDashboard }: Props) {
  const rows = data?.rows ?? [];
  const fmt = (value: number) => {
    const formatted = new Intl.NumberFormat(numberFormat, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
    return showCurrencySymbol && currencySymbol ? `${currencySymbol} ${formatted}` : formatted;
  };
  const exportRows = [["Asset", "Acquisition Date", "Acquisition Voucher", "Party", "Asset Category (COA)", "Location", "Status", "Disposal Date", "Quantity", "Serial Numbers", "Fixed Asset Ledger", "Cost", "Accumulated Depreciation", "Net Book Value"], ...rows.map((row) => [row.name, formatDate(row.purchaseDate), row.voucherNumber ?? row.voucherId, row.partyName ?? "", row.category, row.location ?? "Not recorded", row.status, row.disposalDate ? formatDate(row.disposalDate) : "", String(row.quantity), row.serialNumbers.join(", "), `${row.accountCode} · ${row.accountName}`, fmt(row.cost), fmt(row.accumulatedDepreciation), fmt(row.netBookValue)])];
  const summary = [
    { label: "Register Cost Basis", value: data?.totals.grossCost ?? 0, tone: "border-blue-500/20" },
    { label: "Accumulated Depreciation", value: data?.totals.accumulatedDepreciation ?? 0, tone: "border-amber-500/25" },
    { label: "Net Book Value", value: data?.totals.netBookValue ?? 0, tone: "border-emerald-500/25" },
    { label: "Unallocated Depreciation", value: data?.totals.unallocatedDepreciation ?? 0, tone: "border-orange-500/25" }
  ];
  return <main className="space-y-5">
    <div className="space-y-4 print:hidden"><ReportsBackButton onBack={onBack} onDestination={onDashboard} reportCategory="Fixed Assets" /><header className="flex flex-wrap items-center justify-between gap-4"><div className="flex min-w-0 items-center gap-3"><ReportPageIcon icon={Building2} category="Fixed Assets" /><div><h1 className="text-2xl font-bold tracking-tight">Fixed Asset Register</h1><p className="mt-1 text-sm text-muted-foreground">Acquisitions from eligible purchase, payment, journal, and opening vouchers under Assets → Fixed Assets.</p></div></div><div className="flex items-center gap-2"><Button type="button" variant="outline" disabled={loading} onClick={onPrint}><Printer className="mr-2 h-4 w-4" />Print</Button><DropdownMenu><DropdownMenuTrigger asChild><Button type="button" disabled={loading || exportBusy}>{exportBusy ? "Exporting..." : "Export"}<Download className="ml-2 h-4 w-4" /><ChevronDown className="ml-1 h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end" width={180}><DropdownMenuItem onClick={() => void onExport("pdf", exportRows)}><FileDown className="mr-2 h-4 w-4" />PDF</DropdownMenuItem><DropdownMenuItem onClick={() => void onExport("xlsx", exportRows)}><FileSpreadsheet className="mr-2 h-4 w-4" />Excel</DropdownMenuItem><DropdownMenuItem onClick={() => void onExport("csv", exportRows)}><FileDown className="mr-2 h-4 w-4" />CSV</DropdownMenuItem></DropdownMenuContent></DropdownMenu></div></header></div>
    <div className="sticky top-16 z-40 print:hidden">{filterBar}</div>
    {error && <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"><span>{error}</span><Button type="button" variant="outline" onClick={onRetry}>Retry</Button></div>}
    {loading && !data ? <ReportLoadingSkeleton label="fixed asset register" columns={10} summaryCards={4} /> : <>
      <section aria-label="Fixed asset totals" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{summary.map((item) => <Card key={item.label} className={item.tone}><CardContent className="p-4"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{item.label}</p><p className="mt-2 text-xl font-bold tabular-nums">{fmt(item.value)}</p></CardContent></Card>)}</section>
      {(data?.totals.unallocatedDepreciation ?? 0) !== 0 && <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 px-4 py-3 text-sm text-muted-foreground">Some accumulated depreciation is not linked to an individual asset description or serial number. The unallocated amount is shown separately.</div>}
      <section aria-label="Fixed asset details" className="overflow-hidden rounded-2xl border border-border/60 bg-card shadow-xl shadow-foreground/5"><div className="border-b border-border/60 px-5 py-4"><h2 className="font-semibold">Asset Details</h2><p className="mt-1 text-sm text-muted-foreground">{rows.length} register records · as of {data?.asOf ? formatDate(data.asOf) : "—"} · category follows the Fixed Assets COA hierarchy</p></div>{rows.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">No posted purchase, payment, journal, or opening acquisitions were found on eligible ledgers under Assets → Fixed Assets for these filters.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[1500px] text-left text-sm"><thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground"><tr>{["Acquisition Date", "Asset / Description", "Asset Category (COA)", "Location", "Status / Disposal", "Quantity / Serial", "Acquisition Voucher", "Cost", "Accumulated Depreciation", "Net Book Value", "Asset Ledger"].map((label) => <th key={label} className={`px-4 py-3 ${["Cost", "Accumulated Depreciation", "Net Book Value"].includes(label) ? "text-right" : ""}`}>{label}</th>)}</tr></thead><tbody>{rows.map((row) => <tr key={row.id} className="border-t border-border hover:bg-muted/20"><td className="whitespace-nowrap px-4 py-3">{formatDate(row.purchaseDate)}</td><td className="px-4 py-3 font-semibold">{row.name}</td><td className="px-4 py-3">{row.category}</td><td className="px-4 py-3">{row.location ?? "Not recorded"}</td><td className="px-4 py-3"><span className={`rounded-full px-2 py-1 text-xs font-semibold ${row.status === "disposed" ? "bg-muted text-muted-foreground" : "bg-emerald-500/10 text-emerald-700"}`}>{row.status === "disposed" ? `Disposed${row.disposalDate ? ` · ${formatDate(row.disposalDate)}` : ""}` : "Active"}</span></td><td className="px-4 py-3">{row.quantity.toLocaleString(numberFormat)}{row.serialNumbers.length ? <span className="block text-xs text-muted-foreground">{row.serialNumbers.join(", ")}</span> : null}</td><td className="px-4 py-3"><button type="button" className="font-semibold text-primary hover:underline" onClick={() => onVoucherClick(row.voucherId)}>{row.voucherNumber ?? row.voucherId}</button>{row.partyName ? <span className="block text-xs text-muted-foreground">{row.partyName}</span> : null}</td><td className="px-4 py-3 text-right tabular-nums">{fmt(row.cost)}</td><td className="px-4 py-3 text-right tabular-nums">{row.depreciationAllocation === "matched" ? fmt(row.accumulatedDepreciation) : <span title="No depreciation entry was linked to this asset line" className="text-muted-foreground">—</span>}</td><td className="px-4 py-3 text-right font-semibold tabular-nums">{row.depreciationAllocation === "matched" ? fmt(row.netBookValue) : <span title="Net book value excludes unallocated depreciation" className="text-muted-foreground">—</span>}</td><td className="px-4 py-3"><button type="button" className="text-primary hover:underline" onClick={() => onLedgerClick(row.accountId)}>{row.accountCode} · {row.accountName}</button></td></tr>)}</tbody></table></div>}</section>
      <p className="text-xs text-muted-foreground">Register rows are only acquisitions from posted purchase, payment, journal, or opening vouchers on ledgers under Assets → Fixed Assets. Sales invoices can be linked as disposal evidence, but are never shown as asset acquisitions. The category is the ledger’s child category/group in that COA branch, not an inventory item group. Depreciation is attributed only when voucher detail matches an asset description or serial.</p>
    </>}
  </main>;
}
