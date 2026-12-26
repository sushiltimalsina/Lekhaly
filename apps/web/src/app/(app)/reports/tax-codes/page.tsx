"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { TaxCodeReport, type TaxCodeReportData } from "@lekhaly/ui";
import AdvancedFilterBar, { type FilterValueState } from "@/components/app/advanced-filter-bar";
import { getTaxCodeReport } from "@/lib/api/taxes";
import { getCurrencySettings, subscribeUi } from "@/lib/store/ui";
import { useSettings } from "@/lib/store/settings";
import { useDateFormat } from "@/lib/date-format";
import { getDateDisplay } from "@/lib/dates/display";

const pad2 = (value: number) => String(value).padStart(2, "0");
const inputDate = (value: Date | null | undefined) => value ? `${value.getFullYear()}-${pad2(value.getMonth() + 1)}-${pad2(value.getDate())}` : "";

export default function TaxCodeReportPage() {
  const router = useRouter();
  const [data, setData] = React.useState<TaxCodeReportData | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [initialized, setInitialized] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [selectedTaxCodeId, setSelectedTaxCodeId] = React.useState("all");
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [currencySettings, setCurrencySettings] = React.useState(() => getCurrencySettings());
  const [exportBusy, setExportBusy] = React.useState(false);
  const regionalSettings = useSettings();
  const { dateFormat } = useDateFormat();
  React.useEffect(() => subscribeUi((settings) => setCurrencySettings({ currencyCode: settings.currencyCode, currencySymbol: settings.currencySymbol, numberFormat: settings.numberFormat })), []);

  const load = React.useCallback(async (period: { from?: string; to?: string }) => {
    setLoading(true); setError(null);
    try { setData(await getTaxCodeReport(period)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load the tax code report."); }
    finally { setLoading(false); setInitialized(true); }
  }, []);
  React.useEffect(() => { void load({}); }, [load]);

  const handleFilterChange = (state: FilterValueState) => {
    setSearchQuery(state.search ?? "");
    setSelectedTaxCodeId(String((Array.isArray(state.filters.taxCode) ? state.filters.taxCode[0] : state.filters.taxCode) || "all"));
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
        const link = document.createElement("a"); link.href = url; link.download = "tax-code-report.csv"; link.click(); URL.revokeObjectURL(url); return;
      }
      if (format === "xlsx") {
        const XLSX = await import("xlsx"); const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), "Tax Code Report"); XLSX.writeFile(workbook, "tax-code-report.xlsx"); return;
      }
      const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
      const pdf = new jsPDF({ orientation: "landscape" }); pdf.text("Tax Code Report", 14, 16); autoTable(pdf, { head: [rows[0] ?? []], body: rows.slice(1), startY: 22 }); pdf.save("tax-code-report.pdf");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not export the tax code report."); }
    finally { setExportBusy(false); }
  };

  const filterBar = <AdvancedFilterBar config={{
    search: { enabled: true, placeholder: "Search vouchers, parties, tax codes, or accounts..." },
    dateRange: { enabled: true, defaultRange: "this_year", allowCustom: true, allowComparison: false, rangeLabels: { this_year: "Current Fiscal Year" } },
    defaultValues: { taxCode: "all" },
    filters: [{ key: "taxCode", label: "Tax Code", type: "select", priority: "primary", searchable: true, options: [{ value: "all", label: "All Active Tax Codes" }, ...(data?.taxCodes ?? []).map((code) => ({ value: code.id, label: `${code.name} · ${code.rate}%` }))] }],
    columns: [], theme: { accentColor: "orange", density: "comfortable", variant: "flat" },
  }} onChange={handleFilterChange} className="w-full border-none bg-transparent p-0 shadow-none" />;

  return <TaxCodeReport data={data} filterBar={filterBar} searchQuery={searchQuery} selectedTaxCodeId={selectedTaxCodeId} currencySymbol={currencySettings.currencySymbol} numberFormat={currencySettings.numberFormat} showCurrencySymbol={regionalSettings.ledgerShowCurrencySymbol} formatDate={(date) => getDateDisplay({ ad: date, format: dateFormat }).primary} loading={loading || !initialized} error={error} exportBusy={exportBusy} onExport={exportRows} onVoucherClick={(id) => router.push(`/vouchers/${encodeURIComponent(id)}`)} onLedgerClick={(id) => router.push(`/reports/ledger?accountId=${encodeURIComponent(id)}`)} onRetry={() => void load({ from: from || undefined, to: to || undefined })} onBack={() => router.push("/reports")} onDashboard={() => router.push("/dashboard")} />;
}
