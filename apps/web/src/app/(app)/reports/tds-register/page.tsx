"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { TdsRegisterReport } from "@lekhaly/ui";
import AdvancedFilterBar, { type FilterValueState } from "@/components/app/advanced-filter-bar";
import { getWithholdingRegister } from "@/lib/api/taxes";
import { getCurrencySettings, subscribeUi } from "@/lib/store/ui";
import { useSettings } from "@/lib/store/settings";
import { useDateFormat } from "@/lib/date-format";
import { getDateDisplay } from "@/lib/dates/display";

const pad2 = (value: number) => String(value).padStart(2, "0");
const inputDate = (value: Date | null | undefined) => value ? `${value.getFullYear()}-${pad2(value.getMonth() + 1)}-${pad2(value.getDate())}` : "";

export default function TdsRegisterPage() {
  const router = useRouter();
  const [rows, setRows] = React.useState<Awaited<ReturnType<typeof getWithholdingRegister>>>([]);
  const [loading, setLoading] = React.useState(false);
  const [initialized, setInitialized] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [currencySettings, setCurrencySettings] = React.useState(() => getCurrencySettings());
  const [exportBusy, setExportBusy] = React.useState(false);
  const regionalSettings = useSettings();
  const { dateFormat } = useDateFormat();
  React.useEffect(() => subscribeUi((settings) => setCurrencySettings({ currencyCode: settings.currencyCode, currencySymbol: settings.currencySymbol, numberFormat: settings.numberFormat })), []);

  const load = React.useCallback(async (period: { from?: string; to?: string }) => {
    setLoading(true); setError(null);
    try { setRows(await getWithholdingRegister(period)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load the TDS register."); }
    finally { setLoading(false); setInitialized(true); }
  }, []);
  React.useEffect(() => { void load({}); }, [load]);

  const handleFilterChange = (state: FilterValueState) => {
    setSearchQuery(state.search ?? "");
    const nextFrom = inputDate(state.dateRange?.from);
    const nextTo = inputDate(state.dateRange?.to);
    if (nextFrom && nextTo && (nextFrom !== from || nextTo !== to)) {
      setFrom(nextFrom); setTo(nextTo); void load({ from: nextFrom, to: nextTo });
    }
  };

  const exportRows = async (format: "csv" | "xlsx" | "pdf", data: string[][]) => {
    setExportBusy(true); setError(null);
    try {
      if (format === "csv") {
        const csv = data.map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(",")).join("\n");
        const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
        const link = document.createElement("a"); link.href = url; link.download = "tds-register.csv"; link.click(); URL.revokeObjectURL(url); return;
      }
      if (format === "xlsx") {
        const XLSX = await import("xlsx"); const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(data), "TDS Register"); XLSX.writeFile(workbook, "tds-register.xlsx"); return;
      }
      const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
      const pdf = new jsPDF({ orientation: "landscape" }); pdf.text("TDS Register", 14, 16); autoTable(pdf, { head: [data[0] ?? []], body: data.slice(1), startY: 22 }); pdf.save("tds-register.pdf");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not export the TDS register."); }
    finally { setExportBusy(false); }
  };

  const filterBar = <AdvancedFilterBar config={{
    search: { enabled: true, placeholder: "Search vouchers, parties, accounts, or TDS rules..." },
    dateRange: { enabled: true, defaultRange: "this_year", allowCustom: true, allowComparison: false, rangeLabels: { this_year: "Current Fiscal Year" } },
    filters: [], columns: [], theme: { accentColor: "orange", density: "comfortable", variant: "flat" },
  }} onChange={handleFilterChange} className="w-full border-none bg-transparent p-0 shadow-none" />;

  return <TdsRegisterReport rows={rows} filterBar={filterBar} searchQuery={searchQuery} currencySymbol={currencySettings.currencySymbol} numberFormat={currencySettings.numberFormat} showCurrencySymbol={regionalSettings.ledgerShowCurrencySymbol} formatDate={(date, dateBs) => getDateDisplay({ ad: date, bs: dateBs ?? undefined, format: dateFormat }).primary} loading={loading || !initialized} error={error} exportBusy={exportBusy} onExport={exportRows} onVoucherClick={(id) => router.push(`/vouchers/${encodeURIComponent(id)}`)} onPartyClick={(id) => window.location.assign(`/parties/${encodeURIComponent(id)}`)} onLedgerClick={(id) => router.push(`/reports/ledger?accountId=${encodeURIComponent(id)}`)} onRetry={() => void load({ from: from || undefined, to: to || undefined })} onBack={() => router.push("/reports")} onDashboard={() => router.push("/dashboard")} />;
}
