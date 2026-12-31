"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { VatReconciliationReport, useReportDownload, type VatReconciliationColumn, type VatReconciliationResponse, type VatReconciliationStatus } from "@lekhaly/ui";
import AdvancedFilterBar, { type FilterValueState } from "@/components/app/advanced-filter-bar";
import { exportVatReconciliation, getVatReconciliation } from "@/lib/api/reports";
import { stepUp } from "@/lib/api/auth";
import { getCurrencySettings, subscribeUi } from "@/lib/store/ui";
import { useSettings } from "@/lib/store/settings";
import { useDateFormat } from "@/lib/date-format";
import { getDateDisplay } from "@/lib/dates/display";

const pad2 = (value: number) => String(value).padStart(2, "0");
const inputDate = (value: Date | null | undefined) => value ? `${value.getFullYear()}-${pad2(value.getMonth() + 1)}-${pad2(value.getDate())}` : "";

export default function VatReconciliationPage() {
  const router = useRouter();
  const [data, setData] = React.useState<VatReconciliationResponse | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [initialized, setInitialized] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [accountFilter, setAccountFilter] = React.useState("all");
  const [statusFilter, setStatusFilter] = React.useState<"exceptions" | "all" | VatReconciliationStatus>("exceptions");
  const [visibleColumns, setVisibleColumns] = React.useState<VatReconciliationColumn[]>(["account", "registerAmount", "glMovement", "difference", "status", "date", "voucher", "party"]);
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [currencySettings, setCurrencySettings] = React.useState(() => getCurrencySettings());
  const exportAction = useReportDownload<{ from?: string; to?: string; accountId?: string; status: string; format: "csv" | "xlsx" | "pdf" }>(
    (body, token) => exportVatReconciliation(body, token), stepUp);
  const regionalSettings = useSettings();
  const { dateFormat } = useDateFormat();
  React.useEffect(() => subscribeUi((settings) => setCurrencySettings({ currencyCode: settings.currencyCode, currencySymbol: settings.currencySymbol, numberFormat: settings.numberFormat })), []);

  const load = React.useCallback(async (period: { from?: string; to?: string }) => {
    setLoading(true); setError(null);
    try { setData(await getVatReconciliation(period)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load VAT reconciliation."); }
    finally { setLoading(false); setInitialized(true); }
  }, []);

  const handleFilterChange = (state: FilterValueState) => {
    setVisibleColumns((state.visibleColumns as VatReconciliationColumn[] | undefined)?.length ? state.visibleColumns as VatReconciliationColumn[] : ["account", "registerAmount", "glMovement", "difference", "status", "date", "voucher", "party"]);
    setAccountFilter(String((Array.isArray(state.filters.account) ? state.filters.account[0] : state.filters.account) || "all"));
    setStatusFilter(((Array.isArray(state.filters.status) ? state.filters.status[0] : state.filters.status) || "exceptions") as "exceptions" | "all" | VatReconciliationStatus);
    const nextFrom = inputDate(state.dateRange?.from);
    const nextTo = inputDate(state.dateRange?.to);
    if (nextFrom && nextTo && (nextFrom !== from || nextTo !== to)) {
      setFrom(nextFrom); setTo(nextTo); void load({ from: nextFrom, to: nextTo });
    }
  };

  const filterBar = <AdvancedFilterBar config={{
    dateRange: { enabled: true, defaultRange: "this_year", allowCustom: true, allowComparison: false, rangeLabels: { this_year: "Current Fiscal Year" } },
    defaultValues: { account: "all", status: "exceptions" },
    filters: [
      { key: "account", label: "VAT Account", type: "select", priority: "primary", defaultValue: "all", searchable: true, options: [
        { value: "all", label: "All VAT Accounts" }, ...(data?.accounts ?? []).map((account) => ({ value: account.id, label: `${account.code} · ${account.name}` })),
        ...((data?.entries.some((entry) => !entry.account)) ? [{ value: "unmapped", label: "Unmapped VAT account" }] : [])
      ] },
      { key: "status", label: "Reconciliation Status", type: "select", priority: "primary", defaultValue: "exceptions", options: [
        { value: "exceptions", label: "Exceptions only" }, { value: "all", label: "All entries" }, { value: "matched", label: "Matched" },
        { value: "mismatched", label: "Mismatched" }, { value: "register_only", label: "Register only" }, { value: "gl_only", label: "GL only" },
      ] },
    ],
    columns: [
      { key: "account", label: "VAT Account", defaultVisible: true }, { key: "registerAmount", label: "Register Amount", defaultVisible: true },
      { key: "glMovement", label: "GL Movement", defaultVisible: true }, { key: "difference", label: "Difference", defaultVisible: true },
      { key: "status", label: "Match Status", defaultVisible: true }, { key: "date", label: "Voucher Date", defaultVisible: true },
      { key: "voucher", label: "Voucher Number", defaultVisible: true }, { key: "party", label: "Party", defaultVisible: true },
    ], theme: { accentColor: "orange", density: "comfortable", variant: "flat" },
  }} onChange={handleFilterChange} className="w-full border-none bg-transparent p-0 shadow-none" />;

  return <><VatReconciliationReport data={data} loading={loading || !initialized} error={error} filterBar={filterBar} accountFilter={accountFilter} statusFilter={statusFilter} visibleColumns={visibleColumns} currencySymbol={currencySettings.currencySymbol} showCurrencySymbol={regionalSettings.ledgerShowCurrencySymbol} numberFormat={currencySettings.numberFormat} formatDate={(date) => getDateDisplay({ ad: date, format: dateFormat }).primary} exportBusy={exportAction.busy} onExport={(format) => exportAction.download({ from: from || undefined, to: to || undefined, accountId: accountFilter, status: statusFilter, format })} onVoucherClick={(id) => router.push(`/vouchers/${encodeURIComponent(id)}`)} onLedgerClick={(id) => router.push(`/reports/ledger?accountId=${encodeURIComponent(id)}`)} onRetry={() => void load({ from: from || undefined, to: to || undefined })} onBack={() => router.push("/reports")} onDashboard={() => router.push("/dashboard")} />{exportAction.feedback}</>;
}
