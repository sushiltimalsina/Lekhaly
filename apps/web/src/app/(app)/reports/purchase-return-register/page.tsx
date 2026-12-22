"use client";

import * as React from "react";
import {
  DocumentRegisterReport,
  fetchAllRegisterRows,
  formatReportAmount,
  transactionReportIcons,
  type PurchaseRegisterResponse,
  type PurchaseRegisterRow,
  type RegisterReportColumn,
} from "@lekhaly/ui";
import { getPurchaseReturnRegister } from "@/lib/api/reports";

type Query = { from?: string; to?: string; page: number; pageSize: number };
const initialQuery: Query = { page: 1, pageSize: 50 };

export default function PurchaseReturnRegisterPage() {
  const [query, setQuery] = React.useState(initialQuery);
  const [data, setData] = React.useState<PurchaseRegisterResponse | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async (filters: Query) => {
    setLoading(true);
    setError(null);
    try {
      setData(filters.pageSize === 0 ? await fetchAllRegisterRows(getPurchaseReturnRegister, filters) : await getPurchaseReturnRegister(filters));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load the purchase return register.");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load(initialQuery);
  }, [load]);

  const currency = data?.metadata.currency ?? "";
  const columns: RegisterReportColumn<PurchaseRegisterRow>[] = [
    { key: "date", title: "Accounting date", render: (row) => row.accountingDate },
    { key: "voucher", title: "Voucher", render: (row) => <><strong>{row.voucherNumber}</strong><span className="ml-2 text-xs text-muted-foreground">{row.kind.replace(/_/g, " ")}</span>{row.reversalOfVoucherId ? <span className="block text-xs text-muted-foreground">Reversal</span> : null}</> },
    { key: "supplier", title: "Supplier", render: (row) => row.party?.name ?? "Unassigned" },
    { key: "credit-note", title: "Supplier credit note", render: (row) => row.vendorInvoiceNo ?? "â€”" },
    { key: "status", title: "Status", render: (row) => row.status },
    { key: "returns", title: "Returns (base currency)", align: "right", render: (row) => formatReportAmount(row.returns, currency) },
    { key: "recoverable-vat", title: "Recoverable VAT", align: "right", render: (row) => formatReportAmount(row.recoverableVat, currency) },
    { key: "non-recoverable-vat", title: "Non-recoverable VAT", align: "right", render: (row) => formatReportAmount(row.nonRecoverableVat, currency) },
  ];
  const summary = data ? [
    { label: "Purchase returns", value: data.totals.returns, currency },
    { label: "Recoverable VAT", value: data.totals.recoverableVat, currency },
    { label: "Non-recoverable VAT", value: data.totals.nonRecoverableVat, currency },
  ] : [];

  return (
    <DocumentRegisterReport
      title="Purchase Return Register"
      titleIcon={transactionReportIcons.purchaseReturn}
      description="Posted purchase returns and reversals with server-reported item costs and VAT."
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


