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
} from "@lekhaly/ui";
import { getSalesRegister } from "@/lib/api/reports";

type Query = { from?: string; to?: string; page: number; pageSize: number };
const initialQuery: Query = { page: 1, pageSize: 50 };

export default function SalesRegisterPage() {
  const [query, setQuery] = React.useState(initialQuery);
  const [data, setData] = React.useState<SalesRegisterResponse | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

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
    { key: "net-sales", title: "Net sales", align: "right", render: (row) => formatReportAmount(row.netSales, row.currency) },
    { key: "tax", title: "Tax", align: "right", render: (row) => formatReportAmount(row.tax, row.currency) },
    { key: "billed", title: "Billed", align: "right", render: (row) => formatReportAmount(row.billed, row.currency) },
    { key: "gross-profit", title: "Gross profit", align: "right", render: (row) => row.grossProfit === null ? "Unavailable" : formatReportAmount(row.grossProfit, row.currency) },
  ];

  const summary = data?.totalsByCurrency.flatMap((total) => [
    { label: "Net sales", value: total.netSales, currency: total.currency },
    { label: "Recorded tax", value: total.tax, currency: total.currency },
    { label: "Gross profit", value: total.grossProfit, currency: total.currency },
  ]) ?? [];

  return (
    <DocumentRegisterReport
      title="Sales Register"
      titleIcon={transactionReportIcons.sales}
      description="Posted sales invoices and reversals with server-reported ledger and document totals."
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
  );
}


