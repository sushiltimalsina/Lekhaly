import * as React from "react";
import { ChevronDown, Download, FileDown, FileMinus2, FileSpreadsheet, Printer, SlidersHorizontal, X } from "lucide-react";
import { Button } from "./button";
import { Card, CardContent } from "./card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./dropdown-menu";
import { ReportsBackButton } from "../reports-back-button";
import { ReportPageIcon } from "../report-page-icon";
import { ReportLoadingSkeleton } from "./report-loading-skeleton";

export type TdsDirection = "withheld_by_company" | "withheld_from_company" | null;
export type TdsRegisterRow = {
  id: string;
  voucherId: string;
  voucherNumber: string | null;
  voucherType: string;
  date: string;
  dateBs?: string | null;
  party?: { id: string; name: string } | null;
  account: { id: string; code: string; name: string };
  rule: { id: string; code: string; name: string; rate: string; direction: string; calculationBase?: string; legalReference?: string | null } | null;
  base: string;
  amount: string;
  outstandingAmount?: string;
  direction: TdsDirection;
};
type Props = {
  rows: TdsRegisterRow[];
  filterBar: React.ReactNode;
  searchQuery: string;
  currencySymbol: string;
  numberFormat: "en-IN" | "en-US";
  showCurrencySymbol: boolean;
  formatDate: (date: string, dateBs?: string | null) => string;
  loading: boolean;
  error: string | null;
  exportBusy?: boolean;
  onExport: (format: "csv" | "xlsx" | "pdf", rows: string[][]) => void | Promise<void>;
  onVoucherClick: (id: string) => void;
  onPartyClick: (id: string) => void;
  onLedgerClick: (id: string) => void;
  onRetry: () => void;
  onBack: () => void;
  onDashboard: () => void;
};

type DirectionFilter = "both" | "payable" | "receivable";
type ViewMode = "voucher" | "party" | "account";
type Aggregate = { key: string; label: string; id: string | null; direction: Exclude<TdsDirection, null>; entries: number; baseCents: number; amountCents: number; outstandingCents: number; rules: Set<string> };
const amountValue = (amount: string | number | null | undefined) => Number(amount ?? 0);
const cents = (amount: string | number | null | undefined) => Math.round(amountValue(amount) * 100);
const directionLabel = (direction: TdsDirection) => direction === "withheld_by_company" ? "TDS Payable" : direction === "withheld_from_company" ? "TDS Receivable" : "Unclassified";
const outstandingValue = (row: TdsRegisterRow) => {
  const balance = amountValue(row.outstandingAmount ?? row.amount);
  return row.direction === "withheld_from_company" ? -balance : balance;
};

function money(value: number, symbol: string, numberFormat: "en-IN" | "en-US", showCurrency: boolean) {
  const formatted = new Intl.NumberFormat(numberFormat, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
  return showCurrency && symbol ? `${symbol} ${formatted}` : formatted;
}

function SummaryCard({ title, value, tone }: { title: string; value: string; tone: "amber" | "blue" | "green" }) {
  const styles = { amber: "border-amber-500/20 bg-amber-500/5", blue: "border-blue-500/20 bg-blue-500/5", green: "border-emerald-500/20 bg-emerald-500/5" }[tone];
  return <Card className={styles}><CardContent className="p-4 sm:p-5"><div className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{title}</div><div className="mt-3 whitespace-nowrap text-xl font-black tabular-nums">{value}</div></CardContent></Card>;
}

export function TdsRegisterReport({ rows, filterBar, searchQuery, currencySymbol, numberFormat, showCurrencySymbol, formatDate, loading, error, exportBusy = false, onExport, onVoucherClick, onPartyClick, onLedgerClick, onRetry, onBack, onDashboard }: Props) {
  const [viewMode, setViewMode] = React.useState<ViewMode>("voucher");
  const [directionFilter, setDirectionFilter] = React.useState<DirectionFilter>("both");
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const query = searchQuery.trim().toLocaleLowerCase();
  const searchFiltered = rows.filter((row) => !query || [row.voucherNumber ?? "", row.voucherType, row.party?.name ?? "", row.account.code, row.account.name, row.rule?.code ?? "", row.rule?.name ?? "", row.rule?.calculationBase ?? ""].some((part) => part.toLocaleLowerCase().includes(query)));
  const filteredRows = searchFiltered.filter((row) => directionFilter === "both" || (directionFilter === "payable" ? row.direction === "withheld_by_company" : row.direction === "withheld_from_company"));
  const payableCents = rows.filter((row) => row.direction === "withheld_by_company").reduce((sum, row) => sum + cents(row.amount), 0);
  const receivableCents = rows.filter((row) => row.direction === "withheld_from_company").reduce((sum, row) => sum + cents(row.amount), 0);
  const netCents = payableCents - receivableCents;
  const formatMoney = (value: number) => money(value, currencySymbol, numberFormat, showCurrencySymbol);

  const aggregateRows = React.useMemo<Aggregate[]>(() => {
    const grouped = new Map<string, Aggregate>();
    for (const row of filteredRows) {
      if (!row.direction) continue;
      const id = viewMode === "party" ? row.party?.id ?? null : row.account.id;
      const label = viewMode === "party" ? row.party?.name ?? "Unassigned Party" : row.account.name;
      const key = `${id ?? "unassigned"}:${row.direction}`;
      const aggregate = grouped.get(key) ?? { key, label, id, direction: row.direction, entries: 0, baseCents: 0, amountCents: 0, outstandingCents: 0, rules: new Set<string>() };
      aggregate.entries += 1;
      aggregate.baseCents += cents(row.base);
      aggregate.amountCents += cents(row.amount);
      aggregate.outstandingCents += cents(outstandingValue(row));
      if (row.rule) aggregate.rules.add(row.rule.name);
      grouped.set(key, aggregate);
    }
    return [...grouped.values()].sort((a, b) => a.label.localeCompare(b.label) || a.direction.localeCompare(b.direction));
  }, [filteredRows, viewMode]);

  const voucherColumns = ["Date", "Voucher Number", "Party", "Withholding Account", "TDS Rule", "Direction", "Taxable Base", "Rate", "TDS Amount", "Outstanding"];
  const aggregateColumns = [viewMode === "party" ? "Party" : "Withholding Account", "Direction", "Vouchers", "TDS Base", "TDS Amount", "Outstanding", "TDS Rules"];
  const exportRows = viewMode === "voucher"
    ? [voucherColumns, ...filteredRows.map((row) => [formatDate(row.date, row.dateBs), row.voucherNumber ?? row.voucherId, row.party?.name ?? "—", `${row.account.code} · ${row.account.name}`, row.rule ? `${row.rule.code} · ${row.rule.name}` : "—", directionLabel(row.direction), formatMoney(amountValue(row.base)), row.rule ? `${row.rule.rate}%` : "—", formatMoney(amountValue(row.amount)), formatMoney(outstandingValue(row))])]
    : [aggregateColumns, ...aggregateRows.map((row) => [row.label, directionLabel(row.direction), String(row.entries), formatMoney(row.baseCents / 100), formatMoney(row.amountCents / 100), formatMoney(row.outstandingCents / 100), [...row.rules].join(", ")])];

  return <main className="space-y-5">
    <div className="space-y-4"><div className="print:hidden"><ReportsBackButton onBack={onBack} onDestination={onDashboard} reportCategory="Taxation and Compliance" /></div><header className="flex flex-wrap items-center justify-between gap-4 print:hidden"><div className="flex min-w-0 items-center gap-3"><ReportPageIcon icon={FileMinus2} reportId="tds-register" /><div><h1 className="text-2xl font-bold tracking-tight text-foreground">TDS Register</h1><p className="mt-1 text-sm text-muted-foreground">Review withholding recorded on posted vouchers by voucher, party, or account.</p></div></div><div className="flex items-center gap-2"><Button type="button" variant="outline" disabled={loading} onClick={() => window.print()}><Printer className="mr-2 h-4 w-4" />Print</Button><DropdownMenu><DropdownMenuTrigger asChild><Button type="button" disabled={loading || exportBusy}>{exportBusy ? "Exporting..." : "Export"}<Download className="ml-2 h-4 w-4" /><ChevronDown className="ml-1 h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end" width={180}><DropdownMenuItem onClick={() => void onExport("pdf", exportRows)}><FileDown className="mr-2 h-4 w-4" />PDF</DropdownMenuItem><DropdownMenuItem onClick={() => void onExport("xlsx", exportRows)}><FileSpreadsheet className="mr-2 h-4 w-4" />Excel</DropdownMenuItem><DropdownMenuItem onClick={() => void onExport("csv", exportRows)}><FileDown className="mr-2 h-4 w-4" />CSV</DropdownMenuItem></DropdownMenuContent></DropdownMenu></div></header></div>
    <div className="print:hidden">{React.isValidElement(filterBar) ? React.cloneElement(filterBar as React.ReactElement<{ inlineActions?: React.ReactNode }>, { inlineActions: <Button type="button" variant="outline" onClick={() => setSettingsOpen(true)} className="h-9 shrink-0 gap-2 rounded-xl"><SlidersHorizontal className="h-4 w-4 text-primary" />Filter Settings</Button> }) : filterBar}</div>
    <div className="flex flex-wrap items-center gap-2 print:hidden" role="group" aria-label="TDS direction"><span className="mr-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">Show</span>{([ ["both", "Both"], ["payable", "TDS Payable"], ["receivable", "TDS Receivable"] ] as const).map(([value, label]) => <button key={value} type="button" onClick={() => setDirectionFilter(value)} aria-pressed={directionFilter === value} className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${directionFilter === value ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-muted/50"}`}>{label}</button>)}</div>
    {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"><span>{error}</span><Button type="button" variant="outline" disabled={loading} onClick={onRetry}>Retry</Button></div>}
    {loading && rows.length === 0 ? <ReportLoadingSkeleton label="TDS register" columns={10} summaryCards={3} /> : null}
    {!loading || rows.length > 0 ? <>
      <section aria-label="TDS period totals" className="grid gap-3 sm:grid-cols-3"><SummaryCard title="TDS Payable · Period" value={formatMoney(payableCents / 100)} tone="amber" /><SummaryCard title="TDS Receivable · Period" value={formatMoney(receivableCents / 100)} tone="blue" /><SummaryCard title={netCents >= 0 ? "Net TDS Payable · Period" : "Net TDS Receivable · Period"} value={formatMoney(Math.abs(netCents) / 100)} tone={netCents >= 0 ? "green" : "blue"} /></section>
      <section aria-label="TDS register details" className="overflow-hidden rounded-2xl border border-border/60 bg-card shadow-xl shadow-foreground/5"><div className="border-b border-border/60 px-5 py-4"><h2 className="font-semibold">{viewMode === "voucher" ? "Voucher TDS Details" : viewMode === "party" ? "TDS by Party" : "TDS by Account"}</h2><p className="mt-1 text-sm text-muted-foreground">{viewMode === "voucher" ? `${filteredRows.length} withholding entries` : `${aggregateRows.length} ${viewMode === "party" ? "party" : "account"} balances`} · {showCurrencySymbol ? currencySymbol : ""}</p></div>{viewMode === "voucher" ? filteredRows.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">No TDS entries match these filters.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[1240px] text-left text-sm"><thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground"><tr>{voucherColumns.map((column) => <th key={column} className={["Taxable Base", "Rate", "TDS Amount", "Outstanding"].includes(column) ? "px-4 py-3 text-right" : "px-4 py-3"}>{column}</th>)}</tr></thead><tbody>{filteredRows.map((row) => <tr key={row.id} role="link" tabIndex={0} onClick={() => onVoucherClick(row.voucherId)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onVoucherClick(row.voucherId); } }} className="cursor-pointer border-t border-border hover:bg-muted/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"><td className="whitespace-nowrap px-4 py-3 tabular-nums">{formatDate(row.date, row.dateBs)}</td><td className="px-4 py-3 font-semibold text-primary">{row.voucherNumber ?? row.voucherId}</td><td className="px-4 py-3">{row.party ? <button type="button" onClick={(event) => { event.stopPropagation(); onPartyClick(row.party!.id); }} className="text-left hover:text-primary hover:underline">{row.party.name}</button> : "—"}</td><td className="px-4 py-3"><button type="button" onClick={(event) => { event.stopPropagation(); onLedgerClick(row.account.id); }} className="text-left hover:text-primary hover:underline">{row.account.code} · {row.account.name}</button></td><td className="px-4 py-3"><div className="font-medium">{row.rule?.code ?? "—"} · {row.rule?.name ?? "No rule"}</div><div className="text-xs text-muted-foreground">{row.rule?.calculationBase ?? ""}</div></td><td className="px-4 py-3">{directionLabel(row.direction)}</td><td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{formatMoney(amountValue(row.base))}</td><td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{row.rule ? `${row.rule.rate}%` : "—"}</td><td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums">{formatMoney(amountValue(row.amount))}</td><td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{formatMoney(outstandingValue(row))}</td></tr>)}</tbody></table></div> : aggregateRows.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">No TDS balances match these filters.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground"><tr>{aggregateColumns.map((column) => <th key={column} className={["TDS Base", "TDS Amount", "Outstanding"].includes(column) ? "px-4 py-3 text-right" : "px-4 py-3"}>{column}</th>)}</tr></thead><tbody>{aggregateRows.map((row) => <tr key={row.key} className="border-t border-border hover:bg-muted/20"><td className="px-4 py-3 font-semibold">{viewMode === "party" && row.id ? <button type="button" onClick={() => onPartyClick(row.id!)} className="text-left text-primary hover:underline">{row.label}</button> : viewMode === "account" && row.id ? <button type="button" onClick={() => onLedgerClick(row.id!)} className="text-left text-primary hover:underline">{row.label}</button> : row.label}</td><td className="px-4 py-3">{directionLabel(row.direction)}</td><td className="px-4 py-3 tabular-nums">{row.entries}</td><td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{formatMoney(row.baseCents / 100)}</td><td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums">{formatMoney(row.amountCents / 100)}</td><td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{formatMoney(row.outstandingCents / 100)}</td><td className="px-4 py-3 text-muted-foreground">{[...row.rules].join(", ") || "—"}</td></tr>)}</tbody></table></div>}</section>
      <p className="text-xs text-muted-foreground">TDS amounts reflect withholding entries recorded on posted vouchers. Outstanding payable balances may be reduced by posted remittance allocations.</p>
    </> : null}
    {settingsOpen && <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6"><button aria-label="Close filter settings" onClick={() => setSettingsOpen(false)} className="absolute inset-0 bg-black/50 backdrop-blur-sm" /><section role="dialog" aria-modal="true" aria-label="TDS register filter settings" className="relative z-[101] w-full max-w-lg overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"><header className="flex items-center justify-between border-b border-border px-5 py-4"><div><h2 className="text-lg font-semibold">Filter Settings</h2><p className="text-sm text-muted-foreground">Choose how TDS activity is grouped.</p></div><button type="button" onClick={() => setSettingsOpen(false)} aria-label="Close"><X className="h-5 w-5" /></button></header><div className="space-y-5 p-5"><fieldset><legend className="mb-2 text-sm font-semibold">View by</legend><div className="grid gap-2 sm:grid-cols-3">{([ ["voucher", "Vouchers"], ["party", "Parties"], ["account", "Accounts"] ] as const).map(([value, label]) => <button key={value} type="button" onClick={() => setViewMode(value)} aria-pressed={viewMode === value} className={`rounded-xl border px-3 py-3 text-sm font-semibold ${viewMode === value ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-muted/40"}`}>{label}</button>)}</div></fieldset><fieldset><legend className="mb-2 text-sm font-semibold">TDS direction</legend><div className="grid gap-2 sm:grid-cols-3">{([ ["both", "Both"], ["payable", "Payable"], ["receivable", "Receivable"] ] as const).map(([value, label]) => <button key={value} type="button" onClick={() => setDirectionFilter(value)} aria-pressed={directionFilter === value} className={`rounded-xl border px-3 py-3 text-sm font-semibold ${directionFilter === value ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-muted/40"}`}>{label}</button>)}</div></fieldset></div><footer className="border-t border-border p-4 text-right"><Button type="button" onClick={() => setSettingsOpen(false)}>Done</Button></footer></section></div>}
  </main>;
}
