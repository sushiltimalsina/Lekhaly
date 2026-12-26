import * as React from "react";
import { Banknote } from "lucide-react";
import { ReportPageIcon } from "../report-page-icon";
import { useReportDownload } from "./report-download";
import { getReportCategoryTheme } from "../../lib/report-category-themes";
import { ReportLoadingSkeleton } from "./report-loading-skeleton";
import { ReportsBackButton } from "../reports-back-button";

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
  method: "direct";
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

  React.useEffect(() => { void load(initial); }, [load, initial]);

  return (
    <>
      <CashFlowReport
        data={report?.data ?? null}
        filters={filters}
        loading={loading}
        error={loadError}
        exporting={exportAction.busy}
        onFilterChange={setFilters}
        onApply={() => void load({ ...filters, page: 1 })}
        onRetry={() => void load(lastRequest.current)}
        onExport={(format) => { if (report) void exportAction.download({ ...report.query, format }); }}
        onPageChange={(page) => { if (report) void load({ ...report.query, page }); }}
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
  onApply: () => void;
  onRetry: () => void;
  onPageChange: (page: number) => void;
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

function SummaryCard({ label, value, currency, tone, formatter }: { label: string; value: string; currency: string; tone?: "green" | "amber"; formatter?: (value: string, currency: string) => React.ReactNode }) {
  return (
    <div className="rounded-xl border border-border/70 bg-card p-4 shadow-sm">
      <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={`mt-2 text-lg font-bold tabular-nums ${tone === "green" ? "text-emerald-600 dark:text-emerald-400" : tone === "amber" ? "text-amber-700 dark:text-amber-300" : "text-foreground"}`}>
        <Amount value={value} currency={currency} formatter={formatter} />
      </div>
    </div>
  );
}

export function CashFlowReport({ data, filters, loading, error, onFilterChange, onApply, onRetry, onPageChange, onPrint, onExport, exporting, filterBar, onBack, onDashboard, formatAmount: formatMoney, formatDate }: Props) {
  const currency = data?.metadata.currency ?? "";
  const reportTheme = getReportCategoryTheme("cash-flow");
  const updateFilter = (key: keyof CashFlowQuery, value: string) => {
    onFilterChange({ ...filters, [key]: value || undefined, page: 1 });
  };

  return (
    <main className="space-y-5">
      {onBack && onDashboard ? <div className="print:hidden"><ReportsBackButton onBack={onBack} onDestination={onDashboard} reportCategory="Business Analytics" /></div> : null}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold text-foreground" style={reportTheme ? { color: reportTheme.background } : undefined}>
            <ReportPageIcon icon={Banknote} reportId="cash-flow" />
            Cash Flow Statement
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">Direct cash movements from posted ledger activity. Unclassified movements are shown separately.</p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <button type="button" onClick={onPrint} className="rounded-lg border border-border px-3 py-2 text-sm">Print</button>
          {(["csv", "xlsx", "pdf"] as const).map((format) => (
            <button key={format} type="button" disabled={!data || loading || exporting} onClick={() => onExport(format)}
              className="rounded-lg border border-border px-3 py-2 text-sm uppercase disabled:opacity-50">
              {exporting ? "Exporting…" : format}
            </button>
          ))}
        </div>
      </div>

      {filterBar ? <div className="print:hidden">{filterBar}</div> : <form className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-5 print:hidden" onSubmit={(event) => { event.preventDefault(); onApply(); }}>
        <label className="text-sm text-muted-foreground">From
          <input type="date" aria-label="Period from" value={filters.from ?? ""} onChange={(event) => updateFilter("from", event.target.value)} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
        </label>
        <label className="text-sm text-muted-foreground">To
          <input type="date" aria-label="Period to" value={filters.to ?? ""} onChange={(event) => updateFilter("to", event.target.value)} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
        </label>
        <label className="text-sm text-muted-foreground">Compare from
          <input type="date" aria-label="Comparison from" value={filters.compareFrom ?? ""} onChange={(event) => updateFilter("compareFrom", event.target.value)} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
        </label>
        <label className="text-sm text-muted-foreground">Compare to
          <input type="date" aria-label="Comparison to" value={filters.compareTo ?? ""} onChange={(event) => updateFilter("compareTo", event.target.value)} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
        </label>
        <button type="submit" disabled={loading} className="self-end rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60">{loading ? "Loading…" : "Apply filters"}</button>
      </form>}

      {error ? (
        <section role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          <span>{error}</span><button type="button" onClick={onRetry} className="rounded-lg border border-current px-3 py-1.5">Retry</button>
        </section>
      ) : null}

      {loading && !data ? <ReportLoadingSkeleton label="cash flow statement" columns={5} summaryCards={4} /> : null}

      {data ? (
        <>
          <section aria-label="Cash flow totals" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <SummaryCard label="Opening cash" value={data.openingCash} currency={currency} formatter={formatMoney} />
            <SummaryCard label="Net movement" value={data.netMovement} currency={currency} tone="green" formatter={formatMoney} />
            <SummaryCard label="Closing cash" value={data.closingCash} currency={currency} tone="green" formatter={formatMoney} />
            <SummaryCard label="Reconciliation difference" value={data.reconciliationDifference} currency={currency} tone={data.reconciliationDifference === "0" ? undefined : "amber"} formatter={formatMoney} />
            <SummaryCard label="Operating" value={data.totals.operating} currency={currency} formatter={formatMoney} />
            <SummaryCard label="Investing" value={data.totals.investing} currency={currency} formatter={formatMoney} />
            <SummaryCard label="Financing" value={data.totals.financing} currency={currency} formatter={formatMoney} />
            <SummaryCard label="Unclassified" value={data.totals.unclassified} currency={currency} tone={data.totals.unclassified === "0" ? undefined : "amber"} formatter={formatMoney} />
          </section>

          {data.reconciliationDifference !== "0" ? (
            <div role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-900 dark:text-amber-100">
              Ledger cash movement and classified activity totals do not reconcile. Review unclassified rows and opening adjustments before relying on this report.
            </div>
          ) : null}

          <section className="overflow-hidden rounded-xl border border-border bg-card">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-4 text-sm">
              <span className="font-medium">{data.metadata.companyName} · {data.metadata.from ?? "Open"} – {data.metadata.to ?? "Current"}</span>
              <span className="text-muted-foreground">{data.exceptionCount} classification exception(s) · {data.internalTransferCount} internal transfer(s)</span>
            </div>
            {data.exceptionCount > 0 ? (
              <p role="status" className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-900 dark:text-amber-100">Review the flagged rows below. The report does not infer missing activity classifications.</p>
            ) : null}
            {data.rows.length === 0 ? (
              <p className="p-6 text-sm text-muted-foreground">No posted cash movements were returned for this period.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="bg-muted/50 text-xs uppercase text-muted-foreground"><tr><th className="px-4 py-3">Date</th><th className="px-4 py-3">Voucher</th><th className="px-4 py-3">Activity</th><th className="px-4 py-3 text-right">Amount</th><th className="px-4 py-3">Review note</th></tr></thead>
                  <tbody>{data.rows.map((row) => (
                    <tr key={row.voucherId} className="border-t border-border align-top">
                      <td className="px-4 py-3">{formatDate ? formatDate(row.accountingDate) : row.accountingDate}</td>
                      <td className="px-4 py-3"><span className="font-medium">{row.voucherNumber ?? "—"}</span><span className="ml-2 text-xs text-muted-foreground">{row.voucherType.replace(/_/g, " ")}</span>{row.reversalOfVoucherId ? <span className="block text-xs text-muted-foreground">Reversal of {row.reversalOfVoucherId}</span> : null}</td>
                      <td className="px-4 py-3">{row.allocations.map((allocation, index) => <div key={`${row.voucherId}-${index}`} className="capitalize">{allocation.category.replace(/([A-Z])/g, " $1")}</div>)}</td>
                      <td className="px-4 py-3 text-right">{row.allocations.map((allocation, index) => <div key={`${row.voucherId}-${index}`}><Amount value={allocation.amount} currency={currency} formatter={formatMoney} /></div>)}</td>
                      <td className="px-4 py-3 text-amber-800 dark:text-amber-200">{row.exception ?? "—"}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
            <div className="flex items-center justify-between border-t border-border p-3 text-sm print:hidden">
              <span className="text-muted-foreground">Page {data.pagination.page} of {Math.max(1, Math.ceil(data.pagination.total / data.pagination.pageSize))} · {data.pagination.total} rows</span>
              <div className="flex gap-2">
                <button type="button" onClick={() => onPageChange(data.pagination.page - 1)} disabled={loading || data.pagination.page <= 1} className="rounded-lg border border-border px-3 py-1.5 disabled:opacity-50">Previous</button>
                <button type="button" onClick={() => onPageChange(data.pagination.page + 1)} disabled={loading || data.pagination.page * data.pagination.pageSize >= data.pagination.total} className="rounded-lg border border-border px-3 py-1.5 disabled:opacity-50">Next</button>
              </div>
            </div>
          </section>

          {data.comparison ? (
            <section aria-label="Comparison period" className="rounded-xl border border-border bg-card p-4">
              <h2 className="font-semibold">Comparison period · {data.comparison.metadata.from ?? "Open"} – {data.comparison.metadata.to ?? "Current"}</h2>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <SummaryCard label="Opening cash" value={data.comparison.openingCash} currency={data.comparison.metadata.currency} formatter={formatMoney} />
                <SummaryCard label="Net movement" value={data.comparison.netMovement} currency={data.comparison.metadata.currency} formatter={formatMoney} />
                <SummaryCard label="Closing cash" value={data.comparison.closingCash} currency={data.comparison.metadata.currency} formatter={formatMoney} />
                <SummaryCard label="Reconciliation difference" value={data.comparison.reconciliationDifference} currency={data.comparison.metadata.currency} formatter={formatMoney} />
              </div>
            </section>
          ) : null}
        </>
      ) : null}
    </main>
  );
}
