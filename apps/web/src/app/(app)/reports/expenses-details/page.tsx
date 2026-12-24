"use client";

import * as React from "react";
import { ChevronDown, Download, LayoutDashboard, Printer, ReceiptText, TrendingDown, TrendingUp, Scale } from "lucide-react";
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, ReportPageIcon, ReportsBackButton, getReportCategoryTheme, useReportDownload } from "@lekhaly/ui";
import { useRouter } from "next/navigation";
import AdvancedFilterBar, { type FilterValueState } from "@/components/app/advanced-filter-bar";
import { exportExpenseDetails, getProfitLoss } from "@/lib/api/reports";
import { stepUp } from "@/lib/api/auth";
import { getCurrencySettings, subscribeUi } from "@/lib/store/ui";
import { useDateFormat } from "@/lib/date-format";
import { adToBs } from "@/lib/dates/convert";

type ExpenseRow = { id: string; code: string; name: string; amount: number; share: number; side: "income" | "expense"; category: string; segment: "direct" | "indirect" };
const filterDate = (value: Date | null | undefined) => value ? `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}` : undefined;
const money = (value: number, symbol: string) => `${symbol ? `${symbol} ` : ""}${new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)}`;

export default function ExpensesDetailsPage() {
  const router = useRouter();
  const reportTheme = getReportCategoryTheme("expenses-details");
  const { dateFormat } = useDateFormat();
  const [currency, setCurrency] = React.useState(() => getCurrencySettings().currencySymbol);
  const [range, setRange] = React.useState<{ from?: string; to?: string }>({});
  const [rows, setRows] = React.useState<ExpenseRow[]>([]);
  const [companyName, setCompanyName] = React.useState("");
  const [total, setTotal] = React.useState(0);
  const [totalIncome, setTotalIncome] = React.useState(0);
  const [directIncome, setDirectIncome] = React.useState(0);
  const [indirectIncome, setIndirectIncome] = React.useState(0);
  const [directExpenses, setDirectExpenses] = React.useState(0);
  const [indirectExpenses, setIndirectExpenses] = React.useState(0);
  const [netResult, setNetResult] = React.useState(0);
  const [show, setShow] = React.useState<"both" | "income" | "expense">("both");
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const exportAction = useReportDownload<{ from?: string; to?: string; view: "both" | "income" | "expense"; format: "csv" | "xlsx" | "pdf" }>(exportExpenseDetails, stepUp);
  React.useEffect(() => subscribeUi((settings) => setCurrency(settings.currencySymbol)), []);
  const formatDate = React.useCallback((value: string) => dateFormat === "bs" ? adToBs(value.slice(0, 10)).replace(/-/g, "/") : new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" }), [dateFormat]);
  const load = React.useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const result = await getProfitLoss({ from: range.from, to: range.to });
      const expenseTotal = result.rows.filter((row) => row.type === "expense").reduce((sum, row) => sum + Number(row.amount || 0), 0);
      const incomeTotal = result.rows.filter((row) => row.type === "income").reduce((sum, row) => sum + Number(row.amount || 0), 0);
      const categoryFor = (row: typeof result.rows[number]) => {
        if (row.section === "cogs") return "Cost Of Sales (COGS)";
        if (row.section === "finance-costs") return "Finance Costs";
        if (row.section === "tax") return "Income Tax Expense";
        const group = row.groupName?.trim();
        if (group && !/^(income|expense|expenses|other income)$/i.test(group)) return group;
        return row.type === "income" ? (row.section === "other-income" ? "Other Income" : "Operating Income") : "Indirect Expenses";
      };
      const allRows = result.rows.map((row) => ({ id: row.accountId, code: row.accountCode, name: row.name, amount: Number(row.amount || 0), share: (row.type === "income" ? incomeTotal : expenseTotal) > 0 ? Number(row.amount) * 100 / (row.type === "income" ? incomeTotal : expenseTotal) : 0, side: row.type, category: categoryFor(row), segment: (row.type === "income" ? row.section === "income" : row.section === "cogs") ? "direct" : "indirect" } as ExpenseRow));
      setCompanyName(result.companyName ?? ""); setTotal(expenseTotal); setTotalIncome(incomeTotal); setNetResult(incomeTotal - expenseTotal);
      setDirectIncome(allRows.filter((row) => row.side === "income" && row.segment === "direct").reduce((sum, row) => sum + row.amount, 0));
      setIndirectIncome(allRows.filter((row) => row.side === "income" && row.segment === "indirect").reduce((sum, row) => sum + row.amount, 0));
      setDirectExpenses(allRows.filter((row) => row.side === "expense" && row.segment === "direct").reduce((sum, row) => sum + row.amount, 0));
      setIndirectExpenses(allRows.filter((row) => row.side === "expense" && row.segment === "indirect").reduce((sum, row) => sum + row.amount, 0));
      setRows(allRows.sort((a, b) => a.side.localeCompare(b.side) || a.category.localeCompare(b.category) || b.amount - a.amount));
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Could Not Load Income And Expense Details."); }
    finally { setLoading(false); }
  }, [range.from, range.to]);
  React.useEffect(() => { void load(); }, [load]);
  const visibleRows = rows.filter((row) => show === "both" || row.side === show);
  const groups = Array.from(new Set(visibleRows.map((row) => `${row.side}:${row.category}`))).map((key) => {
    const [side, title] = key.split(":") as ["income" | "expense", string];
    const groupRows = visibleRows.filter((row) => row.side === side && row.category === title);
    return { side, title, rows: groupRows, total: groupRows.reduce((sum, row) => sum + row.amount, 0) };
  });
  const sidePanels = (show === "both" ? ["income", "expense"] : [show]) as Array<"income" | "expense">;
  const reportTitle = show === "income" ? "Income Details" : show === "expense" ? "Expense Details" : "Income & Expense Details";
  const accountsTitle = show === "income" ? "Income Accounts" : show === "expense" ? "Expense Accounts" : "Income And Expense Accounts";
  const accountsDescription = show === "income" ? "Posted income activity grouped by accounting category." : show === "expense" ? "Posted direct and indirect expense activity grouped by accounting category." : "Posted income and expense activity grouped by accounting category.";
  const accountCountLabel = show === "income" ? "Income Accounts" : show === "expense" ? "Expense Accounts" : "Accounts";
  const periodLabel = range.from && range.to ? `${formatDate(range.from)} to ${formatDate(range.to)}` : range.from ? `${formatDate(range.from)} onward` : range.to ? `up to ${formatDate(range.to)}` : "Current Fiscal Year";
  const summaryCards = show === "income"
    ? [{ label: "Total Income", value: totalIncome, tone: "emerald", icon: TrendingUp }, { label: "Direct Income", value: directIncome, tone: "blue", icon: TrendingUp }, { label: "Indirect Income", value: indirectIncome, tone: "violet", icon: TrendingUp }]
    : show === "expense"
      ? [{ label: "Total Expenses", value: total, tone: "red", icon: TrendingDown }, { label: "Direct Expenses · COGS", value: directExpenses, tone: "amber", icon: TrendingDown }, { label: "Indirect Expenses", value: indirectExpenses, tone: "rose", icon: TrendingDown }]
      : [{ label: "Total Income", value: totalIncome, tone: "emerald", icon: TrendingUp }, { label: "Total Expenses", value: total, tone: "red", icon: TrendingDown }, { label: "Net Profit / (Loss)", value: netResult, tone: "violet", icon: Scale }];

  return <main className="w-full min-w-0 space-y-6 overflow-visible">
    <header className="relative z-40 flex flex-wrap items-start gap-4 print:hidden">
      <div className="order-first w-full">
        <ReportsBackButton onBack={() => window.history.length > 1 ? router.back() : router.push("/dashboard")} onDestination={() => router.push("/dashboard")} destinationLabel="Go to Dashboard" destinationIcon={LayoutDashboard} reportCategory="Accounting and Ledgers" />
      </div>
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <ReportPageIcon icon={ReceiptText} reportId="expenses-details" />
        <div>
          <h1 className="text-2xl font-semibold" style={reportTheme ? { color: reportTheme.background } : undefined}>{reportTitle}</h1>
          <p className="mt-1 text-sm text-muted-foreground">Posted Income, Cost Of Sales, And Operating Expenses By Account.</p>
        </div>
      </div>
      <div className="flex gap-2">
        <Button variant="outline" onClick={() => window.print()}><Printer className="mr-2 h-4 w-4" />Print</Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button disabled={loading || exportAction.busy}><Download className="mr-2 h-4 w-4" />{exportAction.busy ? "Exporting…" : "Export"}<ChevronDown className="ml-2 h-4 w-4" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" width={180}>{([["pdf", "PDF"], ["xlsx", "Excel"], ["csv", "CSV"]] as const).map(([format, label]) => <DropdownMenuItem key={format} onClick={() => void exportAction.download({ ...range, view: show, format })}>{label}</DropdownMenuItem>)}</DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
    <section className="flex flex-wrap items-center gap-4 rounded-2xl border border-border bg-card p-3 print:hidden"><div className="min-w-0 flex-1"><AdvancedFilterBar config={{ dateRange: { enabled: true, defaultRange: "this_year", allowCustom: true, allowComparison: false, rangeLabels: { this_year: "Current Fiscal Year" } }, search: { enabled: false }, filters: [], columns: [], theme: { accentColor: "blue", density: "comfortable", variant: "flat" } }} onChange={(state: FilterValueState) => { const next = { from: filterDate(state.dateRange?.from), to: filterDate(state.dateRange?.to) }; if (next.from !== range.from || next.to !== range.to) setRange(next); }} className="w-full border-none bg-transparent p-0 shadow-none" /></div><div role="group" aria-label="Show income or expenses" className="grid min-w-[290px] grid-cols-3 gap-1 rounded-xl border border-border bg-muted/50 p-1">{([{ value: "both", label: "Both" }, { value: "income", label: "Income" }, { value: "expense", label: "Expenses" }] as const).map((option) => <button key={option.value} type="button" aria-pressed={show === option.value} onClick={() => setShow(option.value)} className={`rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${show === option.value ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-background hover:text-foreground"}`}>{option.label}</button>)}</div></section>
    {error && <section role="alert" className="flex items-center justify-between rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"><span>{error}</span><button onClick={() => void load()} className="rounded-lg border border-current px-3 py-1.5">Retry</button></section>}
    <section aria-label="Income and expense totals" className="grid gap-3 sm:grid-cols-3">{summaryCards.map(({ label, value, tone, icon: Icon }) => <article key={label} className={`rounded-2xl border p-4 ${tone === "emerald" ? "border-emerald-500/30 bg-emerald-500/5 text-emerald-700 dark:text-emerald-400" : tone === "blue" ? "border-blue-500/30 bg-blue-500/5 text-blue-700 dark:text-blue-400" : tone === "violet" ? "border-violet-500/30 bg-violet-500/5 text-violet-700 dark:text-violet-400" : tone === "amber" ? "border-amber-500/30 bg-amber-500/5 text-amber-700 dark:text-amber-400" : tone === "rose" ? "border-rose-500/30 bg-rose-500/5 text-rose-700 dark:text-rose-400" : "border-red-500/30 bg-red-500/5 text-red-700 dark:text-red-400"}`}><div className="flex items-center justify-between text-sm font-semibold">{label}<Icon className="h-4 w-4" /></div><div className="mt-3 text-xl font-semibold tabular-nums">{money(value, currency)}</div></article>)}</section>
    <section className="space-y-4"><div className="rounded-2xl border border-border bg-card px-5 py-5 text-center"><div className="text-lg font-semibold">{companyName}</div><h2 className="mt-1 text-xl font-semibold">{reportTitle}</h2><p className="mt-1 text-sm text-muted-foreground">For the period of {periodLabel}</p></div><div className="flex items-end justify-between gap-3 px-1"><div><h2 className="font-semibold">{accountsTitle}</h2><p className="text-sm text-muted-foreground">{accountsDescription}</p></div><span className="text-sm text-muted-foreground">{visibleRows.length} {accountCountLabel}</span></div>
      {loading ? <div role="status" className="rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">Loading Income And Expense Details…</div> : visibleRows.length === 0 ? <div className="rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">No posted {show === "income" ? "income" : show === "expense" ? "expense" : "income or expense"} activity was found for this period.</div> : <div className={`grid gap-4 ${sidePanels.length === 2 ? "lg:grid-cols-2" : "grid-cols-1"}`}>{sidePanels.map((side) => <section key={side} className="space-y-3 rounded-2xl border border-border bg-card p-4"><h3 className={`font-semibold uppercase tracking-wide ${side === "income" ? "text-emerald-600" : "text-rose-600"}`}>{side === "income" ? "Income" : "Expenses"}</h3>{groups.filter((group) => group.side === side).map((group) => <section key={group.title} className={`overflow-hidden rounded-xl border bg-card ${group.side === "income" ? "border-emerald-500/30" : "border-rose-500/30"}`}><div className={`flex items-center justify-between border-b px-5 py-4 ${group.side === "income" ? "border-emerald-500/30 bg-emerald-500/5 text-emerald-700 dark:text-emerald-400" : "border-rose-500/30 bg-rose-500/5 text-rose-700 dark:text-rose-400"}`}><h3 className="font-semibold">{group.title}</h3><span className="text-sm font-semibold tabular-nums">{money(group.total, currency)}</span></div><div className="overflow-x-auto"><table className="w-full min-w-[560px] text-left text-sm"><thead className="bg-muted/40 text-xs font-bold uppercase tracking-wider text-muted-foreground"><tr><th className="px-5 py-3">Account</th><th className="px-4 py-3">Share Of {group.side === "income" ? "Income" : "Expenses"}</th><th className="px-5 py-3 text-right">Amount</th></tr></thead><tbody>{group.rows.map((row) => <tr key={row.id} className="border-t border-border hover:bg-muted/20"><td className="px-5 py-3"><a href={`/reports/ledger?accountId=${encodeURIComponent(row.id)}${range.from ? `&from=${encodeURIComponent(range.from)}` : ""}${range.to ? `&to=${encodeURIComponent(range.to)}` : ""}`} className="font-semibold text-primary hover:underline">{row.code} {"·"} {row.name}</a></td><td className="px-4 py-3"><div className="flex items-center gap-3"><div className="h-2 min-w-16 flex-1 overflow-hidden rounded-full bg-muted"><div className={`h-full rounded-full ${group.side === "income" ? "bg-emerald-500" : "bg-rose-500"}`} style={{ width: `${Math.min(100, Math.max(0, row.share))}%` }} /></div><span className="w-14 text-right tabular-nums">{row.share.toFixed(1)}%</span></div></td><td className={`px-5 py-3 text-right font-mono font-semibold tabular-nums ${group.side === "income" ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"}`}>{money(row.amount, currency)}</td></tr>)}</tbody></table></div></section>)}</section>)}</div>}</section>
    {exportAction.feedback}
  </main>;
}
