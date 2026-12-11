"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { MoneyText } from "@/components/app/money";
import { exportReport, getProfitLoss } from "@/lib/api/reports";
import { useDateFormat } from "@/lib/date-format";
import { Card } from "@lekhaly/ui";
import { ArrowLeft, Calculator, CalendarDays, ChevronDown, ChevronRight, Download, Landmark, Printer, RefreshCw, Search, TrendingDown, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { DATE_RANGE_LABELS, getDateRange, type DateRangeKey } from "@/lib/dates/ranges";
import { adToBs } from "@/lib/dates/convert";

type Row = {
  accountId?: string;
  accountCode?: string;
  groupName?: string;
  section?: string;
  name?: string;
  amount?: number;
  prevAmount?: number; // For comparison
};

function toReportRows(response: any): Row[] {
  const rows = Array.isArray(response?.rows)
    ? response.rows
    : [
        ...(Array.isArray(response?.income) ? response.income.map((row: any) => ({ ...row, section: "income" })) : []),
        ...(Array.isArray(response?.expense) ? response.expense.map((row: any) => ({ ...row, section: "expense" })) : []),
      ];

  return rows.map((row: any) => {
    const amount = Number(row.amount);
    if (!Number.isFinite(amount)) throw new Error("Profit & loss report returned an invalid account amount");
    return {
      accountId: row.accountId,
      accountCode: row.accountCode,
      groupName: row.groupName,
      section: row.section,
      name: row.name ?? row.accountName ?? row.label,
      amount,
    };
  });
}

function rowKey(row: Row) {
  return row.accountId ?? `${row.accountCode ?? ""}:${row.name ?? ""}:${row.section ?? ""}`;
}

function endOfDayIso(date: Date | null) {
  if (!date) return undefined;
  const end = new Date(date);
  end.setHours(23, 59, 59, 999);
  return end.toISOString();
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

  // Initialize with This Year
  const initialRange = getDateRange("this_year");
  const [from, setFrom] = React.useState<Date | null>(initialRange.from);
  const [to, setTo] = React.useState<Date | null>(initialRange.to);

  const [loading, setLoading] = React.useState(false);
  const [exporting, setExporting] = React.useState(false);
  const [rows, setRows] = React.useState<Row[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [viewMode, setViewMode] = React.useState<"horizontal" | "vertical">("vertical");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [isComparing, setIsComparing] = React.useState(false);
  const [period, setPeriod] = React.useState<DateRangeKey>("custom");
  const [showPercent, setShowPercent] = React.useState(false);
  const [emptyPreview, setEmptyPreview] = React.useState(false);
  const [expandedSections, setExpandedSections] = React.useState<Set<string>>(
    () => new Set(["revenue", "cost-of-sales", "operating-expenses"])
  );

  async function run() {
    setLoading(true);
    setError(null);
    try {
      const res: any = await getProfitLoss({
        from: from?.toISOString() || undefined,
        to: endOfDayIso(to),
      });

      let data = toReportRows(res);

      // If comparing, fetch previous year data
      if (isComparing && from && to) {
        const prevFrom = new Date(from);
        prevFrom.setFullYear(from.getFullYear() - 1);
        const prevTo = new Date(to);
        prevTo.setFullYear(to.getFullYear() - 1);

        const prevRes: any = await getProfitLoss({
          from: prevFrom.toISOString(),
          to: endOfDayIso(prevTo),
        });
        const prevData = toReportRows(prevRes);

        const previousByKey = new Map(prevData.map((row) => [rowKey(row), row]));
        const currentKeys = new Set(data.map(rowKey));
        data = [
          ...data.map((row) => ({ ...row, prevAmount: previousByKey.get(rowKey(row))?.amount ?? 0 })),
          ...prevData
            .filter((row) => !currentKeys.has(rowKey(row)))
            .map((row) => ({ ...row, amount: 0, prevAmount: row.amount })),
        ];
      }

      setRows(data as Row[]);
    } catch (e: any) {
      setError(e?.message ?? "Failed to load profit & loss");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }

  React.useEffect(() => {
    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, to, isComparing]);

  const categorize = (items: Row[]) => {
    const income = items.filter(r => ["income", "revenue", "operating-income", "operating income"].includes(r.section?.toLowerCase() ?? ""));
    const otherIncome = items.filter(r => ["other-income", "other income"].includes(r.section?.toLowerCase() ?? ""));
    const cogs = items.filter(r => ["cogs", "direct-expense", "direct expense", "cost of goods sold"].includes(r.section?.toLowerCase() ?? ""));
    const financeCosts = items.filter(r => ["finance-costs", "finance costs"].includes(r.section?.toLowerCase() ?? ""));
    const tax = items.filter(r => ["tax", "income-tax", "income tax"].includes(r.section?.toLowerCase() ?? ""));
    const otherExpense = items.filter(r => (["expense", "operating-expense", "operating expense", "indirect-expense", "indirect expense", "fixed expense"].includes(r.section?.toLowerCase() ?? "")) || (r.section?.toLowerCase() === "expense" && !cogs.includes(r)));

    const rest = items.filter(r => !income.includes(r) && !otherIncome.includes(r) && !cogs.includes(r) && !financeCosts.includes(r) && !tax.includes(r) && !otherExpense.includes(r));
    rest.forEach(r => {
      const sec = r.section?.toLowerCase() ?? "";
      if (sec.includes("other-income") || sec.includes("other income")) otherIncome.push(r);
      else if (sec.includes("income")) income.push(r);
      else if (sec.includes("finance") || sec.includes("interest")) financeCosts.push(r);
      else if (sec.includes("tax")) tax.push(r);
      else if (sec.includes("direct") || sec.includes("cogs")) cogs.push(r);
      else otherExpense.push(r);
    });

    return { income, otherIncome, cogs, otherExpense, financeCosts, tax };
  };

  const { income: incomeItems, otherIncome: otherIncomeItems, cogs: cogsItems, otherExpense: otherExpenseItems, financeCosts: financeCostItems, tax: taxItems } = categorize(rows);
  const normalizedSearch = searchQuery.trim().toLowerCase();
  const filterRows = (items: Row[]) => normalizedSearch
    ? items.filter((item) => `${item.accountCode ?? ""} ${item.name ?? ""} ${item.groupName ?? ""}`.toLowerCase().includes(normalizedSearch))
    : items;

  const getTotals = (items: Row[]) => ({
    current: items.reduce((acc, r) => acc + (r.amount ?? 0), 0),
    prev: items.reduce((acc, r) => acc + (r.prevAmount ?? 0), 0)
  });

  const incomeTotals = getTotals(incomeItems);
  const otherIncomeTotals = getTotals(otherIncomeItems);
  const cogsTotals = getTotals(cogsItems);
  const otherExpenseTotals = getTotals(otherExpenseItems);
  const financeCostTotals = getTotals(financeCostItems);
  const taxTotals = getTotals(taxItems);

  const totals = {
    income: incomeTotals.current,
    incomePrev: incomeTotals.prev,
    otherIncome: otherIncomeTotals.current,
    otherIncomePrev: otherIncomeTotals.prev,
    cogs: cogsTotals.current,
    cogsPrev: cogsTotals.prev,
    otherExpense: otherExpenseTotals.current,
    otherExpensePrev: otherExpenseTotals.prev,
    financeCosts: financeCostTotals.current,
    financeCostsPrev: financeCostTotals.prev,
    tax: taxTotals.current,
    taxPrev: taxTotals.prev,
    totalExpenses: cogsTotals.current + otherExpenseTotals.current + financeCostTotals.current + taxTotals.current,
    totalExpensesPrev: cogsTotals.prev + otherExpenseTotals.prev + financeCostTotals.prev + taxTotals.prev,
    grossProfit: incomeTotals.current - cogsTotals.current,
    grossProfitPrev: incomeTotals.prev - cogsTotals.prev,
    operatingProfit: incomeTotals.current - cogsTotals.current - otherExpenseTotals.current,
    operatingProfitPrev: incomeTotals.prev - cogsTotals.prev - otherExpenseTotals.prev,
    profitBeforeTax: incomeTotals.current - cogsTotals.current - otherExpenseTotals.current + otherIncomeTotals.current - financeCostTotals.current,
    profitBeforeTaxPrev: incomeTotals.prev - cogsTotals.prev - otherExpenseTotals.prev + otherIncomeTotals.prev - financeCostTotals.prev,
    netProfit: incomeTotals.current + otherIncomeTotals.current - (cogsTotals.current + otherExpenseTotals.current + financeCostTotals.current + taxTotals.current),
    netProfitPrev: incomeTotals.prev + otherIncomeTotals.prev - (cogsTotals.prev + otherExpenseTotals.prev + financeCostTotals.prev + taxTotals.prev)
  };

  const handlePrint = () => { window.print(); };

  const handleExport = async () => {
    setExporting(true);
    try {
      const result: any = await exportReport({
        report: "profit-loss",
        format: "xlsx",
        from: from?.toISOString() || undefined,
        to: endOfDayIso(to),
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
    { key: "revenue", title: "Revenue from Operations", items: filterRows(incomeItems), total: totals.income, previous: totals.incomePrev },
    { key: "cost-of-sales", title: "Cost of Sales", items: filterRows(cogsItems), total: totals.cogs, previous: totals.cogsPrev },
    { key: "operating-expenses", title: "Operating Expenses", items: filterRows(otherExpenseItems), total: totals.otherExpense, previous: totals.otherExpensePrev },
    { key: "other-income", title: "Other Income", items: filterRows(otherIncomeItems), total: totals.otherIncome, previous: totals.otherIncomePrev },
    { key: "finance-costs", title: "Finance Costs", items: filterRows(financeCostItems), total: totals.financeCosts, previous: totals.financeCostsPrev },
    { key: "income-tax", title: "Income Tax Expense", items: filterRows(taxItems), total: totals.tax, previous: totals.taxPrev },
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
  const handlePeriodChange = (key: DateRangeKey) => {
    setPeriod(key);
    if (key !== "custom") {
      const range = getDateRange(key, dateFormat);
      setFrom(range.from);
      setTo(range.to);
    }
  };
  const handleDateChange = (which: "from" | "to", value: string) => {
    setPeriod("custom");
    const date = parseDateInput(value);
    if (which === "from") setFrom(date);
    else setTo(date);
  };
  return (
    <div className="min-h-full space-y-5 bg-background pb-10 text-foreground">
      <header className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div className="space-y-3">
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <div className="group relative">
              <button
                type="button"
                aria-label="All reports"
                title="All reports"
                onClick={() => router.push("/reports")}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-card text-foreground transition-colors hover:border-primary/50 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <span className="pointer-events-none absolute left-1/2 top-full z-20 mt-2 -translate-x-1/2 whitespace-nowrap rounded-md border border-border bg-popover px-2.5 py-1.5 text-xs font-medium text-popover-foreground opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                All reports
              </span>
            </div>
            <span>Reports</span>
            <ChevronRight className="h-3.5 w-3.5" />
            <span className="text-foreground">Financial Statements</span>
          </div>
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">Profit &amp; Loss</h1>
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
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-card transition-colors hover:bg-muted"
          >
            <Printer className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => void handleExport()}
            disabled={exporting}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            {exporting ? "Exporting..." : "Export"}
          </button>
        </div>
      </header>

      <Card className="space-y-4 rounded-2xl border-border bg-card p-4 shadow-sm">
        <label className="flex h-11 items-center gap-3 rounded-xl border border-input bg-background px-3.5 focus-within:ring-2 focus-within:ring-ring/30">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search accounts..."
            className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </label>

        <label className="relative block">
          <select
            value={period}
            onChange={(event) => handlePeriodChange(event.target.value as DateRangeKey)}
            className="h-11 w-full appearance-none rounded-xl border border-input bg-background px-3.5 pr-10 text-sm outline-none focus:ring-2 focus:ring-ring/30"
          >
            <option value="custom">Custom Period</option>
            {(Object.keys(DATE_RANGE_LABELS) as DateRangeKey[])
              .filter((key) => key !== "custom")
              .map((key) => <option key={key} value={key}>{DATE_RANGE_LABELS[key]}</option>)}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        </label>

        <label className="flex w-fit cursor-pointer items-center gap-2.5 text-sm">
          <input
            type="checkbox"
            checked={isComparing}
            onChange={(event) => setIsComparing(event.target.checked)}
            className="h-4 w-4 accent-primary"
          />
          Compare previous year
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1.5 text-sm font-medium text-muted-foreground">
            From date
            <span className="flex h-11 items-center gap-3 rounded-full border border-input bg-background px-3.5 text-foreground focus-within:ring-2 focus-within:ring-ring/30">
              <CalendarDays className="h-4 w-4 shrink-0 text-muted-foreground" />
              <input
                aria-label="From date"
                type="date"
                value={dateInputValue(from)}
                onChange={(event) => handleDateChange("from", event.target.value)}
                className="min-w-0 flex-1 bg-transparent text-sm outline-none [color-scheme:light] dark:[color-scheme:dark]"
              />
            </span>
          </label>
          <label className="space-y-1.5 text-sm font-medium text-muted-foreground">
            To date
            <span className="flex h-11 items-center gap-3 rounded-full border border-input bg-background px-3.5 text-foreground focus-within:ring-2 focus-within:ring-ring/30">
              <CalendarDays className="h-4 w-4 shrink-0 text-muted-foreground" />
              <input
                aria-label="To date"
                type="date"
                value={dateInputValue(to)}
                onChange={(event) => handleDateChange("to", event.target.value)}
                className="min-w-0 flex-1 bg-transparent text-sm outline-none [color-scheme:light] dark:[color-scheme:dark]"
              />
            </span>
          </label>
        </div>
      </Card>

      {error && (
        <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <SummaryCard title="Net Revenue" value={totals.income} previous={totals.incomePrev} compare={isComparing} detail="Revenue less returns and discounts" icon={TrendingUp} color="blue" showValue={!emptyPreview} />
        <SummaryCard title="Gross Profit" value={totals.grossProfit} previous={totals.grossProfitPrev} compare={isComparing} detail={`Gross margin: ${totals.income ? (totals.grossProfit / totals.income * 100).toFixed(2) : "0.00"}%`} icon={Calculator} color="orange" showValue={!emptyPreview} />
        <SummaryCard title="Total Expenses" value={totals.totalExpenses} previous={totals.totalExpensesPrev} compare={isComparing} detail="Including cost of sales and tax" icon={TrendingDown} color="red" showValue={!emptyPreview} />
        <SummaryCard title="Net Profit After Tax" value={totals.netProfit} previous={totals.netProfitPrev} compare={isComparing} detail={`Net margin: ${totals.income ? (totals.netProfit / totals.income * 100).toFixed(2) : "0.00"}%`} icon={Landmark} color="green" showValue={!emptyPreview} />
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
          <h2 className="text-xl font-semibold tracking-tight">Lekhaly</h2>
          <h3 className="mt-2 text-lg font-semibold">Statement of Profit or Loss</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {dateFormat === "bs" && from && to
              ? `FY ${periodDateLabel(from, "bs").slice(0, 4)}/${periodDateLabel(to, "bs").slice(2, 4)} · ${periodDateLabel(from, "bs")} – ${periodDateLabel(to, "bs")}`
              : `Period ${periodDateLabel(from, "ad")} – ${periodDateLabel(to, "ad")}`}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">All amounts in NPR</p>
        </div>

        <div className="px-4 sm:px-8">
          <div className="flex items-center justify-between border-b border-border py-3 text-sm">
            <button type="button" onClick={toggleAllSections} className="text-primary hover:underline">
              {allExpanded ? "Collapse all" : "Expand all"}
            </button>
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {isComparing ? "Previous year / Current" : "Current"}
            </span>
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)_auto] border-b border-border py-3 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            <span>Particulars</span>
            <div className="flex gap-8">
              {isComparing && <span className="w-28 text-right">Previous</span>}
              <span className="w-28 text-right">Current</span>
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
                  <ReportSection
                    key={section.key}
                    section={section}
                    expanded={expandedSections.has(section.key)}
                    comparing={isComparing}
                    showPercent={showPercent}
                    revenue={totals.income}
                    onToggle={() => toggleSection(section.key)}
                  />
                ))}
              </div>
              <div className="mt-4 divide-y divide-border/70 border-t border-border/70">
                <StatementTotal label="Gross Profit" current={totals.grossProfit} previous={totals.grossProfitPrev} comparing={isComparing} showPercent={showPercent} revenue={totals.income} tone="green" />
                <StatementTotal label="Operating Profit" current={totals.operatingProfit} previous={totals.operatingProfitPrev} comparing={isComparing} showPercent={showPercent} revenue={totals.income} />
                <StatementTotal label="Profit Before Tax" current={totals.profitBeforeTax} previous={totals.profitBeforeTaxPrev} comparing={isComparing} showPercent={showPercent} revenue={totals.income} />
                <StatementTotal label="Net Profit After Tax" current={totals.netProfit} previous={totals.netProfitPrev} comparing={isComparing} showPercent={showPercent} revenue={totals.income} tone={totals.netProfit >= 0 ? "green" : "red"} />
              </div>
            </>
          )}
        </div>
        <div className="border-t border-border px-6 py-4 text-center text-xs text-muted-foreground">
          Generated from posted ledger transactions · {periodDateLabel(from, dateFormat)} to {periodDateLabel(to, dateFormat)}
        </div>
      </Card>
    </div>
  );
}

type ReportSectionData = { key: string; title: string; items: Row[]; total: number; previous: number };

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
  const styles = {
    blue: "border-blue-500/20 bg-blue-500/[0.04] text-blue-600 dark:text-blue-400",
    orange: "border-orange-500/20 bg-orange-500/[0.04] text-orange-600 dark:text-orange-400",
    red: "border-red-500/20 bg-red-500/[0.04] text-red-600 dark:text-red-400",
    green: "border-emerald-500/20 bg-emerald-500/[0.04] text-emerald-600 dark:text-emerald-400",
  }[color];

  return (
    <Card className={cn("rounded-2xl border p-4 shadow-none sm:p-5", styles)}>
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold uppercase tracking-wide">{title}</span>
        <Icon className="h-4 w-4" />
      </div>
      {showValue
        ? <MoneyText value={value} className="mt-3 block text-xl font-bold tracking-tight text-foreground" />
        : <span className="mt-3 block text-xl font-bold tracking-tight text-foreground">—</span>}
      <p className="mt-1.5 text-xs text-muted-foreground">{showValue ? detail : "Empty preview"}</p>
      {compare && showValue && (
        <p className={cn("mt-2 text-xs font-medium", value - previous >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400")}>
          {previous === 0 ? "New vs previous year" : `${value - previous >= 0 ? "+" : ""}${((value - previous) / Math.abs(previous) * 100).toFixed(1)}% vs previous year`}
        </p>
      )}
    </Card>
  );
}

function ReportSection({ section, expanded, comparing, showPercent, revenue, onToggle }: {
  section: ReportSectionData;
  expanded: boolean;
  comparing: boolean;
  showPercent: boolean;
  revenue: number;
  onToggle: () => void;
}) {
  const items = section.items;
  const groups = groupRows(items, section.title);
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
                {groupItems.map((item) => (
                  <div key={item.accountId ?? `${item.accountCode}:${item.name}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center border-t border-border/40 px-2 py-2.5 text-sm">
                    <span className="min-w-0 pl-8 text-muted-foreground">
                      <span className="block truncate">{item.name}</span>
                      {item.accountCode && <span className="mt-0.5 block text-xs">{item.accountCode}</span>}
                    </span>
                    <StatementAmounts current={item.amount ?? 0} previous={item.prevAmount ?? 0} comparing={comparing} showPercent={showPercent} revenue={revenue} />
                  </div>
                ))}
              </div>
            );
          }) : (
            <p className="border-t border-border/60 py-3 pl-7 text-sm italic text-muted-foreground">No posted accounts</p>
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
  tone?: "green" | "red";
}) {
  return (
    <div className={cn("grid grid-cols-[minmax(0,1fr)_auto] items-center py-3", tone === "green" && "bg-emerald-500/[0.07]", tone === "red" && "bg-red-500/[0.07]")}>
      <span className={cn("truncate rounded-lg px-2 py-2 text-sm font-semibold", tone === "green" && "text-emerald-700 dark:text-emerald-300", tone === "red" && "text-red-700 dark:text-red-300")}>{label}</span>
      <StatementAmounts current={current} previous={previous} comparing={comparing} showPercent={showPercent} revenue={revenue} bold />
    </div>
  );
}

function StatementAmounts({ current, previous, comparing, showPercent, revenue, bold }: {
  current: number;
  previous: number;
  comparing: boolean;
  showPercent: boolean;
  revenue: number;
  bold?: boolean;
}) {
  return (
    <span className={cn("flex items-center gap-8 text-right tabular-nums", bold && "font-semibold")}>
      {comparing && <MoneyText value={previous} className="w-28 text-right text-muted-foreground" />}
      <MoneyText value={current} className="w-28 text-right" />
      {showPercent && <span className="w-20 text-right text-muted-foreground">{revenue ? `${(current / revenue * 100).toFixed(2)}%` : "—"}</span>}
    </span>
  );
}
