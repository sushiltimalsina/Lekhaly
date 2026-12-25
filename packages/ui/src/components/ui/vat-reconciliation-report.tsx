import * as React from "react";
import { formatReportAmount, type ReportMetadata } from "./document-register-report";
import { ReportLoadingSkeleton } from "./report-loading-skeleton";

export type VatReconciliationResponse = {
  metadata: ReportMetadata;
  basis: "accounting";
  sales: {
    registerVat: string;
    ledgerVat: string;
    difference: string;
    registerRows: number;
    reversalRows: number;
    taxableAmountAcrossTaxCodes: string;
  };
  purchases: {
    registerVat: string;
    ledgerVat: string;
    difference: string;
    registerRows: number;
    reversalRows: number;
    taxableAmountAcrossTaxCodes: string;
  };
  rows: Array<{
    account: { id: string; code: string; name: string };
    role: "input" | "output" | "ambiguous";
    debit: string;
    credit: string;
  }>;
  reconciled: boolean;
  ambiguousAccountCount: number;
};

type Props = {
  data: VatReconciliationResponse | null;
  from: string;
  to: string;
  loading: boolean;
  error: string | null;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
  onApply: () => void;
  onRetry: () => void;
};

function TaxSide({
  title,
  side,
  currency,
}: {
  title: string;
  side: VatReconciliationResponse["sales"];
  currency: string;
}) {
  return (
    <section className="rounded-xl border border-border bg-card p-4">
      <h2 className="font-semibold">{title}</h2>
      <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
        <div><dt className="text-muted-foreground">Register VAT</dt><dd className="mt-1 font-medium">{formatReportAmount(side.registerVat, currency)}</dd></div>
        <div><dt className="text-muted-foreground">Ledger VAT</dt><dd className="mt-1 font-medium">{formatReportAmount(side.ledgerVat, currency)}</dd></div>
        <div><dt className="text-muted-foreground">Difference</dt><dd className="mt-1 font-semibold">{formatReportAmount(side.difference, currency)}</dd></div>
        <div><dt className="text-muted-foreground">Register / reversal rows</dt><dd className="mt-1">{side.registerRows} / {side.reversalRows}</dd></div>
      </dl>
      <p className="mt-3 text-xs text-muted-foreground">
        Taxable base across tax codes: {formatReportAmount(side.taxableAmountAcrossTaxCodes, currency)}. This may repeat a base when multiple tax codes apply.
      </p>
    </section>
  );
}

export function VatReconciliationReport({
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
        <h1 className="text-2xl font-semibold text-foreground">VAT Reconciliation</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Internal accounting comparison of VAT register activity with configured tax GL accounts. This is not a statutory return or submission.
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
          {loading ? "Loading…" : "Apply filters"}
        </button>
        <button type="button" onClick={() => window.print()} className="rounded-lg border border-border px-4 py-2 text-sm">Print</button>
      </form>

      {error ? (
        <section role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          <span>{error}</span>
          <button type="button" onClick={onRetry} disabled={loading} className="rounded-lg border border-current px-3 py-1.5 disabled:opacity-60">Retry</button>
        </section>
      ) : null}
      {loading && !data ? <ReportLoadingSkeleton label="VAT reconciliation" columns={4} summaryCards={2} /> : null}

      {data ? (
        <>
          <p className="text-sm text-muted-foreground">
            {data.metadata.companyName} | {data.metadata.from ?? "Open"} - {data.metadata.to ?? "Current"} | {data.metadata.currency}
          </p>
          <section
            role={data.reconciled ? "status" : "alert"}
            className={`rounded-xl border p-4 text-sm ${data.reconciled ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-900 dark:text-emerald-100" : "border-amber-500/30 bg-amber-500/10 text-amber-950 dark:text-amber-100"}`}
          >
            {data.reconciled
              ? "VAT register and mapped GL balances reconcile for this period."
              : `Differences need review. The report found ${data.ambiguousAccountCount} ambiguous tax account(s).`}
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            <TaxSide title="Sales - output VAT" side={data.sales} currency={data.metadata.currency} />
            <TaxSide title="Purchases - input VAT" side={data.purchases} currency={data.metadata.currency} />
          </div>

          <section aria-label="Tax accounts" className="overflow-hidden rounded-xl border border-border bg-card">
            <h2 className="border-b border-border p-4 font-semibold">Mapped tax accounts</h2>
            {data.rows.length === 0 ? (
              <p className="p-6 text-sm text-muted-foreground">No mapped tax accounts were returned for this period.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3">Account</th>
                      <th className="px-4 py-3">Role</th>
                      <th className="px-4 py-3 text-right">Debit</th>
                      <th className="px-4 py-3 text-right">Credit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((row) => (
                      <tr key={row.account.id} className="border-t border-border">
                        <td className="px-4 py-3"><strong>{row.account.code}</strong> - {row.account.name}</td>
                        <td className="px-4 py-3 capitalize">{row.role}</td>
                        <td className="px-4 py-3 text-right">{formatReportAmount(row.debit, data.metadata.currency)}</td>
                        <td className="px-4 py-3 text-right">{formatReportAmount(row.credit, data.metadata.currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}
    </main>
  );
}
