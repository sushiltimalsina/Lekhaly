"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import NepaliDate from "nepali-date-converter";
import { TaxSummaryReport } from "@lekhaly/ui";
import type { VatRegisterSummary } from "@lekhaly/ui";
import AdvancedFilterBar, { type FilterValueState } from "@/components/app/advanced-filter-bar";
import { getCurrencySettings, subscribeUi } from "@/lib/store/ui";
import { useSettings } from "@/lib/store/settings";
import { getCompany } from "@/lib/api/auth";
import { getProfitLoss } from "@/lib/api/reports";
import { getVatSummary, getWithholdingSummary } from "@/lib/api/taxes";

type CompanyTaxProfile = { taxRegistrationStatus?: string | null; tdsEnabled?: boolean; incomeTaxMethod?: string | null; incomeTaxCustomRate?: number | string | null; fiscalYearStartMonth?: number; baseCurrency?: string };
const pad2 = (value: number) => String(value).padStart(2, "0");
const inputDate = (value: Date | null | undefined) => value ? `${value.getFullYear()}-${pad2(value.getMonth() + 1)}-${pad2(value.getDate())}` : "";
function fiscalYearRange(fiscalYearStartMonth = 4) {
  const currentBs = new NepaliDate(new Date()).format("YYYY-MM-DD", "en");
  const [year, month] = currentBs.split("-").map(Number);
  const startYear = month >= fiscalYearStartMonth ? year : year - 1;
  const toAd = (bsDate: string) => {
    const ad = new NepaliDate(bsDate).getAD();
    const month = ad.month >= 0 && ad.month <= 11 ? ad.month + 1 : ad.month;
    return `${ad.year}-${pad2(month)}-${pad2(ad.date)}`;
  };
  const from = toAd(`${startYear}-${pad2(fiscalYearStartMonth)}-01`);
  const nextStart = new Date(`${toAd(`${startYear + 1}-${pad2(fiscalYearStartMonth)}-01`)}T00:00:00.000Z`);
  nextStart.setUTCDate(nextStart.getUTCDate() - 1);
  return { from, to: nextStart.toISOString().slice(0, 10) };
}

export default function TaxSummaryPage() {
  const router = useRouter();
  const companyRef = React.useRef<CompanyTaxProfile | null>(null);
  const [company, setCompany] = React.useState<CompanyTaxProfile | null>(null);
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [data, setData] = React.useState<VatRegisterSummary | null>(null);
  const [profitBeforeTax, setProfitBeforeTax] = React.useState<string | number | null>(null);
  const [withholding, setWithholding] = React.useState<{ payable: string; receivable: string; netPayable: string; entries: number } | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [initialized, setInitialized] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [exportBusy, setExportBusy] = React.useState(false);
  const [currencySettings, setCurrencySettings] = React.useState(() => getCurrencySettings());
  const regionalSettings = useSettings();
  React.useEffect(() => subscribeUi((settings) => setCurrencySettings({ currencyCode: settings.currencyCode, currencySymbol: settings.currencySymbol, numberFormat: settings.numberFormat })), []);
  const handleFilterChange = (state: FilterValueState) => {
    setSearchQuery(state.search ?? "");
    const nextFrom = inputDate(state.dateRange?.from);
    const nextTo = inputDate(state.dateRange?.to);
    if (nextFrom && nextTo && (nextFrom !== from || nextTo !== to)) {
      setFrom(nextFrom); setTo(nextTo);
      void load({ from: nextFrom, to: nextTo });
    }
  };

  const load = React.useCallback(async (period: { from?: string; to?: string }) => {
    const profile = companyRef.current;
    if (!profile) return;
    setLoading(true); setError(null);
    try {
      const [vat, tds, profitLoss] = await Promise.all([
        profile.taxRegistrationStatus === "vat_registered" ? getVatSummary(period) : Promise.resolve(null),
        profile.tdsEnabled ? getWithholdingSummary(period) : Promise.resolve(null),
        getProfitLoss(period),
      ]);
      setData(vat);
      setWithholding(tds);
      setProfitBeforeTax(profitLoss.profitBeforeTax ?? 0);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load tax summary.");
    } finally { setLoading(false); }
  }, []);

  React.useEffect(() => {
    let active = true;
    void getCompany().then((profile: CompanyTaxProfile) => {
      if (!active) return;
      companyRef.current = profile;
      setCompany(profile);
      const period = fiscalYearRange(Number(profile.fiscalYearStartMonth || 4));
      setFrom(period.from); setTo(period.to); setInitialized(true);
      void load(period);
    }).catch((cause: any) => { if (active) { setInitialized(true); setError(cause?.message ?? "Could not load company tax settings."); } });
    return () => { active = false; };
  }, [load]);

  const exportSummary = async (format: "csv" | "xlsx" | "pdf", rows: string[][]) => {
    setExportBusy(true); setError(null);
    try {
      if (format === "csv") {
        const csv = rows.map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(",")).join("\n");
        const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
        const link = document.createElement("a"); link.href = url; link.download = "tax-summary.csv"; link.click(); URL.revokeObjectURL(url); return;
      }
      if (format === "xlsx") {
        const XLSX = await import("xlsx"); const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), "Tax Summary"); XLSX.writeFile(workbook, "tax-summary.xlsx"); return;
      }
      const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
      const pdf = new jsPDF(); pdf.text("Tax Summary", 14, 16); autoTable(pdf, { head: [rows[0] ?? ["Tax Summary", "Balance"]], body: rows.slice(1), startY: 22 }); pdf.save("tax-summary.pdf");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not export tax summary."); }
    finally { setExportBusy(false); }
  };
  const filterBar = <AdvancedFilterBar config={{ search: { enabled: true, placeholder: "Search tax balances..." }, dateRange: { enabled: true, defaultRange: "this_year", allowCustom: true, allowComparison: false, rangeLabels: { this_year: "Current Fiscal Year" } }, filters: [], columns: [], theme: { accentColor: "orange", density: "comfortable", variant: "flat" } }} onChange={handleFilterChange} className="w-full border-none bg-transparent p-0 shadow-none" />;
  return <TaxSummaryReport data={data} withholding={withholding} company={company ? { ...company, currency: currencySettings.currencySymbol, numberFormat: currencySettings.numberFormat } : null} profitBeforeTax={profitBeforeTax} loading={loading || !initialized} error={error} filterBar={filterBar} amountDisplay={regionalSettings.ledgerBalanceStyle} showCurrencySymbol={regionalSettings.ledgerShowCurrencySymbol} searchQuery={searchQuery} exportBusy={exportBusy} onExport={exportSummary} onRetry={() => void load({ from: from || undefined, to: to || undefined })} onBack={() => router.push("/reports")} onDashboard={() => router.push("/dashboard")} onConfigure={() => router.push("/configuration")} />;
}
