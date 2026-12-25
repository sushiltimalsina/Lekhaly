import * as React from "react";
import { ArrowLeftRight, Download, History, Landmark, Printer, TrendingDown, TrendingUp, Wallet, ChevronDown } from "lucide-react";
import { formatReportAmount, type ReportMetadata } from "./document-register-report";
import { ReportPageIcon } from "../report-page-icon";
import { getReportCategoryTheme } from "../../lib/report-category-themes";
import { useReportDownload } from "./report-download";
import { Button } from "./button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./dropdown-menu";
import { ReportLoadingSkeleton } from "./report-loading-skeleton";

export type AccountSummaryQuery = {
  from?: string;
  to?: string;
  page: number;
  pageSize: number;
};

export type AccountSummaryExportQuery = { from?: string; to?: string; format: "csv" | "xlsx" | "pdf" };
export type AccountSummaryExportFile = { contentBase64: string; contentType: string; fileName: string };

export type AccountSummaryResponse = {
  metadata: ReportMetadata;
  mode: "opening" | "cash-bank";
  groupId: null;
  rows: Array<{
    account: {
      id: string;
      code: string;
      name: string;
      type: string;
      parentId: string | null;
      controlPurpose: string | null;
      isGroup: boolean;
      isPostable: boolean;
    };
    openingBalance: string;
    debit: string;
    credit: string;
    closingBalance: string;
  }>;
  pagination: { page: number; pageSize: number; total: number };
  totals: { openingBalance: string; debit: string; credit: string; closingBalance: string; openingDebit: string; openingCredit: string; closingDebit: string; closingCredit: string };
};

type Props = {
  mode: AccountSummaryResponse["mode"];
  data: AccountSummaryResponse | null;
  filters: AccountSummaryQuery;
  loading: boolean;
  error: string | null;
  currencySymbol?: string;
  formatDate?: (value: string) => string;
  dateFilterBar?: (onChange: (range: { from?: string; to?: string }) => void) => React.ReactNode;
  onFilterChange: (filters: AccountSummaryQuery) => void;
  onDateRangeChange?: (range: { from?: string; to?: string }) => void;
  onApply: () => void;
  onRetry: () => void;
  onPageChange: (page: number) => void;
  onPrint: () => void;
  exportReport?: (query: AccountSummaryExportQuery, stepUpToken?: string) => Promise<AccountSummaryExportFile>;
  authorizeExport?: (body: { code: string }) => Promise<{ stepUpToken: string }>;
  accountLedgerPath?: (accountId: string, from?: string | null, to?: string | null) => string;
  headerNavigation?: React.ReactNode;
};

function amount(value: string, symbol: string) {
  const numeric = Number(value || 0);
  const formatted = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(numeric));
  return `${numeric < 0 ? "(" : ""}${symbol ? `${symbol} ` : ""}${formatted}${numeric < 0 ? ")" : ""}`;
}

function BalanceTotalsPanel({ title, debit, credit, currency, tone = "blue" }: { title: string; debit: string; credit: string; currency: string; tone?: "blue" | "violet" }) {
  const toneClass = tone === "violet" ? "border-violet-500/30 bg-violet-500/5" : "border-blue-500/30 bg-blue-500/5";
  return <article className={`rounded-2xl border p-4 ${toneClass}`}><h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3><div className="mt-3 grid grid-cols-2 gap-3"><div className="rounded-xl bg-background/70 px-3 py-2"><div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">Debit</div><div className="mt-1 font-mono text-lg font-semibold tabular-nums text-foreground">{amount(debit, currency)}</div></div><div className="rounded-xl bg-background/70 px-3 py-2"><div className="text-[11px] font-semibold uppercase tracking-wide text-rose-700 dark:text-rose-400">Credit</div><div className="mt-1 font-mono text-lg font-semibold tabular-nums text-foreground">{amount(credit, currency)}</div></div></div></article>;
}

export function AccountSummaryReport({
  mode, data, filters, loading, error, currencySymbol, formatDate, dateFilterBar, onFilterChange, onDateRangeChange,
  onApply, onRetry, onPageChange, onPrint, exportReport, authorizeExport, accountLedgerPath, headerNavigation
}: Props) {
  const isOpeningBalance = mode === "opening";
  const [balanceView, setBalanceView] = React.useState<"both" | "opening" | "closing">("both");
  const title = isOpeningBalance ? "Opening & Closing Balance Report" : "Cash & Bank Movement Summary";
  const reportTheme = getReportCategoryTheme(isOpeningBalance ? "opening-balances" : "cash-bank-movements");
  const currency = currencySymbol || data?.metadata.currency || "";
  const exportAction = useReportDownload<AccountSummaryExportQuery>(
    (query, token) => exportReport ? exportReport(query, token) : Promise.reject(new Error("Export Is Unavailable.")),
    authorizeExport ?? (async () => { throw new Error("Export Authorization Is Unavailable."); })
  );
  const totalCards = [
    { label: "Opening Balance", value: data?.totals.openingBalance ?? "0", icon: Wallet, tone: "blue" },
    { label: "Period Debit", value: data?.totals.debit ?? "0", icon: TrendingUp, tone: "green" },
    { label: "Period Credit", value: data?.totals.credit ?? "0", icon: TrendingDown, tone: "red" },
    { label: "Closing Balance", value: data?.totals.closingBalance ?? "0", icon: Landmark, tone: "violet" },
  ] as const;
  const shownTotalCards = isOpeningBalance
    ? [{ ...totalCards[0], label: "Total Opening Balance" }, { ...totalCards[3], label: "Total Closing Balance" }]
    : totalCards;

  return (
    <main className="w-full min-w-0 max-w-full space-y-6 overflow-visible">
      <header className="relative z-40 flex w-full min-w-0 flex-wrap items-start gap-4 overflow-visible print:hidden">
        {headerNavigation && <div className="order-first w-full">{headerNavigation}</div>}
        <div className="flex min-w-0 flex-1 items-center gap-3"><ReportPageIcon icon={isOpeningBalance ? History : ArrowLeftRight} size="card" reportId={isOpeningBalance ? "opening-balances" : "cash-bank-movements"} /><div className="min-w-0 flex-1"><h1 className="text-2xl font-semibold text-foreground" style={reportTheme ? { color: reportTheme.background } : undefined}>{title}</h1><p className="mt-1 max-w-3xl text-sm text-muted-foreground">{isOpeningBalance ? "Opening General Ledger Balances By Postable Account Immediately Before The Selected Period." : "Shows Opening Balances, Posted Cash And Bank Movements During The Selected Period, And Closing Balances By Ledger. Draft And Unposted Vouchers Are Excluded."}</p></div></div>
        <div className="ml-auto flex shrink-0 justify-end gap-2"><Button variant="outline" disabled={!data || loading} onClick={onPrint}><Printer className="mr-2 h-4 w-4" />Print</Button>{exportReport && <DropdownMenu><DropdownMenuTrigger asChild><Button disabled={!data || loading || exportAction.busy}><Download className="mr-2 h-4 w-4" />{exportAction.busy ? "Exportingâ€¦" : "Export"}<ChevronDown className="ml-2 h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end" width={180}>{([ ["pdf", "PDF"], ["xlsx", "Excel"], ["csv", "CSV"] ] as const).map(([format, label]) => <DropdownMenuItem key={format} onClick={() => void exportAction.download({ from: filters.from, to: filters.to, format })}>{label}</DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu>}</div>
      </header>

      <section className="flex w-full min-w-0 max-w-full flex-wrap items-center gap-4 overflow-visible rounded-2xl border border-border bg-card p-3 print:hidden">
        <div className="min-w-0 flex-1">{dateFilterBar?.((range) => onDateRangeChange?.(range))}</div>
        {isOpeningBalance && <div role="group" aria-label="Balance columns to show" className="grid min-w-[270px] grid-cols-3 gap-1 rounded-xl border border-border bg-muted/50 p-1">{([{ value: "both", label: "Both" }, { value: "opening", label: "Opening" }, { value: "closing", label: "Closing" }] as const).map((option) => <button key={option.value} type="button" aria-pressed={balanceView === option.value} onClick={() => setBalanceView(option.value)} className={`rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${balanceView === option.value ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-background hover:text-foreground"}`}>{option.label}</button>)}</div>}
      </section>

      {error && <section role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"><span>{error}</span><button type="button" onClick={onRetry} disabled={loading} className="rounded-lg border border-current px-3 py-1.5 disabled:opacity-60">Retry</button></section>}
      {loading && !data && <ReportLoadingSkeleton label={isOpeningBalance ? "opening balances" : "cash and bank movements"} columns={isOpeningBalance ? 4 : 6} summaryCards={isOpeningBalance ? 2 : 4} />}

      {isOpeningBalance && <section aria-label="Opening And Closing Balance Totals" className="grid w-full min-w-0 max-w-full gap-3 sm:grid-cols-2">
        <BalanceTotalsPanel title="Total Opening Balance" debit={data?.totals.openingDebit ?? "0"} credit={data?.totals.openingCredit ?? "0"} currency={currency} />
        <BalanceTotalsPanel title="Total Closing Balance" debit={data?.totals.closingDebit ?? "0"} credit={data?.totals.closingCredit ?? "0"} currency={currency} tone="violet" />
      </section>}

      {data && <>
        {!isOpeningBalance && <section aria-label="Cash And Bank Movement Totals" className="grid w-full min-w-0 max-w-full gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {shownTotalCards.map(({ label, value, icon: Icon, tone }) => <article key={label} className={`rounded-2xl border p-4 ${tone === "green" ? "border-emerald-500/30 bg-emerald-500/5" : tone === "red" ? "border-rose-500/30 bg-rose-500/5" : tone === "blue" ? "border-blue-500/30 bg-blue-500/5" : "border-violet-500/30 bg-violet-500/5"}`}><div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-muted-foreground"><span>{label}</span><Icon className="h-4 w-4" /></div><div className="mt-3 text-xl font-semibold tabular-nums text-foreground">{amount(value, currency)}</div></article>)}
        </section>}

        <section className="w-full min-w-0 max-w-full overflow-hidden rounded-2xl border border-border bg-card">
          <div className="border-b border-border px-5 py-5 text-center"><div className="text-lg font-semibold">{data.metadata.companyName}</div><h2 className="mt-1 text-xl font-semibold">{title}</h2><p className="mt-1 text-sm text-muted-foreground">For the period of {data.metadata.from ? (formatDate?.(data.metadata.from) ?? data.metadata.from) : "the beginning"} to {data.metadata.to ? (formatDate?.(data.metadata.to) ?? data.metadata.to) : "the current date"}</p><p className="mt-2 text-xs text-muted-foreground">{isOpeningBalance ? `Opening and closing balances by postable account · Amounts in ${currency}` : `Company-wide posted cash and bank ledger movements · Amounts in ${currency}`}</p></div>
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border px-5 py-4"><div><h2 className="font-semibold">{isOpeningBalance ? "Account Opening And Closing Balances" : "Cash And Bank Account Activity"}</h2><p className="text-sm text-muted-foreground">{isOpeningBalance ? "Opening balance before the period and closing balance after posted activity for each account." : "Opening Balance, Posted Debits And Credits, And Closing Balance For Each Cash Or Bank Ledger."}</p></div><p className="text-sm font-semibold text-muted-foreground">{data.pagination.total} Accounts</p></div>
          {data.rows.length === 0 ? <p className="p-6 text-sm text-muted-foreground">{isOpeningBalance ? "No Opening Or Closing Balances Were Returned For This Period." : "No Configured Cash Or Bank Accounts Were Returned For This Period."}</p> : <div className="overflow-x-auto"><table className="w-full min-w-[920px] text-left text-sm"><thead className="bg-muted/40 text-xs font-bold uppercase tracking-wider text-muted-foreground"><tr><th className="px-5 py-3">Account</th><th className="px-4 py-3">Ledger Type</th>{(!isOpeningBalance || balanceView !== "closing") && <th className="px-4 py-3 text-right">Opening Balance</th>}{!isOpeningBalance && <><th className="px-4 py-3 text-right text-emerald-600">Period Debit</th><th className="px-4 py-3 text-right text-red-500">Period Credit</th></>}{(!isOpeningBalance || balanceView !== "opening") && <th className="px-5 py-3 text-right">Closing Balance</th>}</tr></thead><tbody>{data.rows.map((row) => <tr key={row.account.id} className="border-t border-border transition-colors hover:bg-muted/20"><td className="px-5 py-3">{accountLedgerPath ? <a href={accountLedgerPath(row.account.id, data.metadata.from, data.metadata.to)} className="font-semibold text-primary hover:underline" title={`Open Ledger For ${row.account.code} ${row.account.name}`}><span>{row.account.code}</span><span className="mx-2 text-muted-foreground">·</span>{row.account.name}</a> : <><span className="font-semibold">{row.account.code}</span><span className="mx-2 text-muted-foreground">·</span>{row.account.name}</>}</td><td className="px-4 py-3 capitalize">{row.account.controlPurpose ?? row.account.type}</td>{(!isOpeningBalance || balanceView !== "closing") && <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">{amount(row.openingBalance, currency)}</td>}{!isOpeningBalance && <><td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-emerald-600">{amount(row.debit, currency)}</td><td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-red-500">{amount(row.credit, currency)}</td></>}{(!isOpeningBalance || balanceView !== "opening") && <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums">{amount(row.closingBalance, currency)}</td>}</tr>)}</tbody>{!isOpeningBalance && <tfoot className="border-t-2 border-border bg-muted/30"><tr className="font-bold"><td className="px-5 py-3" colSpan={2}>Total</td>{(!isOpeningBalance || balanceView !== "closing") && <td className="px-4 py-3 text-right font-mono tabular-nums">{amount(data.totals.openingBalance, currency)}</td>}{!isOpeningBalance && <><td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-600">{amount(data.totals.debit, currency)}</td><td className="px-4 py-3 text-right font-mono tabular-nums text-red-500">{amount(data.totals.credit, currency)}</td></>}{(!isOpeningBalance || balanceView !== "opening") && <td className="px-5 py-3 text-right font-mono tabular-nums">{amount(data.totals.closingBalance, currency)}</td>}</tr></tfoot>}</table></div>}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border p-4 text-sm print:hidden"><span className="text-muted-foreground">Page {data.pagination.page} Of {Math.max(1, Math.ceil(data.pagination.total / data.pagination.pageSize))} Â· {data.pagination.total} Accounts</span><div className="flex gap-2"><Button variant="outline" size="sm" onClick={() => onPageChange(data.pagination.page - 1)} disabled={loading || data.pagination.page <= 1}>Previous</Button><Button variant="outline" size="sm" onClick={() => onPageChange(data.pagination.page + 1)} disabled={loading || data.pagination.page * data.pagination.pageSize >= data.pagination.total}>Next</Button></div></div>
        </section>
      </>}
      {isOpeningBalance && <section aria-label="Opening and closing balance totals at report end" className="grid gap-3 border-t border-border pt-4 sm:grid-cols-2"><BalanceTotalsPanel title="Total Opening Balance" debit={data?.totals.openingDebit ?? "0"} credit={data?.totals.openingCredit ?? "0"} currency={currency} /><BalanceTotalsPanel title="Total Closing Balance" debit={data?.totals.closingDebit ?? "0"} credit={data?.totals.closingCredit ?? "0"} currency={currency} tone="violet" /></section>}
      {exportAction.feedback}
    </main>
  );
}
