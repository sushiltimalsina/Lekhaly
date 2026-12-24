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
import { exportSalesRegister, getSalesReturnRegister } from "@/lib/api/reports";
import { stepUp } from "@/lib/api/auth";
import { RegisterFilterBar, RegisterReportActions, RegisterReportBackButton, useRegisterFormatSettings } from "@/components/app/register-filter-bar";

type Query = { from?: string; to?: string; page: number; pageSize: number; q?: string; partyId?: string; minAmount?: string; maxAmount?: string };
const initialQuery: Query = { page: 1, pageSize: 50 };

export default function SalesReturnRegisterPage() {
  const { currencySymbol, formatDate, formatSecondaryDate } = useRegisterFormatSettings();
  const [amountDisplay, setAmountDisplay] = React.useState<"brackets" | "drcr">("brackets");
  const [dateSeparator, setDateSeparator] = React.useState<"-" | "/" | ".">("-");
  const [showSecondaryDate, setShowSecondaryDate] = React.useState(false);
  const renderDate = (value: string) => formatDate(value, dateSeparator);
  const [query, setQuery] = React.useState(initialQuery);
  const [data, setData] = React.useState<SalesRegisterResponse | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const defaultColumns = ["date", "return", "customer", "status", "returns", "tax", "billed"];
  const [visibleColumns, setVisibleColumns] = React.useState(defaultColumns);
  const exportAction = useReportDownload<{ from?: string; to?: string; q?: string; partyId?: string; minAmount?: string; maxAmount?: string; format: "csv" | "xlsx" | "pdf" }>(
    (body, token) => exportSalesRegister("returns", body, token), stepUp);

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

  const columns: RegisterReportColumn<SalesRegisterRow>[] = [
    { key: "date", title: "Accounting date", render: (row) => renderDate(row.accountingDate) },
    ...(showSecondaryDate ? [{ key: "secondary-date", title: "Secondary Date", render: (row: SalesRegisterRow) => formatSecondaryDate(row.accountingDate, dateSeparator) }] : []),
    { key: "return", title: "Credit Note", render: (row) => <><strong>{row.invoiceNumber}</strong>{row.reversalOfVoucherId ? <span className="block text-xs text-muted-foreground">Reversal</span> : null}</> },
    { key: "customer", title: "Customer", render: (row) => row.party?.name ?? "Unassigned" },
    { key: "status", title: "Status", render: (row) => row.status },
    { key: "original-invoice-number", title: "Original Sales Invoice Number", render: (row) => row.originalInvoiceNumber ?? "—" },
    { key: "original-invoice-amount", title: "Original Invoice Amount", align: "right", render: (row) => row.originalInvoiceAmount == null ? "—" : formatReportAmount(row.originalInvoiceAmount, currencySymbol || row.currency, amountDisplay) },
    { key: "original-invoice-taxable", title: "Original Invoice Taxable Amount", align: "right", render: (row) => row.originalInvoiceTaxableAmount == null ? "—" : formatReportAmount(row.originalInvoiceTaxableAmount, currencySymbol || row.currency, amountDisplay) },
    { key: "original-invoice-tax", title: "Original Invoice Tax Amount", align: "right", render: (row) => row.originalInvoiceTaxAmount == null ? "—" : formatReportAmount(row.originalInvoiceTaxAmount, currencySymbol || row.currency, amountDisplay) },
    { key: "original-invoice-sundries", title: "Original Invoice Sundries", align: "right", render: (row) => row.originalInvoiceSundries == null ? "—" : formatReportAmount(row.originalInvoiceSundries, currencySymbol || row.currency, amountDisplay) },
    { key: "gross", title: "Original Sales", align: "right", render: (row) => formatReportAmount(row.grossSales, currencySymbol || row.currency, amountDisplay) },
    { key: "returns", title: "Returns", align: "right", render: (row) => formatReportAmount(row.returns, currencySymbol || row.currency, amountDisplay) },
    { key: "discounts", title: "Discounts", align: "right", render: (row) => formatReportAmount(row.discounts, currencySymbol || row.currency, amountDisplay) },
    { key: "deductions", title: "Other Deductions", align: "right", render: (row) => formatReportAmount(row.otherDeductions, currencySymbol || row.currency, amountDisplay) },
    { key: "additions", title: "Additions", align: "right", render: (row) => formatReportAmount(row.additions, currencySymbol || row.currency, amountDisplay) },
    { key: "net-sales", title: "Net Sales Effect", align: "right", render: (row) => formatReportAmount(row.netSales, currencySymbol || row.currency, amountDisplay) },
    { key: "tax", title: "Tax", align: "right", render: (row) => formatReportAmount(row.tax, currencySymbol || row.currency, amountDisplay) },
    { key: "billed", title: "Credit Amount", align: "right", render: (row) => formatReportAmount(row.billed, currencySymbol || row.currency, amountDisplay) },
  ];

  const summary = data?.totalsByCurrency.flatMap((total) => [
    { label: "Gross returns", value: total.returns, currency: total.currency, tone: "red" as const },
    { label: "Return discounts", value: total.discounts, currency: total.currency, tone: "violet" as const },
    { label: "Tax reversed", value: total.tax, currency: total.currency, tone: "red" as const },
    { label: "Net sales effect", value: total.netSales, currency: total.currency, tone: "blue" as const },
  ]) ?? [];

  return (
    <>
    <DocumentRegisterReport
      title="Sales Return Register"
      titleIcon={transactionReportIcons.salesReturn}
      description="Posted sales returns and reversals with server-reported document and ledger amounts."
      headerNavigation={<RegisterReportBackButton />}
      actions={<RegisterReportActions disabled={!data} busy={exportAction.busy} onPrint={() => window.print()} onExport={(format) => void exportAction.download({ from: query.from, to: query.to, q: query.q, partyId: query.partyId, minAmount: query.minAmount, maxAmount: query.maxAmount, format })} />}
      metadata={data?.metadata ?? null}
      rows={data?.rows ?? []}
      columns={columns}
      summary={summary}
      incompleteDocuments={data?.incompleteDocuments ?? 0}
      pagination={data?.pagination ?? null}
      hideDateInputs hideApplyButton externalFilterSettings visibleColumnKeys={showSecondaryDate ? [...visibleColumns, "secondary-date"] : visibleColumns}
      filterControls={<RegisterFilterBar searchPlaceholder="Search sales returns..." amountLabel="Net Sales Return Amount" columns={columns.map(({ key, title }) => ({ key, label: title }))} defaultColumns={defaultColumns} onChange={(filters) => {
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


