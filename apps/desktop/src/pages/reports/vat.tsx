import React from "react";
import { useNavigate } from "react-router-dom";
import { VatRegisterReport, type VatRegisterColumn, type VatRegisterRow, type VatRegisterSource } from "@lekhaly/ui";
import AdvancedFilterBar, { type FilterValueState } from "@/components/app/advanced-filter-bar";
import { getVatReport } from "@/lib/api/taxes";
import { getCurrencySettings, subscribeUi } from "@/lib/store/ui";
import { useSettings } from "@/lib/store/settings";
import { useDateFormat } from "@/lib/date-format";
import { getDateDisplay } from "@/lib/dates/display";

const pad2 = (value: number) => String(value).padStart(2, "0");
const inputDate = (value: Date | null | undefined) => value ? `${value.getFullYear()}-${pad2(value.getMonth() + 1)}-${pad2(value.getDate())}` : "";
const defaultColumns: VatRegisterColumn[] = ["date", "document", "party", "source", "taxCode", "taxableAmount", "rate", "vatAmount", "account"];

export default function VatReportPage() {
  const navigate = useNavigate();
  const [rows, setRows] = React.useState<VatRegisterRow[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [initialized, setInitialized] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [sourceFilter, setSourceFilter] = React.useState<"all" | VatRegisterSource>("all");
  const [visibleColumns, setVisibleColumns] = React.useState<VatRegisterColumn[]>(defaultColumns);
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [currencySettings, setCurrencySettings] = React.useState(() => getCurrencySettings());
  const [exportBusy, setExportBusy] = React.useState(false);
  const regionalSettings = useSettings();
  const { dateFormat } = useDateFormat();
  React.useEffect(() => subscribeUi((settings) => setCurrencySettings({ currencyCode: settings.currencyCode, currencySymbol: settings.currencySymbol, numberFormat: settings.numberFormat })), []);

  const load = React.useCallback(async (period: { from?: string; to?: string }) => {
    setLoading(true); setError(null);
    try { setRows((await getVatReport(period)).rows); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load VAT transaction register."); }
    finally { setLoading(false); setInitialized(true); }
  }, []);

  const handleFilterChange = (state: FilterValueState) => {
    setSearchQuery(state.search ?? "");
    setSourceFilter(((Array.isArray(state.filters.source) ? state.filters.source[0] : state.filters.source) || "all") as "all" | VatRegisterSource);
    setVisibleColumns((state.visibleColumns as VatRegisterColumn[] | undefined)?.length ? state.visibleColumns as VatRegisterColumn[] : defaultColumns);
    const nextFrom = inputDate(state.dateRange?.from);
    const nextTo = inputDate(state.dateRange?.to);
    if (nextFrom && nextTo && (nextFrom !== from || nextTo !== to)) {
      setFrom(nextFrom); setTo(nextTo); void load({ from: nextFrom, to: nextTo });
    }
  };

  const exportRows = async (format: "csv" | "xlsx" | "pdf", tableRows: string[][]) => {
    setExportBusy(true); setError(null);
    try {
      if (format === "csv") {
        const csv = tableRows.map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(",")).join("\n");
        const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
        const link = document.createElement("a"); link.href = url; link.download = "vat-register.csv"; link.click(); URL.revokeObjectURL(url); return;
      }
      if (format === "xlsx") {
        const XLSX = await import("xlsx"); const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(tableRows), "VAT Register"); XLSX.writeFile(workbook, "vat-register.xlsx"); return;
      }
      const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
      const pdf = new jsPDF({ orientation: "landscape" }); pdf.text("VAT Transaction Register", 14, 16); autoTable(pdf, { head: [tableRows[0] ?? []], body: tableRows.slice(1), startY: 22 }); pdf.save("vat-register.pdf");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not export VAT transaction register."); }
    finally { setExportBusy(false); }
  };

  const filterBar = <AdvancedFilterBar config={{
    search: { enabled: true, placeholder: "Search documents, parties, tax codes, or accounts..." },
    dateRange: { enabled: true, defaultRange: "this_year", allowCustom: true, allowComparison: false, rangeLabels: { this_year: "Current Fiscal Year" } },
    defaultValues: { source: "all" },
    filters: [{ key: "source", label: "VAT Source", type: "select", priority: "primary", options: [
      { value: "all", label: "All Sources" }, { value: "sales", label: "Sales" }, { value: "purchase", label: "Purchases" },
      { value: "expense", label: "Expenses" }, { value: "fixed_asset", label: "Fixed Assets" }, { value: "other", label: "Other" },
    ] }],
    columns: [
      { key: "date", label: "Date", defaultVisible: true }, { key: "document", label: "Document Number", defaultVisible: true },
      { key: "party", label: "Party", defaultVisible: true }, { key: "source", label: "Source", defaultVisible: true },
      { key: "taxCode", label: "Tax Code / Treatment", defaultVisible: true }, { key: "taxableAmount", label: "Taxable Amount", defaultVisible: true },
      { key: "rate", label: "VAT Rate", defaultVisible: true }, { key: "vatAmount", label: "VAT Amount", defaultVisible: true },
      { key: "account", label: "Mapped VAT Account", defaultVisible: true },
    ], theme: { accentColor: "orange", density: "comfortable", variant: "flat" },
  }} onChange={handleFilterChange} className="w-full border-none bg-transparent p-0 shadow-none" />;

  return <VatRegisterReport rows={rows} filterBar={filterBar} searchQuery={searchQuery} sourceFilter={sourceFilter} visibleColumns={visibleColumns} currencySymbol={currencySettings.currencySymbol} numberFormat={currencySettings.numberFormat} showCurrencySymbol={regionalSettings.ledgerShowCurrencySymbol} formatDate={(date) => getDateDisplay({ ad: date, format: dateFormat }).primary} loading={loading || !initialized} error={error} exportBusy={exportBusy} onExport={exportRows} onVoucherClick={(id) => navigate(`/vouchers/view/${encodeURIComponent(id)}`)} onLedgerClick={(id) => navigate(`/reports/ledger?accountId=${encodeURIComponent(id)}`)} onRetry={() => void load({ from: from || undefined, to: to || undefined })} onBack={() => navigate("/reports")} onDashboard={() => navigate("/dashboard")} />;
}
