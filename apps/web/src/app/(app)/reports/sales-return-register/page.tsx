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
import { getSalesReturnRegister } from "@/lib/api/reports";

type Query = { from?: string; to?: string; page: number; pageSize: number };
const initialQuery: Query = { page: 1, pageSize: 50 };

export default function SalesReturnRegisterPage() {
  const [query, setQuery] = React.useState(initialQuery);
  const [data, setData] = React.useState<SalesRegisterResponse | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async (filters: Query) => {
    setLoading(true);
    setError(null);
    try {
      setData(filters.pageSize === 0 ? await fetchAllRegisterRows(getSalesReturnRegister, filters) : await getSalesReturnRegister(filters));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load the sales return register.");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load(initialQuery);
  }, [load]);

  const columns: RegisterReportColumn<SalesRegisterRow>[] = [
    { key: "date", title: "Accounting date", render: (row) => row.accountingDate },
    { key: "return", title: "Credit note", render: (row) => <><strong>{row.invoiceNumber}</strong><span className="ml-2 text-xs text-muted-foreground">{row.kind.replace(/_/g, " ")}</span>{row.reversalOfVoucherId ? <span className="block text-xs text-muted-foreground">Reversal</span> : null}</> },
    { key: "customer", title: "Customer", render: (row) => row.party?.name ?? "Unassigned" },
    { key: "status", title: "Status", render: (row) => row.status },
    { key: "returns", title: "Returns", align: "right", render: (row) => formatReportAmount(row.returns, row.currency) },
    { key: "tax", title: "Tax", align: "right", render: (row) => formatReportAmount(row.tax, row.currency) },
    { key: "billed", title: "Credit amount", align: "right", render: (row) => formatReportAmount(row.billed, row.currency) },
  ];

  const summary = data?.totalsByCurrency.flatMap((total) => [
    { label: "Sales returns", value: total.returns, currency: total.currency },
    { label: "Recorded tax", value: total.tax, currency: total.currency },
    { label: "Net sales effect", value: total.netSales, currency: total.currency },
  ]) ?? [];

  return (
    <DocumentRegisterReport
      title="Sales Return Register"
      titleIcon={transactionReportIcons.salesReturn}
      description="Posted sales returns and reversals with server-reported document and ledger amounts."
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


