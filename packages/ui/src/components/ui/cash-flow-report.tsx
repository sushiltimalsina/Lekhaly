import * as React from "react";
import { Banknote, Building2, ChevronDown, CircleAlert, CircleCheck, Download, FileDown, FileSpreadsheet, Landmark, Printer, RefreshCw, TrendingUp } from "lucide-react";
import { ReportPageIcon } from "../report-page-icon";
import { useReportDownload } from "./report-download";
import { ReportLoadingSkeleton } from "./report-loading-skeleton";
import { ReportsBackButton } from "../reports-back-button";
import { Button } from "./button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./dropdown-menu";

export type CashFlowQuery = {
  from?: string;
  to?: string;
  compareFrom?: string;
  compareTo?: string;
  page: number;
  pageSize: number;
};

export type CashFlowPeriodResult = {
  metadata: { companyName: string; currency: string; timezone: string; fiscalSessionId: string | null; from: string | null; to: string | null };
  openingCash: string;
  netMovement: string;
  classifiedNetMovement: string;
  closingCash: string;
  reconciliationDifference: string;
  exceptionCount: number;
  internalTransferCount: number;
  totals: { operating: string; investing: string; financing: string; unclassified: string; openingAdjustment: string };
  activityLines: Array<{ category: "operating" | "investing" | "financing" | "unclassified" | "openingAdjustment"; label: string; accountId: string; accountName: string; accountCode: string | null; amount: string }>;
  rows: Array<{
    voucherId: string;
    voucherNumber: string | null;
    voucherType: string;
    accountingDate: string;
    reversalOfVoucherId: string | null;
    netCash: string;
    allocations: Array<{ category: string; amount: string }>;
    exception: string | null;
  }>;
  pagination: { page: number; pageSize: number; total: number };
};

export type CashFlowReportResult = CashFlowPeriodResult & {
  method: "both";
  indirect: {
    totals: CashFlowPeriodResult["totals"];
    profitAfterTax: string;
    depreciation: string;
    adjustments: Record<string, string>;
    netMovement: string;
    reconciliationDifference: string;
    lines: Array<{ label: string; amount: string }>;
  };
  comparison: CashFlowPeriodResult | null;
};

type ExportFormat = "csv" | "xlsx" | "pdf";
export type CashFlowExportQuery = CashFlowQuery & { format: ExportFormat };
export type CashFlowExportFile = { contentBase64: string; contentType: string; fileName: string };

const firstPage: CashFlowQuery = { page: 1, pageSize: 50 };

export function CashFlowReportPage({ getReport, exportReport, authorizeExport, filterBar, onBack, onDashboard, initialQuery, formatAmount, formatDate }: {
  getReport: (query: CashFlowQuery) => Promise<CashFlowReportResult>;
  exportReport: (query: CashFlowExportQuery, stepUpToken?: string) => Promise<CashFlowExportFile>;
  authorizeExport: (body: { code: string }) => Promise<{ stepUpToken: string }>;
  filterBar?: React.ReactNode; onBack?: () => void; onDashboard?: () => void;
  initialQuery?: Partial<CashFlowQuery>;
  formatAmount?: (value: string, currency: string) => React.ReactNode; formatDate?: (value: string) => string;
}) {
  const initial = React.useMemo(() => ({ ...firstPage, ...initialQuery }), [initialQuery]);
  const [filters, setFilters] = React.useState(initial);
  const [report, setReport] = React.useState<{ data: CashFlowReportResult; query: CashFlowQuery } | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const lastRequest = React.useRef(initial);
  const exportAction = useReportDownload(exportReport, authorizeExport);

  const load = React.useCallback(async (query: CashFlowQuery) => {
    setLoading(true);
    setLoadError(null);
    lastRequest.current = query;
    try {
      setReport({ data: await getReport(query), query });
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load the cash flow statement.");
    } finally {
      setLoading(false);
    }
  }, [getReport]);

  React.useEffect(() => { setFilters(initial); void load(initial); }, [load, initial]);

  return (
    <>
      <CashFlowReport
        data={report?.data ?? null}
        filters={filters}
        loading={loading}
        error={loadError}
        exporting={exportAction.busy}
        onFilterChange={setFilters}
        onCompareChange={(enabled) => {
          const from = filters.from;
          const to = filters.to;
          if (!enabled || !from || !to) {
            const next = { ...filters, compareFrom: undefined, compareTo: undefined, page: 1 };
            setFilters(next);
            void load(next);
            return;
          }
          const start = new Date(`${from}T00:00:00Z`).getTime();
          const end = new Date(`${to}T00:00:00Z`).getTime();
          const span = Math.max(1, Math.round((end - start) / 86_400_000) + 1);
          const priorEnd = new Date(start - 86_400_000);
          const priorStart = new Date(priorEnd.getTime() - (span - 1) * 86_400_000);
          const iso = (value: Date) => value.toISOString().slice(0, 10);
          const next = { ...filters, compareFrom: iso(priorStart), compareTo: iso(priorEnd), page: 1 };
          setFilters(next);
          void load(next);
        }}
        onApply={() => void load({ ...filters, page: 1 })}
        onRetry={() => void load(lastRequest.current)}
        onExport={(format) => { if (report) void exportAction.download({ ...report.query, format }); }}
        onPrint={() => window.print()}
        filterBar={filterBar}
        onBack={onBack}
        onDashboard={onDashboard}
        formatAmount={formatAmount}
        formatDate={formatDate}
      />
      {exportAction.feedback}
    </>
  );
}

type Props = {
  data: CashFlowReportResult | null;
  filters: CashFlowQuery;
  loading: boolean;
  error: string | null;
  onFilterChange: (filters: CashFlowQuery) => void;
  onCompareChange: (enabled: boolean) => void;
  onApply: () => void;
  onRetry: () => void;
  onPrint: () => void;
  onExport: (format: ExportFormat) => void;
  exporting: boolean;
  filterBar?: React.ReactNode;
  onBack?: () => void;
  onDashboard?: () => void;
  formatAmount?: (value: string, currency: string) => React.ReactNode;
  formatDate?: (value: string) => string;
};

function formatAmount(value: string, currency: string) {
  const sign = value.startsWith("-") ? "-" : "";
  const absolute = value.replace(/^-/, "");
  const [whole, fraction] = absolute.split(".");
  const grouped = BigInt(whole || "0").toLocaleString("en-IN");
  const amount = `${currency} ${grouped}${fraction ? `.${fraction}` : ""}`;
  return sign === "-" ? `(${amount})` : amount;
}

function Amount({ value, currency, formatter }: { value: string; currency: string; formatter?: (value: string, currency: string) => React.ReactNode }) {
  return <span className="font-mono tabular-nums">{formatter ? formatter(value, currency) : formatAmount(value, currency)}</span>;
}

function SummaryCard({ label, value, currency, tone, icon: Icon, formatter }: { label: string; value: string; currency: string; tone?: "green" | "red" | "blue"; icon: React.ComponentType<{ className?: string }>; formatter?: (value: string, currency: string) => React.ReactNode }) {
  const color = tone === "green" ? "text-emerald-300" : tone === "red" ? "text-rose-300" : tone === "blue" ? "text-blue-300" : "text-foreground";
  return <div className="rounded-2xl border border-border bg-card p-5"><div className="flex items-center justify-between gap-3 text-sm text-muted-foreground"><span>{label}</span><Icon className={`h-5 w-5 ${color}`} /></div><div className={`mt-5 text-2xl font-semibold tabular-nums ${color}`}><Amount value={value} currency={currency} formatter={formatter} /></div></div>;
}

type StatementLine = { label: string; amount?: string; kind: "section" | "line" | "subtotal" | "total" | "opening" | "closing" };

function StatementTable({ companyName, title, periodLabel, currency, lines, formatMoney }: { companyName: string; title: string; periodLabel: string; currency: string; lines: StatementLine[]; formatMoney?: (value: string, currency: string) => React.ReactNode }) {
  return <section className="overflow-hidden rounded-2xl border border-border bg-card">
    <header className="border-b border-border px-6 py-7 text-center">
      <p className="text-lg font-semibold">{companyName}</p><h2 className="mt-1 text-xl font-semibold">Statement of Cash Flows</h2>
      <p className="mt-2 text-sm text-muted-foreground">{periodLabel}</p><p className="mt-1 text-sm text-muted-foreground">{title} · {currency}</p>
    </header>
    <div className="grid grid-cols-[1fr_auto] items-center border-b border-border px-6 py-4 text-sm font-medium text-muted-foreground"><span>Particulars</span><span>Current ({currency})</span></div>
    <div className="divide-y divide-border">
      {lines.map((line, index) => <div key={`${line.label}-${index}`} className={`grid grid-cols-[1fr_auto] items-center gap-4 px-6 py-3 ${line.kind === "section" ? "bg-muted/30 font-semibold" : line.kind === "subtotal" ? "bg-muted/20 font-semibold" : line.kind === "total" ? "bg-primary/10 font-semibold" : line.kind === "closing" ? "bg-primary/10 text-base font-bold" : line.kind === "opening" ? "font-medium" : "text-muted-foreground"}`}>
        <span className={line.kind === "line" ? "pl-5" : ""}>{line.label}</span>
        {line.amount !== undefined ? <Amount value={line.amount} currency={currency} formatter={formatMoney} /> : null}
      </div>)}
    </div>
  </section>;
}

export function CashFlowReport({ data, filters, loading, error, onFilterChange, onCompareChange, onApply, onRetry, onPrint, onExport, exporting, filterBar, onBack, onDashboard, formatAmount: formatMoney, formatDate }: Props) {
  const currency = data?.metadata.currency ?? "";
  const [methodView, setMethodView] = React.useState<"direct" | "indirect" | "both">("direct");
  const [analysisOpen, setAnalysisOpen] = React.useState(true);
  const updateFilter = (key: keyof CashFlowQuery, value: string) => onFilterChange({ ...filters, [key]: value || undefined, page: 1 });
  const periodLabel = data?.metadata.from && data.metadata.to
    ? `${formatDate ? formatDate(data.metadata.from) : data.metadata.from} – ${formatDate ? formatDate(data.metadata.to) : data.metadata.to}`
    : "Selected period";
  const directLines: StatementLine[] = [
    { label: "A. Operating Activities", kind: "section" },
    ...(data?.activityLines.filter((line) => line.category === "operating").map((line) => ({ label: `${line.label} · ${line.accountName}`, amount: line.amount, kind: "line" as const })) ?? []),
    { label: "Net Cash from Operating Activities", amount: data?.totals.operating ?? "0", kind: "subtotal" },
    { label: "B. Investing Activities", kind: "section" },
    ...(data?.activityLines.filter((line) => line.category === "investing").map((line) => ({ label: `${line.label} · ${line.accountName}`, amount: line.amount, kind: "line" as const })) ?? []),
    { label: "Net Cash from Investing Activities", amount: data?.totals.investing ?? "0", kind: "subtotal" },
    { label: "C. Financing Activities", kind: "section" },
    ...(data?.activityLines.filter((line) => line.category === "financing").map((line) => ({ label: `${line.label} · ${line.accountName}`, amount: line.amount, kind: "line" as const })) ?? []),
    { label: "Net Cash from Financing Activities", amount: data?.totals.financing ?? "0", kind: "subtotal" },
    ...(data && Number(data.totals.unclassified) !== 0 ? [{ label: "Unclassified cash movements", amount: data.totals.unclassified, kind: "line" as const }] : []),
    ...(data && Number(data.totals.openingAdjustment) !== 0 ? [{ label: "Opening balance adjustments", amount: data.totals.openingAdjustment, kind: "line" as const }] : []),
    { label: "Net Increase / (Decrease) in Cash", amount: data?.netMovement ?? "0", kind: "total" },
    { label: "Opening Cash & Cash Equivalents", amount: data?.openingCash ?? "0", kind: "opening" },
    { label: "Closing Cash & Cash Equivalents", amount: data?.closingCash ?? "0", kind: "closing" }
  ];
  const indirectLines: StatementLine[] = data ? [
    { label: "A. Operating Activities", kind: "section" },
    ...data.indirect.lines.slice(0, 8).map((line) => ({ label: line.label, amount: line.amount, kind: "line" as const })),
    { label: "Net Cash from Operating Activities", amount: data.indirect.totals.operating, kind: "subtotal" },
    { label: "B. Investing Activities", kind: "section" },
    { label: "Net Cash from Investing Activities", amount: data.indirect.totals.investing, kind: "subtotal" },
    { label: "C. Financing Activities", kind: "section" },
    { label: "Net Cash from Financing Activities", amount: data.indirect.totals.financing, kind: "subtotal" },
    ...(Number(data.indirect.totals.unclassified) !== 0 ? [{ label: "Unclassified cash movements", amount: data.indirect.totals.unclassified, kind: "line" as const }] : []),
    ...(Number(data.indirect.totals.openingAdjustment) !== 0 ? [{ label: "Opening balance adjustments", amount: data.indirect.totals.openingAdjustment, kind: "line" as const }] : []),
    { label: "Net Increase / (Decrease) in Cash", amount: data.indirect.netMovement, kind: "total" },
    { label: "Opening Cash & Cash Equivalents", amount: data.openingCash, kind: "opening" },
    { label: "Closing Cash & Cash Equivalents", amount: data.closingCash, kind: "closing" }
  ] : [];
  const analysis = data ? [["Operating Activities", data.totals.operating], ["Investing Activities", data.totals.investing], ["Financing Activities", data.totals.financing], ["Net Cash Increase", data.netMovement]] as const : [];
  const maxBar = Math.max(1, ...analysis.map(([, amount]) => Math.abs(Number(amount))));

  return <main className="space-y-6">
    {onBack && onDashboard ? <div className="print:hidden"><ReportsBackButton onBack={onBack} onDestination={onDashboard} reportCategory="Business Analytics" /></div> : null}
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div><h1 className="flex items-center gap-3 text-3xl font-semibold tracking-tight text-foreground"><ReportPageIcon icon={Banknote} reportId="cash-flow" />Cash Flow Statement</h1><p className="mt-2 text-base text-muted-foreground">Cash inflows, outflows and reconciliation</p></div>
      <div className="flex shrink-0 items-center gap-2 print:hidden"><Button type="button" variant="ghost" aria-label="Refresh cash flow statement" disabled={loading} onClick={onRetry}><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /></Button><Button type="button" variant="outline" disabled={!data || loading} onClick={onPrint}><Printer className="mr-2 h-4 w-4" />Print</Button><DropdownMenu><DropdownMenuTrigger asChild><Button type="button" disabled={!data || loading || exporting}>{exporting ? "Exporting..." : "Export"}<Download className="ml-2 h-4 w-4" /><ChevronDown className="ml-1 h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end" width={180}><DropdownMenuItem onClick={() => onExport("pdf")}><FileDown className="mr-2 h-4 w-4" />PDF</DropdownMenuItem><DropdownMenuItem onClick={() => onExport("xlsx")}><FileSpreadsheet className="mr-2 h-4 w-4" />Excel</DropdownMenuItem><DropdownMenuItem onClick={() => onExport("csv")}><FileDown className="mr-2 h-4 w-4" />CSV</DropdownMenuItem></DropdownMenuContent></DropdownMenu></div>
    </div>

    <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 lg:flex-row lg:items-center lg:justify-between print:hidden">
      <div className="min-w-0 flex-1">{filterBar ?? <form className="grid gap-3 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); onApply(); }}><label className="text-sm text-muted-foreground">From<input type="date" aria-label="Period from" value={filters.from ?? ""} onChange={(event) => updateFilter("from", event.target.value)} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" /></label><label className="text-sm text-muted-foreground">To<input type="date" aria-label="Period to" value={filters.to ?? ""} onChange={(event) => updateFilter("to", event.target.value)} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" /></label></form>}</div>
      <label className={`flex shrink-0 items-center gap-3 text-sm ${filters.from && filters.to ? "text-muted-foreground" : "text-muted-foreground/50"}`}><input type="checkbox" disabled={!filters.from || !filters.to} checked={Boolean(filters.compareFrom && filters.compareTo)} onChange={(event) => onCompareChange(event.target.checked)} className="h-4 w-4 accent-primary" />Compare with previous period</label>
    </section>

    {error ? <section role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"><span>{error}</span><button type="button" onClick={onRetry} className="rounded-lg border border-current px-3 py-1.5">Retry</button></section> : null}
    {loading && !data ? <ReportLoadingSkeleton label="cash flow statement" columns={5} summaryCards={4} /> : null}

    {data ? <>
      <section aria-label="Cash flow totals" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard label="Operating Cash Flow" value={data.totals.operating} currency={currency} tone={Number(data.totals.operating) < 0 ? "red" : "green"} icon={Building2} formatter={formatMoney} />
        <SummaryCard label="Investing Cash Flow" value={data.totals.investing} currency={currency} tone={Number(data.totals.investing) < 0 ? "red" : "green"} icon={TrendingUp} formatter={formatMoney} />
        <SummaryCard label="Financing Cash Flow" value={data.totals.financing} currency={currency} tone="blue" icon={Landmark} formatter={formatMoney} />
        <SummaryCard label={Number(data.netMovement) < 0 ? "Net Cash Decrease" : "Net Cash Increase"} value={data.netMovement} currency={currency} tone={Number(data.netMovement) < 0 ? "red" : "green"} icon={TrendingUp} formatter={formatMoney} />
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">Cash flow presentation</h2><p className="text-sm text-muted-foreground">Both methods use the selected period and posted ledger activity.</p></div><div role="group" aria-label="Cash flow method" className="print:hidden inline-flex rounded-xl border border-border bg-card p-1">{(["direct", "indirect", "both"] as const).map((view) => <button key={view} type="button" aria-pressed={methodView === view} onClick={() => setMethodView(view)} className={`rounded-lg px-4 py-2 text-sm font-medium capitalize transition-colors ${methodView === view ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"}`}>{view === "both" ? "Both Methods" : `${view} Method`}</button>)}</div></div>

      {(methodView === "direct" || methodView === "both") ? <StatementTable companyName={data.metadata.companyName} title="Direct Method · Actual Cash In and Cash Out" periodLabel={periodLabel} currency={currency} lines={directLines} formatMoney={formatMoney} /> : null}
      {(methodView === "indirect" || methodView === "both") ? <StatementTable companyName={data.metadata.companyName} title="Indirect Method · Profit Adjusted to Cash" periodLabel={periodLabel} currency={currency} lines={indirectLines} formatMoney={formatMoney} /> : null}

      <section className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4"><div><h2 className="font-semibold">Cash balance reconciliation</h2><p className="text-sm text-muted-foreground">Direct cash movement and indirect operating adjustments are checked against the statement balance.</p></div><div className={`flex items-center gap-2 font-semibold ${Number(data.reconciliationDifference) === 0 && Number(data.indirect.reconciliationDifference) === 0 ? "text-emerald-400" : "text-amber-300"}`}>{Number(data.reconciliationDifference) === 0 && Number(data.indirect.reconciliationDifference) === 0 ? <CircleCheck className="h-5 w-5" /> : <CircleAlert className="h-5 w-5" />}{Number(data.reconciliationDifference) === 0 && Number(data.indirect.reconciliationDifference) === 0 ? "Reconciled" : "Needs review"}</div></div>
        <div className="grid gap-3 p-5 sm:grid-cols-2 xl:grid-cols-4"><div><p className="text-sm text-muted-foreground">Opening balance</p><p className="mt-1 font-semibold"><Amount value={data.openingCash} currency={currency} formatter={formatMoney} /></p></div><div><p className="text-sm text-muted-foreground">Closing balance</p><p className="mt-1 font-semibold"><Amount value={data.closingCash} currency={currency} formatter={formatMoney} /></p></div><div><p className="text-sm text-muted-foreground">Direct to cash ledger difference</p><p className="mt-1 font-semibold"><Amount value={data.reconciliationDifference} currency={currency} formatter={formatMoney} /></p></div><div><p className="text-sm text-muted-foreground">Indirect to direct difference</p><p className="mt-1 font-semibold"><Amount value={data.indirect.reconciliationDifference} currency={currency} formatter={formatMoney} /></p></div></div>
        {Number(data.reconciliationDifference) !== 0 || Number(data.indirect.reconciliationDifference) !== 0 ? <p role="alert" className="border-t border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-100">{Number(data.reconciliationDifference) !== 0 ? <>Direct classified activity differs from the posted cash ledger by <Amount value={data.reconciliationDifference} currency={currency} formatter={formatMoney} />. Review unclassified movements and opening adjustments. </> : null}{Number(data.indirect.reconciliationDifference) !== 0 ? <>Indirect operating adjustments differ from direct cash movement by <Amount value={data.indirect.reconciliationDifference} currency={currency} formatter={formatMoney} />. Review non-cash entries and working-capital mappings.</> : null} Unclassified total: <Amount value={data.totals.unclassified} currency={currency} formatter={formatMoney} /> · {data.exceptionCount} exceptions.</p> : null}
      </section>

      <section className="rounded-2xl border border-border bg-card p-5">
        <button type="button" aria-expanded={analysisOpen} onClick={() => setAnalysisOpen((value) => !value)} className="flex w-full items-center justify-between text-left"><span className="flex items-center gap-2 text-lg font-semibold"><TrendingUp className="h-5 w-5 text-blue-300" />Cash Flow Analysis</span><ChevronDown className={`h-5 w-5 transition-transform ${analysisOpen ? "rotate-180" : ""}`} /></button>
        {analysisOpen ? <div className="mt-5 space-y-5 border-t border-border pt-5">{analysis.map(([label, amount]) => <div key={label}><div className="flex justify-between gap-4 text-sm"><span>{label}</span><strong className={Number(amount) < 0 ? "text-rose-300" : "text-emerald-300"}><Amount value={amount} currency={currency} formatter={formatMoney} /></strong></div><div className="mt-2 flex h-3 justify-center"><div className={`h-3 rounded-full ${Number(amount) < 0 ? "bg-rose-400" : "bg-emerald-400"}`} style={{ width: `${Math.max(1, Math.abs(Number(amount)) / maxBar * 50)}%` }} /></div></div>)}<div className="grid gap-3 border-t border-border pt-4 sm:grid-cols-2"><div className="flex justify-between gap-4"><span className="text-muted-foreground">Opening Cash</span><Amount value={data.openingCash} currency={currency} formatter={formatMoney} /></div><div className="flex justify-between gap-4"><span className="text-muted-foreground">Closing Cash</span><Amount value={data.closingCash} currency={currency} formatter={formatMoney} /></div></div></div> : null}
      </section>

      {data.comparison ? <section aria-label="Comparison period" className="rounded-2xl border border-border bg-card p-5"><h2 className="font-semibold">Previous period · {formatDate ? formatDate(data.comparison.metadata.from ?? "") : data.comparison.metadata.from} – {formatDate ? formatDate(data.comparison.metadata.to ?? "") : data.comparison.metadata.to}</h2><div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><SummaryCard label="Operating Cash Flow" value={data.comparison.totals.operating} currency={data.comparison.metadata.currency} icon={Building2} formatter={formatMoney} /><SummaryCard label="Investing Cash Flow" value={data.comparison.totals.investing} currency={data.comparison.metadata.currency} icon={TrendingUp} formatter={formatMoney} /><SummaryCard label="Financing Cash Flow" value={data.comparison.totals.financing} currency={data.comparison.metadata.currency} icon={Landmark} formatter={formatMoney} /><SummaryCard label="Net Cash Movement" value={data.comparison.netMovement} currency={data.comparison.metadata.currency} icon={TrendingUp} formatter={formatMoney} /></div></section> : null}
    </> : null}
  </main>;
}
