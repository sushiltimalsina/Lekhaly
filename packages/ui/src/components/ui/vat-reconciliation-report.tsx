import * as React from "react";
import { ChevronDown, Download, FileCheck2, FileDown, FileSpreadsheet, Landmark, Printer, ReceiptText } from "lucide-react";
import { Button } from "./button";
import { Card, CardContent } from "./card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./dropdown-menu";
import { ReportsBackButton } from "../reports-back-button";
import { ReportPageIcon } from "../report-page-icon";
import { ReportLoadingSkeleton } from "./report-loading-skeleton";
import { formatReportAmount, type ReportMetadata } from "./document-register-report";

export type VatReconciliationSource = "sales" | "purchase" | "expense" | "fixed_asset" | "other";
export type VatReconciliationResponse = {
  metadata: ReportMetadata;
  basis: "accounting";
  sales: { registerVat: string; ledgerVat: string; difference: string; registerRows: number; reversalRows: number; taxableAmountAcrossTaxCodes: string };
  purchases: { registerVat: string; ledgerVat: string; difference: string; registerRows: number; reversalRows: number; taxableAmountAcrossTaxCodes: string };
  rows: Array<{
    account: { id: string; code: string; name: string };
    role: "input" | "output" | "ambiguous";
    debit: string;
    credit: string;
    details: Array<{ voucherId: string; voucherNumber: string | null; date: string; voucherType: string; partyName: string | null; memo: string | null; debit: string; credit: string; source: VatReconciliationSource }>;
  }>;
  reconciled: boolean;
  ambiguousAccountCount: number;
};

type Props = {
  data: VatReconciliationResponse | null;
  loading: boolean;
  error: string | null;
  filterBar: React.ReactNode;
  searchQuery: string;
  sourceFilter: "all" | VatReconciliationSource;
  currencySymbol: string;
  amountDisplay: "brackets" | "dr-cr";
  showCurrencySymbol: boolean;
  numberFormat: "en-IN" | "en-US";
  exportBusy?: boolean;
  onExport: (format: "csv" | "xlsx" | "pdf", rows: string[][]) => void | Promise<void>;
  onRetry: () => void;
  onBack: () => void;
  onDashboard: () => void;
};

const amount = (value: string | number | null | undefined) => Number(value ?? 0);
function balance(value: number, currency: string, display: "brackets" | "dr-cr", numberFormat: "en-IN" | "en-US", showCurrency: boolean) {
  const formatted = new Intl.NumberFormat(numberFormat, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(value));
  const shown = showCurrency && currency ? currency + " " + formatted : formatted;
  return display === "brackets" ? (value < 0 ? "(" + shown + ")" : shown) : shown + " " + (value < 0 ? "Cr" : "Dr");
}
const sourceLabel: Record<VatReconciliationSource, string> = { sales: "Sales VAT", purchase: "Purchase VAT", expense: "Expense VAT", fixed_asset: "Fixed Asset VAT", other: "Other VAT" };
function Metric({ title, value, tone, icon: Icon }: { title: string; value: string; tone: "amber" | "blue" | "green"; icon: React.ElementType }) {
  const style = { amber: "border-amber-500/20 bg-amber-500/5 text-amber-500", blue: "border-blue-500/20 bg-blue-500/5 text-blue-500", green: "border-emerald-500/20 bg-emerald-500/5 text-emerald-500" }[tone];
  return <Card className={"min-w-0 border " + style.split(" ")[0] + " " + style.split(" ")[1]}><CardContent className="p-4 sm:p-5"><div className="flex items-center justify-between gap-3"><span className="truncate text-xs font-bold uppercase tracking-wide text-muted-foreground">{title}</span><Icon className={"h-4 w-4 shrink-0 " + style.split(" ")[2]} /></div><div className="mt-3 whitespace-nowrap text-xl font-black tabular-nums text-foreground">{value}</div></CardContent></Card>;
}

export function VatReconciliationReport({ data, loading, error, filterBar, searchQuery, sourceFilter, currencySymbol, amountDisplay, showCurrencySymbol, numberFormat, exportBusy = false, onExport, onRetry, onBack, onDashboard }: Props) {
  const query = searchQuery.trim().toLocaleLowerCase();
  const allDetails = (data?.rows ?? []).flatMap((row) => row.details.map((detail) => ({ ...detail, account: row.account, role: row.role })));
  const visibleDetails = allDetails.filter((row) => (sourceFilter === "all" || row.source === sourceFilter) && (!query || [row.account.code, row.account.name, row.voucherNumber ?? "", row.voucherType, row.partyName ?? "", row.memo ?? "", sourceLabel[row.source]].some((value) => value.toLocaleLowerCase().includes(query))));
  const payable = visibleDetails.filter((row) => row.role === "output" || row.role === "ambiguous").reduce((sum, row) => sum + amount(row.credit) - amount(row.debit), 0);
  const receivable = visibleDetails.filter((row) => row.role === "input" || row.role === "ambiguous").reduce((sum, row) => sum + amount(row.debit) - amount(row.credit), 0);
  const netPayable = payable - receivable;
  const exportRows = [["Date", "Source", "Voucher", "Party", "VAT account", "Role", "Debit", "Credit"], ...visibleDetails.map((row) => [row.date.slice(0, 10), sourceLabel[row.source], row.voucherNumber ?? row.voucherId, row.partyName ?? "", row.account.code + " · " + row.account.name, row.role, balance(amount(row.debit), currencySymbol, amountDisplay, numberFormat, showCurrencySymbol), balance(amount(row.credit), currencySymbol, amountDisplay, numberFormat, showCurrencySymbol)])];
  const signedBalance = (value: number) => balance(value, currencySymbol, amountDisplay, numberFormat, showCurrencySymbol);
  return <main className="space-y-5">
    <div className="space-y-4">
      <div className="print:hidden"><ReportsBackButton onBack={onBack} onDestination={onDashboard} reportCategory="Taxation and Compliance" /></div>
      <header className="flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div className="flex min-w-0 items-center gap-3"><ReportPageIcon icon={FileCheck2} reportId="vat-reconciliation" /><div className="min-w-0"><h1 className="text-2xl font-bold tracking-tight text-foreground">VAT Reconciliation</h1><p className="mt-1 text-sm text-muted-foreground">Review VAT payable and receivable against mapped accounts and linked vouchers.</p></div></div>
        <div className="flex items-center gap-2"><Button type="button" variant="outline" disabled={loading} onClick={() => window.print()}><Printer className="mr-2 h-4 w-4" />Print</Button><DropdownMenu><DropdownMenuTrigger asChild><Button type="button" disabled={loading || exportBusy}>{exportBusy ? "Exporting..." : "Export"}<Download className="ml-2 h-4 w-4" /><ChevronDown className="ml-1 h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end" width={180}><DropdownMenuItem onClick={() => void onExport("pdf", exportRows)}><FileDown className="mr-2 h-4 w-4" />PDF</DropdownMenuItem><DropdownMenuItem onClick={() => void onExport("xlsx", exportRows)}><FileSpreadsheet className="mr-2 h-4 w-4" />Excel</DropdownMenuItem><DropdownMenuItem onClick={() => void onExport("csv", exportRows)}><FileDown className="mr-2 h-4 w-4" />CSV</DropdownMenuItem></DropdownMenuContent></DropdownMenu></div>
      </header>
    </div>
    <div className="sticky top-16 z-40 print:hidden">{filterBar}</div>
    {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"><span>{error}</span><Button type="button" variant="outline" onClick={onRetry} disabled={loading}>Retry</Button></div>}
    {loading && !data ? <ReportLoadingSkeleton label="VAT reconciliation" columns={6} summaryCards={3} /> : null}
    {data && <>
      <section aria-label="VAT reconciliation balances" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"><Metric title="Total VAT Payable" value={signedBalance(-payable)} tone="amber" icon={ReceiptText} /><Metric title="Total VAT Receivable" value={signedBalance(receivable)} tone="blue" icon={ReceiptText} /><Metric title={netPayable >= 0 ? "Net VAT Payable" : "Net VAT Receivable"} value={signedBalance(-netPayable)} tone={netPayable > 0 ? "amber" : "green"} icon={Landmark} /></section>
      <section role={data.reconciled ? "status" : "alert"} className={"rounded-xl border p-4 text-sm " + (data.reconciled ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-900 dark:text-emerald-100" : "border-amber-500/30 bg-amber-500/10 text-amber-950 dark:text-amber-100")}>{data.reconciled ? "VAT register and mapped GL balances reconcile for this period." : "Differences need review. The report found " + data.ambiguousAccountCount + " ambiguous tax account(s)."} <span className="ml-1 text-xs opacity-80">{data.metadata.companyName} · {data.metadata.from ?? "All dates"} – {data.metadata.to ?? "Current"}</span></section>
      <section aria-label="VAT account voucher details" className="overflow-hidden rounded-2xl border border-border/60 bg-card shadow-xl shadow-foreground/5"><div className="border-b border-border/60 px-5 py-4"><h2 className="font-semibold">VAT Account Details</h2><p className="mt-1 text-sm text-muted-foreground">{visibleDetails.length} voucher-linked VAT account entries · {currencySymbol}</p></div>{visibleDetails.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">No VAT account entries match these filters.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[1040px] text-left text-sm"><thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="px-4 py-3">Date</th><th className="px-4 py-3">Source</th><th className="px-4 py-3">Voucher</th><th className="px-4 py-3">Party</th><th className="px-4 py-3">VAT Account</th><th className="px-4 py-3">Role</th><th className="px-4 py-3 text-right">Debit</th><th className="px-4 py-3 text-right">Credit</th></tr></thead><tbody>{visibleDetails.map((row, index) => <tr key={row.voucherId + "-" + row.account.id + "-" + index} className="border-t border-border hover:bg-muted/20"><td className="whitespace-nowrap px-4 py-3 tabular-nums">{new Date(row.date).toLocaleDateString()}</td><td className="px-4 py-3">{sourceLabel[row.source]}</td><td className="px-4 py-3"><a className="font-semibold text-primary hover:underline" href={"/vouchers/" + encodeURIComponent(row.voucherId)}>{row.voucherNumber ?? row.voucherId}</a></td><td className="px-4 py-3">{row.partyName ?? "—"}</td><td className="px-4 py-3"><span className="font-semibold">{row.account.code}</span> · {row.account.name}</td><td className="px-4 py-3 capitalize">{row.role}</td><td className="px-4 py-3 text-right tabular-nums">{formatReportAmount(row.debit, showCurrencySymbol ? currencySymbol : "")}</td><td className="px-4 py-3 text-right tabular-nums">{formatReportAmount(row.credit, showCurrencySymbol ? currencySymbol : "")}</td></tr>)}</tbody></table></div>}</section>
      <p className="text-xs text-muted-foreground">Internal accounting comparison only. VAT treatment and recoverability depend on the relevant tax code, transaction evidence, and statutory eligibility. This report is not a statutory return or filing.</p>
    </>}
  </main>;
}
