"use client";

import * as React from "react";
import { formatStatementAsOf, watchBalanceSheet } from "@lekhaly/core";
import NepaliDate from "nepali-date-converter";
import { useDateFormat } from "@/lib/date-format";
import { useSettings } from "@/lib/store/settings";
import { ApiError, apiRequest } from "@/lib/api/client";
import { getToken, subscribeAuth } from "@/lib/store/auth";
import { useRouter } from "next/navigation";
import AdvancedFilterBar, { type FilterBarConfig } from "@/components/app/advanced-filter-bar";
import { DualDateInput } from "@/components/app/dual-date-input";
import { MoneyText } from "@/components/app/money";
import { adToBs, normalizeAdDate } from "@/lib/dates/convert";
import { exportReport, getBalanceSheet } from "@/lib/api/reports";
import Link from "next/link";
import { AlertCircle, FileDown, FileSpreadsheet, FileText, Printer, RefreshCw, Scale } from "lucide-react";
import {
  BalanceSheetReportView,
  ReportPageIcon,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  ReportsBackButton,
  useBalanceSheetData,
  type BalanceSheetComparisonMode,
  type BalanceSheetLayout,
  type BalanceSheetReportRow
} from "@lekhaly/ui";
import { cn } from "@/lib/utils";

type AccountType = "all" | "asset" | "liability" | "equity";
type Preset = "today" | "this-month-end" | "previous-month-end" | "this-fiscal-year-end" | "previous-fiscal-year-end" | "custom";
type Preferences = {
  layout?: BalanceSheetLayout;
  showGroupSubtotals?: boolean;
  showBalanceVerification?: boolean;
  showPercentOfAssets?: boolean;
  showZeroBalances?: boolean;
  showInactiveAccounts?: boolean;
  accountType?: AccountType;
};
type SavedState = {
  asOf?: string;
  datePreset?: Preset;
  compareAsOf?: string;
  comparison?: BalanceSheetComparisonMode;
  search?: string;
};

const preferencesKey = "lekhaly:balance-sheet:preferences";
const stateKey = "lekhaly:balance-sheet:state";
const presetValues = new Set<string>(["today", "this-month-end", "previous-month-end", "this-fiscal-year-end", "previous-fiscal-year-end", "custom"]);
const comparisonValues = new Set<string>(["none", "previous-fiscal-year-end", "same-date-last-year", "previous-month-end", "custom"]);
const filterConfig: FilterBarConfig = {
  search: { enabled: true, placeholder: "Search account name or code", debounceMs: 200 },
  dateRange: { enabled: false },
  theme: { density: "comfortable", accentColor: "blue", variant: "flat" }
};

function isPreset(value: string): value is Preset {
  return presetValues.has(value);
}

function isComparisonMode(value: string): value is BalanceSheetComparisonMode {
  return comparisonValues.has(value);
}

function dateInputValue(value?: string) {
  if (!value) return { ad: "", bs: "" };
  return { ad: value.slice(0, 10), bs: adToBs(value.slice(0, 10)) };
}

function readSavedState(): SavedState | null {
  const saved = window.sessionStorage.getItem(stateKey);
  if (!saved) return null;
  try {
    return JSON.parse(saved) as SavedState;
  } catch {
    window.sessionStorage.removeItem(stateKey);
    return null;
  }
}

export default function BalanceSheetPage() {
  const { dateFormat } = useDateFormat();
  const { language } = useSettings();
  const router = useRouter();
  const [asOf, setAsOf] = React.useState<string>();
  const [datePreset, setDatePreset] = React.useState<Preset>("today");
  const [comparison, setComparison] = React.useState<BalanceSheetComparisonMode>("none");
  const [compareAsOf, setCompareAsOf] = React.useState<string>();
  const [search, setSearch] = React.useState("");
  const [layout, setLayout] = React.useState<BalanceSheetLayout>("vertical");
  const [showGroupSubtotals, setShowGroupSubtotals] = React.useState(true);
  const [showBalanceVerification, setShowBalanceVerification] = React.useState(true);
  const [showPercentOfAssets, setShowPercentOfAssets] = React.useState(false);
  const [showZeroBalances, setShowZeroBalances] = React.useState(false);
  const [showInactiveAccounts, setShowInactiveAccounts] = React.useState(false);
  const [accountType, setAccountType] = React.useState<AccountType>("all");
  const [exporting, setExporting] = React.useState(false);
  const [exportError, setExportError] = React.useState<string | null>(null);
  const [restored, setRestored] = React.useState(false);

  React.useEffect(() => {
    const savedState = readSavedState();
    if (savedState) {
      const savedAsOf = savedState.asOf ? normalizeAdDate(savedState.asOf) : "";
      const savedCompareAsOf = savedState.compareAsOf ? normalizeAdDate(savedState.compareAsOf) : "";
      if (savedAsOf) setAsOf(savedAsOf);
      if (savedState.datePreset && isPreset(savedState.datePreset)) setDatePreset(savedState.datePreset);
      else if (savedAsOf) setDatePreset("custom");
      if (savedCompareAsOf) setCompareAsOf(savedCompareAsOf);
      if (savedState.comparison && isComparisonMode(savedState.comparison)) setComparison(savedState.comparison);
      if (savedState.search) setSearch(savedState.search);
    }
    const savedPreferences = window.localStorage.getItem(preferencesKey);
    if (savedPreferences) {
      try {
        const preferences = JSON.parse(savedPreferences) as Preferences;
        if (preferences.layout === "vertical" || preferences.layout === "horizontal") setLayout(preferences.layout);
        if (typeof preferences.showGroupSubtotals === "boolean") setShowGroupSubtotals(preferences.showGroupSubtotals);
        if (typeof preferences.showBalanceVerification === "boolean") setShowBalanceVerification(preferences.showBalanceVerification);
        if (typeof preferences.showPercentOfAssets === "boolean") setShowPercentOfAssets(preferences.showPercentOfAssets);
        if (typeof preferences.showZeroBalances === "boolean") setShowZeroBalances(preferences.showZeroBalances);
        if (typeof preferences.showInactiveAccounts === "boolean") setShowInactiveAccounts(preferences.showInactiveAccounts);
        if (preferences.accountType && ["all", "asset", "liability", "equity"].includes(preferences.accountType)) {
          setAccountType(preferences.accountType);
        }
      } catch {
        window.localStorage.removeItem(preferencesKey);
      }
    }
    setRestored(true);
  }, []);

  React.useEffect(() => {
    if (!restored) return;
    window.sessionStorage.setItem(stateKey, JSON.stringify({ asOf, datePreset, compareAsOf, comparison, search } satisfies SavedState));
  }, [asOf, datePreset, compareAsOf, comparison, restored, search]);

  React.useEffect(() => {
    if (!restored) return;
    window.localStorage.setItem(preferencesKey, JSON.stringify({
      layout,
      showGroupSubtotals,
      showBalanceVerification,
      showPercentOfAssets,
      showZeroBalances,
      showInactiveAccounts,
      accountType
    } satisfies Preferences));
  }, [accountType, layout, restored, showBalanceVerification, showGroupSubtotals, showInactiveAccounts, showPercentOfAssets, showZeroBalances]);

  const asOfFilter = datePreset === "today" ? undefined : asOf;
  const { report, run, loading, offline, error, lastUpdated } = useBalanceSheetData({
    enabled: restored, asOf: asOfFilter, comparison, compareAsOf: comparison === "custom" ? compareAsOf : undefined,
    getToken, subscribeAuth, fetchReport: getBalanceSheet
  });
  React.useEffect(() => {
    if (report && !asOfFilter) setAsOf(report.asOf.slice(0, 10));
  }, [asOfFilter, report]);

  const liveRefresh = React.useRef(run);
  React.useEffect(() => { liveRefresh.current = run; }, [run]);
  React.useEffect(() => {
    if (!restored) return;
    const controller = new AbortController();
    void watchBalanceSheet(
      async (since, signal) => {
        try {
          return await apiRequest<{ revision: string }>({
            path: "/reports/balance-sheet/updates", query: { since }, signal
          });
        } catch (reason) {
          const status = reason instanceof ApiError ? reason.status : undefined;
          if (!signal.aborted && (reason instanceof TypeError || status === 401 || status === 403 ||
            status === 502 || status === 503 || status === 504)) await liveRefresh.current(true);
          throw reason;
        }
      },
      () => liveRefresh.current(true),
      controller.signal
    );
    return () => controller.abort();
  }, [restored]);

  const applyPreset = (preset: Preset) => {
    setDatePreset(preset);
    if (preset === "custom" || !report) return;
    const values: Record<Exclude<Preset, "custom">, string | null> = {
      today: report.datePresets.today,
      "this-month-end": report.datePresets.thisMonthEnd,
      "previous-month-end": report.datePresets.previousMonthEnd,
      "this-fiscal-year-end": report.datePresets.thisFiscalYearEnd,
      "previous-fiscal-year-end": report.datePresets.previousFiscalYearEnd
    };
    const date = values[preset];
    if (date) setAsOf(date.slice(0, 10));
  };

  const handleExport = async (format: "pdf" | "xlsx" | "csv") => {
    if (!report || offline) return;
    setExporting(true);
    setExportError(null);
    try {
      const result = await exportReport({
        report: "balance-sheet",
        format,
        asOf: asOfFilter,
        comparison,
        ...(comparison === "custom" ? { compareAsOf } : {}),
        search,
        accountType: accountType === "all" ? undefined : accountType,
        showZero: showZeroBalances,
        includeInactive: showInactiveAccounts,
        presentation: "grouped"
      });
      if (!result?.contentBase64) throw new Error("The export did not include file content.");
      const binary = atob(result.contentBase64);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
      const mime = format === "xlsx"
        ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        : format === "csv" ? "text/csv;charset=utf-8" : "application/pdf";
      const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = result.fileName || `balance-sheet.${format}`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (reason) {
      setExportError(reason instanceof Error ? reason.message : `Could not export the Balance Sheet as ${format.toUpperCase()}.`);
    } finally {
      setExporting(false);
    }
  };

  const saveState = () => {
    window.sessionStorage.setItem(stateKey, JSON.stringify({ asOf, datePreset, compareAsOf, comparison, search } satisfies SavedState));
  };
  const handleRowOpen = (row: BalanceSheetReportRow) => {
    if (!report) return;
    saveState();
    const params = new URLSearchParams();
    if (report.period.from) params.set("from", report.period.from);
    params.set("to", report.asOf.slice(0, 10));
    if (!row.isCalculated && row.accountId) params.set("accountId", row.accountId);
    router.push(`${row.isCalculated ? "/reports/pl" : "/reports/ledger"}?${params.toString()}`);
  };
  const handleBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) router.back();
    else router.push("/dashboard");
  };
  const onDateChange = (next: { ad: string; bs: string }) => {
    const date = normalizeAdDate(next.ad);
    if (date) {
      setAsOf(date);
      setDatePreset("custom");
    }
  };
  const onComparisonDateChange = (next: { ad: string; bs: string }) => {
    const date = normalizeAdDate(next.ad);
    if (date) setCompareAsOf(date);
  };
  const onAccountTypeChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    const value = event.target.value;
    if (value === "all" || value === "asset" || value === "liability" || value === "equity") setAccountType(value);
  };
  const handlePresetChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    if (isPreset(event.target.value)) applyPreset(event.target.value);
  };
  const handleComparisonChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    if (isComparisonMode(event.target.value)) setComparison(event.target.value);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between print:hidden">
        <div className="space-y-3">
          <ReportsBackButton onBack={handleBack} onDestination={() => router.push("/dashboard")} reportCategory="Financial Statements" />
          <div>
            <h1 className="flex items-center gap-2 text-3xl font-semibold tracking-tight">
              <ReportPageIcon icon={Scale} />
              Balance Sheet
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">As-of financial position with account hierarchy and reconciliation.</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void run()} disabled={loading} className="h-9">
            <RefreshCw className={cn("mr-2 h-4 w-4", loading && "animate-spin")} />Refresh
          </Button>
          <Button variant="outline" size="sm" onClick={() => window.print()} disabled={!report || offline} className="h-9">
            <Printer className="mr-2 h-4 w-4" />Print
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" disabled={exporting || !report || offline} className="h-9">
                <FileDown className="mr-2 h-4 w-4" />{exporting ? "Exporting..." : "Export"}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => void handleExport("pdf")}><FileText className="mr-2 h-4 w-4" />PDF</DropdownMenuItem>
              <DropdownMenuItem onClick={() => void handleExport("xlsx")}><FileSpreadsheet className="mr-2 h-4 w-4" />Excel</DropdownMenuItem>
              <DropdownMenuItem onClick={() => void handleExport("csv")}><FileDown className="mr-2 h-4 w-4" />CSV</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <AdvancedFilterBar
        className="print:hidden"
        config={filterConfig}
        searchValue={search}
        onSearch={setSearch}
        filterPanelContent={
          <div className="space-y-4">
            <div className="space-y-2">
              <label htmlFor="balance-sheet-account-type" className="text-sm font-semibold">Account type</label>
              <select id="balance-sheet-account-type" value={accountType} onChange={onAccountTypeChange}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
                <option value="all">All sections</option>
                <option value="asset">Assets</option>
                <option value="liability">Liabilities</option>
                <option value="equity">Equity</option>
              </select>
              <p className="text-xs text-muted-foreground">Summary totals remain company-wide.</p>
            </div>
            <div className="space-y-2">
              <label htmlFor="balance-sheet-date-preset" className="text-sm font-semibold">As-of date</label>
              <select id="balance-sheet-date-preset" value={datePreset} onChange={handlePresetChange}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
                <option value="today">Today</option>
                <option value="this-month-end">This month-end</option>
                <option value="previous-month-end">Previous month-end</option>
                <option value="this-fiscal-year-end" disabled={!report?.datePresets.thisFiscalYearEnd}>This fiscal year-end</option>
                <option value="previous-fiscal-year-end" disabled={!report?.datePresets.previousFiscalYearEnd}>Previous fiscal year-end</option>
                <option value="custom">Custom date</option>
              </select>
              <DualDateInput label="Date" value={dateInputValue(asOf)} onChange={onDateChange} />
            </div>
            <div className="space-y-2 border-t border-border pt-4">
              <label htmlFor="balance-sheet-comparison" className="text-sm font-semibold">Compare with</label>
              <select id="balance-sheet-comparison" value={comparison} onChange={handleComparisonChange}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
                <option value="none">No comparison</option>
                <option value="previous-fiscal-year-end">Previous fiscal year-end</option>
                <option value="same-date-last-year">Same date last year</option>
                <option value="previous-month-end">Previous month-end</option>
                <option value="custom">Custom date</option>
              </select>
              {comparison === "custom" && (
                <DualDateInput label="Comparative date" value={dateInputValue(compareAsOf)} onChange={onComparisonDateChange} />
              )}
            </div>
          </div>
        }
      />

      {report && comparison !== "none" && !report.comparison && (
        <div role="status" className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-amber-800 dark:text-amber-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          The selected comparative period is not available in the configured fiscal sessions.
        </div>
      )}

      <BalanceSheetReportView
        report={report}
        loading={loading}
        error={error ?? exportError}
        offline={offline}
        lastUpdated={lastUpdated}
        onRetry={() => { setExportError(null); void run(); }}
        statementTitle={language === "ne" ? "वासलात" : "Balance Sheet"}
        formatAsOf={(date) => formatStatementAsOf(date, language, dateFormat === "bs" ? NepaliDate.fromAD : undefined)}
        search={search}
        layout={layout}
        showGroupSubtotals={showGroupSubtotals}
        showBalanceVerification={showBalanceVerification}
        showPercentOfAssets={showPercentOfAssets}
        showZeroBalances={showZeroBalances}
        showInactiveAccounts={showInactiveAccounts}
        accountType={accountType}
        onLayoutChange={setLayout}
        onShowGroupSubtotalsChange={setShowGroupSubtotals}
        onShowBalanceVerificationChange={setShowBalanceVerification}
        onShowPercentOfAssetsChange={setShowPercentOfAssets}
        onShowZeroBalancesChange={setShowZeroBalances}
        onShowInactiveAccountsChange={setShowInactiveAccounts}
        onAccountOpen={handleRowOpen}
        classificationLinkFor={(accountId) => (report?.canViewChartOfAccounts ?? report?.canConfigure) && (
          <Link href={`/reports/ledger?accountId=${encodeURIComponent(accountId)}&maturityOverride=1`} className="font-semibold underline underline-offset-2">Review maturity override</Link>
        )}
        onReviewVouchers={(id) => {
          const params = new URLSearchParams({ status: "unposted" });
          if (report?.integrity.pendingVoucherThrough) params.set("to", report.integrity.pendingVoucherThrough);
          router.push(id ? `/vouchers/${encodeURIComponent(id)}` : `/vouchers?${params}`);
        }}
        reviewVoucherHref={(id) => {
          if (id) return `/vouchers/${encodeURIComponent(id)}`;
          const params = new URLSearchParams({ status: "unposted" });
          if (report?.integrity.pendingVoucherThrough) params.set("to", report.integrity.pendingVoucherThrough);
          return `/vouchers?${params}`;
        }}
        formatMoney={(amount) => <MoneyText value={Number(amount)} currency={report?.company.baseCurrency} />}
      />
    </div>
  );
}
