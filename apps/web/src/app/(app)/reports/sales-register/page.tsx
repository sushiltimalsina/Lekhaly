"use client";

import * as React from "react";
import {
  DocumentRegisterReport,
  fetchAllRegisterRows,
  formatReportAmount,
  transactionReportIcons,
  type RegisterReportColumn,
  type SalesRegisterResponse,
  type SalesRegisterRow,
  useReportDownload,
} from "@lekhaly/ui";
import { exportSalesRegister, getSalesRegister } from "@/lib/api/reports";
import { stepUp } from "@/lib/api/auth";

type Query = { from?: string; to?: string; page: number; pageSize: number; q?: string; minAmount?: string; maxAmount?: string };
const initialQuery: Query = { page: 1, pageSize: 50 };

export default function SalesRegisterPage() {
  const [query, setQuery] = React.useState(initialQuery);
  const [data, setData] = React.useState<SalesRegisterResponse | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const exportAction = useReportDownload<{ from?: string; to?: string; q?: string; minAmount?: string; maxAmount?: string; format: "csv" | "xlsx" | "pdf" }>(
    (body, token) => exportSalesRegister("register", body, token), stepUp);

  const load = React.useCallback(async (filters: Query) => {
    setLoading(true);
    setError(null);
    try {
      setData(filters.pageSize === 0 ? await fetchAllRegisterRows(getSalesRegister, filters) : await getSalesRegister(filters));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load the sales register.");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load(initialQuery);
  }, [load]);

  const columns: RegisterReportColumn<SalesRegisterRow>[] = [
    { key: "date", title: "Accounting date", render: (row) => row.accountingDate },
    {
      key: "invoice",
      title: "Invoice",
      render: (row) => <><strong>{row.invoiceNumber}</strong><span className="ml-2 text-xs text-muted-foreground">{row.kind.replace(/_/g, " ")}</span>{row.reversalOfVoucherId ? <span className="block text-xs text-muted-foreground">Reversal</span> : null}</>,
    },
    { key: "customer", title: "Customer", render: (row) => row.party?.name ?? "Unassigned" },
    { key: "status", title: "Status", render: (row) => row.status },
    { key: "gross", title: "Gross Sales", align: "right", render: (row) => formatReportAmount(row.grossSales, row.currency) },
    { key: "returns", title: "Returns", align: "right", render: (row) => formatReportAmount(row.returns, row.currency) },
    { key: "discounts", title: "Discounts", align: "right", render: (row) => formatReportAmount(row.discounts, row.currency) },
    { key: "deductions", title: "Other Deductions", align: "right", render: (row) => formatReportAmount(row.otherDeductions, row.currency) },
    { key: "additions", title: "Additions", align: "right", render: (row) => formatReportAmount(row.additions, row.currency) },
    { key: "net-sales", title: "Net sales", align: "right", render: (row) => formatReportAmount(row.netSales, row.currency) },
    { key: "tax", title: "Tax", align: "right", render: (row) => formatReportAmount(row.tax, row.currency) },
    { key: "billed", title: "Billed", align: "right", render: (row) => formatReportAmount(row.billed, row.currency) },
    { key: "revenue", title: "Posted Revenue", align: "right", render: (row) => formatReportAmount(row.postedRevenue, row.currency) },
    { key: "cogs", title: "Cost Of Sales", align: "right", render: (row) => formatReportAmount(row.postedCostOfSales, row.currency) },
    { key: "gross-profit", title: "Gross profit", align: "right", render: (row) => row.grossProfit === null ? "Unavailable" : formatReportAmount(row.grossProfit, row.currency) },
  ];

  const summary = data?.totalsByCurrency.flatMap((total) => [
    { label: "Net sales", value: total.netSales, currency: total.currency },
    { label: "Recorded tax", value: total.tax, currency: total.currency },
    { label: "Gross profit", value: total.grossProfit, currency: total.currency },
  ]) ?? [];

  return (
    <>
    <DocumentRegisterReport
      title="Sales Register"
      titleIcon={transactionReportIcons.sales}
      description="Posted sales invoices and reversals with server-reported ledger and document totals."
      actions={<div className="flex flex-wrap justify-end gap-2"><button type="button" onClick={() => window.print()} className="rounded-lg border border-border px-3 py-2 text-sm">Print</button>{(["pdf", "xlsx", "csv"] as const).map((format) => <button key={format} type="button" disabled={!data || exportAction.busy} onClick={() => void exportAction.download({ from: query.from, to: query.to, q: query.q, minAmount: query.minAmount, maxAmount: query.maxAmount, format })} className="rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground">{format.toUpperCase()}</button>)}</div>}
      metadata={data?.metadata ?? null}
      rows={data?.rows ?? []}
      columns={columns}
      summary={summary}
      incompleteDocuments={data?.incompleteDocuments ?? 0}
      pagination={data?.pagination ?? null}
      from={query.from ?? ""}
      to={query.to ?? ""}
      loading={loading}
      error={error}
      search={query.q ?? ""} searchLabel="Search sales" onSearchChange={(q) => setQuery((value) => ({ ...value, q: q || undefined, page: 1 }))}
      amountMin={query.minAmount ?? ""} amountMax={query.maxAmount ?? ""} onAmountRangeChange={(minAmount, maxAmount) => setQuery((value) => ({ ...value, minAmount: minAmount || undefined, maxAmount: maxAmount || undefined, page: 1 }))}
      defaultColumnKeys={["date", "invoice", "customer", "status", "net-sales", "tax", "billed"]} printLabel={null}
      onRowClick={(row) => { window.location.href = `/vouchers/${encodeURIComponent(row.voucherId)}`; }}
      onFromChange={(from) => setQuery((current) => ({ ...current, from: from || undefined, page: 1 }))}
      onToChange={(to) => setQuery((current) => ({ ...current, to: to || undefined, page: 1 }))}
      onApply={() => void load(query)}
      onRetry={() => void load(query)}
      pageSizeValue={query.pageSize}
      onPageSizeChange={(pageSize) => { const next = { ...query, page: 1, pageSize }; setQuery(next); void load(next); }}
      onPageChange={(page) => {
        const next = { ...query, page };
        setQuery(next);
        void load(next);
      }}
    />
    {exportAction.feedback}
    </>
  );
}


