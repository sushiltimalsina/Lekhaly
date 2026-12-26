"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import AdvancedFilterBar, { type FilterValueState } from "@/components/app/advanced-filter-bar";
import { getFixedAssetRegister, type FixedAssetRegisterData } from "@/lib/api/reports";
import { getCurrencySettings, subscribeUi } from "@/lib/store/ui";
import { useSettings } from "@/lib/store/settings";
import { useDateFormat } from "@/lib/date-format";
import { getDateDisplay } from "@/lib/dates/display";
import { FixedAssetRegisterReport } from "@lekhaly/ui";

const dateParam = (date: Date | null | undefined) => date ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}` : undefined;
const filterValue = (value: unknown) => Array.isArray(value) ? String(value[0] ?? "") : String(value ?? "");

export default function FixedAssetRegisterPage() {
  const router = useRouter();
  const [report, setReport] = React.useState<FixedAssetRegisterData | null>(null);
  const [asOf, setAsOf] = React.useState(() => dateParam(new Date())!);
  const [search, setSearch] = React.useState("");
  const [category, setCategory] = React.useState("");
  const [location, setLocation] = React.useState("");
  const [status, setStatus] = React.useState<"all" | "active" | "disposed">("all");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [exportBusy, setExportBusy] = React.useState(false);
  const [refreshKey, setRefreshKey] = React.useState(0);
  const [currency, setCurrency] = React.useState(() => getCurrencySettings());
  const regional = useSettings();
  const { dateFormat } = useDateFormat();
  React.useEffect(() => subscribeUi((settings) => setCurrency({ currencyCode: settings.currencyCode, currencySymbol: settings.currencySymbol, numberFormat: settings.numberFormat })), []);
  React.useEffect(() => {
    let active = true;
    setLoading(true); setError(null);
    void getFixedAssetRegister({ asOf, q: search || undefined, category: category || undefined, location: location || undefined, status })
      .then((data) => { if (active) setReport(data); })
      .catch((cause: any) => { if (active) { setError(cause?.message ?? "Could not load the fixed asset register."); setReport(null); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [asOf, category, location, search, status, refreshKey]);

  const handleFilters = (state: FilterValueState) => {
    setSearch(state.search ?? "");
    const selectedDate = state.dateRange?.to ?? state.dateRange?.from;
    if (selectedDate) setAsOf(dateParam(selectedDate)!);
    const nextStatus = filterValue(state.filters.status);
    setStatus(nextStatus === "active" || nextStatus === "disposed" ? nextStatus : "all");
    setCategory(filterValue(state.filters.category));
    setLocation(filterValue(state.filters.location));
  };
  const filterBar = <AdvancedFilterBar config={{
    search: { enabled: true, placeholder: "Search assets, serials, vouchers, or ledgers..." },
    dateRange: { enabled: true, defaultRange: "today", allowCustom: true, allowComparison: false, label: "As of" },
    filters: [
      { key: "status", label: "Asset Status", type: "select", priority: "primary", options: [{ value: "", label: "All Assets" }, { value: "active", label: "Active" }, { value: "disposed", label: "Disposed" }] },
      { key: "category", label: "Asset Ledger Group", type: "select", searchable: true, options: [{ value: "", label: "All Asset Ledger Groups" }, ...(report?.categories ?? []).map((value) => ({ value, label: value }))] },
      { key: "location", label: "Location", type: "select", searchable: true, options: [{ value: "", label: "All Locations" }, ...(report?.locations ?? []).map((value) => ({ value, label: value }))] },
    ], columns: [], theme: { accentColor: "blue", density: "comfortable", variant: "flat" }
  }} columnsInFilterPanel filterPanelLabel="Filter Settings" onChange={handleFilters} className="w-full border-none bg-transparent p-0 shadow-none" />;
  const formatDate = (value: string) => getDateDisplay({ ad: value, format: dateFormat }).primary;
  const exportRows = async (format: "csv" | "xlsx" | "pdf", rows: string[][]) => {
    setExportBusy(true); setError(null);
    try {
      if (format === "csv") {
        const csv = rows.map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(",")).join("\n");
        const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); const link = document.createElement("a"); link.href = url; link.download = "fixed-asset-register.csv"; link.click(); URL.revokeObjectURL(url); return;
      }
      if (format === "xlsx") { const XLSX = await import("xlsx"); const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), "Fixed Asset Register"); XLSX.writeFile(book, "fixed-asset-register.xlsx"); return; }
      const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]); const pdf = new jsPDF({ orientation: "landscape" }); pdf.text("Fixed Asset Register", 14, 16); autoTable(pdf, { head: [rows[0] ?? []], body: rows.slice(1), startY: 22, styles: { fontSize: 7 } }); pdf.save("fixed-asset-register.pdf");
    } catch (cause: any) { setError(cause?.message ?? "Could not export the fixed asset register."); }
    finally { setExportBusy(false); }
  };
  return <FixedAssetRegisterReport data={report} filterBar={filterBar} loading={loading} error={error} currencySymbol={currency.currencySymbol} numberFormat={currency.numberFormat} showCurrencySymbol={regional.ledgerShowCurrencySymbol} formatDate={formatDate} onPrint={() => window.print()} onExport={exportRows} exportBusy={exportBusy} onVoucherClick={(id) => router.push(`/vouchers/${encodeURIComponent(id)}`)} onLedgerClick={(id) => router.push(`/reports/ledger?accountId=${encodeURIComponent(id)}`)} onRetry={() => setRefreshKey((current) => current + 1)} onBack={() => router.back()} onDashboard={() => router.push("/dashboard")} />;
}
