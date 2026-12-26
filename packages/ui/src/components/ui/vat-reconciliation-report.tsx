import * as React from "react";
import { ChevronDown, Download, FileCheck2, FileDown, FileSpreadsheet, Printer } from "lucide-react";
import { Button } from "./button";
import { Card, CardContent } from "./card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./dropdown-menu";
import { ReportsBackButton } from "../reports-back-button";
import { ReportPageIcon } from "../report-page-icon";
import { ReportLoadingSkeleton } from "./report-loading-skeleton";
import type { ReportMetadata } from "./document-register-report";

export type VatReconciliationStatus = "matched" | "mismatched" | "register_only" | "gl_only";
export type VatReconciliationSideSummary = { registerTotal: string; glMovement: string; difference: string; status: "matched" | "exceptions"; entryCount: number; exceptionCount: number };
export type VatReconciliationResponse = {
  metadata: ReportMetadata;
  basis: "activity_during_period";
  comparisons: { output: VatReconciliationSideSummary; input: VatReconciliationSideSummary };
  accounts: Array<{ id: string; code: string; name: string }>;
  entries: Array<{
    id: string; side: "output" | "input"; account: { id: string; code: string; name: string } | null;
    voucherId: string; voucherNumber: string | null; date: string; partyName: string | null;
    registerAmount: string; glMovement: string; difference: string; status: VatReconciliationStatus;
  }>;
  reconciled: boolean;
};

export type VatReconciliationColumn = "account" | "registerAmount" | "glMovement" | "difference" | "status" | "date" | "voucher" | "party";
type Props = {
  data: VatReconciliationResponse | null;
  loading: boolean;
  error: string | null;
  filterBar: React.ReactNode;
  accountFilter: string;
  statusFilter: "exceptions" | "all" | VatReconciliationStatus;
  visibleColumns: VatReconciliationColumn[];
  currencySymbol: string;
  numberFormat: "en-IN" | "en-US";
  showCurrencySymbol: boolean;
  formatDate: (date: string) => string;
  exportBusy?: boolean;
  onExport: (format: "csv" | "xlsx" | "pdf", rows: string[][]) => void | Promise<void>;
  onVoucherClick: (voucherId: string) => void;
  onLedgerClick: (accountId: string) => void;
  onRetry: () => void;
  onBack: () => void;
  onDashboard: () => void;
};

const n = (value: string | number | null | undefined) => Number(value ?? 0);
function money(value: string | number, currency: string, numberFormat: "en-IN" | "en-US", showCurrency: boolean) {
  const amount = new Intl.NumberFormat(numberFormat, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n(value));
  return showCurrency && currency ? `${currency} ${amount}` : amount;
}
const statusLabel: Record<VatReconciliationStatus, string> = { matched: "Matched", mismatched: "Mismatched", register_only: "Register only", gl_only: "GL only" };
const columnLabels: Record<VatReconciliationColumn, string> = { account: "VAT account", registerAmount: "Register amount", glMovement: "GL movement", difference: "Difference", status: "Match status", date: "Voucher date", voucher: "Voucher number", party: "Party" };

function ComparisonCard({ title, summary, side, formatAmount }: { title: string; summary: VatReconciliationSideSummary; side: "output" | "input"; formatAmount: (value: string) => string }) {
  const statusTone = summary.status === "matched" ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400";
  return <Card className="border-border/70 bg-card"><CardContent className="p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">{title}</h2><span className={`rounded-full border px-2.5 py-1 text-xs font-bold ${summary.status === "matched" ? "border-emerald-500/30 bg-emerald-500/10" : "border-amber-500/30 bg-amber-500/10"} ${statusTone}`}>{summary.status === "matched" ? "Matched" : `${summary.exceptionCount} exception${summary.exceptionCount === 1 ? "" : "s"}`}</span></div>
    <dl className="mt-4 grid gap-3 sm:grid-cols-3">
      <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Register total</dt><dd className="mt-1 text-lg font-bold tabular-nums">{formatAmount(summary.registerTotal)}</dd></div>
      <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">GL movement</dt><dd className={`mt-1 text-lg font-bold tabular-nums ${side === "output" ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}`}>{formatAmount(summary.glMovement)}</dd></div>
      <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Difference</dt><dd className={`mt-1 text-lg font-bold tabular-nums ${n(summary.difference) === 0 ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}`}>{formatAmount(summary.difference)}</dd></div>
    </dl>
  </CardContent></Card>;
}

export function VatReconciliationReport({ data, loading, error, filterBar, accountFilter, statusFilter, visibleColumns, currencySymbol, numberFormat, showCurrencySymbol, formatDate, exportBusy = false, onExport, onVoucherClick, onLedgerClick, onRetry, onBack, onDashboard }: Props) {
  const entries = (data?.entries ?? []).filter((entry) => {
    const accountMatches = accountFilter === "all" || (accountFilter === "unmapped" ? !entry.account : entry.account?.id === accountFilter);
    const statusMatches = statusFilter === "all" || (statusFilter === "exceptions" ? entry.status !== "matched" : entry.status === statusFilter);
    return accountMatches && statusMatches;
  });
  const shownColumns = visibleColumns.length ? visibleColumns : (Object.keys(columnLabels) as VatReconciliationColumn[]);
  const formatAmount = (value: string | number) => money(value, currencySymbol, numberFormat, showCurrencySymbol);
  const exportRows = [shownColumns.map((key) => columnLabels[key]), ...entries.map((entry) => shownColumns.map((key) => {
    if (key === "account") return entry.account ? `${entry.account.code} · ${entry.account.name}` : "Unmapped account";
    if (key === "registerAmount") return formatAmount(entry.registerAmount);
    if (key === "glMovement") return formatAmount(entry.glMovement);
    if (key === "difference") return formatAmount(entry.difference);
    if (key === "status") return statusLabel[entry.status];
    if (key === "date") return formatDate(entry.date);
    if (key === "voucher") return entry.voucherNumber ?? entry.voucherId;
    return entry.partyName ?? "—";
  }))];

  const renderCell = (key: VatReconciliationColumn, entry: VatReconciliationResponse["entries"][number]) => {
    if (key === "account") return <td key={key} className="px-4 py-3">{entry.account ? <button type="button" onClick={(event) => { event.stopPropagation(); onLedgerClick(entry.account!.id); }} className="text-left font-semibold text-primary hover:underline">{entry.account.code} · {entry.account.name}</button> : <span className="text-muted-foreground">Unmapped account</span>}</td>;
    if (key === "registerAmount") return <td key={key} className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums">{formatAmount(entry.registerAmount)}</td>;
    if (key === "glMovement") return <td key={key} className={`whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums ${entry.side === "output" ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}`}>{formatAmount(entry.glMovement)}</td>;
    if (key === "difference") return <td key={key} className={`whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums ${n(entry.difference) === 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>{formatAmount(entry.difference)}</td>;
    if (key === "status") return <td key={key} className="px-4 py-3"><span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${entry.status === "matched" ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"}`}>{statusLabel[entry.status]}</span></td>;
    if (key === "date") return <td key={key} className="whitespace-nowrap px-4 py-3 tabular-nums">{formatDate(entry.date)}</td>;
    if (key === "voucher") return <td key={key} className="px-4 py-3"><button type="button" onClick={(event) => { event.stopPropagation(); onVoucherClick(entry.voucherId); }} className="font-semibold text-primary hover:underline">{entry.voucherNumber ?? entry.voucherId}</button></td>;
    return <td key={key} className="px-4 py-3">{entry.partyName ?? "—"}</td>;
  };

  return <main className="space-y-5">
    <div className="space-y-4">
      <div className="print:hidden"><ReportsBackButton onBack={onBack} onDestination={onDashboard} reportCategory="Taxation and Compliance" /></div>
      <header className="flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div className="flex min-w-0 items-center gap-3"><ReportPageIcon icon={FileCheck2} reportId="vat-reconciliation" /><div className="min-w-0"><h1 className="text-2xl font-bold tracking-tight text-foreground">VAT Reconciliation</h1><p className="mt-1 text-sm text-muted-foreground">Check whether Output VAT and Input VAT register activity agrees with the VAT ledger accounts.</p></div></div>
        <div className="flex items-center gap-2"><Button type="button" variant="outline" disabled={loading} onClick={() => window.print()}><Printer className="mr-2 h-4 w-4" />Print</Button><DropdownMenu><DropdownMenuTrigger asChild><Button type="button" disabled={loading || exportBusy}>{exportBusy ? "Exporting..." : "Export"}<Download className="ml-2 h-4 w-4" /><ChevronDown className="ml-1 h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end" width={180}><DropdownMenuItem onClick={() => void onExport("pdf", exportRows)}><FileDown className="mr-2 h-4 w-4" />PDF</DropdownMenuItem><DropdownMenuItem onClick={() => void onExport("xlsx", exportRows)}><FileSpreadsheet className="mr-2 h-4 w-4" />Excel</DropdownMenuItem><DropdownMenuItem onClick={() => void onExport("csv", exportRows)}><FileDown className="mr-2 h-4 w-4" />CSV</DropdownMenuItem></DropdownMenuContent></DropdownMenu></div>
      </header>
    </div>
    <div className="sticky top-16 z-40 print:hidden">{filterBar}</div>
    {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"><span>{error}</span><Button type="button" variant="outline" onClick={onRetry} disabled={loading}>Retry</Button></div>}
    {loading && !data ? <ReportLoadingSkeleton label="VAT reconciliation" columns={8} summaryCards={2} /> : null}
    {data && <>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-muted/20 px-4 py-3 text-sm"><span className="font-semibold">Basis: activity during this period</span><span className="text-muted-foreground">{data.metadata.from ? formatDate(data.metadata.from) : "All dates"} – {data.metadata.to ? formatDate(data.metadata.to) : "Current"}</span></div>
      <section aria-label="VAT register to ledger comparisons" className="grid gap-4 xl:grid-cols-2"><ComparisonCard title="Output VAT" summary={data.comparisons.output} side="output" formatAmount={formatAmount} /><ComparisonCard title="Input VAT" summary={data.comparisons.input} side="input" formatAmount={formatAmount} /></section>
      <section aria-label="VAT reconciliation exceptions" className="overflow-hidden rounded-2xl border border-border/60 bg-card shadow-xl shadow-foreground/5"><div className="border-b border-border/60 px-5 py-4"><h2 className="font-semibold">Reconciliation Details</h2><p className="mt-1 text-sm text-muted-foreground">{entries.length} {statusFilter === "exceptions" ? "unmatched or mismatched" : "reconciliation"} entries · Amount difference is GL movement less register amount.</p></div>{entries.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">No unmatched or mismatched VAT entries for these filters.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[1120px] text-left text-sm"><thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground"><tr>{shownColumns.map((key) => <th key={key} className={`px-4 py-3 ${["registerAmount", "glMovement", "difference"].includes(key) ? "text-right" : ""}`}>{columnLabels[key]}</th>)}</tr></thead><tbody>{entries.map((entry) => <tr key={entry.id} role="link" tabIndex={0} onClick={() => onVoucherClick(entry.voucherId)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onVoucherClick(entry.voucherId); } }} className="cursor-pointer border-t border-border hover:bg-muted/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">{shownColumns.map((key) => renderCell(key, entry))}</tr>)}</tbody></table></div>}</section>
      <p className="text-xs text-muted-foreground">This report compares posted VAT register entries with their mapped VAT ledger movements for the selected period. It is an internal reconciliation view and does not file or submit a VAT return.</p>
    </>}
  </main>;
}
