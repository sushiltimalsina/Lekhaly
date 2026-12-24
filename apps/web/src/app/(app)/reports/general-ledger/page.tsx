"use client";

import { LayoutDashboard } from "lucide-react";
import * as React from "react";
import { LedgerBookReportPage, ReportsBackButton } from "@lekhaly/ui";
import { useRouter } from "next/navigation";
import { stepUp } from "@/lib/api/auth";
import { exportLedgerBookReport, getLedgerBookReport } from "@/lib/api/reports";
import { adToBs } from "@/lib/dates/convert";
import { useDateFormat } from "@/lib/date-format";
import { getCurrencySettings, subscribeUi } from "@/lib/store/ui";
import AdvancedFilterBar, { type FilterValueState } from "@/components/app/advanced-filter-bar";

const filterDate = (value: Date | null | undefined) => value ? `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}` : undefined;

export default function GeneralLedgerPage() {
  const router = useRouter();
  const { dateFormat } = useDateFormat();
  const [currencySymbol, setCurrencySymbol] = React.useState(() => getCurrencySettings().currencySymbol);
  React.useEffect(() => subscribeUi((settings) => setCurrencySymbol(settings.currencySymbol)), []);
  const formatDate = (value: string) => dateFormat === "bs" ? adToBs(value.slice(0, 10)).replace(/-/g, "/") : new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });
  const formatSecondaryDate = (value: string) => dateFormat === "bs" ? new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" }) : adToBs(value.slice(0, 10)).replace(/-/g, "/");
  return <LedgerBookReportPage kind="general" getReport={getLedgerBookReport} exportReport={exportLedgerBookReport} authorizeExport={stepUp}
    formatDate={formatDate} formatSecondaryDate={formatSecondaryDate} currencySymbol={currencySymbol} voucherPath={(id) => `/vouchers/${encodeURIComponent(id)}`}
    bankBookFilterBar={(onChange, inlineActions) => <AdvancedFilterBar config={{ search: { enabled: true, placeholder: "Search accounts, vouchers, or narration..." }, dateRange: { enabled: true, defaultRange: "this_year", allowCustom: true, allowComparison: false, rangeLabels: { this_year: "Current Fiscal Year" } }, filters: [], columns: [], theme: { accentColor: "blue", density: "comfortable", variant: "flat" } }} inlineActions={inlineActions} onChange={(state: FilterValueState) => onChange({ from: filterDate(state.dateRange?.from), to: filterDate(state.dateRange?.to), q: state.search })} className="w-full border-none bg-transparent p-0 shadow-none" />}
    headerNavigation={<ReportsBackButton onBack={() => window.history.length > 1 ? router.back() : router.push("/dashboard")} onDestination={() => router.push("/dashboard")} destinationLabel="Go to Dashboard" destinationIcon={LayoutDashboard} reportCategory="Accounting Books" />} />;
}
