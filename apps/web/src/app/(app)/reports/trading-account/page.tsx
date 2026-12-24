"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { TradingAccountReport, type TradingDateInputProps } from "@lekhaly/ui";
import { DualDateInput } from "@/components/app/dual-date-input";
import { stepUp } from "@/lib/api/auth";
import { exportTradingAccount, getTradingAccount } from "@/lib/api/reports";
import { adToBs } from "@/lib/dates/convert";
import { useDateFormat } from "@/lib/date-format";
import AdvancedFilterBar, { type FilterValueState } from "@/components/app/advanced-filter-bar";
import { formatMoney } from "@/components/app/money";
import { getCurrencySettings, subscribeUi } from "@/lib/store/ui";

function dateValue(date: Date | null | undefined) {
  if (!date) return undefined;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function TradingFilters({ onChange }: { onChange: (query: import("@lekhaly/ui").TradingQuery, search: string) => void }) {
  const handleChange = (filters: FilterValueState) => {
    const key = filters.dateRange?.key;
    const query = key === "this_year"
      ? { fiscalPeriod: "current" as const, compare: filters.compare }
      : key === "previous_year"
        ? { fiscalPeriod: "previous" as const, compare: filters.compare }
        : {
            from: dateValue(filters.dateRange?.from),
            to: dateValue(filters.dateRange?.to),
            compare: filters.compare
          };
    onChange(query, filters.search ?? "");
  };

  return <AdvancedFilterBar config={{
    search: { enabled: true, placeholder: "Search accounts...", debounceMs: 200 },
    dateRange: {
      enabled: true,
      defaultRange: "this_year",
      allowCustom: true,
      allowComparison: true,
      rangeLabels: { this_year: "Current Fiscal Year", previous_year: "Previous Fiscal Year" }
    },
    filters: [],
    columns: [],
    theme: { accentColor: "blue", density: "comfortable", variant: "flat" }
  }} onChange={handleChange} className="border-none bg-transparent p-0 shadow-none" />;
}

function TradingDateField(props: TradingDateInputProps) {
  return <DualDateInput {...props} />;
}

export default function TradingAccountPage() {
  const router = useRouter();
  const { dateFormat } = useDateFormat();
  const [currencySettings, setCurrencySettings] = React.useState(getCurrencySettings());
  React.useEffect(() => subscribeUi(setCurrencySettings), []);
  const formatDate = React.useCallback((value: string) => {
    const date = value.slice(0, 10);
    if (dateFormat === "bs") return adToBs(date).replace(/-/g, "/");
    return new Date(`${date}T00:00:00`).toLocaleDateString("en-GB", {
      day: "2-digit", month: "short", year: "numeric"
    });
  }, [dateFormat]);

  return (
    <TradingAccountReport
      getReport={getTradingAccount}
      exportReport={exportTradingAccount}
      authorizeExport={stepUp}
      DateInput={TradingDateField}
      FilterBar={TradingFilters}
      formatAmount={(value, currency, key) => key === "grossMarginPercent"
        ? (value === null ? "—" : `${value}%`)
        : value === null ? "—" : formatMoney(Number(value), {
            currency,
            symbol: currencySettings.currencySymbol,
            format: currencySettings.numberFormat
          })}
      formatDate={formatDate}
      onAccountClick={(accountId, from, to) => {
        const params = new URLSearchParams({ accountId });
        if (from) params.set("from", from);
        if (to) params.set("to", to);
        router.push(`/reports/ledger?${params.toString()}`);
      }}
      onBack={() => {
        if (window.history.length > 1) router.back();
        else router.push("/dashboard");
      }}
      onDashboard={() => router.push("/dashboard")}
    />
  );
}
