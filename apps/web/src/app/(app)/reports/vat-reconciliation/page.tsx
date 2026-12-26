"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { VatReconciliationReport, type VatReconciliationResponse, type VatReconciliationSource } from "@lekhaly/ui";
import AdvancedFilterBar, { type FilterValueState } from "@/components/app/advanced-filter-bar";
import { getVatReconciliation } from "@/lib/api/reports";
import { getCurrencySettings, subscribeUi } from "@/lib/store/ui";
import { useSettings } from "@/lib/store/settings";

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
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [currencySettings, setCurrencySettings] = React.useState(() => getCurrencySettings());
  const [exportBusy, setExportBusy] = React.useState(false);
  const regionalSettings = useSettings();
  React.useEffect(() => subscribeUi((settings) => setCurrencySettings({ currencyCode: settings.currencyCode, currencySymbol: settings.currencySymbol, numberFormat: settings.numberFormat })), []);

  const load = React.useCallback(async (period: { from?: string; to?: string }) => {
    setLoading(true); setError(null);
    try { setData(await getVatReconciliation(period)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load VAT reconciliation."); }
    finally { setLoading(false); setInitialized(true); }
  }, []);

  const handleFilterChange = (state: FilterValueState) => {
    setSearchQuery(state.search ?? "");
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
    columns: [], theme: { accentColor: "orange", density: "comfortable", variant: "flat" },
  }} onChange={handleFilterChange} className="w-full border-none bg-transparent p-0 shadow-none" />;

  return <VatReconciliationReport data={data} loading={loading || !initialized} error={error} filterBar={filterBar} searchQuery={searchQuery} sourceFilter={sourceFilter} currencySymbol={currencySettings.currencySymbol} amountDisplay={regionalSettings.ledgerBalanceStyle} showCurrencySymbol={regionalSettings.ledgerShowCurrencySymbol} numberFormat={currencySettings.numberFormat} exportBusy={exportBusy} onExport={exportRows} onRetry={() => void load({ from: from || undefined, to: to || undefined })} onBack={() => router.push("/reports")} onDashboard={() => router.push("/dashboard")} />;
}
