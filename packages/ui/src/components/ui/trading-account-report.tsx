import * as React from "react";
import { Button } from "./button";
import { Card, CardContent } from "./card";
import { Input } from "./input";
import { useReportDownload } from "./report-download";

export type TradingQuery = { from?: string; to?: string; compare?: boolean };
type Format = "csv" | "xlsx" | "pdf";
export type TradingExportQuery = TradingQuery & { format: Format };
type TradingExportFile = { contentBase64: string; contentType: string; fileName: string };

const totals = [
  ["Gross sales", "grossSales"], ["Sales returns", "salesReturns"], ["Sales adjustments", "salesAdjustments"],
  ["Net sales", "netSales"], ["Cost of sales", "costOfSales"], ["Gross profit", "grossProfit"],
  ["Gross margin", "grossMarginPercent"]
] as const;
type Total = (typeof totals)[number][1];
type TradingPeriod = {
  period: { from: string | null; to: string | null };
  totals: Record<Total, string | null>;
  rows: Array<{ accountId: string; accountCode: string; name: string; group: Total; amount: string }>;
};
export type TradingReport = TradingPeriod & {
  companyName: string;
  currency: string;
  comparison: TradingPeriod | null;
};

function periodLabel(period: TradingPeriod["period"]) {
  return `${period.from?.slice(0, 10) ?? "Start"} to ${period.to?.slice(0, 10) ?? "End"}`;
}

export function TradingAccountReport({ getReport, exportReport, authorizeExport }: {
  getReport: (query: TradingQuery) => Promise<TradingReport>;
  exportReport: (query: TradingExportQuery, stepUpToken?: string) => Promise<TradingExportFile>;
  authorizeExport: (body: { code: string }) => Promise<{ stepUpToken: string }>;
}) {
  const [filters, setFilters] = React.useState<TradingQuery>({});
  const [loaded, setLoaded] = React.useState<{ query: TradingQuery; report: TradingReport } | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const download = useReportDownload(exportReport, authorizeExport);

  const load = React.useCallback(async (query: TradingQuery) => {
    setLoading(true);
    setError(null);
    try {
      setLoaded({ query, report: await getReport(query) });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not load the trading account.");
    } finally {
      setLoading(false);
    }
  }, [getReport]);
  React.useEffect(() => { void load({}); }, [load]);

  const report = loaded?.report;
  const display = (value: string | null, key?: Total) => {
    if (value === null) return "—";
    if (key === "grossMarginPercent") return `${value}%`;
    return `${report?.currency} ${value}`;
  };

  return (
    <main className="space-y-5 text-foreground">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Trading Account</h1>
          {report && <p className="text-sm text-muted-foreground">{report.companyName} · {periodLabel(report.period)}</p>}
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <Button variant="outline" disabled={!report || loading} onClick={() => window.print()}>Print</Button>
          {(["csv", "xlsx", "pdf"] as const).map((format) => (
            <Button key={format} variant="outline" disabled={!loaded || loading || download.busy}
              onClick={() => { if (loaded) void download.download({ ...loaded.query, format }); }}>{format.toUpperCase()}</Button>
          ))}
        </div>
      </div>
      <Card className="print:hidden">
        <CardContent className="p-4">
          <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => { event.preventDefault(); void load(filters); }}>
            <label className="space-y-1 text-sm">From<Input type="date" value={filters.from ?? ""}
              onChange={(event) => setFilters({ ...filters, from: event.target.value || undefined })} /></label>
            <label className="space-y-1 text-sm">To<Input type="date" value={filters.to ?? ""} min={filters.from}
              onChange={(event) => setFilters({ ...filters, to: event.target.value || undefined })} /></label>
            <label className="flex min-h-10 items-center gap-2 text-sm">
              <input type="checkbox" checked={filters.compare ?? false}
                onChange={(event) => setFilters({ ...filters, compare: event.target.checked })} />Compare period
            </label>
            <Button type="submit" disabled={loading}>{loading ? "Loading…" : "Apply filters"}</Button>
          </form>
        </CardContent>
      </Card>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {download.feedback}
      {report && (
        <>
          <Card className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border text-muted-foreground">
                <tr><th className="p-3 text-left">Trading results</th><th className="p-3 text-right">Current period</th>
                  {report.comparison && <th className="p-3 text-right">{periodLabel(report.comparison.period)}</th>}
                </tr>
              </thead>
              <tbody>{totals.map(([label, key]) => (
                <tr key={key} className="border-b border-border last:border-0">
                  <th scope="row" className="p-3 text-left font-medium">{label}</th>
                  <td className="p-3 text-right tabular-nums">{display(report.totals[key], key)}</td>
                  {report.comparison && <td className="p-3 text-right tabular-nums">{display(report.comparison.totals[key], key)}</td>}
                </tr>
              ))}</tbody>
            </table>
          </Card>
          <Card className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border text-muted-foreground">
                <tr><th className="p-3 text-left">Account</th><th className="p-3 text-left">Classification</th>
                  <th className="p-3 text-right">Amount</th></tr>
              </thead>
              <tbody>
                {report.rows.map((row) => {
                  const query = new URLSearchParams({ accountId: row.accountId });
                  if (report.period.from) query.set("from", report.period.from.slice(0, 10));
                  if (report.period.to) query.set("to", report.period.to.slice(0, 10));
                  return <tr key={`${row.accountId}-${row.group}`} className="border-b border-border last:border-0">
                    <td className="p-3"><a className="text-primary hover:underline" href={`/reports/ledger?${query}`}>{row.accountCode} {row.name}</a></td>
                    <td className="p-3">{totals.find(([, key]) => key === row.group)?.[0]}</td>
                    <td className="p-3 text-right tabular-nums">{display(row.amount)}</td>
                  </tr>;
                })}
                {!report.rows.length && <tr><td colSpan={3} className="p-5 text-center text-muted-foreground">No posted trading activity for this period.</td></tr>}
              </tbody>
            </table>
          </Card>
        </>
      )}
    </main>
  );
}
