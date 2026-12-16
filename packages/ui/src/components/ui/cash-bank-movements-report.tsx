import * as React from "react";
import { formatReportAmount, type ReportMetadata } from "./document-register-report";

export type AccountSummaryQuery = {
  from?: string;
  to?: string;
  page: number;
  pageSize: number;
};

export type AccountSummaryResponse = {
  metadata: ReportMetadata;
  mode: "opening" | "cash-bank";
  groupId: null;
  rows: Array<{
    account: {
      id: string;
      code: string;
      name: string;
      type: string;
      parentId: string | null;
      controlPurpose: string | null;
      isGroup: boolean;
      isPostable: boolean;
    };
    openingBalance: string;
    debit: string;
    credit: string;
    closingBalance: string;
  }>;
  pagination: { page: number; pageSize: number; total: number };
  totals: {
    openingBalance: string;
    debit: string;
    credit: string;
    closingBalance: string;
  };
};

type Props = {
  mode: AccountSummaryResponse["mode"];
  data: AccountSummaryResponse | null;
  filters: AccountSummaryQuery;
  loading: boolean;
  error: string | null;
  onFilterChange: (filters: AccountSummaryQuery) => void;
  onApply: () => void;
  onRetry: () => void;
  onPageChange: (page: number) => void;
  onPrint: () => void;
};

export function AccountSummaryReport({
  mode,
  data,
  filters,
  loading,
  error,
  onFilterChange,
  onApply,
  onRetry,
  onPageChange,
  onPrint,
}: Props) {
  const currency = data?.metadata.currency;
  const totals = data?.totals;
  const isOpeningBalance = mode === "opening";

  return (
    <main className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold text-foreground">
          {isOpeningBalance ? "Opening Balance Report" : "Cash and Bank Movement Summary"}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {isOpeningBalance
            ? "Opening general-ledger balances per postable account immediately before the selected period."
            : "Opening balances, posted period debits and credits, and closing balances for configured cash and bank ledgers."}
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
          <input
            type="date"
            aria-label="Period from"
            value={filters.from ?? ""}
            onChange={(event) => onFilterChange({ ...filters, from: event.target.value || undefined, page: 1 })}
            className="mt-1 block rounded-lg border border-border bg-background px-3 py-2 text-foreground"
          />
        </label>
        <label className="text-sm text-muted-foreground">
          To
          <input
            type="date"
            aria-label="Period to"
            value={filters.to ?? ""}
            onChange={(event) => onFilterChange({ ...filters, to: event.target.value || undefined, page: 1 })}
            className="mt-1 block rounded-lg border border-border bg-background px-3 py-2 text-foreground"
          />
        </label>
        <button type="submit" disabled={loading} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60">
          {loading ? "Loading..." : "Apply filters"}
        </button>
        <button type="button" onClick={onPrint} className="rounded-lg border border-border px-4 py-2 text-sm">Print</button>
      </form>

      {error ? (
        <section role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          <span>{error}</span>
          <button type="button" onClick={onRetry} disabled={loading} className="rounded-lg border border-current px-3 py-1.5 disabled:opacity-60">Retry</button>
        </section>
      ) : null}
      {loading && !data ? <p role="status" className="rounded-xl border border-border p-6 text-sm text-muted-foreground">
        {isOpeningBalance ? "Loading opening balances..." : "Loading cash and bank movements..."}
      </p> : null}

      {data && totals && currency ? (
        <>
          <p className="text-sm text-muted-foreground">
            {data.metadata.companyName} | {data.metadata.from ?? "Open"} - {data.metadata.to ?? "Current"} | {currency}
          </p>
          <section
            aria-label={isOpeningBalance ? "Opening balance total" : "Cash and bank totals"}
            className={`grid gap-3 ${isOpeningBalance ? "sm:grid-cols-2" : "sm:grid-cols-2 xl:grid-cols-4"}`}
          >
            {(isOpeningBalance
              ? [["Opening balance", totals.openingBalance]]
              : [
                  ["Opening balance", totals.openingBalance],
                  ["Period debit", totals.debit],
                  ["Period credit", totals.credit],
                  ["Closing balance", totals.closingBalance],
                ]).map(([label, amount]) => (
              <div key={label} className="rounded-xl border border-border bg-card p-4">
                <div className="text-xs font-medium text-muted-foreground">{label}</div>
                <div className="mt-2 font-semibold tabular-nums">{formatReportAmount(amount, currency)}</div>
              </div>
            ))}
          </section>

          <section aria-label={isOpeningBalance ? "Accounts and opening balances" : "Cash and bank ledgers"} className="overflow-hidden rounded-xl border border-border bg-card">
            {data.rows.length === 0 ? (
              <p className="p-6 text-sm text-muted-foreground">
                {isOpeningBalance
                  ? "No opening balances were returned for this period."
                  : "No configured cash or bank ledger movements were returned for this period."}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className={`w-full ${isOpeningBalance ? "min-w-[420px]" : "min-w-[760px]"} text-left text-sm`}>
                  <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3">Account</th>
                      <th className="px-4 py-3">Ledger type</th>
                      {isOpeningBalance ? (
                        <th className="px-4 py-3 text-right">Opening balance</th>
                      ) : (
                        <>
                          <th className="px-4 py-3 text-right">Opening</th>
                          <th className="px-4 py-3 text-right">Debit</th>
                          <th className="px-4 py-3 text-right">Credit</th>
                          <th className="px-4 py-3 text-right">Closing</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((row) => (
                      <tr key={row.account.id} className="border-t border-border">
                        <td className="px-4 py-3"><strong>{row.account.code}</strong> - {row.account.name}</td>
                        <td className="px-4 py-3 capitalize">{row.account.controlPurpose ?? row.account.type}</td>
                        {isOpeningBalance ? (
                          <td className="px-4 py-3 text-right font-medium tabular-nums">{formatReportAmount(row.openingBalance, currency)}</td>
                        ) : (
                          <>
                            <td className="px-4 py-3 text-right tabular-nums">{formatReportAmount(row.openingBalance, currency)}</td>
                            <td className="px-4 py-3 text-right tabular-nums">{formatReportAmount(row.debit, currency)}</td>
                            <td className="px-4 py-3 text-right tabular-nums">{formatReportAmount(row.credit, currency)}</td>
                            <td className="px-4 py-3 text-right font-medium tabular-nums">{formatReportAmount(row.closingBalance, currency)}</td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="flex items-center justify-between border-t border-border p-3 text-sm print:hidden">
              <span className="text-muted-foreground">
                Page {data.pagination.page} of {Math.max(1, Math.ceil(data.pagination.total / data.pagination.pageSize))} | {data.pagination.total} {isOpeningBalance ? "accounts" : "ledgers"}
              </span>
              <div className="flex gap-2">
                <button type="button" onClick={() => onPageChange(data.pagination.page - 1)} disabled={loading || data.pagination.page <= 1} className="rounded-lg border border-border px-3 py-1.5 disabled:opacity-50">Previous</button>
                <button type="button" onClick={() => onPageChange(data.pagination.page + 1)} disabled={loading || data.pagination.page * data.pagination.pageSize >= data.pagination.total} className="rounded-lg border border-border px-3 py-1.5 disabled:opacity-50">Next</button>
              </div>
            </div>
          </section>
        </>
      ) : null}
    </main>
  );
}
