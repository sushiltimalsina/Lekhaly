"use client";

import * as React from "react";
import { LayoutDashboard } from "lucide-react";
import { AccountSummaryReport, ReportsBackButton, type AccountSummaryQuery } from "@lekhaly/ui";
import { useRouter } from "next/navigation";
import { exportOpeningBalances, getOpeningBalances } from "@/lib/api/reports";
import { stepUp } from "@/lib/api/auth";
import { adToBs } from "@/lib/dates/convert";
import { useDateFormat } from "@/lib/date-format";
import { getCurrencySettings, subscribeUi } from "@/lib/store/ui";
import AdvancedFilterBar, { type FilterValueState } from "@/components/app/advanced-filter-bar";

const initialFilters: AccountSummaryQuery = { page: 1, pageSize: 50 };
const filterDate = (value: Date | null | undefined) => value ? `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}` : undefined;
const ledgerPath = (id: string, from?: string | null, to?: string | null) => { const params = new URLSearchParams({ accountId: id }); if (from) params.set("from", from); if (to) params.set("to", to); return `/reports/ledger?${params}`; };
const loadOpeningBalancesWithTotals = async (query: AccountSummaryQuery) => {
  const report = await getOpeningBalances(query);
  if ([report.totals.openingDebit, report.totals.openingCredit, report.totals.closingDebit, report.totals.closingCredit].every((value) => value !== undefined && value !== null)) return report;
  const first = await getOpeningBalances({ ...query, page: 1, pageSize: 200 });
  const rows = [...first.rows];
  for (let page = 2; page <= Math.ceil(first.pagination.total / 200); page += 1) rows.push(...(await getOpeningBalances({ ...query, page, pageSize: 200 })).rows);
  const sides = (key: "openingBalance" | "closingBalance") => rows.reduce((sum, row) => { const value = Number(row[key]); if (value >= 0) sum.debit += value; else sum.credit -= value; return sum; }, { debit: 0, credit: 0 });
  const opening = sides("openingBalance");
  const closing = sides("closingBalance");
  return { ...report, totals: { ...report.totals, openingDebit: String(opening.debit), openingCredit: String(opening.credit), closingDebit: String(closing.debit), closingCredit: String(closing.credit) } };
};

export default function OpeningBalancesPage() {
  const router = useRouter();
  const { dateFormat } = useDateFormat();
  const [currencySymbol, setCurrencySymbol] = React.useState(() => getCurrencySettings().currencySymbol);
  const [filters, setFilters] = React.useState(initialFilters);
  const [data, setData] = React.useState<Awaited<ReturnType<typeof getOpeningBalances>> | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  React.useEffect(() => subscribeUi((settings) => setCurrencySymbol(settings.currencySymbol)), []);
  const formatDate = React.useCallback((value: string) => dateFormat === "bs" ? adToBs(value.slice(0, 10)).replace(/-/g, "/") : new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" }), [dateFormat]);
  const load = React.useCallback(async (query: AccountSummaryQuery) => { setLoading(true); setError(null); try { setData(await loadOpeningBalancesWithTotals(query)); } catch (failure) { setError(failure instanceof Error ? failure.message : "Could Not Load Opening Balances."); } finally { setLoading(false); } }, []);
  React.useEffect(() => { void load(initialFilters); }, [load]);
  const applyDate = (range: { from?: string; to?: string }) => { const next = { ...filters, ...range, page: 1 }; setFilters(next); void load(next); };

  return <AccountSummaryReport mode="opening" data={data} filters={filters} loading={loading} error={error} currencySymbol={currencySymbol} formatDate={formatDate}
    dateFilterBar={(onChange) => <AdvancedFilterBar config={{ dateRange: { enabled: true, defaultRange: "this_year", allowCustom: true, allowComparison: false, rangeLabels: { this_year: "Current Fiscal Year" } }, search: { enabled: false }, filters: [], columns: [], theme: { accentColor: "blue", density: "comfortable", variant: "flat" } }} onChange={(state: FilterValueState) => onChange({ from: filterDate(state.dateRange?.from), to: filterDate(state.dateRange?.to) })} className="w-full border-none bg-transparent p-0 shadow-none" />}
    onDateRangeChange={applyDate} onFilterChange={setFilters} onApply={() => void load(filters)} onRetry={() => void load(filters)} onPageChange={(page) => { const next = { ...filters, page }; setFilters(next); void load(next); }} onPrint={() => window.print()} exportReport={exportOpeningBalances} authorizeExport={stepUp} accountLedgerPath={ledgerPath}
    headerNavigation={<ReportsBackButton onBack={() => window.history.length > 1 ? router.back() : router.push("/dashboard")} onDestination={() => router.push("/dashboard")} destinationLabel="Go to Dashboard" destinationIcon={LayoutDashboard} reportCategory="Accounting and Ledgers" />} />;
}
