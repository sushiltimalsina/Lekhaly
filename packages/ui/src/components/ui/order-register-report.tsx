import * as React from "react";
import { DocumentRegisterReport, fetchAllRegisterRows, formatReportAmount, type ReportMetadata, type RegisterReportColumn } from "./document-register-report";
import { useReportDownload } from "./report-download";
import { transactionReportIcons } from "../../lib/transaction-report-icons";
import { Button } from "./button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./dropdown-menu";
import { ChevronDown, Download, FileDown, FileSpreadsheet, Printer } from "lucide-react";

export type OrderRegisterRow = {
  id: string; voucherId: string; orderNumber: string; voucherNumber: string; date: string; accountingDate: string; dateBs: string | null; status: string;
  party: { id: string; name: string } | null; reference: string | null; expectedDelivery: string | null;
  total: string; invoiceNumber: string | null;
  items: Array<{ name: string; unit: string; ordered: string; fulfilled: string; remaining: string }>;
};
export type OrderRegisterResponse = {
  metadata: ReportMetadata; register: "sales" | "purchase"; rows: OrderRegisterRow[];
  pagination: { page: number; pageSize: number; total: number };
  totals: { orders: number; orderValue: string; openOrders: number; completedOrders: number; cancelledOrders: number };
};
export type OrderRegisterQuery = { from?: string; to?: string; page: number; pageSize: number; q?: string; partyId?: string; status?: string; minAmount?: string; maxAmount?: string };
export type OrderRegisterExportFile = { contentBase64: string; contentType: string; fileName: string };
export type OrderRegisterExportQuery = Omit<OrderRegisterQuery, "page" | "pageSize"> & { format: "csv" | "xlsx" | "pdf" };
type OrderRegisterFilterState = Pick<OrderRegisterQuery, "from" | "to" | "q" | "partyId" | "status" | "minAmount" | "maxAmount"> & { amountDisplay?: "brackets" | "drcr"; dateSeparator?: "-" | "/" | "."; showSecondaryDate?: boolean };

export function OrderRegisterReport({ register, getReport, exportReport, authorizeExport, filterBar, headerNavigation, currencySymbol, formatDate, formatSecondaryDate }: {
  register: "sales" | "purchase";
  getReport: (query: OrderRegisterQuery) => Promise<OrderRegisterResponse>;
  exportReport: (query: OrderRegisterExportQuery, token?: string) => Promise<OrderRegisterExportFile>;
  authorizeExport: (body: { code: string }) => Promise<{ stepUpToken: string }>;
  filterBar?: (onChange: (filters: OrderRegisterFilterState, visibleColumns: string[]) => void, columns: RegisterReportColumn<OrderRegisterRow>[], defaultColumns: string[]) => React.ReactNode;
  headerNavigation?: React.ReactNode;
  currencySymbol?: string;
  formatDate?: (value: string, separator?: "-" | "/" | ".") => string;
  formatSecondaryDate?: (value: string, separator?: "-" | "/" | ".") => string;
}) {
  const title = register === "sales" ? "Sales Order Register" : "Purchase Order Register";
  const completed = register === "sales" ? "Fulfilled" : "Received";
  const [query, setQuery] = React.useState<OrderRegisterQuery>({ page: 1, pageSize: 50 });
  const [data, setData] = React.useState<OrderRegisterResponse | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const defaultColumns = ["date", "number", "party", "status", "total"];
  const [visibleColumns, setVisibleColumns] = React.useState(defaultColumns);
  const [amountDisplay, setAmountDisplay] = React.useState<"brackets" | "drcr">("brackets");
  const [dateSeparator, setDateSeparator] = React.useState<"-" | "/" | ".">("-");
  const [showSecondaryDate, setShowSecondaryDate] = React.useState(false);
  const exportAction = useReportDownload<OrderRegisterExportQuery>(exportReport, authorizeExport);
  const load = React.useCallback(async (value: OrderRegisterQuery) => {
    setLoading(true); setError(null);
    try { setData(value.pageSize === 0
      ? await fetchAllRegisterRows(getReport, { ...value, pageSize: 200 })
      : await getReport(value)); } catch (e) { setError(e instanceof Error ? e.message : `Could not load ${title.toLowerCase()}.`); }
    finally { setLoading(false); }
  }, [getReport, title]);
  React.useEffect(() => { if (!filterBar) void load(query); }, []);
  const onExport = (format: "csv" | "xlsx" | "pdf") => exportAction.download({ from: query.from, to: query.to, q: query.q, partyId: query.partyId, status: query.status, minAmount: query.minAmount, maxAmount: query.maxAmount, format });
  const columns: RegisterReportColumn<OrderRegisterRow>[] = [
    { key: "date", title: "Date", render: (row) => formatDate?.(row.accountingDate, dateSeparator) ?? row.date },
    ...(showSecondaryDate ? [{ key: "secondary-date", title: "Secondary Date", render: (row: OrderRegisterRow) => formatSecondaryDate?.(row.accountingDate, dateSeparator) ?? "—" }] : []),
    { key: "number", title: "Order Number", render: (row) => <strong>{row.orderNumber}</strong> },
    { key: "party", title: register === "sales" ? "Customer" : "Supplier", render: (row) => row.party?.name ?? "Unassigned" },
    { key: "status", title: "Status", render: (row) => row.status },
    { key: "reference", title: register === "sales" ? "Customer PO Reference" : "Supplier Reference", render: (row) => row.reference ?? "—" },
    { key: "delivery", title: "Expected Delivery", render: (row) => row.expectedDelivery ?? "—" },
    { key: "fulfillment", title: register === "sales" ? "Fulfillment" : "Receipt", render: (row) => row.items.length ? <span>{row.items.map((item) => `${item.name}: ${item.fulfilled}/${item.ordered}${item.unit ? ` ${item.unit}` : ""}`).join(" · ")}</span> : "—" },
    { key: "total", title: "Order Total", align: "right", render: (row) => formatReportAmount(row.total, currencySymbol || data?.metadata.currency || "", amountDisplay) },
  ];
  const summary = data ? [
    { label: "Orders", value: String(data.totals.orders), currency: "", display: "count" as const, tone: "blue" as const },
    { label: "Open Orders", value: String(data.totals.openOrders), currency: "", display: "count" as const },
    { label: completed, value: String(data.totals.completedOrders), currency: "", display: "count" as const, tone: "green" as const },
    { label: "Order Value", value: data.totals.orderValue, currency: data.metadata.currency, tone: "violet" as const },
  ] : [];
  return <><DocumentRegisterReport title={title} titleIcon={register === "sales" ? transactionReportIcons.salesOrder : transactionReportIcons.purchaseOrder}
    headerNavigation={headerNavigation} currencySymbol={currencySymbol} amountDisplay={amountDisplay} formatDate={(value) => formatDate?.(value, dateSeparator) ?? value}
    description={`Orders, fulfillment and recorded order value for the selected period.`}
    metadata={data?.metadata ?? null} rows={data?.rows ?? []} columns={columns} summary={summary} incompleteDocuments={0}
    pagination={data?.pagination ?? null} from={query.from ?? ""} to={query.to ?? ""} loading={loading} error={error}
    onFromChange={(from) => setQuery((v) => ({ ...v, from: from || undefined, page: 1 }))}
    onToChange={(to) => setQuery((v) => ({ ...v, to: to || undefined, page: 1 }))}
    hideDateInputs={Boolean(filterBar)} hideApplyButton={Boolean(filterBar)} externalFilterSettings={Boolean(filterBar)} visibleColumnKeys={showSecondaryDate ? [...visibleColumns, "secondary-date"] : visibleColumns}
    filterControls={filterBar?.((filters, columns) => { const { amountDisplay: nextAmountDisplay, dateSeparator: nextDateSeparator, showSecondaryDate: nextShowSecondaryDate, ...queryFilters } = filters; if (nextAmountDisplay) setAmountDisplay(nextAmountDisplay); setDateSeparator(nextDateSeparator ?? "-"); setShowSecondaryDate(Boolean(nextShowSecondaryDate)); const next = { ...query, ...queryFilters, page: 1 }; setVisibleColumns(columns); setQuery(next); void load(next); }, columns, defaultColumns) ?? <label className="text-sm text-muted-foreground">Status<select aria-label="Order status" value={query.status ?? ""} onChange={(event) => setQuery((v) => ({ ...v, status: event.target.value || undefined, page: 1 }))} className="mt-1 block rounded-lg border border-border bg-background px-3 py-2 text-foreground"><option value="">All statuses</option><option value="draft">Draft</option><option value="open">Open</option><option value={register === "sales" ? "fulfilled" : "received"}>{completed}</option><option value="cancelled">Cancelled</option></select></label>}
    search={filterBar ? undefined : query.q ?? ""} searchLabel="Search orders" onSearchChange={filterBar ? undefined : (q) => setQuery((v) => ({ ...v, q: q || undefined, page: 1 }))}
    amountMin={filterBar ? undefined : query.minAmount ?? ""} amountMax={filterBar ? undefined : query.maxAmount ?? ""} onAmountRangeChange={filterBar ? undefined : (minAmount, maxAmount) => setQuery((v) => ({ ...v, minAmount: minAmount || undefined, maxAmount: maxAmount || undefined, page: 1 }))}
    defaultColumnKeys={defaultColumns}
    onApply={() => void load(query)} onRetry={() => void load(query)} pageSizeValue={query.pageSize}
    onPageSizeChange={(pageSize) => { const next = { ...query, page: 1, pageSize }; setQuery(next); void load(next); }}
    onPageChange={(page) => { const next = { ...query, page }; setQuery(next); void load(next); }}
    actions={<div className="flex items-center justify-end gap-2 print:hidden"><Button type="button" variant="outline" disabled={!data || loading || exportAction.busy} onClick={() => window.print()}><Printer className="mr-2 h-4 w-4" />Print</Button><DropdownMenu><DropdownMenuTrigger asChild><Button type="button" disabled={!data || loading || exportAction.busy}>{exportAction.busy ? "Exporting…" : "Export"}<Download className="ml-2 h-4 w-4" /><ChevronDown className="ml-1 h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end" width={180}><DropdownMenuItem onClick={() => void onExport("pdf")}><FileDown className="mr-2 h-4 w-4" />PDF</DropdownMenuItem><DropdownMenuItem onClick={() => void onExport("xlsx")}><FileSpreadsheet className="mr-2 h-4 w-4" />Excel</DropdownMenuItem><DropdownMenuItem onClick={() => void onExport("csv")}><FileDown className="mr-2 h-4 w-4" />CSV</DropdownMenuItem></DropdownMenuContent></DropdownMenu></div>}
    onRowClick={(row) => { window.location.href = `/${register}-orders/view/${encodeURIComponent(row.id)}`; }} />{exportAction.feedback}</>;
}
