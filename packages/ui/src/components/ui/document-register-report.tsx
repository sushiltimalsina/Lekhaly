import * as React from "react";

export type ReportMetadata = {
  companyName: string;
  currency: string;
  timezone: string;
  from: string | null;
  to: string | null;
};

export type SalesRegisterRow = {
  voucherId: string;
  voucherNumber: string;
  invoiceId: string;
  invoiceNumber: string;
  reversalOfVoucherId: string | null;
  accountingDate: string;
  status: string;
  kind: string;
  party: { id: string; name: string } | null;
  currency: string;
  grossSales: string;
  returns: string;
  netSales: string;
  tax: string;
  billed: string;
  postedRevenue: string;
  postedCostOfSales: string;
  grossProfit: string | null;
};

export type SalesRegisterResponse = {
  metadata: ReportMetadata;
  incompleteDocuments: number;
  rows: SalesRegisterRow[];
  pagination: { page: number; pageSize: number; total: number };
  totalsByCurrency: Array<{
    currency: string;
    grossSales: string;
    returns: string;
    discounts: string;
    otherDeductions: string;
    additions: string;
    netSales: string;
    tax: string;
    billed: string;
    postedRevenue: string;
    postedCostOfSales: string;
    grossProfit: string | null;
    missingCostDocuments: number;
  }>;
};

export type PurchaseRegisterRow = {
  voucherId: string;
  voucherNumber: string;
  status: string;
  party: { id: string; name: string } | null;
  sourceVoucherId: string;
  sourceVoucherNumber: string;
  kind: string;
  vendorInvoiceNo: string | null;
  accountingDate: string;
  reversalOfVoucherId: string | null;
  documentCurrency: string | null;
  documentExchangeRate: string;
  purchases: string;
  returns: string;
  recoverableVat: string;
  nonRecoverableVat: string;
};

export type PurchaseRegisterResponse = {
  metadata: ReportMetadata;
  incompleteDocuments: number;
  rows: PurchaseRegisterRow[];
  pagination: { page: number; pageSize: number; total: number };
  totals: {
    purchases: string;
    returns: string;
    recoverableVat: string;
    nonRecoverableVat: string;
    netItemCost: string;
  };
};

export type RegisterReportColumn<Row> = {
  key: string;
  title: string;
  render: (row: Row) => React.ReactNode;
  align?: "left" | "right";
};

type SummaryValue = { label: string; value: string | null; currency: string };

type Props<Row extends {
  lineId?: string;
  voucherId: string;
  voucherNumber: string;
  accountingDate: string;
  status: string;
  party: { name: string } | null;
}> = {
  title: string;
  description: string;
  actions?: React.ReactNode;
  metadata: ReportMetadata | null;
  rows: Row[];
  columns: RegisterReportColumn<Row>[];
  summary: SummaryValue[];
  incompleteDocuments: number;
  pagination: { page: number; pageSize: number; total: number } | null;
  from: string;
  to: string;
  search?: string;
  searchLabel?: string;
  onSearchChange?: (value: string) => void;
  printLabel?: string;
  loading: boolean;
  error: string | null;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
  onApply: () => void;
  onRetry: () => void;
  onPageChange: (page: number) => void;
};

function formatAmount(value: string, currency: string) {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value);
  if (!match) return `${currency} ${value}`;
  const [, sign, whole, fraction = ""] = match;
  const amount = `${currency} ${BigInt(whole).toLocaleString("en-IN")}${fraction ? `.${fraction}` : ""}`;
  return sign ? `(${amount})` : amount;
}

export function DocumentRegisterReport<Row extends {
  lineId?: string;
  voucherId: string;
  voucherNumber: string;
  accountingDate: string;
  status: string;
  party: { name: string } | null;
}>({
  title,
  description,
  actions,
  metadata,
  rows,
  columns,
  summary,
  incompleteDocuments,
  pagination,
  from,
  to,
  search,
  searchLabel,
  onSearchChange,
  printLabel = "Print",
  loading,
  error,
  onFromChange,
  onToChange,
  onApply,
  onRetry,
  onPageChange,
}: Props<Row>) {
  return (
    <main className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">{title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        </div>
        {actions}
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
        {onSearchChange ? (
          <label className="text-sm text-muted-foreground">
            {searchLabel ?? "Search"}
            <input type="search" aria-label={searchLabel ?? "Search report"} maxLength={120} value={search ?? ""} onChange={(event) => onSearchChange(event.target.value)} className="mt-1 block rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
          </label>
        ) : null}
        <button type="submit" disabled={loading} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60">
          {loading ? "Loading…" : "Apply filters"}
        </button>
        <button type="button" disabled={!metadata || loading} onClick={() => window.print()}
          className="rounded-lg border border-border px-4 py-2 text-sm disabled:opacity-60">{printLabel}</button>
      </form>

      {error ? (
        <section role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          <span>{error}</span>
          <button type="button" onClick={onRetry} disabled={loading} className="rounded-lg border border-current px-3 py-1.5 disabled:opacity-60">Retry</button>
        </section>
      ) : null}
      {loading && !metadata ? <p role="status" className="rounded-xl border border-border p-6 text-sm text-muted-foreground">Loading report…</p> : null}

      {metadata ? (
        <>
          {summary.length ? (
            <section aria-label={`${title} totals`} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {summary.map((item) => (
                <div key={`${item.label}-${item.currency}`} className="rounded-xl border border-border bg-card p-4">
                  <div className="text-xs font-medium text-muted-foreground">{item.label}{item.currency ? ` · ${item.currency}` : ""}</div>
                  <div className="mt-2 text-lg font-semibold text-foreground">
                    {item.value === null ? "Unavailable from source data" : formatAmount(item.value, item.currency)}
                  </div>
                </div>
              ))}
            </section>
          ) : null}

          {incompleteDocuments > 0 ? (
            <p role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-950 dark:text-amber-100">
              {incompleteDocuments} document(s) were incomplete in the report source and are excluded from calculated totals.
            </p>
          ) : null}

          <section aria-label={`${title} data`} className="overflow-hidden rounded-xl border border-border bg-card">
            <div className="border-b border-border p-4 text-sm font-medium">
              {metadata.companyName} · {metadata.from ?? "Open"} – {metadata.to ?? "Current"}
            </div>
            {rows.length === 0 ? (
              <p className="p-6 text-sm text-muted-foreground">
                {search?.trim() ? "No records match this search on the current page." : "No records were returned for this period."}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] text-left text-sm">
                  <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
                    <tr>{columns.map((column) => <th key={column.key} className={`px-4 py-3 ${column.align === "right" ? "text-right" : ""}`}>{column.title}</th>)}</tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.lineId ?? row.voucherId} className="border-t border-border">
                        {columns.map((column) => (
                          <td key={column.key} className={`px-4 py-3 ${column.align === "right" ? "text-right" : ""}`}>
                            {column.render(row)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {pagination ? (
              <div className="flex items-center justify-between border-t border-border p-3 text-sm print:hidden">
                <span className="text-muted-foreground">Page {pagination.page} of {Math.max(1, Math.ceil(pagination.total / pagination.pageSize))} · {pagination.total} rows</span>
                <div className="flex gap-2">
                  <button type="button" onClick={() => onPageChange(pagination.page - 1)} disabled={loading || pagination.page <= 1} className="rounded-lg border border-border px-3 py-1.5 disabled:opacity-50">Previous</button>
                  <button type="button" onClick={() => onPageChange(pagination.page + 1)} disabled={loading || pagination.page * pagination.pageSize >= pagination.total} className="rounded-lg border border-border px-3 py-1.5 disabled:opacity-50">Next</button>
                </div>
              </div>
            ) : null}
          </section>
        </>
      ) : null}
    </main>
  );
}

export function formatReportAmount(value: string, currency: string) {
  return formatAmount(value, currency);
}
