import * as React from "react";
import type { LucideIcon } from "lucide-react";
import { ReportPageIcon } from "../report-page-icon";
import { getReportCategoryTheme } from "../../lib/report-category-themes";
import { ReportLoadingSkeleton } from "./report-loading-skeleton";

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
  originalInvoiceNumber?: string | null;
  originalInvoiceAmount?: string | null;
  originalInvoiceTaxableAmount?: string | null;
  originalInvoiceTaxAmount?: string | null;
  originalInvoiceSundries?: string | null;
  accountingDate: string;
  status: string;
  kind: string;
  party: { id: string; name: string } | null;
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
  vendorInvoiceDate?: string | null;
  supplierCreditNoteNo?: string | null;
  supplierCreditNoteDate?: string | null;
  purchaseDocumentKind?: string | null;
  customsDeclarationNo?: string | null;
  accountingDate: string;
  reversalOfVoucherId: string | null;
  documentCurrency: string | null;
  documentExchangeRate: string;
  purchases: string;
  returns: string;
  recoverableVat: string;
  nonRecoverableVat: string;
  documentTotal: string;
  amount?: string;
  lines?: Array<{ lineId: string; itemId: string | null; accountId: string; accountCode: string; name: string; lineType: "item" | "expense"; qty: string }>;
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
    documentTotal: string;
    netItemCost: string;
  };
};

export type RegisterReportColumn<Row> = {
  key: string;
  title: string;
  render: (row: Row) => React.ReactNode;
  align?: "left" | "right";
};

export async function fetchAllRegisterRows<Query extends { page: number; pageSize: number }, Result extends {
  rows: unknown[]; pagination: { page: number; pageSize: number; total: number };
}>(fetchPage: (query: Query) => Promise<Result>, query: Query): Promise<Result> {
  const batchSize = 200;
  const first = await fetchPage({ ...query, page: 1, pageSize: batchSize });
  const rows = [...first.rows];
  const pages = Math.ceil(first.pagination.total / batchSize);
  for (let page = 2; page <= pages; page += 1) {
    const result = await fetchPage({ ...query, page, pageSize: batchSize });
    rows.push(...result.rows);
  }
  return { ...first, rows, pagination: { page: 1, pageSize: Math.max(rows.length, 1), total: first.pagination.total } };
}

type SummaryValue = { label: string; value: string | null; currency: string; icon?: React.ReactNode; tone?: "slate" | "blue" | "green" | "red" | "violet"; display?: "count" };

type Props<Row extends {
  lineId?: string;
  voucherId: string;
  voucherNumber: string;
  accountingDate: string;
  status: string;
  party: { name: string } | null;
}> = {
  title: string;
  titleIcon?: LucideIcon;
  titleIconSize?: "page" | "card";
  description: string;
  actions?: React.ReactNode;
  headerNavigation?: React.ReactNode;
  filterControls?: React.ReactNode;
  hideDateInputs?: boolean;
  hideApplyButton?: boolean;
  searchAlignRight?: boolean;
  currencySymbol?: string;
  amountDisplay?: "brackets" | "drcr";
  metadataLabel?: string;
  reportHeading?: React.ReactNode;
  dataContent?: React.ReactNode;
  metadata: ReportMetadata | null;
  rows: Row[];
  columns: RegisterReportColumn<Row>[];
  summary: SummaryValue[];
  incompleteDocuments: number;
  pagination: { page: number; pageSize: number; total: number } | null;
  pageSizeValue?: number;
  onPageSizeChange?: (pageSize: number) => void;
  from: string;
  to: string;
  search?: string;
  searchLabel?: string;
  onSearchChange?: (value: string) => void;
  printLabel?: string | null;
  dateInput?: React.ComponentType<{ label: string; value: string; onChange: (value: string) => void }>;
  formatDate?: (value: string) => string;
  loading: boolean;
  error: string | null;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
  onApply: () => void;
  onRetry: () => void;
  onPageChange: (page: number) => void;
  onRowClick?: (row: Row) => void;
  amountMin?: string;
  amountMax?: string;
  onAmountRangeChange?: (min: string, max: string) => void;
  defaultColumnKeys?: string[];
  visibleColumnKeys?: string[];
  externalFilterSettings?: boolean;
};

function formatAmount(value: string, currency: string, display: "brackets" | "drcr" = "brackets") {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value);
  if (!match) return `${currency} ${value}`;
  const [, sign, whole, fraction = ""] = match;
  const amount = `${currency} ${BigInt(whole).toLocaleString("en-IN")}${fraction ? `.${fraction}` : ""}`;
  return sign ? (display === "drcr" ? `${currency} ${BigInt(whole).toLocaleString("en-IN")}${fraction ? `.${fraction}` : ""} Cr` : `(${amount})`) : display === "drcr" && Number(value) !== 0 ? `${amount} Dr` : amount;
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
  titleIcon,
  titleIconSize = "page",
  description,
  actions,
  headerNavigation,
  filterControls,
  hideDateInputs = false,
  hideApplyButton = false,
  searchAlignRight = false,
  currencySymbol,
  amountDisplay = "brackets",
  metadataLabel,
  reportHeading,
  dataContent,
  metadata,
  rows,
  columns,
  summary,
  incompleteDocuments,
  pagination,
  pageSizeValue,
  onPageSizeChange,
  from,
  to,
  search,
  searchLabel,
  onSearchChange,
  printLabel = "Print",
  dateInput: DateInput,
  formatDate = (value) => value,
  loading,
  error,
  onFromChange,
  onToChange,
  onApply,
  onRetry,
  onPageChange,
  onRowClick,
  amountMin = "",
  amountMax = "",
  onAmountRangeChange,
  defaultColumnKeys,
  visibleColumnKeys,
  externalFilterSettings = false,
}: Props<Row>) {
  const [columnSettingsOpen, setColumnSettingsOpen] = React.useState(false);
  const [visibleColumns, setVisibleColumns] = React.useState<string[]>(() => defaultColumnKeys ?? columns.map((column) => column.key));
  const displayColumns = columns.filter((column) => (visibleColumnKeys ?? visibleColumns).includes(column.key));
  const reportTheme = getReportCategoryTheme(title);
  return (
    <main className="space-y-6">
      <header className="flex w-full min-w-0 flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1">
          {headerNavigation ? <div className="mb-3">{headerNavigation}</div> : null}
          <div className="flex min-w-0 items-center gap-3">
            {titleIcon ? <ReportPageIcon icon={titleIcon} size={titleIconSize} reportTitle={title} /> : null}
            <div>
              <h1 className="text-2xl font-semibold text-foreground" style={reportTheme ? { color: reportTheme.background } : undefined}>{title}</h1>
              <p className="mt-1 text-sm text-muted-foreground">{description}</p>
            </div>
          </div>
        </div>
        {actions ? <div className="ml-auto flex shrink-0 justify-end">{actions}</div> : null}
      </header>

      {externalFilterSettings ? <div className="print:hidden">{filterControls}</div> : <form
        className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-end print:hidden"
        onSubmit={(event) => {
          event.preventDefault();
          onApply();
        }}
      >
        {!hideDateInputs && (DateInput ? <DateInput label="From" value={from} onChange={onFromChange} /> : <label className="text-sm text-muted-foreground">From<input type="date" aria-label="Period from" value={from} onChange={(event) => onFromChange(event.target.value)} className="mt-1 block rounded-lg border border-border bg-background px-3 py-2 text-foreground" /></label>)}
        {!hideDateInputs && (DateInput ? <DateInput label="To" value={to} onChange={onToChange} /> : <label className="text-sm text-muted-foreground">To<input type="date" aria-label="Period to" value={to} onChange={(event) => onToChange(event.target.value)} className="mt-1 block rounded-lg border border-border bg-background px-3 py-2 text-foreground" /></label>)}
        {onSearchChange ? (
          <label className={`text-sm text-muted-foreground${searchAlignRight ? " order-last xl:ml-auto" : ""}`}>
            {searchLabel ?? "Search"}
            <input type="search" aria-label={searchLabel ?? "Search report"} maxLength={120} value={search ?? ""} onChange={(event) => onSearchChange(event.target.value)} className={`mt-1 block rounded-lg border border-border bg-background px-3 py-2 text-foreground${searchAlignRight ? " min-w-[220px] xl:ml-auto" : ""}`} />
          </label>
        ) : null}
        {filterControls}
        {!externalFilterSettings && onAmountRangeChange ? <div className="flex flex-wrap items-end gap-2 rounded-lg border border-border bg-background/50 p-2">
          <span className="w-full text-xs font-semibold uppercase tracking-wide text-muted-foreground">Amount Range · {metadata?.currency ?? "Currency"}</span>
          <label className="text-xs text-muted-foreground">Minimum<input aria-label="Minimum amount" type="number" min="0" step="0.01" value={amountMin} onChange={(event) => onAmountRangeChange(event.target.value, amountMax)} placeholder="Any" className="mt-1 block w-28 rounded-lg border border-border bg-background px-2 py-2 text-foreground" /></label>
          <label className="text-xs text-muted-foreground">Maximum<input aria-label="Maximum amount" type="number" min="0" step="0.01" value={amountMax} onChange={(event) => onAmountRangeChange(amountMin, event.target.value)} placeholder="Any" className="mt-1 block w-28 rounded-lg border border-border bg-background px-2 py-2 text-foreground" /></label>
        </div> : null}
        {!externalFilterSettings && <div className="relative">
          <button type="button" aria-expanded={columnSettingsOpen} onClick={() => setColumnSettingsOpen((open) => !open)} className="rounded-lg border border-border px-3 py-2 text-sm font-medium">Columns &amp; Display</button>
          {columnSettingsOpen ? <div className="absolute right-0 z-30 mt-2 max-h-80 w-72 overflow-y-auto rounded-xl border border-border bg-card p-3 shadow-xl">
            <div className="mb-2 flex items-center justify-between"><strong className="text-sm">Visible Columns</strong><div className="flex gap-3"><button type="button" className="text-xs text-muted-foreground" onClick={() => setVisibleColumns(defaultColumnKeys ?? columns.map((column) => column.key))}>Reset</button><button type="button" className="text-xs text-primary" onClick={() => setVisibleColumns(columns.map((column) => column.key))}>Show all</button></div></div>
            {columns.map((column) => <label key={column.key} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-sm hover:bg-muted/50"><input type="checkbox" checked={visibleColumns.includes(column.key)} onChange={(event) => setVisibleColumns((current) => event.target.checked ? [...current, column.key] : current.filter((key) => key !== column.key))} />{column.title}</label>)}
          </div> : null}
        </div>}
        {!hideApplyButton && <button type="submit" disabled={loading} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60">
          {loading ? "Loading…" : "Apply filters"}
        </button>}
        {printLabel ? <button type="button" disabled={!metadata || loading} onClick={() => window.print()}
          className="rounded-lg border border-border px-4 py-2 text-sm disabled:opacity-60">{printLabel}</button> : null}
      </form>}

      {error ? (
        <section role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          <span>{error}</span>
          <button type="button" onClick={onRetry} disabled={loading} className="rounded-lg border border-current px-3 py-1.5 disabled:opacity-60">Retry</button>
        </section>
      ) : null}
      {loading && !metadata ? <ReportLoadingSkeleton label={title.toLowerCase()} columns={Math.max(1, displayColumns.length)} summaryCards={summary.length ? Math.min(summary.length, 4) : 0} /> : null}

      {metadata ? (
        <>
          {summary.length ? (
            <section aria-label={`${title} totals`} className={`grid gap-3 ${title === "Day Book" || title === "General Ledger" ? "sm:grid-cols-3" : "sm:grid-cols-2 xl:grid-cols-4"}`}>
              {summary.map((item) => (
                <div key={`${item.label}-${item.currency}`} className={`rounded-xl border p-4 ${item.tone === "green" ? "border-emerald-500/30 bg-emerald-500/5" : item.tone === "red" ? "border-rose-500/30 bg-rose-500/5" : item.tone === "violet" ? "border-violet-500/30 bg-violet-500/5" : item.tone === "blue" ? "border-blue-500/30 bg-blue-500/5" : "border-border bg-card"}`}>
                  <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">{item.icon}<span>{item.label}{item.currency ? ` · ${item.currency}` : ""}</span></div>
                  <div className="mt-2 text-lg font-semibold text-foreground">
                    {item.value === null ? "Unavailable from source data" : item.display === "count" ? Number(item.value).toLocaleString("en-IN") : formatAmount(item.value, currencySymbol ?? item.currency, amountDisplay)}
                  </div>
                </div>
              ))}
            </section>
          ) : null}

          {reportHeading}

          {incompleteDocuments > 0 ? (
            <p role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-950 dark:text-amber-100">
              {incompleteDocuments} document(s) were incomplete in the report source and are excluded from calculated totals.
            </p>
          ) : null}

          <section aria-label={`${title} data`} className="overflow-hidden rounded-xl border border-border bg-card">
            {!reportHeading ? <div className="border-b border-border px-5 py-5 text-center">
              <div className="text-base font-semibold">{metadata.companyName}</div>
              <div className="mt-1 text-lg font-semibold">{title}</div>
              <div className="mt-1 text-sm text-muted-foreground">For the period of {metadata.from ? formatDate(metadata.from) : "the beginning"} to {metadata.to ? formatDate(metadata.to) : "the current date"}</div>
              <div className="mt-2 text-xs text-muted-foreground">{metadataLabel ?? `Posted ${title.toLowerCase()} activity · Amounts in ${currencySymbol ?? metadata.currency}`}</div>
            </div> : null}
            {dataContent ?? (rows.length === 0 ? (
              <p className="p-6 text-sm text-muted-foreground">
                {search?.trim() ? "No records match this search on the current page." : "No records were returned for this period."}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] text-left text-sm">
                  <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
                    <tr>{displayColumns.map((column) => <th key={column.key} className={`px-4 py-3 font-bold tracking-wider ${column.align === "right" ? "text-right" : ""}`}>{column.title}</th>)}</tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr
                        key={row.lineId ?? row.voucherId}
                        className={`border-t border-border${onRowClick ? " cursor-pointer transition-colors hover:bg-muted/40 focus-visible:bg-muted/40" : ""}`}
                        onClick={onRowClick ? (event) => {
                          const target = event.target;
                          if (target instanceof Element && target.closest("a,button,input,select,textarea,[role='menuitem']")) return;
                          onRowClick(row);
                        } : undefined}
                        onKeyDown={onRowClick ? (event) => {
                          if (event.target !== event.currentTarget) return;
                          if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onRowClick(row); }
                        } : undefined}
                        tabIndex={onRowClick ? 0 : undefined}
                        aria-label={onRowClick ? `Open ${row.voucherNumber}` : undefined}
                        role={onRowClick ? "link" : undefined}
                      >
                        {displayColumns.map((column) => (
                          <td key={column.key} className={`px-4 py-3 ${column.align === "right" ? "text-right tabular-nums" : ""}`}>
                            {column.render(row)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
            {pagination ? (
              <div className="flex items-center justify-between border-t border-border p-3 text-sm print:hidden">
                <div className="flex flex-wrap items-center gap-3 text-muted-foreground"><span>Page {pagination.page} of {Math.max(1, Math.ceil(pagination.total / pagination.pageSize))} · {pagination.total} rows</span>{onPageSizeChange && <label className="flex items-center gap-2">Rows per page<select aria-label="Rows per page" value={pageSizeValue === 0 ? "all" : String(pageSizeValue ?? pagination.pageSize)} onChange={(event) => onPageSizeChange(event.target.value === "all" ? 0 : Number(event.target.value))} className="rounded-lg border border-border bg-background px-2 py-1 text-foreground"><option value={50}>50</option><option value={100}>100</option><option value="all">All</option></select></label>}</div>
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

export function formatReportAmount(value: string, currency: string, display: "brackets" | "drcr" = "brackets") {
  return formatAmount(value, currency, display);
}
