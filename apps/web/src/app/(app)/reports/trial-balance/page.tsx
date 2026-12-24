"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import AdvancedFilterBar, { type FilterBarConfig, type FilterValueState } from "@/components/app/advanced-filter-bar";
import { MoneyText } from "@/components/app/money";
import { exportReport, getTrialBalance } from "@/lib/api/reports";
import { getDateRange, type DateRangeKey } from "@/lib/dates/ranges";
import { AlertCircle, FileDown, FileSpreadsheet, FileText, Printer, RefreshCw, Table2 } from "lucide-react";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  ReportsBackButton,
  ReportPageIcon,
  TrialBalanceFilterControls,
  TrialBalanceReportView,
  trialBalanceViewOptions,
  type TrialBalanceBalanceView,
  type TrialBalanceReportResponse,
  type TrialBalanceReportRow
} from "@lekhaly/ui";
import { cn } from "@/lib/utils";

type Presentation = "grouped" | "flat";
type PersistedState = {
  view?: TrialBalanceBalanceView;
  presentation?: Presentation;
  expanded?: string[];
  rangeKey?: DateRangeKey;
  from?: string | null;
  to?: string | null;
  search?: string;
  accountType?: string;
  showZero?: boolean;
  showAccountCodes?: boolean;
};

const stateKey = "lekhaly:trial-balance:state";
const preferenceKey = "lekhaly:trial-balance:preferences";
const initialRange = getDateRange("this_year");

function readSavedState(): PersistedState | null {
  if (typeof window === "undefined") return null;
  const saved = window.sessionStorage.getItem(stateKey);
  if (!saved) return null;
  try {
    return JSON.parse(saved) as PersistedState;
  } catch {
    window.sessionStorage.removeItem(stateKey);
    return null;
  }
}

function dateParam(value: string | null) {
  return value || undefined;
}

export default function TrialBalancePage() {
  const router = useRouter();
  const [report, setReport] = React.useState<TrialBalanceReportResponse | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [exporting, setExporting] = React.useState(false);
  const [rangeKey, setRangeKey] = React.useState<DateRangeKey>("this_year");
  const [from, setFrom] = React.useState<string | null>(initialRange.from?.toISOString() ?? null);
  const [to, setTo] = React.useState<string | null>(initialRange.to?.toISOString() ?? null);
  const [search, setSearch] = React.useState("");
  const [accountType, setAccountType] = React.useState("");
  const [view, setView] = React.useState<TrialBalanceBalanceView>("closing");
  const [presentation, setPresentation] = React.useState<Presentation>("grouped");
  const [showZero, setShowZero] = React.useState(false);
  const [showAccountCodes, setShowAccountCodes] = React.useState(true);
  const [expanded, setExpanded] = React.useState<Set<string>>(new Set());
  const [restored, setRestored] = React.useState(false);
  const skipFilterSync = React.useRef(false);
  const groupsInitialized = React.useRef(false);

  const filterConfig = React.useMemo<FilterBarConfig>(() => ({
    search: { enabled: true, placeholder: "Search account name or code", debounceMs: 200 },
    dateRange: {
      enabled: true,
      defaultRange: rangeKey,
      allowCustom: true,
      rangeLabels: {
        this_year: "This Fiscal Year",
        previous_year: "Previous Fiscal Year"
      }
    },
    filters: [{
      key: "accountType",
      label: "Account type",
      type: "select",
      options: [
        { value: "asset", label: "Assets" },
        { value: "liability", label: "Liabilities" },
        { value: "equity", label: "Equity" },
        { value: "income", label: "Income" },
        { value: "expense", label: "Expenses" }
      ]
    }],
    theme: { density: "compact", accentColor: "blue", variant: "flat" }
  }), [rangeKey]);

  React.useEffect(() => {
    const preference = window.localStorage.getItem(preferenceKey);
    if (preference) {
      try {
        const savedPreference = JSON.parse(preference) as Pick<PersistedState, "view" | "presentation">;
        if (savedPreference.view && ["opening", "movement", "closing", "all"].includes(savedPreference.view)) setView(savedPreference.view);
        if (savedPreference.presentation) setPresentation(savedPreference.presentation);
      } catch {
        window.localStorage.removeItem(preferenceKey);
      }
    }
    const saved = readSavedState();
    if (saved) {
      skipFilterSync.current = true;
      if (saved.view && ["opening", "movement", "closing", "all"].includes(saved.view)) setView(saved.view);
      if (saved.presentation) setPresentation(saved.presentation);
      if (saved.rangeKey) setRangeKey(saved.rangeKey);
      if (saved.from !== undefined) setFrom(saved.from);
      if (saved.to !== undefined) setTo(saved.to);
      if (saved.search) setSearch(saved.search);
      if (saved.accountType) setAccountType(saved.accountType);
      if (typeof saved.showZero === "boolean") setShowZero(saved.showZero);
      if (typeof saved.showAccountCodes === "boolean") setShowAccountCodes(saved.showAccountCodes);
      if (saved.expanded) setExpanded(new Set(saved.expanded));
    }
    setRestored(true);
  }, []);

  React.useEffect(() => {
    if (!restored) return;
    window.sessionStorage.setItem(stateKey, JSON.stringify({
      view,
      presentation,
      expanded: Array.from(expanded),
      rangeKey,
      from,
      to,
      search,
      accountType,
      showZero,
      showAccountCodes
    } satisfies PersistedState));
    window.localStorage.setItem(preferenceKey, JSON.stringify({ view, presentation }));
  }, [accountType, expanded, from, presentation, rangeKey, restored, search, showAccountCodes, showZero, to, view]);

  const run = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = rangeKey === "this_year"
        ? { fiscalPeriod: "current" as const }
        : rangeKey === "previous_year"
          ? { fiscalPeriod: "previous" as const }
          : { from: dateParam(from), to: dateParam(to) };
      const result = await getTrialBalance(params);
      setReport(result);
      if (!groupsInitialized.current) {
        const groupIds = result.rows.filter((row) => row.isGroup).map((row) => row.accountId);
        setExpanded((current) => current.size ? current : new Set(groupIds));
        groupsInitialized.current = true;
      }
    } catch (reason) {
      setReport(null);
      setError(reason instanceof Error ? reason.message : "Failed to load Trial Balance.");
    } finally {
      setLoading(false);
    }
  }, [from, rangeKey, to]);

  React.useEffect(() => {
    void run();
  }, [run]);

  const handleFilters = (state: FilterValueState) => {
    if (skipFilterSync.current) {
      skipFilterSync.current = false;
      return;
    }
    const range = state.dateRange;
    if (range) {
      const nextFrom = range.from?.toISOString() ?? null;
      const nextTo = range.to?.toISOString() ?? null;
      setRangeKey(range.key ?? "custom");
      setFrom((current) => current === nextFrom ? current : nextFrom);
      setTo((current) => current === nextTo ? current : nextTo);
    }
    const selectedType = state.filters.accountType;
    setAccountType(Array.isArray(selectedType) ? selectedType[0] ?? "" : "");
    setSearch(state.search ?? "");
  };

  const handleExport = async (format: "pdf" | "xlsx" | "csv", allColumns = false) => {
    setExporting(true);
    setError(null);
    try {
      const params = rangeKey === "this_year"
        ? { fiscalPeriod: "current" as const }
        : rangeKey === "previous_year"
          ? { fiscalPeriod: "previous" as const }
          : { from: dateParam(from), to: dateParam(to) };
      const result: any = await exportReport({
        report: "trial-balance",
        format,
        ...params,
        balanceView: view === "all" ? "closing" : view,
        allColumns: allColumns || view === "all",
        search,
        accountType: accountType || undefined,
        showZero,
        presentation
      });
      const binary = atob(result.contentBase64);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
      const mime = format === "xlsx"
        ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        : format === "csv" ? "text/csv;charset=utf-8" : "application/pdf";
      const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = result.fileName || `trial-balance.${format}`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : `Could not export Trial Balance as ${format.toUpperCase()}.`);
    } finally {
      setExporting(false);
    }
  };

  const handleAccountOpen = (row: TrialBalanceReportRow) => {
    if (!report) return;
    window.sessionStorage.setItem(stateKey, JSON.stringify({
      view,
      presentation,
      expanded: Array.from(expanded),
      rangeKey,
      from,
      to,
      search,
      accountType,
      showZero,
      showAccountCodes
    } satisfies PersistedState));
    const params = new URLSearchParams({ accountId: row.accountId });
    if (report.period.from) params.set("from", report.period.from);
    if (report.period.to) params.set("to", report.period.to);
    router.push(`/reports/ledger?${params.toString()}`);
  };

  const handlePrint = () => window.print();
  const handleBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) router.back();
    else router.push("/dashboard");
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between print:hidden">
        <div className="space-y-3">
          <ReportsBackButton onBack={handleBack} onDestination={() => router.push("/dashboard")} reportCategory="Financial Statements" />
          <div>
            <h1 className="flex items-center gap-2 text-3xl font-semibold tracking-tight">
              <ReportPageIcon icon={Table2} />
              Trial Balance
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">Account balances and financial reconciliation.</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void run()} disabled={loading} className="h-9">
            <RefreshCw className={cn("mr-2 h-4 w-4", loading && "animate-spin")} />Refresh
          </Button>
          <Button variant="outline" size="sm" onClick={handlePrint} className="h-9">
            <Printer className="mr-2 h-4 w-4" />Print
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" disabled={exporting || !report} className="h-9">
                <FileDown className="mr-2 h-4 w-4" />{exporting ? "Exporting…" : "Export"}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-[220px]">
              <DropdownMenuItem onClick={() => void handleExport("pdf", view === "all")}>
                <FileText className="mr-2 h-4 w-4" />PDF · Current view
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => void handleExport("xlsx", view === "all")}>
                <FileSpreadsheet className="mr-2 h-4 w-4" />XLSX · Current view
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => void handleExport("csv", view === "all")}>
                <FileDown className="mr-2 h-4 w-4" />CSV · Current view
              </DropdownMenuItem>
              {view !== "all" && (
                <>
                  <div className="my-1 border-t border-border/60" />
                  <DropdownMenuItem onClick={() => void handleExport("pdf", true)}>
                    <FileText className="mr-2 h-4 w-4" />PDF · All six columns
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => void handleExport("xlsx", true)}>
                    <FileSpreadsheet className="mr-2 h-4 w-4" />XLSX · All six columns
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => void handleExport("csv", true)}>
                    <FileDown className="mr-2 h-4 w-4" />CSV · All six columns
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <AdvancedFilterBar
        className="print:hidden"
        config={filterConfig}
        onChange={handleFilters}
        searchValue={search}
        onSearch={setSearch}
        filterPanelLabel={`Filters · ${trialBalanceViewOptions[view].label}`}
        filterPanelContent={
          <TrialBalanceFilterControls
            view={view}
            onViewChange={setView}
            presentation={presentation}
            onPresentationChange={setPresentation}
            showZero={showZero}
            onShowZeroChange={setShowZero}
            showAccountCodes={showAccountCodes}
            onShowAccountCodesChange={setShowAccountCodes}
          />
        }
      />

      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {report && (
        <div className="hidden print:block border-b border-border p-6 text-center">
          <h1 className="text-xl font-bold">{report.company.name}</h1>
          <h2 className="mt-1 text-lg font-semibold">Trial Balance</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {report.period.from ? new Date(report.period.from).toLocaleDateString() : "Start"} – {report.period.to ? new Date(report.period.to).toLocaleDateString() : "End"}
            {" · "}{report.company.baseCurrency}
          </p>
        </div>
      )}
      {report && (
        <div className="hidden print:grid print:grid-cols-3 print:gap-3 print:border-b print:border-border print:p-3 print:text-xs">
          <div>Opening: Dr <MoneyText value={Number(report.totals.openingDebit)} currency={report.company.baseCurrency} /> / Cr <MoneyText value={Number(report.totals.openingCredit)} currency={report.company.baseCurrency} /> · {report.reconciliation.opening.balanced ? "Balanced" : "Unbalanced"}</div>
          <div>Movement: Dr <MoneyText value={Number(report.totals.movementDebit)} currency={report.company.baseCurrency} /> / Cr <MoneyText value={Number(report.totals.movementCredit)} currency={report.company.baseCurrency} /> · {report.reconciliation.movement.balanced ? "Balanced" : "Unbalanced"}</div>
          <div>Closing: Dr <MoneyText value={Number(report.totals.closingDebit)} currency={report.company.baseCurrency} /> / Cr <MoneyText value={Number(report.totals.closingCredit)} currency={report.company.baseCurrency} /> · {report.reconciliation.closing.balanced ? "Balanced" : "Unbalanced"}</div>
        </div>
      )}

      {report ? (
        <TrialBalanceReportView
          rows={report.rows}
          totals={report.totals}
          reconciliation={report.reconciliation}
          view={view}
          presentation={presentation}
          onPresentationChange={setPresentation}
          expanded={expanded}
          onExpandedChange={setExpanded}
          showZero={showZero}
          onShowZeroChange={setShowZero}
          showAccountCodes={showAccountCodes}
          onShowAccountCodesChange={setShowAccountCodes}
          search={search}
          accountType={accountType}
          loading={loading}
          currency={report.company.baseCurrency}
          renderAmount={(amount) => <MoneyText value={Number(amount)} currency={report.company.baseCurrency} />}
          onAccountOpen={handleAccountOpen}
        />
      ) : loading ? (
        <div className="rounded-xl border border-border/60 p-12 text-center text-sm text-muted-foreground" aria-live="polite">
          <RefreshCw className="mx-auto mb-2 h-5 w-5 animate-spin" />Loading Trial Balance…
        </div>
      ) : error ? null : (
        <div className="rounded-xl border border-border/60 p-12 text-center text-sm text-muted-foreground">No Trial Balance data available.</div>
      )}
    </div>
  );
}
