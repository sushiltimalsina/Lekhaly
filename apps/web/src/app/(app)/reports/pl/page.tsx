"use client";

import * as React from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import { MoneyText } from "@/components/app/money";
import AdvancedFilterBar, { type FilterValueState } from "@/components/app/advanced-filter-bar";
import { exportReport, getProfitLoss } from "@/lib/api/reports";
import { useDateFormat } from "@/lib/date-format";
import { Card, ReportPageIcon } from "@lekhaly/ui";
import { ArrowLeft, BarChart3 as ChartNoAxesCombined, Calculator, ChevronDown, ChevronRight, Download, FileText, Landmark, Printer, RefreshCw, TrendingDown, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";
import type { DateRangeKey } from "@/lib/dates/ranges";
import { adToBs } from "@/lib/dates/convert";
import type { ProfitLossReportResponse, ProfitLossReportRow } from "@lekhaly/ui";

type Row = {
  accountId?: string;
  accountCode?: string;
  groupName?: string;
  section?: string;
  kind?: ProfitLossReportRow["kind"];
  name?: string;
  amount?: number;
  prevAmount?: number; // For comparison
};

const ReportCurrency = React.createContext("NPR");

function revenuePercent(amount: number, revenue: number) {
  return revenue > 0 ? `${(amount / revenue * 100).toFixed(2)}%` : "—";
}

type ProfitLossSummary = {
  income: number;
  otherIncome: number;
  cogs: number;
  otherExpense: number;
  financeCosts: number;
  tax: number;
  totalExpenses: number;
  grossProfit: number;
  operatingProfit: number;
  profitBeforeTax: number;
  netProfit: number;
};

function toReportRows(response: ProfitLossReportResponse): Row[] {
  return response.rows.map((row) => {
    const amount = Number(row.amount);
    if (!Number.isFinite(amount)) throw new Error("Profit & loss report returned an invalid account amount");
    return {
      accountId: row.accountId,
      accountCode: row.accountCode,
      groupName: row.groupName,
      section: row.section,
      kind: row.kind,
      name: row.name,
      amount,
    };
  });
}

function toReportSummary(response: ProfitLossReportResponse): ProfitLossSummary {
  const amount = (value: string | number, label: string) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) throw new Error(`Profit & loss report returned an invalid ${label}`);
    return parsed;
  };
  return {
    income: amount(response.totalRevenue, "revenue total"),
    otherIncome: amount(response.otherIncome, "other income total"),
    cogs: amount(response.costOfSales, "cost of sales total"),
    otherExpense: amount(response.operatingExpenses, "operating expenses total"),
    financeCosts: amount(response.financeCosts, "finance costs total"),
    tax: amount(response.incomeTax, "income tax total"),
    totalExpenses: amount(response.totalExpense, "expense total"),
    grossProfit: amount(response.grossProfit, "gross profit"),
    operatingProfit: amount(response.operatingProfit, "operating profit"),
    profitBeforeTax: amount(response.profitBeforeTax, "profit before tax"),
    netProfit: amount(response.netProfit, "net profit"),
  };
}

function rowKey(row: Row) {
  return row.accountId
    ? `${row.accountId}:${row.kind ?? "account"}`
    : `${row.accountCode ?? ""}:${row.name ?? ""}:${row.section ?? ""}`;
}

function groupRows(items: Row[], fallbackTitle: string) {
  const groups = new Map<string, Row[]>();
  for (const item of items) {
    const title = item.groupName || fallbackTitle;
    const group = groups.get(title) ?? [];
    group.push(item);
    groups.set(title, group);
  }
  return Array.from(groups.entries());
}

function dateInputValue(date: Date | null) {
  if (!date) return "";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDateInput(value: string) {
  if (!value) return null;
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function periodDateLabel(date: Date | null, format: "ad" | "bs") {
  if (!date) return "—";
  if (format === "bs") return adToBs(dateInputValue(date)).replace(/-/g, "/");
  return date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

export default function ProfitLossPage() {
  const { dateFormat } = useDateFormat();
  const router = useRouter();

  const [from, setFrom] = React.useState<Date | null>(null);
  const [to, setTo] = React.useState<Date | null>(null);

  const [loading, setLoading] = React.useState(false);
  const [exporting, setExporting] = React.useState(false);
  const [rows, setRows] = React.useState<Row[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [viewMode, setViewMode] = React.useState<"horizontal" | "vertical">("vertical");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [isComparing, setIsComparing] = React.useState(false);
  const [period, setPeriod] = React.useState<DateRangeKey>("this_year");
  const [showPercent, setShowPercent] = React.useState(false);
  const [emptyPreview, setEmptyPreview] = React.useState(false);
  const [expandedSections, setExpandedSections] = React.useState<Set<string>>(
    () => new Set(["cost-of-sales", "operating-expenses"])
  );

  const [reportSummary, setReportSummary] = React.useState<{
    current: ProfitLossSummary;
    previous: ProfitLossSummary | null;
    metadata: ProfitLossReportResponse;
  } | null>(null);
  const requestId = React.useRef(0);
  const fiscalPeriod = period === "this_year" ? "current" : period === "previous_year" ? "previous" : undefined;
  const filters = fiscalPeriod
    ? { fiscalPeriod }
    : { from: dateInputValue(from) || undefined, to: dateInputValue(to) || undefined };
  const statementPeriod = reportSummary?.metadata.period;
  const displayFrom = statementPeriod ? parseDateInput(statementPeriod.from?.slice(0, 10) ?? "") : from;
  const displayTo = statementPeriod ? parseDateInput(statementPeriod.to?.slice(0, 10) ?? "") : to;
  const comparison = reportSummary?.metadata.comparisonPeriod;
  const comparing = isComparing && !!reportSummary?.previous;
  const currency = reportSummary?.metadata.currency ?? "NPR";

  async function run() {
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const res = await getProfitLoss(filters);
      let data = toReportRows(res);
      let previous: ProfitLossSummary | null = null;

      const priorPeriod = res.comparisonPeriod;
      if (isComparing && priorPeriod?.from && priorPeriod.to) {
        const prevRes = await getProfitLoss({
          from: priorPeriod.from.slice(0, 10),
          to: priorPeriod.to.slice(0, 10),
        });
        const prior = toReportRows(prevRes);
        previous = toReportSummary(prevRes);
        const previousByKey = new Map(prior.map((row) => [rowKey(row), row]));
        const currentKeys = new Set(data.map(rowKey));
        data = [
          ...data.map((row) => ({ ...row, prevAmount: previousByKey.get(rowKey(row))?.amount ?? 0 })),
          ...prior.filter((row) => !currentKeys.has(rowKey(row))).map((row) => ({
            ...row, amount: 0, prevAmount: row.amount,
          })),
        ];
      }

      if (id !== requestId.current) return;
      setRows(data);
      setReportSummary({ current: toReportSummary(res), previous, metadata: res });
    } catch (error) {
      if (id !== requestId.current) return;
      setError(error instanceof Error ? error.message : "Failed to load profit & loss");
      setRows([]);
      setReportSummary(null);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }

  React.useEffect(() => {
    run();
    return () => { requestId.current += 1; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, to, period, isComparing]);

  const incomeItems = rows.filter((row) => row.section === "income");
  const otherIncomeItems = rows.filter((row) => row.section === "other-income");
  const cogsItems = rows.filter((row) => row.section === "cogs");
  const otherExpenseItems = rows.filter((row) => row.section === "expense");
  const financeCostItems = rows.filter((row) => row.section === "finance-costs");
  const taxItems = rows.filter((row) => row.section === "tax");
  const normalizedSearch = searchQuery.trim().toLowerCase();
  const matchesSearch = (item: Row) =>
    `${item.accountCode ?? ""} ${item.name ?? ""} ${item.groupName ?? ""}`.toLowerCase().includes(normalizedSearch);

  const totals = {
    income: reportSummary?.current.income ?? 0,
    incomePrev: reportSummary?.previous?.income ?? 0,
    otherIncome: reportSummary?.current.otherIncome ?? 0,
    otherIncomePrev: reportSummary?.previous?.otherIncome ?? 0,
    cogs: reportSummary?.current.cogs ?? 0,
    cogsPrev: reportSummary?.previous?.cogs ?? 0,
    otherExpense: reportSummary?.current.otherExpense ?? 0,
    otherExpensePrev: reportSummary?.previous?.otherExpense ?? 0,
    financeCosts: reportSummary?.current.financeCosts ?? 0,
    financeCostsPrev: reportSummary?.previous?.financeCosts ?? 0,
    tax: reportSummary?.current.tax ?? 0,
    taxPrev: reportSummary?.previous?.tax ?? 0,
    totalExpenses: reportSummary?.current.totalExpenses ?? 0,
    totalExpensesPrev: reportSummary?.previous?.totalExpenses ?? 0,
    grossProfit: reportSummary?.current.grossProfit ?? 0,
    grossProfitPrev: reportSummary?.previous?.grossProfit ?? 0,
    operatingProfit: reportSummary?.current.operatingProfit ?? 0,
    operatingProfitPrev: reportSummary?.previous?.operatingProfit ?? 0,
    profitBeforeTax: reportSummary?.current.profitBeforeTax ?? 0,
    profitBeforeTaxPrev: reportSummary?.previous?.profitBeforeTax ?? 0,
    netProfit: reportSummary?.current.netProfit ?? 0,
    netProfitPrev: reportSummary?.previous?.netProfit ?? 0,
  };

  const handlePrint = () => {
    flushSync(() => {
      setSearchQuery("");
      setEmptyPreview(false);
      setExpandedSections(new Set(reportSections.map((section) => section.key)));
    });
    try {
      window.print();
    } finally {
      setSearchQuery(searchQuery);
      setEmptyPreview(emptyPreview);
      setExpandedSections(expandedSections);
    }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const result: any = await exportReport({
        report: "profit-loss",
        format: "xlsx",
        ...filters,
        compare: comparing,
      });
      const binary = atob(result.contentBase64);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
      const url = URL.createObjectURL(new Blob([bytes], { type: result.contentType }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = result.fileName || "profit-loss.xlsx";
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (e: any) {
      setError(e?.message ?? "Could not export profit & loss.");
    } finally {
      setExporting(false);
    }
  };

  const reportSections = [
    { key: "revenue", title: "Revenue from Operations", items: incomeItems, total: totals.income, previous: totals.incomePrev },
    { key: "cost-of-sales", title: "Cost of Sales", items: cogsItems, total: totals.cogs, previous: totals.cogsPrev },
    { key: "operating-expenses", title: "Operating Expenses", items: otherExpenseItems, total: totals.otherExpense, previous: totals.otherExpensePrev },
    { key: "other-income", title: "Other Income", items: otherIncomeItems, total: totals.otherIncome, previous: totals.otherIncomePrev },
    { key: "finance-costs", title: "Finance Costs", items: financeCostItems, total: totals.financeCosts, previous: totals.financeCostsPrev },
    { key: "income-tax", title: "Income Tax Expense", items: taxItems, total: totals.tax, previous: totals.taxPrev },
  ];
  const allExpanded = reportSections.every((section) => expandedSections.has(section.key));
  const toggleAllSections = () => setExpandedSections(
    allExpanded ? new Set() : new Set(reportSections.map((section) => section.key))
  );
  const toggleSection = (key: string) => setExpandedSections((current) => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });
  const handleFilterChange = (filters: FilterValueState) => {
    setSearchQuery(filters.search ?? "");
    if (filters.dateRange) {
      const nextPeriod = filters.dateRange.key ?? "custom";
      setPeriod(nextPeriod);
      if (nextPeriod !== "this_year" && nextPeriod !== "previous_year") {
        setFrom((current) => dateInputValue(current) === dateInputValue(filters.dateRange?.from ?? null)
          ? current
          : filters.dateRange?.from ?? null);
        setTo((current) => dateInputValue(current) === dateInputValue(filters.dateRange?.to ?? null)
          ? current
          : filters.dateRange?.to ?? null);
      }
    }
    if (typeof filters.compare === "boolean") setIsComparing(filters.compare);
  };
  const openAccountLedger = (accountId: string) => {
    const params = new URLSearchParams({ accountId });
    if (statementPeriod?.from) params.set("from", statementPeriod.from);
    if (statementPeriod?.to) params.set("to", statementPeriod.to);
    router.push(`/reports/ledger?${params.toString()}`);
  };
  const handleBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) router.back();
    else router.push("/reports");
  };
  return (
    <ReportCurrency.Provider value={currency}>
    <div className="min-h-full space-y-5 bg-background pb-10 text-foreground">
      <header className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div className="space-y-3">
          <ProfitLossBackButton
            onBack={handleBack}
            onReports={() => router.push("/reports")}
          />
          <div>
            <h1 className="flex items-center gap-2 text-3xl font-semibold tracking-tight">
              <ReportPageIcon icon={ChartNoAxesCombined} />
              Profit &amp; Loss
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">Statement of financial performance</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Refresh report"
            title="Refresh report"
            onClick={() => void run()}
            disabled={loading}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-card transition-colors hover:bg-muted disabled:opacity-50"
          >
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
          </button>
          <button
            type="button"
            aria-label="Print report"
            title="Print report"
            onClick={handlePrint}
            disabled={loading || !reportSummary}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-card transition-colors hover:bg-muted"
          >
            <Printer className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => void handleExport()}
            disabled={exporting || loading || !reportSummary}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            {exporting ? "Exporting..." : "Export"}
          </button>
        </div>
      </header>

      <Card className="rounded-2xl border-border bg-card p-4 shadow-sm">
        <AdvancedFilterBar
          config={{
            search: { enabled: true, placeholder: "Search accounts..." },
            dateRange: {
              enabled: true,
              defaultRange: "this_year",
              allowCustom: true,
              allowComparison: true,
              rangeLabels: { this_year: "Current Fiscal Year", previous_year: "Previous Fiscal Year" },
            },
            filters: [],
            columns: [],
            theme: { accentColor: "blue", density: "comfortable", variant: "flat" },
          }}
          onChange={handleFilterChange}
          className="border-none bg-transparent p-0 shadow-none"
        />
      </Card>

      {error && (
        <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}

      <div className="grid min-w-0 grid-cols-[repeat(4,minmax(11rem,1fr))] gap-2.5 overflow-x-auto print:grid-cols-4 print:overflow-visible">
        <SummaryCard title="Net Revenue" value={totals.income} previous={totals.incomePrev} compare={comparing} detail="Revenue less returns and discounts" icon={TrendingUp} color="blue" showValue={!emptyPreview && reportSummary !== null} />
        <SummaryCard title="Gross Profit" value={totals.grossProfit} previous={totals.grossProfitPrev} compare={comparing} detail={`Gross margin: ${revenuePercent(totals.grossProfit, totals.income)}`} icon={Calculator} color="orange" showValue={!emptyPreview && reportSummary !== null} />
        <SummaryCard title="Total Expenses" value={totals.totalExpenses} previous={totals.totalExpensesPrev} compare={comparing} detail="Including cost of sales and tax" icon={TrendingDown} color="red" showValue={!emptyPreview && reportSummary !== null} />
        <SummaryCard title="Net Profit After Tax" value={totals.netProfit} previous={totals.netProfitPrev} compare={comparing} detail={`Net margin: ${revenuePercent(totals.netProfit, totals.income)}`} icon={Landmark} color="green" showValue={!emptyPreview && reportSummary !== null} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="inline-flex rounded-full bg-muted p-1">
          <button
            type="button"
            onClick={() => setViewMode("vertical")}
            className={cn("rounded-full px-4 py-1.5 text-sm font-semibold transition-colors", viewMode === "vertical" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
          >
            Vertical
          </button>
          <button
            type="button"
            onClick={() => setViewMode("horizontal")}
            className={cn("rounded-full px-4 py-1.5 text-sm font-semibold transition-colors", viewMode === "horizontal" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
          >
            Horizontal
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" checked={emptyPreview} onChange={(event) => setEmptyPreview(event.target.checked)} className="h-4 w-4 accent-primary" />
            Empty preview
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" checked={showPercent} onChange={(event) => setShowPercent(event.target.checked)} className="h-4 w-4 accent-primary" />
            % of revenue
          </label>
        </div>
      </div>

      <Card className={cn(
        "mx-auto overflow-hidden rounded-2xl border-border bg-card shadow-sm print:border-0 print:shadow-none",
        viewMode === "vertical" ? "max-w-5xl" : "max-w-7xl"
      )}>
        <div className="border-b border-border px-6 py-7 text-center sm:px-10">
          <h2 className="text-xl font-semibold tracking-tight">{reportSummary?.metadata.companyName ?? "Lekhaly"}</h2>
          <h3 className="mt-2 text-lg font-semibold">Statement of Profit or Loss</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {periodDateLabel(displayFrom, dateFormat)} – {periodDateLabel(displayTo, dateFormat)}
          </p>
          {comparing && comparison && (
            <p className="mt-1 text-sm text-muted-foreground">
              Comparative period {periodDateLabel(parseDateInput(comparison.from?.slice(0, 10) ?? ""), dateFormat)} – {periodDateLabel(parseDateInput(comparison.to?.slice(0, 10) ?? ""), dateFormat)}
            </p>
          )}
          {isComparing && reportSummary && !comparing && (
            <p className="mt-1 text-sm text-muted-foreground">No comparative period available</p>
          )}
          <p className="mt-1 text-sm text-muted-foreground">Amounts in {currency}</p>
        </div>

        <div className="px-4 sm:px-8">
          <div className="flex items-center justify-between border-b border-border py-3 text-sm">
            <button type="button" onClick={toggleAllSections} className="text-primary hover:underline">
              {allExpanded ? "Collapse all" : "Expand all"}
            </button>
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {comparing ? "Previous year / Current" : "Current"}
            </span>
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)_auto] border-b border-border py-3 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            <span>Particulars</span>
            <div className="flex gap-2 sm:gap-4">
              {comparing && <span className="w-36 shrink-0 text-right sm:w-40">Previous</span>}
              <span className="w-36 shrink-0 text-right sm:w-40">Current</span>
              {showPercent && <span className="w-20 text-right">% Revenue</span>}
            </div>
          </div>

          {emptyPreview ? (
            <div className="py-16 text-center text-sm text-muted-foreground">
              Empty preview is on. Turn it off to show posted account balances.
            </div>
          ) : (
            <>
              <div className={cn("divide-y divide-border/70", viewMode === "horizontal" && "grid gap-x-8 divide-y-0 md:grid-cols-2")}>
                {reportSections.map((section) => (
                  <React.Fragment key={section.key}>
                    <ReportSection
                      section={section}
                      matchesSearch={matchesSearch}
                      expanded={expandedSections.has(section.key)}
                      comparing={comparing}
                      showPercent={showPercent}
                      revenue={totals.income}
                      onToggle={() => toggleSection(section.key)}
                      onAccountClick={openAccountLedger}
                    />
                    {section.key === "cost-of-sales" && (
                      <StatementTotal label="Gross Profit" current={totals.grossProfit} previous={totals.grossProfitPrev} comparing={comparing} showPercent={showPercent} revenue={totals.income} tone="orange" />
                    )}
                    {section.key === "operating-expenses" && (
                      <StatementTotal label="Operating Profit" current={totals.operatingProfit} previous={totals.operatingProfitPrev} comparing={comparing} showPercent={showPercent} revenue={totals.income} />
                    )}
                    {section.key === "finance-costs" && (
                      <StatementTotal label="Profit Before Tax" current={totals.profitBeforeTax} previous={totals.profitBeforeTaxPrev} comparing={comparing} showPercent={showPercent} revenue={totals.income} />
                    )}
                    {section.key === "income-tax" && (
                      <StatementTotal label="Net Profit After Tax" current={totals.netProfit} previous={totals.netProfitPrev} comparing={comparing} showPercent={showPercent} revenue={totals.income} tone={totals.netProfit >= 0 ? "green" : "red"} />
                    )}
                  </React.Fragment>
                ))}
              </div>
            </>
          )}
        </div>
        <div className="border-t border-border px-6 py-4 text-center text-xs text-muted-foreground">
          Generated from posted ledger transactions · {periodDateLabel(displayFrom, dateFormat)} to {periodDateLabel(displayTo, dateFormat)}
        </div>
      </Card>
    </div>
    </ReportCurrency.Provider>
  );
}

type ReportSectionData = { key: string; title: string; items: Row[]; total: number; previous: number };

function ProfitLossBackButton({ onBack, onReports }: { onBack: () => void; onReports: () => void }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  return (
    <div
      ref={ref}
      className="relative inline-flex flex-col items-start"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={onBack}
        className="inline-flex h-9 items-center gap-2 rounded-full border border-slate-200 bg-white pl-3.5 pr-4 text-xs font-bold text-slate-800 shadow-sm transition-all hover:border-blue-500 hover:bg-blue-50 hover:text-blue-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-slate-200 dark:hover:border-blue-500 dark:hover:bg-blue-950/40 dark:hover:text-blue-400"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back
      </button>

      <div
        className={cn(
          "w-[220px] overflow-hidden transition-[max-height,opacity,transform] duration-300 ease-out",
          open ? "max-h-20 translate-y-0 opacity-100" : "pointer-events-none max-h-0 -translate-y-2 opacity-0"
        )}
      >
        <div className="pt-1.5">
          <div role="menu" className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-1 shadow-2xl shadow-slate-900/10 dark:border-zinc-800 dark:bg-zinc-900">
            <button
              type="button"
              role="menuitem"
              onClick={() => { setOpen(false); onReports(); }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2 text-left text-xs font-bold text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700 dark:text-slate-200 dark:hover:bg-blue-950/40 dark:hover:text-blue-400"
            >
              <FileText className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
              <span>Back to Reports</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function SummaryCard({ title, value, previous, compare, detail, icon: Icon, color, showValue }: {
  title: string;
  value: number;
  previous: number;
  compare: boolean;
  detail: string;
  icon: React.ElementType;
  color: "blue" | "orange" | "red" | "green";
  showValue: boolean;
}) {
  const currency = React.useContext(ReportCurrency);
  const styles = {
    blue: "border-blue-500/20 bg-blue-500/[0.04] text-blue-600 dark:text-blue-400",
    orange: "border-orange-500/20 bg-orange-500/[0.04] text-orange-600 dark:text-orange-400",
    red: "border-red-500/20 bg-red-500/[0.04] text-red-600 dark:text-red-400",
    green: "border-emerald-500/20 bg-emerald-500/[0.04] text-emerald-600 dark:text-emerald-400",
  }[color];

  return (
    <Card className={cn("min-w-0 rounded-xl border px-3 py-2.5 shadow-none sm:px-4 sm:py-3", styles)}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wide">{title}</span>
        <Icon className="h-3.5 w-3.5 shrink-0" />
      </div>
      {showValue
        ? <MoneyText value={value} symbol={currency === "NPR" ? undefined : currency} className={cn("mt-1.5 block break-words text-lg font-bold tracking-tight", (color === "blue" || color === "red") && "text-foreground")} />
        : <span className="mt-1.5 block text-lg font-bold tracking-tight text-foreground">—</span>}
      <p className="mt-1 text-xs text-muted-foreground">{showValue ? detail : "Empty preview"}</p>
      {compare && showValue && (value !== 0 || previous !== 0) && (
        <p className={cn("mt-1 text-xs font-medium", value - previous >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400")}>
          {previous === 0 ? "New vs previous year" : `${value - previous >= 0 ? "+" : ""}${((value - previous) / Math.abs(previous) * 100).toFixed(1)}% vs previous year`}
        </p>
      )}
    </Card>
  );
}

function ReportSection({ section, expanded, comparing, showPercent, revenue, onToggle, onAccountClick, matchesSearch }: {
  section: ReportSectionData;
  expanded: boolean;
  comparing: boolean;
  showPercent: boolean;
  revenue: number;
  onToggle: () => void;
  onAccountClick: (accountId: string) => void;
  matchesSearch: (row: Row) => boolean;
}) {
  const items = section.items;
  const groups = groupRows(items, section.title).filter(([, groupItems]) => groupItems.some(matchesSearch));
  return (
    <section>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={onToggle}
        className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center py-3 text-left hover:bg-muted/40"
      >
        <span className="flex min-w-0 items-center gap-2 text-sm font-semibold">
          {expanded ? <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />}
          <span className="truncate">{section.title}</span>
        </span>
        <StatementAmounts current={section.total} previous={section.previous} comparing={comparing} showPercent={showPercent} revenue={revenue} bold />
      </button>
      {expanded && (
        <div className="pb-2">
          {groups.length > 0 ? groups.map(([groupName, groupItems]) => {
            const groupTotal = groupItems.reduce((sum, item) => sum + (item.amount ?? 0), 0);
            const previousGroupTotal = groupItems.reduce((sum, item) => sum + (item.prevAmount ?? 0), 0);
            return (
              <div key={groupName}>
                {groupName !== section.title && (
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center border-t border-border/60 bg-muted/20 px-2 py-2 text-sm font-medium">
                    <span className="truncate pl-5">{groupName}</span>
                    <StatementAmounts current={groupTotal} previous={previousGroupTotal} comparing={comparing} showPercent={showPercent} revenue={revenue} />
                  </div>
                )}
                {groupItems.filter(matchesSearch).map((item) => (
                  <div key={rowKey(item)} className="grid grid-cols-[minmax(0,1fr)_auto] items-center border-t border-border/40 px-2 py-2.5 text-sm">
                    {item.accountId ? (
                      <button
                        type="button"
                        onClick={() => onAccountClick(item.accountId!)}
                        aria-label={`View ${item.name ?? "account"} in General Ledger`}
                        className="flex min-w-0 items-baseline gap-2 pl-8 text-left text-muted-foreground transition-colors hover:text-primary hover:underline hover:underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {item.accountCode && <span className="shrink-0 text-[11px] font-medium">{item.accountCode}</span>}
                        <span className="min-w-0 truncate">{section.key === "revenue" && (item.amount ?? 0) < 0 ? "Less: " : ""}{item.name}</span>
                      </button>
                    ) : (
                      <span className="flex min-w-0 items-baseline gap-2 pl-8 text-muted-foreground">
                        {item.accountCode && <span className="shrink-0 text-[11px] font-medium">{item.accountCode}</span>}
                        <span className="min-w-0 truncate">{section.key === "revenue" && (item.amount ?? 0) < 0 ? "Less: " : ""}{item.name}</span>
                      </span>
                    )}
                    <StatementAmounts current={item.amount ?? 0} previous={item.prevAmount ?? 0} comparing={comparing} showPercent={showPercent} revenue={revenue} />
                  </div>
                ))}
              </div>
            );
          }) : (
            <p className="border-t border-border/60 py-3 pl-7 text-sm italic text-muted-foreground">{items.length ? "No matching accounts" : "No posted accounts"}</p>
          )}
        </div>
      )}
    </section>
  );
}

function StatementTotal({ label, current, previous, comparing, showPercent, revenue, tone }: {
  label: string;
  current: number;
  previous: number;
  comparing: boolean;
  showPercent: boolean;
  revenue: number;
  tone?: "orange" | "green" | "red";
}) {
  const styles = {
    orange: "bg-orange-500/[0.07] text-orange-700 dark:text-orange-300",
    green: "bg-emerald-500/[0.07] text-emerald-700 dark:text-emerald-300",
    red: "bg-red-500/[0.07] text-red-700 dark:text-red-300",
  };

  return (
    <div className={cn("grid grid-cols-[minmax(0,1fr)_auto] items-center py-3", tone && styles[tone])}>
      <span className="truncate rounded-lg px-2 py-2 text-sm font-semibold">{label}</span>
      <StatementAmounts current={current} previous={previous} comparing={comparing} showPercent={showPercent} revenue={revenue} bold highlight={Boolean(tone)} />
    </div>
  );
}

function StatementAmounts({ current, previous, comparing, showPercent, revenue, bold, highlight }: {
  current: number;
  previous: number;
  comparing: boolean;
  showPercent: boolean;
  revenue: number;
  bold?: boolean;
  highlight?: boolean;
}) {
  const currency = React.useContext(ReportCurrency);
  const symbol = currency === "NPR" ? undefined : currency;
  return (
    <span className={cn("flex items-center gap-2 text-right tabular-nums sm:gap-4", bold && "font-semibold")}>
      {comparing && <MoneyText value={previous} symbol={symbol} className={cn("w-36 shrink-0 whitespace-nowrap text-right text-xs sm:w-40 sm:text-sm", !highlight && "text-muted-foreground")} />}
      <MoneyText value={current} symbol={symbol} className="w-36 shrink-0 whitespace-nowrap text-right text-xs sm:w-40 sm:text-sm" />
      {showPercent && <span className="w-20 text-right text-muted-foreground">{revenuePercent(current, revenue)}</span>}
    </span>
  );
}
