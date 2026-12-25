import * as React from "react";
import { ReportLoadingSkeleton } from "./report-loading-skeleton";

export type VatRegisterRow = {
  id?: string;
  voucherId: string;
  date: string;
  partyId: string | null;
  taxableAmount: string;
  vatAmount: string;
  type: "sales" | "purchase";
  taxCodeId: string | null;
};

export type VatRegisterSummary = {
  totalSalesVat: string;
  totalPurchaseVat: string;
  netVat: string;
};

type Props = {
  rows: VatRegisterRow[];
  summary: VatRegisterSummary | null;
  from: string;
  to: string;
  loading: boolean;
  error: string | null;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
  onApply: () => void;
  onRetry: () => void;
};

export function VatRegisterReport({
  rows,
  summary,
  from,
  to,
  loading,
  error,
  onFromChange,
  onToChange,
  onApply,
  onRetry,
}: Props) {
  return (
    <main className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold text-foreground">VAT Register</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Internal register of posted VAT activity. This page is not a statutory worksheet, filing, or submission.
          Currency metadata is not returned by the register API, so amounts are shown as recorded.
        </p>
      </header>

      <form
        className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-end print:hidden"
        onSubmit={(event) => {
          event.preventDefault();
          onApply();
        }}
      >
        <label className="text-sm text-muted-foreground">
          From
          <input type="date" aria-label="Period from" value={from} onChange={(event) => onFromChange(event.target.value)} className="mt-1 block rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
        </label>
        <label className="text-sm text-muted-foreground">
          To
          <input type="date" aria-label="Period to" value={to} onChange={(event) => onToChange(event.target.value)} className="mt-1 block rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
        </label>
        <button type="submit" disabled={loading} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60">
          {loading ? "Loading..." : "Apply filters"}
        </button>
        <button type="button" onClick={() => window.print()} className="rounded-lg border border-border px-4 py-2 text-sm">Print</button>
      </form>

      {error ? (
        <section role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          <span>{error}</span>
          <button type="button" onClick={onRetry} disabled={loading} className="rounded-lg border border-current px-3 py-1.5 disabled:opacity-60">Retry</button>
        </section>
      ) : null}
      {loading && !summary ? <ReportLoadingSkeleton label="VAT register" columns={7} summaryCards={3} /> : null}

      {summary ? (
        <section aria-label="VAT totals" className="grid gap-3 sm:grid-cols-3">
          {[
            ["Sales VAT", summary.totalSalesVat],
            ["Purchase VAT", summary.totalPurchaseVat],
            ["Net VAT", summary.netVat],
          ].map(([label, amount]) => (
            <div key={label} className="rounded-xl border border-border bg-card p-4">
              <div className="text-xs font-medium text-muted-foreground">{label} (as returned)</div>
              <div className="mt-2 font-mono text-lg font-semibold tabular-nums">{amount}</div>
            </div>
          ))}
        </section>
      ) : null}

      {(!loading || summary) && <section aria-label="VAT register rows" className="overflow-hidden rounded-xl border border-border bg-card">
        {rows.length === 0 ? (
          <p className="p-6 text-sm text-muted-foreground">{loading ? "Loading VAT rows..." : "No VAT register rows were returned for this period."}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Voucher ID</th>
                  <th className="px-4 py-3">Party ID</th>
                  <th className="px-4 py-3">Tax code ID</th>
                  <th className="px-4 py-3 text-right">Taxable amount</th>
                  <th className="px-4 py-3 text-right">VAT amount</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr key={row.id ?? `${row.voucherId}-${index}`} className="border-t border-border">
                    <td className="px-4 py-3">{row.date.slice(0, 10)}</td>
                    <td className="px-4 py-3 capitalize">{row.type}</td>
                    <td className="px-4 py-3 font-mono">{row.voucherId}</td>
                    <td className="px-4 py-3 font-mono">{row.partyId ?? "-"}</td>
                    <td className="px-4 py-3 font-mono">{row.taxCodeId ?? "-"}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{row.taxableAmount}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{row.vatAmount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>}
    </main>
  );
}
