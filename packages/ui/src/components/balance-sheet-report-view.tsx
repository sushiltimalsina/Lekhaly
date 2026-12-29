import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Columns,
  Rows
} from "lucide-react";
import { cn } from "../lib/utils";
import type { BalanceSheetReportResponse, BalanceSheetReportRow } from "../lib/balance-sheet-report-types";
import { BalanceSheetReview } from "./balance-sheet-review";
import { Button } from "./ui/button";
import { ReportLoadingSkeleton } from "./ui/report-loading-skeleton";

export type BalanceSheetLayout = "vertical" | "horizontal";

type Props = {
  report: BalanceSheetReportResponse | null;
  loading: boolean;
  error: string | null;
  offline?: boolean;
  lastUpdated?: number;
  onRetry?: () => void;
  statementTitle: string;
  formatAsOf: (date: string) => string;
  search: string;
  layout: BalanceSheetLayout;
  showGroupSubtotals: boolean;
  showBalanceVerification: boolean;
  showPercentOfAssets: boolean;
  showZeroBalances: boolean;
  showInactiveAccounts: boolean;
  accountType: "all" | "asset" | "liability" | "equity";
  onLayoutChange: (layout: BalanceSheetLayout) => void;
  onShowGroupSubtotalsChange: (value: boolean) => void;
  onShowBalanceVerificationChange: (value: boolean) => void;
  onShowPercentOfAssetsChange: (value: boolean) => void;
  onShowZeroBalancesChange: (value: boolean) => void;
  onShowInactiveAccountsChange: (value: boolean) => void;
  onAccountOpen?: (row: BalanceSheetReportRow) => void;
  classificationLinkFor?: React.ComponentProps<typeof BalanceSheetReview>["classificationLinkFor"];
  onReviewVouchers: React.ComponentProps<typeof BalanceSheetReview>["onReviewVouchers"];
  reviewVoucherHref?: React.ComponentProps<typeof BalanceSheetReview>["reviewVoucherHref"];
  formatMoney: (amount: string | number) => React.ReactNode;
};

const rowKey = (row: BalanceSheetReportRow) => row.accountId ?? row.calculatedKind ?? "current-profit";

const sectionTheme = {
  assets: {
    label: "Assets",
    border: "border-[#5F83F1]/25 dark:border-[#5F83F1]/35",
    surface: "bg-[#5F83F1]/5 dark:bg-[#5F83F1]/[0.08]",
    badge: "border-[#5F83F1]/20 bg-[#5F83F1]/10 text-[#4E6FDB] dark:text-[#AFC2FF]",
    dot: "bg-[#5F83F1]",
    dotRing: "ring-[#5F83F1]/15",
    accent: "text-[#4E6FDB] dark:text-[#AFC2FF]",
    groupRow: "bg-[#5F83F1]/[0.06] dark:bg-[#5F83F1]/[0.1]"
  },
  liabilities: {
    label: "Liabilities",
    border: "border-[#E77D36]/25 dark:border-[#E77D36]/35",
    surface: "bg-[#E77D36]/5 dark:bg-[#E77D36]/[0.08]",
    badge: "border-[#E77D36]/20 bg-[#E77D36]/10 text-[#B85E23] dark:text-[#FFC08F]",
    dot: "bg-[#E77D36]",
    dotRing: "ring-[#E77D36]/15",
    accent: "text-[#B85E23] dark:text-[#FFC08F]",
    groupRow: "bg-[#E77D36]/[0.06] dark:bg-[#E77D36]/[0.1]"
  },
  equity: {
    label: "Equity",
    border: "border-[#7168E8]/25 dark:border-[#7168E8]/35",
    surface: "bg-[#7168E8]/5 dark:bg-[#7168E8]/[0.08]",
    badge: "border-[#7168E8]/20 bg-[#7168E8]/10 text-[#5D54D1] dark:text-[#B9B2FF]",
    dot: "bg-[#7168E8]",
    dotRing: "ring-[#7168E8]/15",
    accent: "text-[#5D54D1] dark:text-[#B9B2FF]",
    groupRow: "bg-[#7168E8]/[0.06] dark:bg-[#7168E8]/[0.1]"
  }
} as const;

function amountIsNonZero(value: string | number | null) {
  return value !== null && Number(value) !== 0;
}

export function BalanceSheetReportView({
  report,
  loading,
  error,
  offline,
  lastUpdated,
  onRetry,
  statementTitle,
  formatAsOf,
  search,
  layout,
  showGroupSubtotals,
  showBalanceVerification,
  showPercentOfAssets,
  showZeroBalances,
  showInactiveAccounts,
  accountType,
  onLayoutChange,
  onShowGroupSubtotalsChange,
  onShowBalanceVerificationChange,
  onShowPercentOfAssetsChange,
  onShowZeroBalancesChange,
  onShowInactiveAccountsChange,
  onAccountOpen,
  classificationLinkFor,
  onReviewVouchers,
  reviewVoucherHref,
  formatMoney
}: Props) {
  const [collapsed, setCollapsed] = React.useState<Set<string>>(new Set());
  const query = search.trim().toLocaleLowerCase();

  const rows = (report?.rows ?? []).filter((row) =>
    accountType === "all" || row.type === accountType
  ).filter((row) =>
    showInactiveAccounts || row.isActive || row.isGroup || row.isCalculated
  );
  const byId = React.useMemo(
    () => new Map(rows.filter((row) => row.accountId).map((row) => [row.accountId!, row])),
    [rows]
  );
  const visibleIds = React.useMemo(() => {
    const visible = new Set<string>();
    const hasBalance = (row: BalanceSheetReportRow) => {
      if (showZeroBalances || (row.isGroup && row.isActive)) return true;
      const balance = row.isGroup ? row.subtotal : row.balance;
      const comparison = row.isGroup ? row.comparativeSubtotal : row.comparativeBalance;
      return amountIsNonZero(balance) || amountIsNonZero(comparison);
    };
    const includeAncestors = (row: BalanceSheetReportRow) => {
      let current: BalanceSheetReportRow | undefined = row;
      const visited = new Set<string>();
      while (current?.accountId && !visited.has(current.accountId)) {
        visited.add(current.accountId);
        visible.add(current.accountId);
        current = current.parentId ? byId.get(current.parentId) : undefined;
      }
    };
    const matches = rows.filter((row) =>
      !query || `${row.accountCode ?? ""} ${row.name}`.toLocaleLowerCase().includes(query)
    );
    if (query) {
      for (const match of matches) {
        if (hasBalance(match) || (match.accountId && !match.isGroup)) {
          if (match.accountId) includeAncestors(match);
          else visible.add(rowKey(match));
        }
        if (!match.isGroup || !match.accountId) continue;
        for (const row of rows) {
          let parentId = row.parentId;
          const visited = new Set<string>();
          while (parentId && !visited.has(parentId)) {
            if (parentId === match.accountId) {
              if (hasBalance(row)) includeAncestors(row);
              break;
            }
            visited.add(parentId);
            parentId = byId.get(parentId)?.parentId ?? null;
          }
        }
      }
    } else {
      for (const row of rows) {
        if (hasBalance(row)) {
          if (row.accountId) includeAncestors(row);
          else visible.add(rowKey(row));
        }
      }
    }
    return visible;
  }, [byId, query, rows, showZeroBalances]);

  if (!report && loading) {
    return <ReportLoadingSkeleton label="balance sheet" columns={5} summaryCards={4} />;
  }
  if (!report && (offline || error)) {
    return <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
      <div><p className="font-semibold">Balance Sheet unavailable</p>
        <p className="mt-1">{offline ? "The server could not load the report and there’s no saved copy for the selected dates." : error}</p></div>
      {onRetry && <Button type="button" variant="outline" size="sm" onClick={onRetry}>Retry</Button>}
    </div>;
  }
  if (!report) return null;

  const totalAssets = Number(report.totals.assets);
  const percentOfAssets = (value: string | number) => totalAssets === 0
    ? "N/A"
    : `${((Number(value) / totalAssets) * 100).toFixed(2)}%`;
  const showComparison = report.comparison !== null;
  const sectionRows = (section: BalanceSheetReportRow["section"]) =>
    rows.filter((row) => row.section === section);

  const renderSection = (section: BalanceSheetReportRow["section"], title: string) => {
    const sectionType = section === "assets" ? "asset" : section === "liabilities" ? "liability" : "equity";
    const theme = sectionTheme[section];
    if (accountType !== "all" && accountType !== sectionType) return null;
    const sectionAccounts = sectionRows(section);
    const sectionById = new Map(
      sectionAccounts.filter((row) => row.accountId).map((row) => [row.accountId!, row])
    );
    const children = new Map<string | null, BalanceSheetReportRow[]>();
    for (const row of sectionAccounts) {
      const parentId = row.parentId && sectionById.has(row.parentId) ? row.parentId : null;
      const values = children.get(parentId) ?? [];
      values.push(row);
      children.set(parentId, values);
    }
    const renderRow = (row: BalanceSheetReportRow, depth: number): React.ReactNode => {
      const key = rowKey(row);
      if (!visibleIds.has(key)) return null;
      const hasChildren = row.accountId !== null && (children.get(row.accountId)?.length ?? 0) > 0;
      const isCollapsed = collapsed.has(key);
      const displayedBalance = row.isGroup && showGroupSubtotals ? row.subtotal : row.balance;
      const displayedComparison = row.isGroup && showGroupSubtotals
        ? row.comparativeSubtotal
        : row.comparativeBalance;
      const displayedVariance = row.isGroup && showGroupSubtotals ? row.varianceSubtotal : row.varianceBalance;
      const canOpen = row.isCalculated
        ? Boolean(onAccountOpen)
        : !row.isGroup && row.isPostable && Boolean(row.accountId && onAccountOpen);
      return (
        <React.Fragment key={key}>
          <tr className={cn(
            "group border-b border-border/60 transition-colors hover:bg-muted/40",
            row.isGroup && cn(theme.groupRow, "font-semibold"),
            row.isCalculated && "bg-primary/5 font-medium"
          )}>
            <td className="min-w-[220px] px-3 py-2.5">
              <div className="flex items-center gap-1" style={{ paddingLeft: `${Math.min(depth, 8) * 16}px` }}>
                {hasChildren ? (
                  <button
                    type="button"
                    aria-label={`${isCollapsed ? "Expand" : "Collapse"} ${row.name}`}
                    onClick={() => setCollapsed((state) => {
                      const next = new Set(state);
                      if (next.has(key)) next.delete(key);
                      else next.add(key);
                      return next;
                    })}
                    className="rounded p-1 text-muted-foreground hover:bg-muted"
                  >
                    {isCollapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  </button>
                ) : <span className="w-6 shrink-0" />}
                <span className="mr-1 min-w-[3.5rem] text-xs font-mono text-muted-foreground">
                  {row.accountCode ?? ""}
                </span>
                {canOpen ? (
                  <button
                    type="button"
                    onClick={() => onAccountOpen?.(row)}
                    className="text-left text-sm hover:text-primary hover:underline"
                  >
                    {row.name}
                  </button>
                ) : <span className="text-sm">{row.name}</span>}
                {!row.isGroup && row.classification && (
                  <span className="ml-2 text-xs text-muted-foreground">{row.classification === "current" ? "Current" : "Non-current"}</span>
                )}
              </div>
            </td>
            <td className="whitespace-nowrap px-3 py-2.5 text-right text-sm tabular-nums">
              {formatMoney(displayedBalance)}
            </td>
            {showComparison && (
              <>
                <td className="whitespace-nowrap px-3 py-2.5 text-right text-sm tabular-nums text-muted-foreground">
                  {displayedComparison === null ? "N/A" : formatMoney(displayedComparison)}
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right text-sm tabular-nums">
                  {displayedVariance === null ? "N/A" : formatMoney(displayedVariance)}
                </td>
              </>
            )}
            {showPercentOfAssets && section === "assets" && (
              <td className="whitespace-nowrap px-3 py-2.5 text-right text-xs tabular-nums text-muted-foreground">
                {percentOfAssets(displayedBalance)}
              </td>
            )}
          </tr>
          {hasChildren && !isCollapsed
            ? (children.get(row.accountId!) ?? []).map((child) => renderRow(child, depth + 1))
            : null}
        </React.Fragment>
      );
    };

    const topLevel = children.get(null) ?? [];
    const sectionTotal = section === "assets"
      ? report.totals.assets
      : section === "liabilities"
        ? report.totals.liabilities
        : report.totals.equityIncludingProfit;
    const comparisonTotal = section === "assets"
      ? report.comparison?.totals.assets
      : section === "liabilities"
        ? report.comparison?.totals.liabilities
        : report.comparison?.totals.equityIncludingProfit;
    const varianceTotal = section === "assets"
      ? report.comparison?.variances.assets
      : section === "liabilities"
        ? report.comparison?.variances.liabilities
        : report.comparison?.variances.equityIncludingProfit;

    const maturity = section === "equity" ? undefined : report.classification.maturity?.[section];
    return (
      <section
        key={section}
        data-testid={`balance-sheet-section-${section}`}
        className={cn("min-w-0 overflow-hidden rounded-2xl border", theme.border, theme.surface)}
      >
        <div className={cn("flex items-center justify-between border-b px-4 py-3", theme.border)}>
          <h2 className={cn("flex items-center gap-3 text-sm font-bold", theme.accent)}>
            <span className={cn("rounded-full p-1.5 ring-4", theme.dotRing)}>
              <span className={cn("block h-2.5 w-2.5 rounded-full", theme.dot)} />
            </span>
            {title}
          </h2>
          <span className={cn(
            "rounded-full border px-3 py-1 text-[10px] font-bold uppercase tracking-[0.12em]",
            theme.badge
          )}>
            {theme.label}
          </span>
        </div>
        {maturity && (
          <dl className="flex flex-wrap gap-x-5 gap-y-2 border-b border-border/60 px-4 py-3 text-sm">
            <div><dt className="text-xs text-muted-foreground">Current {section}</dt><dd>{formatMoney(maturity.current)}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Non-current {section}</dt><dd>{formatMoney(maturity.nonCurrent)}</dd></div>
            {amountIsNonZero(maturity.unclassified) && <div><dt className="text-xs text-amber-700 dark:text-amber-300">Unclassified</dt><dd>{formatMoney(maturity.unclassified)}</dd></div>}
          </dl>
        )}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <th scope="col" className="px-3 py-2 text-left">Account</th>
                <th scope="col" className="px-3 py-2 text-right">Balance</th>
                {showComparison && <>
                  <th scope="col" className="px-3 py-2 text-right">Comparative</th>
                  <th scope="col" className="px-3 py-2 text-right">Variance</th>
                </>}
                {showPercentOfAssets && section === "assets" && <th scope="col" className="px-3 py-2 text-right">% of assets</th>}
              </tr>
            </thead>
            <tbody>
              {topLevel.map((row) => renderRow(row, 0))}
              {topLevel.every((row) => !visibleIds.has(rowKey(row))) && (
                <tr><td colSpan={showComparison ? 4 : 2} className="px-3 py-5 text-sm italic text-muted-foreground">No matching balances.</td></tr>
              )}
            </tbody>
            <tfoot>
              <tr className={cn("border-t-2 font-bold", theme.border)}>
                <td className={cn("px-3 py-3", theme.accent)}>Total {title}</td>
                <td className={cn("px-3 py-3 text-right tabular-nums", theme.accent)}>{formatMoney(sectionTotal)}</td>
                {showComparison && <>
                  <td className="px-3 py-3 text-right tabular-nums text-muted-foreground">
                    {comparisonTotal === undefined ? "N/A" : formatMoney(comparisonTotal)}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">
                    {varianceTotal === undefined ? "N/A" : formatMoney(varianceTotal)}
                  </td>
                </>}
                {showPercentOfAssets && section === "assets" && <td className="px-3 py-3 text-right">{percentOfAssets(sectionTotal)}</td>}
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    );
  };

  const groups = rows.filter((row) => row.isGroup && row.accountId).map((row) => row.accountId!);
  const allCollapsed = groups.length > 0 && groups.every((id) => collapsed.has(id));
  const updateCollapse = () => setCollapsed(allCollapsed ? new Set() : new Set(groups));

  return (
    <div className="space-y-4">
      {error && <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">{error}</div>}
      {offline && lastUpdated !== undefined && <div role="status" data-balance-sheet-offline className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-sm text-amber-800 dark:text-amber-200">
        <span>Offline · Showing balances last updated <time dateTime={new Date(lastUpdated).toISOString()}>{new Date(lastUpdated).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</time></span>
        {onRetry && <Button type="button" variant="outline" size="sm" className="print:hidden" onClick={onRetry} disabled={loading}>Retry</Button>}
      </div>}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 print:hidden">
        <SummaryCard tone="assets" title="Total assets" amount={report.totals.assets} comparison={report.comparison?.totals.assets} variance={report.comparison?.variances.assets} formatMoney={formatMoney} />
        <SummaryCard tone="liabilities" title="Total liabilities" amount={report.totals.liabilities} comparison={report.comparison?.totals.liabilities} variance={report.comparison?.variances.liabilities} formatMoney={formatMoney} />
        <SummaryCard tone="equity" title="Total equity" amount={report.totals.equityIncludingProfit} comparison={report.comparison?.totals.equityIncludingProfit} variance={report.comparison?.variances.equityIncludingProfit} formatMoney={formatMoney} />
        <div className="rounded-xl border border-border/70 bg-card p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Working capital</p>
          <p className="mt-2 text-lg font-bold">{report.ratios.workingCapital === null ? "Not available" : formatMoney(report.ratios.workingCapital)}</p>
          <p className="mt-1 text-xs text-muted-foreground">Current assets less current liabilities</p>
        </div>
      </div>

      <BalanceSheetReview report={report} classificationLinkFor={classificationLinkFor} onReviewVouchers={onReviewVouchers} reviewVoucherHref={reviewVoucherHref} />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-card p-3 print:hidden">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold">Layout</span>
          <button type="button" aria-pressed={layout === "vertical"} onClick={() => onLayoutChange("vertical")}
            className={cn("inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium", layout === "vertical" ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-muted")}>
            <Rows className="h-3.5 w-3.5" />Vertical
          </button>
          <button type="button" aria-pressed={layout === "horizontal"} onClick={() => onLayoutChange("horizontal")}
            className={cn("inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium", layout === "horizontal" ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-muted")}>
            <Columns className="h-3.5 w-3.5" />Horizontal
          </button>
        </div>
        <button type="button" onClick={updateCollapse} className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted">
          {allCollapsed ? "Expand all groups" : "Collapse all groups"}
        </button>
        <span className="text-xs text-muted-foreground">Reporting framework · {report.reportingFramework ?? "Not configured"}</span>
        {loading && <span role="status" className="text-xs text-muted-foreground">Updating...</span>}
        <details className="relative">
          <summary className="cursor-pointer list-none rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted">Display settings</summary>
          <div className="absolute right-0 z-20 mt-2 w-72 space-y-3 rounded-xl border border-border bg-popover p-4 text-popover-foreground shadow-xl">
            <SettingToggle label="Show group subtotals" checked={showGroupSubtotals} onChange={onShowGroupSubtotalsChange} />
            <SettingToggle label="Show balance verification" checked={showBalanceVerification} onChange={onShowBalanceVerificationChange} />
            <SettingToggle label="Show % of total assets" checked={showPercentOfAssets} onChange={onShowPercentOfAssetsChange} />
            <SettingToggle label="Show zero balances" checked={showZeroBalances} onChange={onShowZeroBalancesChange} />
            <SettingToggle label="Show inactive accounts" checked={showInactiveAccounts} onChange={onShowInactiveAccountsChange} />
          </div>
        </details>
      </div>

      <div className={cn("rounded-xl border border-border/70 bg-card p-4 sm:p-6", loading && "opacity-70")}>
        <header className="mb-5 border-b border-border pb-4 text-center" aria-label="Balance Sheet heading">
          <h2 className="text-xl font-bold">{statementTitle}</h2>
          <p className="mt-1 text-base font-semibold">{report.company.name}</p>
          <p className="mt-1 text-sm text-muted-foreground"><time dateTime={report.asOf.slice(0, 10)}>{formatAsOf(report.asOf)}</time></p>
        </header>
        {report.comparison && <p className="mb-3 text-xs text-muted-foreground">Compared with {report.comparison.asOf.slice(0, 10)}</p>}
        <p className="mb-3 text-xs text-muted-foreground print:hidden">Summary totals are company-wide; account search and display filters only change the detail rows.</p>
        {layout === "horizontal" ? (
          accountType === "asset" ? renderSection("assets", "Assets")
            : accountType === "liability" ? renderSection("liabilities", "Liabilities")
              : accountType === "equity" ? renderSection("equity", "Equity")
                : (
                  <div className="grid gap-8 xl:grid-cols-2">
                    {renderSection("assets", "Assets")}
                    <div className="space-y-8">
                      {renderSection("liabilities", "Liabilities")}
                      {renderSection("equity", "Equity")}
                    </div>
                  </div>
                )
        ) : (
          <div className="space-y-8">
            {renderSection("assets", "Assets")}
            {renderSection("liabilities", "Liabilities")}
            {renderSection("equity", "Equity")}
          </div>
        )}
        <dl aria-label="Balance Sheet side totals" className="mt-6 grid gap-3 border-t-2 border-border pt-4 sm:grid-cols-2 xl:gap-8">
          {([
            ["assets", "Total assets", sectionTheme.assets],
            ["liabilitiesAndEquity", "Total liabilities and equity", sectionTheme.liabilities]
          ] as const).map(([field, label, theme]) => (
            <div key={field} className={cn("min-w-0 rounded-xl border px-4 py-3", theme.border, theme.surface)}>
              <dt className="text-sm font-semibold">{label}</dt>
              <dd className={cn("mt-1 text-lg font-bold tabular-nums", theme.accent)}>{formatMoney(report.totals[field])}</dd>
              {report.comparison && (
                <dd className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span>Comparative {formatMoney(report.comparison.totals[field])}</span>
                  <span>Variance {formatMoney(report.comparison.variances[field])}</span>
                </dd>
              )}
            </div>
          ))}
        </dl>
      </div>

      {showBalanceVerification && (
        <div className={cn(
          "flex items-center gap-3 rounded-xl border p-4 text-sm",
          report.totals.balanced
            ? "border-emerald-500/30 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300"
            : "border-amber-500/30 bg-amber-500/5 text-amber-800 dark:text-amber-300"
        )}>
          {report.totals.balanced ? <CheckCircle2 className="h-5 w-5 shrink-0" /> : <AlertTriangle className="h-5 w-5 shrink-0" />}
          <span>
            {report.totals.balanced
              ? "The balance sheet equation is verified."
              : <>The balance sheet does not balance. Difference: {formatMoney(report.totals.balanceDifference)}. Review opening balances, posted reversals, and account mappings.</>}
          </span>
        </div>
      )}

      <details className="rounded-xl border border-border/70 bg-card p-4">
        <summary className="cursor-pointer text-sm font-semibold">Financial ratios and analysis</summary>
        <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <Ratio label="Liabilities / assets" value={report.ratios.liabilitiesToAssetsPercent === null ? null : `${report.ratios.liabilitiesToAssetsPercent}%`} />
          <Ratio label="Equity / assets" value={report.ratios.equityToAssetsPercent === null ? null : `${report.ratios.equityToAssetsPercent}%`} />
          <Ratio label="Current ratio" value={report.ratios.currentRatio} unavailable={report.classification.configured ? "Requires positive current liabilities." : "Complete the account classifications."} />
          <Ratio label="Quick ratio" value={report.ratios.quickRatio} unavailable={report.classification.configured ? "Requires positive current liabilities." : "Complete the account classifications."} />
        </div>
      </details>
    </div>
  );
}

function SummaryCard({
  tone,
  title,
  amount,
  comparison,
  variance,
  formatMoney
}: {
  tone: keyof typeof sectionTheme;
  title: string;
  amount: string | number;
  comparison?: string | number;
  variance?: string | number;
  formatMoney: (amount: string | number) => React.ReactNode;
}) {
  const theme = sectionTheme[tone];
  return (
    <div
      data-testid={`balance-sheet-summary-${tone}`}
      className={cn("rounded-xl border p-4 shadow-sm", theme.border, theme.surface)}
    >
      <p className={cn("text-xs font-semibold uppercase tracking-wide", theme.accent)}>{title}</p>
      <p className={cn("mt-2 text-lg font-bold tabular-nums", theme.accent)}>{formatMoney(amount)}</p>
      {comparison !== undefined && (
        <p className="mt-1 text-xs text-muted-foreground">
          Comparative: {formatMoney(comparison)}
          {variance !== undefined && <> | Change: {formatMoney(variance)}</>}
        </p>
      )}
    </div>
  );
}

function SettingToggle({
  label,
  checked,
  onChange
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 text-sm">
      <span>{label}</span>
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
    </label>
  );
}

function Ratio({
  label,
  value,
  unavailable
}: {
  label: string;
  value: string | number | null;
  unavailable?: string;
}) {
  return (
    <div className="rounded-lg bg-muted/40 p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 font-semibold">{value === null ? "Not available" : value}</p>
      {value === null && unavailable && <p className="mt-1 text-xs text-muted-foreground">{unavailable}</p>}
    </div>
  );
}
