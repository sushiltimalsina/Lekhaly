"use client";

import * as React from "react";
import { LayoutDashboard } from "lucide-react";
import { LedgerBookReportPage, ReportsBackButton } from "@lekhaly/ui";
import { useRouter } from "next/navigation";
import { stepUp } from "@/lib/api/auth";
import { exportLedgerBookReport, getLedgerBookReport } from "@/lib/api/reports";
import { adToBs } from "@/lib/dates/convert";
import { useDateFormat } from "@/lib/date-format";
import DualDateInput from "@/components/app/dual-date-input";
import { getCurrencySettings, subscribeUi } from "@/lib/store/ui";
import AdvancedFilterBar, { type FilterValueState } from "@/components/app/advanced-filter-bar";

const filterDate = (value: Date | null | undefined) => value ? `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}` : undefined;

export default function AccountingReportPage() {
  const router = useRouter();
  const { dateFormat } = useDateFormat();
  const [currencySymbol, setCurrencySymbol] = React.useState(() => getCurrencySettings().currencySymbol);
  React.useEffect(() => subscribeUi((settings) => setCurrencySymbol(settings.currencySymbol)), []);
  const formatDate = React.useCallback((value: string) => {
    const date = value.slice(0, 10);
    if (dateFormat === "bs") return adToBs(date).replace(/-/g, "/");
    return new Date(`${date}T00:00:00`).toLocaleDateString("en-GB", {
      day: "2-digit", month: "long", year: "numeric"
    });
  }, [dateFormat]);
  const dateInput = React.useCallback(({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) => <DualDateInput label={label} preferred={dateFormat === "bs" ? "BS" : "AD"} value={{ ad: value, bs: value ? adToBs(value) : "" }} onChange={(next) => onChange(next.ad)} />, [dateFormat]);

  return <LedgerBookReportPage
    kind="bank"
    voucherPath={(id) => `/vouchers/${encodeURIComponent(id)}`}
    getReport={getLedgerBookReport}
    exportReport={exportLedgerBookReport}
    authorizeExport={stepUp}
    formatDate={formatDate}
    dateInput={dateInput}
    currencySymbol={currencySymbol}
    bankBookFilterBar={(onChange) => <AdvancedFilterBar config={{ search: { enabled: true, placeholder: "Search Bank Book..." }, dateRange: { enabled: true, defaultRange: "this_year", allowCustom: true, allowComparison: false, rangeLabels: { this_year: "Current Fiscal Year" } }, filters: [], columns: [], theme: { accentColor: "blue", density: "comfortable", variant: "flat" } }} onChange={(state: FilterValueState) => onChange({ from: filterDate(state.dateRange?.from), to: filterDate(state.dateRange?.to), q: state.search })} className="w-full border-none bg-transparent p-0 shadow-none" />}
    headerNavigation={<ReportsBackButton
      onBack={() => window.history.length > 1 ? router.back() : router.push("/dashboard")}
      onDestination={() => router.push("/dashboard")}
      destinationLabel="Go to Dashboard"
      destinationIcon={LayoutDashboard}
      reportCategory="Accounting Books"
    />}
  />;
}
