"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { VatReconciliationReport, type VatReconciliationColumn, type VatReconciliationResponse, type VatReconciliationSource } from "@lekhaly/ui";
import AdvancedFilterBar, { type FilterValueState } from "@/components/app/advanced-filter-bar";
import { getVatReconciliation } from "@/lib/api/reports";
import { getCurrencySettings, subscribeUi } from "@/lib/store/ui";
import { useSettings } from "@/lib/store/settings";
import { useDateFormat } from "@/lib/date-format";
import { getDateDisplay } from "@/lib/dates/display";

const pad2 = (value: number) => String(value).padStart(2, "0");
const inputDate = (value: Date | null | undefined) => value ? `${value.getFullYear()}-${pad2(value.getMonth() + 1)}-${pad2(value.getDate())}` : "";

export default function VatReconciliationPage() {
  const router = useRouter();
  const [data, setData] = React.useState<VatReconciliationResponse | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [initialized, setInitialized] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [sourceFilter, setSourceFilter] = React.useState<"all" | VatReconciliationSource>("all");
  const [visibleColumns, setVisibleColumns] = React.useState<VatReconciliationColumn[]>(["date", "voucher", "party", "account", "source", "role", "debit", "credit"]);
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [currencySettings, setCurrencySettings] = React.useState(() => getCurrencySettings());
  const [exportBusy, setExportBusy] = React.useState(false);
  const regionalSettings = useSettings();
  const { dateFormat } = useDateFormat();
  React.useEffect(() => subscribeUi((settings) => setCurrencySettings({ currencyCode: settings.currencyCode, currencySymbol: settings.currencySymbol, numberFormat: settings.numberFormat })), []);

  const load = React.useCallback(async (period: { from?: string; to?: string }) => {
    setLoading(true); setError(null);
    try { setData(await getVatReconciliation(period)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load VAT reconciliation."); }
    finally { setLoading(false); setInitialized(true); }
  }, []);

  const handleFilterChange = (state: FilterValueState) => {
    setSearchQuery(state.search ?? "");
    setVisibleColumns((state.visibleColumns as VatReconciliationColumn[] | undefined)?.length ? state.visibleColumns as VatReconciliationColumn[] : ["date", "voucher", "party", "account", "source", "role", "debit", "credit"]);
    const selected = state.filters.source;
    setSourceFilter((Array.isArray(selected) ? selected[0] : selected) || "all");
    const nextFrom = inputDate(state.dateRange?.from);
    const nextTo = inputDate(state.dateRange?.to);
    if (nextFrom && nextTo && (nextFrom !== from || nextTo !== to)) {
      setFrom(nextFrom); setTo(nextTo); void load({ from: nextFrom, to: nextTo });
    }
  };

  const exportRows = async (format: "csv" | "xlsx" | "pdf", rows: string[][]) => {
    setExportBusy(true); setError(null);
    try {
      if (format === "csv") {
        const csv = rows.map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(",")).join("\n");
        const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
        const link = document.createElement("a"); link.href = url; link.download = "vat-reconciliation.csv"; link.click(); URL.revokeObjectURL(url); return;
      }
      if (format === "xlsx") {
        const XLSX = await import("xlsx"); const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), "VAT Reconciliation"); XLSX.writeFile(workbook, "vat-reconciliation.xlsx"); return;
      }
      const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
      const pdf = new jsPDF(); pdf.text("VAT Reconciliation", 14, 16); autoTable(pdf, { head: [rows[0] ?? []], body: rows.slice(1), startY: 22 }); pdf.save("vat-reconciliation.pdf");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not export VAT reconciliation."); }
    finally { setExportBusy(false); }
  };

  const filterBar = <AdvancedFilterBar config={{
    search: { enabled: true, placeholder: "Search VAT accounts or vouchers..." },
    dateRange: { enabled: true, defaultRange: "this_year", allowCustom: true, allowComparison: false, rangeLabels: { this_year: "Current Fiscal Year" } },
    filters: [{ key: "source", label: "VAT Source", type: "select", priority: "primary", defaultValue: "all", options: [
      { value: "all", label: "All Sources" }, { value: "sales", label: "Sales VAT" }, { value: "purchase", label: "Purchase VAT" },
      { value: "expense", label: "Expense VAT" }, { value: "fixed_asset", label: "Fixed Asset VAT" }, { value: "other", label: "Other VAT" },
    ] }],
    columns: [
      { key: "date", label: "Date", defaultVisible: true }, { key: "voucher", label: "Voucher Number", defaultVisible: true },
      { key: "party", label: "Party", defaultVisible: true }, { key: "account", label: "Account", defaultVisible: true },
      { key: "source", label: "Source", defaultVisible: true }, { key: "role", label: "Role", defaultVisible: true },
      { key: "debit", label: "Debit", defaultVisible: true }, { key: "credit", label: "Credit", defaultVisible: true },
    ], theme: { accentColor: "orange", density: "comfortable", variant: "flat" },
  }} onChange={handleFilterChange} className="w-full border-none bg-transparent p-0 shadow-none" />;

  return <VatReconciliationReport data={data} loading={loading || !initialized} error={error} filterBar={filterBar} searchQuery={searchQuery} sourceFilter={sourceFilter} visibleColumns={visibleColumns} currencySymbol={currencySettings.currencySymbol} amountDisplay={regionalSettings.ledgerBalanceStyle} showCurrencySymbol={regionalSettings.ledgerShowCurrencySymbol} numberFormat={currencySettings.numberFormat} formatDate={(date) => getDateDisplay({ ad: date, format: dateFormat }).primary} exportBusy={exportBusy} onExport={exportRows} onVoucherClick={(id) => router.push(`/vouchers/${encodeURIComponent(id)}`)} onRetry={() => void load({ from: from || undefined, to: to || undefined })} onBack={() => router.push("/reports")} onDashboard={() => router.push("/dashboard")} />;
}
