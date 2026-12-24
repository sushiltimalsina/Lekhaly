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
  useReportDownload,
} from "@lekhaly/ui";
import { exportPurchaseRegister, getPurchaseRegister } from "@/lib/api/reports";
import { stepUp } from "@/lib/api/auth";
import { RegisterFilterBar, RegisterReportActions, RegisterReportBackButton, useRegisterFormatSettings } from "@/components/app/register-filter-bar";

type Query = { from?: string; to?: string; page: number; pageSize: number; q?: string; partyId?: string; minAmount?: string; maxAmount?: string };
const initialQuery: Query = { page: 1, pageSize: 50 };

export default function PurchaseRegisterPage() {
  const { currencySymbol, formatDate, formatSecondaryDate } = useRegisterFormatSettings();
  const [amountDisplay, setAmountDisplay] = React.useState<"brackets" | "drcr">("brackets");
  const [dateSeparator, setDateSeparator] = React.useState<"-" | "/" | ".">("-");
  const [showSecondaryDate, setShowSecondaryDate] = React.useState(false);
  const renderDate = (value: string) => formatDate(value, dateSeparator);
  const [query, setQuery] = React.useState(initialQuery);
  const [data, setData] = React.useState<PurchaseRegisterResponse | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const defaultColumns = ["date", "voucher", "supplier", "vendor-reference", "vendor-date", "status", "purchases", "recoverable-vat", "non-recoverable-vat", "amount"];
  const [visibleColumns, setVisibleColumns] = React.useState(defaultColumns);
  const exportAction = useReportDownload<{ from?: string; to?: string; q?: string; partyId?: string; minAmount?: string; maxAmount?: string; format: "csv" | "xlsx" | "pdf" }>(
    (body, token) => exportPurchaseRegister("register", body, token), stepUp);

  const load = React.useCallback(async (filters: Query) => {
    setLoading(true);
    setError(null);
    try {
      setData(filters.pageSize === 0 ? await fetchAllRegisterRows(getPurchaseRegister, filters) : await getPurchaseRegister(filters));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load the purchase register.");
    } finally {
      setLoading(false);
    }
  }, []);

  const currency = currencySymbol || data?.metadata.currency || "";
  const columns: RegisterReportColumn<PurchaseRegisterRow>[] = [
    { key: "date", title: "Accounting date", render: (row) => renderDate(row.accountingDate) },
    ...(showSecondaryDate ? [{ key: "secondary-date", title: "Secondary Date", render: (row: PurchaseRegisterRow) => formatSecondaryDate(row.accountingDate, dateSeparator) }] : []),
    {
      key: "voucher",
      title: "Voucher",
      render: (row) => <><strong>{row.voucherNumber}</strong>{row.reversalOfVoucherId ? <span className="block text-xs text-muted-foreground">Reversal</span> : null}</>,
    },
    { key: "supplier", title: "Supplier", render: (row) => row.party?.name ?? "Unassigned" },
    { key: "vendor-reference", title: "Supplier bill", render: (row) => row.vendorInvoiceNo ?? "â€”" },
    { key: "vendor-date", title: "Supplier Invoice Date", render: (row) => row.vendorInvoiceDate ?? "â€”" },
    { key: "document-kind", title: "Purchase Type", render: (row) => row.purchaseDocumentKind ?? "â€”" },
    { key: "status", title: "Status", render: (row) => row.status },
    { key: "purchases", title: "Purchases (base currency)", align: "right", render: (row) => formatReportAmount(row.purchases, currency, amountDisplay) },
    { key: "returns", title: "Returns (base currency)", align: "right", render: (row) => formatReportAmount(row.returns, currency, amountDisplay) },
    { key: "recoverable-vat", title: "Recoverable VAT", align: "right", render: (row) => formatReportAmount(row.recoverableVat, currency, amountDisplay) },
    { key: "non-recoverable-vat", title: "Non-recoverable VAT", align: "right", render: (row) => formatReportAmount(row.nonRecoverableVat, currency, amountDisplay) },
    { key: "document-currency", title: "Document Currency", render: (row) => row.documentCurrency ?? currency },
    { key: "exchange-rate", title: "Exchange Rate", align: "right", render: (row) => row.documentExchangeRate },
    { key: "amount", title: "Gross Document Amount", align: "right", render: (row) => formatReportAmount(row.documentTotal ?? "0", currency, amountDisplay) },
    { key: "items", title: "Purchase Details", render: (row) => row.lines?.map((line) => `${line.name} · ${line.lineType === "expense" ? "expense/service" : `qty ${line.qty}`}`).join(" · ") ?? "—" },
  ];

  const summary = data ? [
    { label: "Gross purchases", value: data.totals.purchases, currency: data.metadata.currency, tone: "blue" as const },
    { label: "Returns", value: data.totals.returns, currency: data.metadata.currency },
    { label: "Input VAT", value: data.totals.recoverableVat, currency: data.metadata.currency, tone: "green" as const },
    { label: "Gross document total", value: data.totals.documentTotal, currency: data.metadata.currency },
    { label: "Net purchase cost", value: data.totals.netItemCost, currency: data.metadata.currency, tone: "violet" as const },
  ] : [];

  return (
    <>
    <DocumentRegisterReport
      title="Purchase Register"
      titleIcon={transactionReportIcons.purchase}
      description="Posted purchase invoices and reversals with server-reported item costs and VAT."
      headerNavigation={<RegisterReportBackButton />}
      actions={<RegisterReportActions disabled={!data} busy={exportAction.busy} onPrint={() => window.print()} onExport={(format) => void exportAction.download({ from: query.from, to: query.to, q: query.q, partyId: query.partyId, minAmount: query.minAmount, maxAmount: query.maxAmount, format })} />}
      metadata={data?.metadata ?? null}
      rows={data?.rows ?? []}
      columns={columns}
      summary={summary}
      incompleteDocuments={data?.incompleteDocuments ?? 0}
      pagination={data?.pagination ?? null}
      hideDateInputs hideApplyButton externalFilterSettings visibleColumnKeys={showSecondaryDate ? [...visibleColumns, "secondary-date"] : visibleColumns}
      filterControls={<RegisterFilterBar searchPlaceholder="Search purchases..." amountLabel="Net Purchase Amount (excluding VAT)" columns={columns.map(({ key, title }) => ({ key, label: title }))} defaultColumns={defaultColumns} onChange={(filters) => {
        const next = { ...query, from: filters.from, to: filters.to, q: filters.q || undefined, partyId: filters.partyId, minAmount: filters.minAmount, maxAmount: filters.maxAmount, page: 1 };
        setVisibleColumns(filters.visibleColumns); setAmountDisplay(filters.amountDisplay); setDateSeparator(filters.dateSeparator); setShowSecondaryDate(filters.showSecondaryDate); setQuery(next); void load(next);
      }} />}
      from={query.from ?? ""}
      to={query.to ?? ""}
      loading={loading}
      error={error}
      currencySymbol={currencySymbol} amountDisplay={amountDisplay} formatDate={(value) => formatDate(value, dateSeparator)}
      printLabel={null}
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


