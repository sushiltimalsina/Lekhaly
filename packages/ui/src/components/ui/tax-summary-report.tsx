import * as React from "react";
import type { VatRegisterSummary } from "./vat-register-report";

type Props = {
  data: VatRegisterSummary | null;
  from: string;
  to: string;
  loading: boolean;
  error: string | null;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
  onApply: () => void;
  onRetry: () => void;
};

export function TaxSummaryReport({
  data,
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
        <h1 className="text-2xl font-semibold text-foreground">Tax Summary</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Server-reported sales VAT, purchase VAT, and net VAT for posted register rows. This summary is not a compliance verification or statutory return.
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
      {loading && !data ? <p role="status" className="rounded-xl border border-border p-6 text-sm text-muted-foreground">Loading tax summary…</p> : null}

      {data ? (
        <section aria-label="Server-reported tax totals" className="grid gap-3 sm:grid-cols-3">
          {[
            ["Sales VAT", data.totalSalesVat],
            ["Purchase VAT", data.totalPurchaseVat],
            ["Net VAT", data.netVat],
          ].map(([label, amount]) => (
            <div key={label} className="rounded-xl border border-border bg-card p-4">
              <div className="text-xs font-medium text-muted-foreground">{label} (as returned)</div>
              <div className="mt-2 font-mono text-lg font-semibold tabular-nums">{amount}</div>
            </div>
          ))}
        </section>
      ) : null}
    </main>
  );
}
