import * as React from "react";
import { ArrowLeftRight, Calculator, ChevronDown, ChevronRight, Download, Landmark, Printer, TrendingUp } from "lucide-react";
import { ReportsBackButton } from "../reports-back-button";
import { ReportPageIcon } from "../report-page-icon";
import { Button } from "./button";
import { Card, CardContent } from "./card";
import { Input } from "./input";
import { useReportDownload } from "./report-download";
import { getReportCategoryTheme } from "../../lib/report-category-themes";

export type TradingDateValue = { ad: string; bs: string };
export type TradingDateInputProps = {
  label: string;
  value: TradingDateValue;
  onChange: (value: TradingDateValue) => void;
  disabled?: boolean;
};
export type TradingQuery = {
  from?: string;
  fromBs?: string;
  to?: string;
  toBs?: string;
  fiscalPeriod?: "current" | "previous";
  compare?: boolean;
};
type Format = "csv" | "xlsx" | "pdf";
export type TradingExportQuery = TradingQuery & { format: Format };
type TradingExportFile = { contentBase64: string; contentType: string; fileName: string };

const totals = [
  ["Gross sales", "grossSales"], ["Less: Sales returns", "salesReturns"],
  ["Less: Sales discounts and adjustments", "salesAdjustments"], ["Net sales", "netSales"],
  ["Cost of sales", "costOfSales"], ["Gross profit", "grossProfit"],
  ["Gross margin", "grossMarginPercent"]
] as const;
type Total = (typeof totals)[number][1];
const tradingSections = [
  { title: "Revenue", lines: [["Gross sales", "grossSales"], ["Less: Sales returns", "salesReturns"], ["Less: Sales discounts and adjustments", "salesAdjustments"], ["Net sales", "netSales"]] },
  { title: "Cost of sales", lines: [["Cost of sales", "costOfSales"]] }
] as const;
type TradingPeriod = {
  period: { from: string | null; to: string | null };
  totals: Record<Total, string | null>;
  rows: Array<{ accountId: string; accountCode: string; name: string; groupName?: string; group: Exclude<Total, "grossMarginPercent">; amount: string }>;
};
export type TradingReport = TradingPeriod & {
  companyName: string;
  currency: string;
  reportingFramework?: string | null;
  comparison: TradingPeriod | null;
};
type PeriodMode = "current" | "previous" | "custom";
type LoadedReport = { query: TradingQuery; report: TradingReport };
type TradingFilterBarProps = { onChange: (query: TradingQuery, search: string) => void };

const EMPTY_DATE: TradingDateValue = { ad: "", bs: "" };
const INITIAL_QUERY: TradingQuery = { fiscalPeriod: "current", compare: false };

function periodLabel(period: TradingPeriod["period"], formatDate: (value: string) => string) {
  const from = period.from ? formatDate(period.from) : "Start";
  const to = period.to ? formatDate(period.to) : "End";
  return `${from} – ${to}`;
}

function defaultFormatAmount(value: string | null, currency: string, key?: Total) {
  if (value === null) return "—";
  if (key === "grossMarginPercent") return `${value}%`;

  const [whole, fraction] = value.split(".");
  const negative = whole.startsWith("-");
  const digits = negative ? whole.slice(1) : whole;
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const amount = fraction === undefined ? grouped : `${grouped}.${fraction}`;
  return `${negative ? "-" : ""}${currency} ${amount}`;
}

function defaultDateInput({ label, value, onChange, disabled }: TradingDateInputProps) {
  return (
    <label className="space-y-1 text-sm">
      {label}
      <Input type="date" value={value.ad} disabled={disabled}
        onChange={(event) => onChange({ ad: event.target.value, bs: "" })} />
    </label>
  );
}

export function TradingAccountReport({
  getReport,
  exportReport,
  authorizeExport,
  DateInput = defaultDateInput,
  formatDate = (value) => value.slice(0, 10),
  formatAmount: formatAmountProp,
  FilterBar,
  onAccountClick,
  onBack,
  onDashboard
}: {
  getReport: (query: TradingQuery) => Promise<TradingReport>;
  exportReport: (query: TradingExportQuery, stepUpToken?: string) => Promise<TradingExportFile>;
  authorizeExport: (body: { code: string }) => Promise<{ stepUpToken: string }>;
  DateInput?: React.ComponentType<TradingDateInputProps>;
  formatDate?: (value: string) => string;
  formatAmount?: (value: string | null, currency: string, key?: Total) => React.ReactNode;
  FilterBar?: React.ComponentType<TradingFilterBarProps>;
  onAccountClick?: (accountId: string, from: string | null, to: string | null) => void;
  onBack: () => void;
  onDashboard: () => void;
}) {
  const [periodMode, setPeriodMode] = React.useState<PeriodMode>("current");
  const [from, setFrom] = React.useState<TradingDateValue>(EMPTY_DATE);
  const [to, setTo] = React.useState<TradingDateValue>(EMPTY_DATE);
  const [compare, setCompare] = React.useState(false);
  const [loaded, setLoaded] = React.useState<LoadedReport | null>(null);
  const [activeQuery, setActiveQuery] = React.useState(INITIAL_QUERY);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState("");
  const [layout, setLayout] = React.useState<"vertical" | "horizontal">("vertical");
  const [expandedLines, setExpandedLines] = React.useState<Set<string>>(() => new Set(["costOfSales"]));
  const requestId = React.useRef(0);
  const download = useReportDownload(exportReport, authorizeExport);
  const reportTheme = getReportCategoryTheme("trading-account");

  const load = React.useCallback(async (query: TradingQuery, background = false) => {
    const id = ++requestId.current;
    setActiveQuery(query);
    if (!background) setLoading(true);
    setError(null);
    try {
      const report = await getReport(query);
      if (id === requestId.current) setLoaded({ query, report });
    } catch (failure) {
      if (id === requestId.current) {
        setError(failure instanceof Error ? failure.message : "Could not load the trading account.");
      }
    } finally {
      if (id === requestId.current && !background) setLoading(false);
    }
  }, [getReport]);

  React.useEffect(() => {
    void load(INITIAL_QUERY);
    return () => { requestId.current += 1; };
  }, [load]);

  React.useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") void load(activeQuery, true);
    };
    const timer = window.setInterval(refresh, 15_000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [activeQuery, load]);

  const formatAmount = formatAmountProp ?? defaultFormatAmount;
  const handleFilterChange = (query: TradingQuery, nextSearch: string) => {
    setSearch(nextSearch);
    if (JSON.stringify(query) !== JSON.stringify(activeQuery)) void load(query);
  };

  const applyFilters = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (periodMode !== "custom") {
      void load({ fiscalPeriod: periodMode, compare });
      return;
    }
    if (!from.ad && !to.ad) {
      setError("Enter a start date, an end date, or both for a custom period.");
      return;
    }
    if (from.ad && to.ad && from.ad > to.ad) {
      setError("The start date must be on or before the end date.");
      return;
    }
    void load({
      from: from.ad || undefined,
      fromBs: from.ad && from.bs ? from.bs : undefined,
      to: to.ad || undefined,
      toBs: to.ad && to.bs ? to.bs : undefined,
      compare
    });
  };

  const report = loaded?.report;
  const comparisonRows = new Map((report?.comparison?.rows ?? []).map((row) => [`${row.accountId}:${row.group}`, row]));
  const currentRowKeys = new Set((report?.rows ?? []).map((row) => `${row.accountId}:${row.group}`));
  const detailRows = [
    ...(report?.comparison?.rows ?? [])
      .filter((row) => !currentRowKeys.has(`${row.accountId}:${row.group}`))
      .map((row) => ({ ...row, currentAmount: "0" })),
    ...(report?.rows ?? []).map((row) => ({
      ...row,
      currentAmount: row.amount
    }))
  ];
  const visibleDetailRows = detailRows.filter((row) =>
    `${row.accountCode} ${row.name}`.toLowerCase().includes(search.trim().toLowerCase())
  );
  const accountsFor = (group: Exclude<Total, "grossMarginPercent">) => visibleDetailRows.filter((row) => row.group === group);
  const toggleLine = (key: string) => setExpandedLines((current) => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });

  return (
    <main className="space-y-5 text-foreground">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-3">
          <ReportsBackButton onBack={onBack} onDestination={onDashboard} reportCategory="Financial Statements" />
          <div>
            <h1 className="flex items-center gap-2 text-3xl font-semibold tracking-tight" style={reportTheme ? { color: reportTheme.background } : undefined}>
              <ReportPageIcon icon={ArrowLeftRight} reportId="trading-account" />
              Trading Account
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Gross sales, net sales and cost of sales from posted ledger transactions.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 print:hidden">
          <Button variant="outline" aria-label="Print report" title="Print report" disabled={!report || loading} onClick={() => window.print()}>
            <Printer className="mr-2 h-4 w-4" />Print
          </Button>
          <Button disabled={!loaded || loading || download.busy}
            onClick={() => { if (loaded) void download.download({ ...loaded.query, format: "xlsx" }); }}>
            <Download className="mr-2 h-4 w-4" />{download.busy ? "Exporting…" : "Export"}
          </Button>
        </div>
      </header>

      {FilterBar ? <Card className="rounded-2xl border-border bg-card p-4 shadow-sm print:hidden"><CardContent className="p-0"><FilterBar onChange={handleFilterChange} /></CardContent></Card> : <Card className="print:hidden">
        <CardContent className="p-4">
          <form className="flex flex-wrap items-end gap-3" onSubmit={applyFilters}>
            <label className="space-y-1 text-sm">
              Fiscal period
              <select value={periodMode} disabled={loading}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  if (value === "current" || value === "previous" || value === "custom") setPeriodMode(value);
                }}
                className="h-10 rounded-md border border-input bg-background px-3 text-sm">
                <option value="current">Current fiscal year</option>
                <option value="previous">Previous fiscal year</option>
                <option value="custom">Custom dates</option>
              </select>
            </label>
            {periodMode === "custom" && (
              <>
                <DateInput label="From" value={from} disabled={loading} onChange={setFrom} />
                <DateInput label="To" value={to} disabled={loading} onChange={setTo} />
              </>
            )}
            <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" checked={compare} disabled={loading}
                onChange={(event) => setCompare(event.target.checked)} />
              Compare with prior period
            </label>
            <Button type="submit" disabled={loading}>
              {loading ? "Loading…" : "Apply filters"}
            </Button>
          </form>
        </CardContent>
      </Card>}

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          <span>{error}</span>
          <Button variant="outline" disabled={loading} onClick={() => void load(activeQuery)}>Retry</Button>
        </div>
      )}
      {download.feedback}

      {!report && loading && (
        <section aria-label="Loading trading account" aria-busy="true" className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 4 }, (_, index) => (
              <Card key={index}>
                <CardContent className="space-y-3 p-4">
                  <div className="h-4 w-28 animate-pulse rounded bg-muted" />
                  <div className="h-7 w-36 animate-pulse rounded bg-muted" />
                </CardContent>
              </Card>
            ))}
          </div>
          <Card className="flex min-h-44 items-center justify-center text-sm text-muted-foreground">
            Loading trading account…
          </Card>
        </section>
      )}

      {report && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {([
              ["Net sales", "netSales", "blue", TrendingUp, "Sales after returns and adjustments"],
              ["Cost of sales", "costOfSales", "orange", Calculator, "Posted direct costs"],
              ["Gross profit", "grossProfit", "gold", Landmark, "Net sales less cost of sales"]
            ] as const).map(([label, key, tone, Icon, detail]) => {
              const style = {
                blue: "border-blue-500/20 bg-blue-500/[0.04] text-blue-700 dark:text-blue-300",
                orange: "border-orange-500/20 bg-orange-500/[0.04] text-orange-600 dark:text-orange-400",
                gold: "border-amber-500/30 bg-amber-500/[0.07] text-amber-800 dark:text-amber-300"
              }[tone];
              return (
              <Card key={key} className={`min-w-0 rounded-xl shadow-none ${style}`}>
                <CardContent className="p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold uppercase tracking-wide">{label}</p>
                    <Icon className="h-4 w-4 shrink-0" />
                  </div>
                  <p className="mt-2 break-words text-xl font-bold tabular-nums text-foreground">
                    {formatAmount(report.totals[key], report.currency, key)}
                  </p>
                  {report.comparison && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Prior: {formatAmount(report.comparison.totals[key], report.currency, key)}
                    </p>
                  )}
                  {key === "grossProfit" && <p className="mt-1 text-xs font-semibold text-amber-800 dark:text-amber-300">({formatAmount(report.totals.grossMarginPercent, report.currency, "grossMarginPercent")})</p>}
                  <p className="mt-2 text-xs text-muted-foreground">{detail}</p>
                </CardContent>
              </Card>
              );
            })}
          </div>

          <Card className="overflow-hidden border-border/70 bg-card shadow-sm">
            <header className="border-b border-border/70 px-5 py-5 text-center sm:px-8">
              <p className="text-base font-semibold">{report.companyName}</p>
              <h2 className="mt-1 text-xl font-bold tracking-tight">Trading Account</h2>
              <p className="mt-1 text-xs uppercase tracking-wide text-muted-foreground">For the period of</p>
              <p className="mt-1 text-sm text-muted-foreground">{periodLabel(report.period, formatDate)}</p>
              {report.comparison && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Compared with {periodLabel(report.comparison.period, formatDate)}
                </p>
              )}
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs">
                <span className="rounded-full border border-border/70 bg-muted/40 px-3 py-1.5 text-muted-foreground">
                  Reporting framework <strong className="ml-1 font-semibold text-foreground">{report.reportingFramework ?? "Not configured"}</strong>
                </span>
                <span className="rounded-full border border-border/70 bg-muted/40 px-3 py-1.5 text-muted-foreground">
                  Currency <strong className="ml-1 font-semibold text-foreground">{report.currency}</strong>
                </span>
              </div>
            </header>
          </Card>

          <Card className="overflow-hidden rounded-xl border-border/70 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-muted/20 px-4 py-3 sm:px-6">
              <div>
                <h3 className="font-semibold">Trading results</h3>
                <p className="mt-0.5 text-xs text-muted-foreground">Expand a line to view and open its ledger accounts</p>
              </div>
              <div className="inline-flex rounded-full bg-muted p-1" role="group" aria-label="Report layout">
                <button type="button" aria-pressed={layout === "vertical"} onClick={() => setLayout("vertical")} className={`rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${layout === "vertical" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
                  Vertical
                </button>
                <button type="button" aria-pressed={layout === "horizontal"} onClick={() => setLayout("horizontal")} className={`rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${layout === "horizontal" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
                  Horizontal
                </button>
              </div>
              {loaded?.query.compare && !report.comparison && (
                <p className="text-xs text-muted-foreground">No comparative period is available for this date range.</p>
              )}
            </div>
            <div className={`grid gap-5 p-4 sm:p-6 ${layout === "horizontal" ? "xl:grid-cols-2" : "grid-cols-1"}`}>
              {tradingSections.map((section) => (
                <section key={section.title} className="min-w-0 overflow-hidden rounded-xl border border-border/70">
                  <h4 className="border-b border-border/70 bg-muted/30 px-4 py-3 text-sm font-semibold">{section.title}</h4>
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] border-b border-border/60 px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    <span>Particulars</span><span className="text-right">{report.comparison ? "Comparative / Current" : "Current period"}</span>
                  </div>
                  {section.lines.map(([label, key]) => {
                    const accounts = accountsFor(key);
                    const isExpandable = accounts.length > 0;
                    const expanded = expandedLines.has(key);
                    const groupBuckets = new Map<string, typeof accounts>();
                    accounts.forEach((account) => {
                      const group = account.groupName || "Accounts";
                      groupBuckets.set(group, [...(groupBuckets.get(group) ?? []), account]);
                    });
                    return (
                      <div key={key} className="border-b border-border/60 last:border-0">
                        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
                          <div className="min-w-0">
                            {isExpandable ? (
                              <button type="button" aria-expanded={expanded} onClick={() => toggleLine(key)} className="flex items-center gap-2 text-left font-medium hover:text-primary">
                                {expanded ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}{label}
                              </button>
                            ) : <span className="font-medium">{label}</span>}
                          </div>
                          <div className="text-right tabular-nums">
                            {report.comparison && <span className="mr-4 text-muted-foreground">{formatAmount(report.comparison.totals[key], report.currency, key)}</span>}
                            <span>{formatAmount(report.totals[key], report.currency, key)}</span>
                          </div>
                        </div>
                        {expanded && isExpandable && (
                          <div className="border-t border-border/50 bg-muted/20 px-4 py-2">
                            {[...groupBuckets.entries()].map(([groupName, groupAccounts]) => (
                              <div key={groupName} className="pl-4">
                                {groupName !== "Accounts" && <p className="py-2 text-xs font-semibold text-muted-foreground">{groupName}</p>}
                                {groupAccounts.map((account) => {
                                  const comparisonAmount = comparisonRows.get(`${account.accountId}:${account.group}`)?.amount ?? "0";
                                  return (
                                    <div key={`${account.accountId}:${account.group}`} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 border-t border-border/40 py-2 text-sm">
                                      <button type="button" onClick={() => onAccountClick?.(account.accountId, report.period.from, report.period.to)} className="min-w-0 truncate text-left text-primary hover:underline">
                                        <span className="mr-2 text-xs text-muted-foreground">{account.accountCode}</span>{account.name}
                                      </button>
                                      <span className="text-right tabular-nums">
                                        {report.comparison && <span className="mr-4 text-muted-foreground">{formatAmount(comparisonAmount, report.currency)}</span>}
                                        {formatAmount(account.currentAmount, report.currency)}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </section>
              ))}
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/[0.08] px-4 py-3 font-bold text-amber-900 dark:text-amber-200">
                <span>Gross profit</span>
                <span className="text-right tabular-nums">
                  {report.comparison && <span className="mr-4 text-amber-900/60 dark:text-amber-200/60">{formatAmount(report.comparison.totals.grossProfit, report.currency)}</span>}
                  {formatAmount(report.totals.grossProfit, report.currency)} <span className="text-sm">({formatAmount(report.totals.grossMarginPercent, report.currency, "grossMarginPercent")})</span>
                </span>
              </div>
              {!visibleDetailRows.length && <p className="text-center text-sm text-muted-foreground">{detailRows.length ? "No matching accounts." : "No posted trading activity for this period."}</p>}
            </div>
          </Card>
        </>
      )}
    </main>
  );
}
