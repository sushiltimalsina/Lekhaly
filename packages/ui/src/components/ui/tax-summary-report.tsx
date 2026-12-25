import * as React from "react";
import type { VatRegisterSummary } from "./vat-register-report";
import { ReportLoadingSkeleton } from "./report-loading-skeleton";

type Props = {
  data: VatRegisterSummary | null;
  withholding?: { payable: string; receivable: string; netPayable: string; entries: number } | null;
  withholdingRows?: Array<{ id: string; voucherNumber: string | null; voucherType: string; date: string; dateBs?: string | null; party?: { id: string; name: string } | null; account: { code: string; name: string }; rule: { code: string; name: string; rate: string } | null; base: string; amount: string }>;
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
  withholding,
  withholdingRows = [],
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
          VAT and TDS from posted transactions for the selected period. The TDS figures separate amounts withheld from suppliers and amounts customers withheld from you.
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
      {loading && !data ? <ReportLoadingSkeleton label="tax summary" columns={7} summaryCards={4} /> : null}

      {data ? (
        <section aria-label="Server-reported tax totals" className="grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {[
            ["VAT on sales", data.totalSalesVat],
            ["VAT on purchases", data.totalPurchaseVat],
            ["Net VAT position", data.netVat],
            ["TDS withheld from suppliers · payable", withholding?.payable ?? "0.00"],
            ["TDS withheld by customers · potential credit", withholding?.receivable ?? "0.00"],
            ["Net of displayed TDS balances", withholding?.netPayable ?? "0.00"],
          ].map(([label, amount]) => (
            <div key={label} className="rounded-xl border border-border bg-card p-4">
              <div className="text-xs font-medium text-muted-foreground">{label}</div>
              <div className="mt-2 font-mono text-lg font-semibold tabular-nums">{amount}</div>
            </div>
          ))}
        </section>
      ) : null}

      {data ? <section className="rounded-xl border border-border bg-muted/20 p-4 text-sm text-muted-foreground" aria-label="How to read the TDS totals">
        <h2 className="font-semibold text-foreground">How to read the TDS totals</h2>
        <p className="mt-1">“Withheld from suppliers” is the amount your business held back and tracks as TDS payable. “Withheld by customers” is the amount held back from your receipts and tracked as a potential tax credit. “Net of displayed balances” is only the arithmetic difference between those figures; it is not a remittance instruction. These totals include posted TDS entries only ({withholding?.entries ?? 0} entries); they do not include draft vouchers.</p>
      </section> : null}

      {(!loading || data) && <section className="overflow-hidden rounded-xl border border-border bg-card" aria-label="TDS register">
        <div className="border-b border-border p-4"><h2 className="font-semibold">Posted TDS activity</h2><p className="mt-1 text-sm text-muted-foreground">Each row shows the transaction amount used for the rule, the tax withheld, and the ledger entry.</p></div>
        <div className="overflow-x-auto"><table className="w-full min-w-[820px] text-sm"><thead className="bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="px-4 py-3">Date</th><th className="px-4 py-3">Voucher</th><th className="px-4 py-3">Party</th><th className="px-4 py-3">TDS Rule</th><th className="px-4 py-3 text-right">Base</th><th className="px-4 py-3 text-right">Withheld</th><th className="px-4 py-3">Ledger Account</th></tr></thead><tbody>{withholdingRows.map((row) => <tr key={row.id} className="border-t border-border"><td className="px-4 py-3 tabular-nums">{row.dateBs || new Date(row.date).toLocaleDateString()}</td><td className="px-4 py-3 font-medium">{row.voucherNumber || row.voucherType}</td><td className="px-4 py-3">{row.party?.name || "—"}</td><td className="px-4 py-3">{row.rule ? `${row.rule.code} · ${row.rule.name} (${row.rule.rate}%)` : "—"}</td><td className="px-4 py-3 text-right tabular-nums">{Number(row.base).toLocaleString()}</td><td className="px-4 py-3 text-right font-semibold tabular-nums">{Number(row.amount).toLocaleString()}</td><td className="px-4 py-3">{row.account.code} · {row.account.name}</td></tr>)}{withholdingRows.length === 0 ? <tr><td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">No posted TDS entries for this period.</td></tr> : null}</tbody></table></div>
      </section>}
    </main>
  );
}
