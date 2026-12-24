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
import { RegisterFilterBar, RegisterReportActions, RegisterReportBackButton, useRegisterFormatSettings } from "@/components/app/register-filter-bar";

type Query = { from?: string; to?: string; page: number; pageSize: number; q?: string; partyId?: string; minAmount?: string; maxAmount?: string };
const initialQuery: Query = { page: 1, pageSize: 50 };

export default function SalesRegisterPage() {
  const { currencySymbol, formatDate, formatSecondaryDate } = useRegisterFormatSettings();
  const [amountDisplay, setAmountDisplay] = React.useState<"brackets" | "drcr">("brackets");
  const [dateSeparator, setDateSeparator] = React.useState<"-" | "/" | ".">("-");
  const [showSecondaryDate, setShowSecondaryDate] = React.useState(false);
  const renderDate = (value: string) => formatDate(value, dateSeparator);
  const [query, setQuery] = React.useState(initialQuery);
  const [data, setData] = React.useState<SalesRegisterResponse | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const defaultColumns = ["date", "invoice", "customer", "status", "net-sales", "tax", "billed"];
  const [visibleColumns, setVisibleColumns] = React.useState(defaultColumns);
  const exportAction = useReportDownload<{ from?: string; to?: string; q?: string; partyId?: string; minAmount?: string; maxAmount?: string; format: "csv" | "xlsx" | "pdf" }>(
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

  const columns: RegisterReportColumn<SalesRegisterRow>[] = [
    { key: "date", title: "Accounting date", render: (row) => renderDate(row.accountingDate) },
    ...(showSecondaryDate ? [{ key: "secondary-date", title: "Secondary Date", render: (row: SalesRegisterRow) => formatSecondaryDate(row.accountingDate, dateSeparator) }] : []),
    {
      key: "invoice",
      title: "Invoice",
      render: (row) => <><strong>{row.invoiceNumber}</strong>{row.reversalOfVoucherId ? <span className="block text-xs text-muted-foreground">Reversal</span> : null}</>,
    },
    { key: "customer", title: "Customer", render: (row) => row.party?.name ?? "Unassigned" },
    { key: "status", title: "Status", render: (row) => row.status },
    { key: "gross", title: "Gross Sales", align: "right", render: (row) => formatReportAmount(row.grossSales, currencySymbol || row.currency, amountDisplay) },
    { key: "returns", title: "Returns", align: "right", render: (row) => formatReportAmount(row.returns, currencySymbol || row.currency, amountDisplay) },
    { key: "discounts", title: "Discounts", align: "right", render: (row) => formatReportAmount(row.discounts, currencySymbol || row.currency, amountDisplay) },
    { key: "deductions", title: "Other Deductions", align: "right", render: (row) => formatReportAmount(row.otherDeductions, currencySymbol || row.currency, amountDisplay) },
    { key: "additions", title: "Additions", align: "right", render: (row) => formatReportAmount(row.additions, currencySymbol || row.currency, amountDisplay) },
    { key: "net-sales", title: "Net sales", align: "right", render: (row) => formatReportAmount(row.netSales, currencySymbol || row.currency, amountDisplay) },
    { key: "tax", title: "Tax", align: "right", render: (row) => formatReportAmount(row.tax, currencySymbol || row.currency, amountDisplay) },
    { key: "billed", title: "Billed", align: "right", render: (row) => formatReportAmount(row.billed, currencySymbol || row.currency, amountDisplay) },
    { key: "revenue", title: "Posted Revenue", align: "right", render: (row) => formatReportAmount(row.postedRevenue, currencySymbol || row.currency, amountDisplay) },
    { key: "cogs", title: "Cost Of Sales", align: "right", render: (row) => formatReportAmount(row.postedCostOfSales, currencySymbol || row.currency, amountDisplay) },
    { key: "gross-profit", title: "Gross profit", align: "right", render: (row) => row.grossProfit === null ? "Unavailable" : formatReportAmount(row.grossProfit, currencySymbol || row.currency, amountDisplay) },
  ];

  const summary = data?.totalsByCurrency.flatMap((total) => [
    { label: "Gross sales", value: total.grossSales, currency: total.currency, tone: "blue" as const },
    { label: "Net sales", value: total.netSales, currency: total.currency },
    { label: "Discounts given", value: total.discounts, currency: total.currency, tone: "violet" as const },
    { label: "Sales tax payable", value: total.tax, currency: total.currency, tone: "red" as const },
  ]) ?? [];

  return (
    <>
    <DocumentRegisterReport
      title="Sales Register"
      titleIcon={transactionReportIcons.sales}
      description="Posted sales invoices and reversals with server-reported ledger and document totals."
      headerNavigation={<RegisterReportBackButton />}
      actions={<RegisterReportActions disabled={!data} busy={exportAction.busy} onPrint={() => window.print()} onExport={(format) => void exportAction.download({ from: query.from, to: query.to, q: query.q, partyId: query.partyId, minAmount: query.minAmount, maxAmount: query.maxAmount, format })} />}
      metadata={data?.metadata ?? null}
      rows={data?.rows ?? []}
      columns={columns}
      summary={summary}
      incompleteDocuments={data?.incompleteDocuments ?? 0}
      pagination={data?.pagination ?? null}
      hideDateInputs hideApplyButton externalFilterSettings visibleColumnKeys={showSecondaryDate ? [...visibleColumns, "secondary-date"] : visibleColumns}
      filterControls={<RegisterFilterBar searchPlaceholder="Search sales..." amountLabel="Net Invoice Amount" columns={columns.map(({ key, title }) => ({ key, label: title }))} defaultColumns={defaultColumns} onChange={(filters) => {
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


