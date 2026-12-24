"use client";

import * as React from "react";
import { LayoutDashboard } from "lucide-react";
import { AccountSummaryReport, ReportsBackButton, type AccountSummaryQuery } from "@lekhaly/ui";
import { useRouter } from "next/navigation";
import { stepUp } from "@/lib/api/auth";
import { exportCashBankMovements, getCashBankMovements } from "@/lib/api/reports";
import { adToBs } from "@/lib/dates/convert";
import { useDateFormat } from "@/lib/date-format";
import { getCurrencySettings, subscribeUi } from "@/lib/store/ui";
import AdvancedFilterBar, { type FilterValueState } from "@/components/app/advanced-filter-bar";

const initialFilters: AccountSummaryQuery = { page: 1, pageSize: 50 };
const filterDate = (value: Date | null | undefined) => value ? `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}` : undefined;
const ledgerPath = (accountId: string, from?: string | null, to?: string | null) => {
  const params = new URLSearchParams({ accountId });
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  return `/reports/ledger?${params.toString()}`;
};

export default function CashBankMovementsPage() {
  const router = useRouter();
  const { dateFormat } = useDateFormat();
  const [currencySymbol, setCurrencySymbol] = React.useState(() => getCurrencySettings().currencySymbol);
  const [filters, setFilters] = React.useState(initialFilters);
  const [data, setData] = React.useState<Awaited<ReturnType<typeof getCashBankMovements>> | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  React.useEffect(() => subscribeUi((settings) => setCurrencySymbol(settings.currencySymbol)), []);
  const formatDate = React.useCallback((value: string) => dateFormat === "bs" ? adToBs(value.slice(0, 10)).replace(/-/g, "/") : new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" }), [dateFormat]);
  const load = React.useCallback(async (query: AccountSummaryQuery) => {
    setLoading(true); setError(null);
    try { setData(await getCashBankMovements(query)); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Could Not Load Cash And Bank Movements."); }
    finally { setLoading(false); }
  }, []);
  React.useEffect(() => { void load(initialFilters); }, [load]);
  const applyDateRange = (range: { from?: string; to?: string }) => {
    const next = { ...filters, from: range.from, to: range.to, page: 1 };
    setFilters(next); void load(next);
  };

  return <AccountSummaryReport mode="cash-bank" data={data} filters={filters} loading={loading} error={error} currencySymbol={currencySymbol} formatDate={formatDate}
    dateFilterBar={(onChange) => <AdvancedFilterBar config={{ dateRange: { enabled: true, defaultRange: "this_year", allowCustom: true, allowComparison: false, rangeLabels: { this_year: "Current Fiscal Year" } }, search: { enabled: false }, filters: [], columns: [], theme: { accentColor: "blue", density: "comfortable", variant: "flat" } }} onChange={(state: FilterValueState) => onChange({ from: filterDate(state.dateRange?.from), to: filterDate(state.dateRange?.to) })} className="w-full border-none bg-transparent p-0 shadow-none" />}
    onDateRangeChange={applyDateRange} onFilterChange={setFilters} onApply={() => void load(filters)} onRetry={() => void load(filters)} onPageChange={(page) => { const next = { ...filters, page }; setFilters(next); void load(next); }} onPrint={() => window.print()} exportReport={exportCashBankMovements} authorizeExport={stepUp} accountLedgerPath={ledgerPath}
    headerNavigation={<ReportsBackButton onBack={() => window.history.length > 1 ? router.back() : router.push("/dashboard")} onDestination={() => router.push("/dashboard")} destinationLabel="Go to Dashboard" destinationIcon={LayoutDashboard} reportCategory="Accounting and Ledgers" />} />;
}
