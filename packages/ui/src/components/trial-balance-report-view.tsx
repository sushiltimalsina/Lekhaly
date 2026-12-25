"use client";

import * as React from "react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Rows,
  ListTree
} from "lucide-react";
import { Button } from "./ui/button";
import { Card, CardContent } from "./ui/card";
import { Skeleton } from "./ui/skeleton";
import { cn } from "../lib/utils";
import {
  isZeroTrialBalanceAmount,
  TRIAL_BALANCE_AMOUNT_FIELDS,
  type TrialBalanceAmount,
  type TrialBalanceAmountField,
  type TrialBalanceBalanceView,
  type TrialBalanceReportRow,
  type TrialBalanceReportTotals,
  type TrialBalanceReconciliation
} from "../lib/trial-balance-report-types";

type Presentation = "grouped" | "flat";
type Values = Record<TrialBalanceAmountField, TrialBalanceAmount>;
type DisplayRow = {
  row: TrialBalanceReportRow;
  values: Values;
  depth: number;
  hasChildren: boolean;
};

type Props = {
  rows: TrialBalanceReportRow[];
  totals: TrialBalanceReportTotals;
  reconciliation: {
    opening: TrialBalanceReconciliation;
    movement: TrialBalanceReconciliation;
    closing: TrialBalanceReconciliation;
  };
  view: TrialBalanceBalanceView;
  presentation: Presentation;
  onPresentationChange: (presentation: Presentation) => void;
  expanded: Set<string>;
  onExpandedChange: (expanded: Set<string>) => void;
  showZero: boolean;
  onShowZeroChange: (show: boolean) => void;
  showAccountCodes: boolean;
  onShowAccountCodesChange: (show: boolean) => void;
  search: string;
  accountType: string;
  loading: boolean;
  currency: string;
  renderAmount: (amount: TrialBalanceAmount) => React.ReactNode;
  onAccountOpen: (row: TrialBalanceReportRow) => void;
};

export const trialBalanceViewOptions = {
  opening: { label: "Opening Balance", detail: "Ledger balances at the start of the period." },
  movement: { label: "Period Movement", detail: "Total debits and credits posted during the period, shown separately." },
  closing: { label: "Closing Balance", detail: "Net debit or credit balance for each ledger at the end of the period." },
  all: { label: "All Columns", detail: "Opening balances, period debits and credits, and closing balances." }
} satisfies Record<TrialBalanceBalanceView, { label: string; detail: string }>;

type TrialBalanceFilterControlsProps = Pick<
  Props,
  | "view"
  | "presentation"
  | "onPresentationChange"
  | "showZero"
  | "onShowZeroChange"
  | "showAccountCodes"
  | "onShowAccountCodesChange"
> & { onViewChange: (view: TrialBalanceBalanceView) => void };

export function TrialBalanceFilterControls({
  view,
  onViewChange,
  presentation,
  onPresentationChange,
  showZero,
  onShowZeroChange,
  showAccountCodes,
  onShowAccountCodesChange
}: TrialBalanceFilterControlsProps) {
  const layoutName = React.useId();
  const isDefault = view === "closing" && presentation === "grouped" && !showZero && showAccountCodes;

  return (
    <div className="space-y-4">
      <fieldset className="min-w-0">
        <legend className="mb-2 text-xs font-semibold text-muted-foreground">Balance view</legend>
        <div className="grid grid-cols-2 gap-2">
          {(Object.keys(trialBalanceViewOptions) as TrialBalanceBalanceView[]).map((option) => (
            <Button
              key={option}
              type="button"
              size="sm"
              variant="outline"
              aria-pressed={view === option}
              onClick={() => onViewChange(option)}
              className="h-auto min-h-9 whitespace-normal px-2 py-2 text-xs aria-pressed:border-primary/60 aria-pressed:bg-primary/10 aria-pressed:text-primary"
            >
              {trialBalanceViewOptions[option].label}
            </Button>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted-foreground" aria-live="polite">{trialBalanceViewOptions[view].detail}</p>
      </fieldset>

      <fieldset className="min-w-0">
        <legend className="mb-2 text-xs font-semibold text-muted-foreground">Account layout</legend>
        <div className="grid grid-cols-2 gap-2">
          {([
            ["grouped", "Grouped", ListTree],
            ["flat", "Flat", Rows]
          ] as const).map(([option, label, Icon]) => (
            <label key={option} className="min-w-0 cursor-pointer">
              <input type="radio" name={layoutName} value={option} checked={presentation === option}
                onChange={() => onPresentationChange(option)} className="peer sr-only" />
              <span className="flex min-h-9 items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs font-medium transition-colors hover:bg-muted/60 peer-checked:border-primary/60 peer-checked:bg-primary/10 peer-focus-visible:ring-2 peer-focus-visible:ring-primary">
                <Icon aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground" />{label}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="min-w-0">
        <legend className="mb-2 text-xs font-semibold text-muted-foreground">Display options</legend>
        <div className="divide-y divide-border/60 rounded-xl border border-border">
          {([
            ["Show zero balances", showZero, onShowZeroChange],
            ["Show account codes", showAccountCodes, onShowAccountCodesChange]
          ] as const).map(([label, checked, onChange]) => (
            <label key={label} className="flex min-h-10 cursor-pointer items-center justify-between gap-3 px-3 py-2 text-xs font-medium transition-colors first:rounded-t-xl last:rounded-b-xl hover:bg-muted/60">
              <span>{label}</span>
              <input type="checkbox" role="switch" checked={checked}
                onChange={(event) => onChange(event.target.checked)} className="peer sr-only" />
              <span aria-hidden="true" className="relative h-5 w-9 shrink-0 rounded-full bg-muted-foreground/35 transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-primary peer-checked:after:translate-x-4 peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-popover" />
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex justify-end">
        <Button type="button" variant="ghost" size="sm" disabled={isDefault} onClick={() => {
          onViewChange("closing");
          onPresentationChange("grouped");
          onShowZeroChange(false);
          onShowAccountCodesChange(true);
        }}>
          Reset display
        </Button>
      </div>
    </div>
  );
}

const fieldsForView: Record<Exclude<TrialBalanceBalanceView, "all">, [TrialBalanceAmountField, TrialBalanceAmountField]> = {
  opening: ["openingDebit", "openingCredit"],
  movement: ["movementDebit", "movementCredit"],
  closing: ["closingDebit", "closingCredit"]
};
const shortViewLabels = { opening: "Opening", movement: "Period", closing: "Closing" };

const fieldLabels: Record<TrialBalanceAmountField, string> = {
  openingDebit: "Opening Debit",
  openingCredit: "Opening Credit",
  movementDebit: "Period Debit",
  movementCredit: "Period Credit",
  closingDebit: "Closing Debit",
  closingCredit: "Closing Credit"
};

function rowValues(row: TrialBalanceReportTotals): Values {
  return {
    openingDebit: row.openingDebit,
    openingCredit: row.openingCredit,
    movementDebit: row.movementDebit,
    movementCredit: row.movementCredit,
    closingDebit: row.closingDebit,
    closingCredit: row.closingCredit
  };
}

function matchesAccountSearch(row: TrialBalanceReportRow, query: string) {
  const searchableName = `${row.accountCode} ${row.accountName}${row.legacySalesReturns ? " sales returns" : ""}`;
  return searchableName.toLocaleLowerCase().includes(query);
}

function hasAmounts(values?: Values) {
  return !!values && TRIAL_BALANCE_AMOUNT_FIELDS.some((field) => !isZeroTrialBalanceAmount(values[field]));
}

function TrialBalanceAccountDetails({ row, view, renderAmount }: Pick<Props, "view" | "renderAmount"> & { row: TrialBalanceReportRow }) {
  const views = view === "all" ? Object.keys(fieldsForView) as Array<keyof typeof fieldsForView> : [view];
  const net = row.revenueNet;
  if (net) {
    return (
      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs font-normal text-muted-foreground">
        {views.map((key) => {
          const value = String(net[key]);
          const isDebit = value.startsWith("-");
          return (
            <span key={key} className="inline-flex flex-wrap items-baseline gap-x-1">
              Net {shortViewLabels[key].toLowerCase()} {renderAmount(isDebit ? value.slice(1) : value)}
              {isZeroTrialBalanceAmount(value) ? "" : isDebit ? "Dr" : "Cr"}
            </span>
          );
        })}
      </div>
    );
  }

  const returns = row.legacySalesReturns;
  if (!returns) return null;
  const movements = views.filter((key) => fieldsForView[key].some((field) => !isZeroTrialBalanceAmount(returns[field])));
  if (!movements.length) return null;
  return (
    <div className="mt-1 space-y-0.5 text-xs font-normal text-muted-foreground">
      <p>Includes sales returns posted to this ledger</p>
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {movements.map((key) => (
          <span key={key} className="inline-flex flex-wrap items-baseline gap-x-1">
            {view === "all" && shortViewLabels[key]}
            {fieldsForView[key].map((field) => !isZeroTrialBalanceAmount(returns[field]) && (
              <span key={field} className="inline-flex items-baseline gap-x-1">
                {renderAmount(returns[field])} {field.endsWith("Debit") ? "Dr" : "Cr"}
              </span>
            ))}
          </span>
        ))}
      </div>
    </div>
  );
}

export function TrialBalanceReportView({
  rows,
  totals,
  reconciliation,
  view,
  presentation,
  expanded,
  onExpandedChange,
  showZero,
  showAccountCodes,
  search,
  accountType,
  loading,
  currency,
  renderAmount,
  onAccountOpen
}: Props) {
  const { childrenByParent, accountById } = React.useMemo(() => {
    const children = new Map<string | null, TrialBalanceReportRow[]>();
    const byId = new Map(rows.map((row) => [row.accountId, row]));
    for (const row of rows) {
      const parentId = row.parentId && byId.has(row.parentId) ? row.parentId : null;
      const siblings = children.get(parentId) ?? [];
      siblings.push(row);
      children.set(parentId, siblings);
    }
    return { childrenByParent: children, accountById: byId };
  }, [rows]);

  const valuesById = React.useMemo(
    () => new Map(rows.map((row): [string, Values] => [row.accountId, rowValues(row.isGroup ? row.subtotal ?? row : row)])),
    [rows]
  );

  const includedTree = React.useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    const matchesType = (row: TrialBalanceReportRow) => !accountType || row.accountType === accountType;

    const visit = (
      row: TrialBalanceReportRow,
      depth: number,
      ancestorMatched: boolean,
      ancestors: Set<string>
    ): DisplayRow[] => {
      if (ancestors.has(row.accountId)) return [];
      const path = new Set(ancestors);
      path.add(row.accountId);
      const ownMatch = matchesAccountSearch(row, query);
      const includeDescendantsFromSearch = ancestorMatched || (query.length > 0 && ownMatch && row.isGroup);
      const children = (childrenByParent.get(row.accountId) ?? []).flatMap((child) =>
        visit(child, depth + 1, includeDescendantsFromSearch, path)
      );
      const values = valuesById.get(row.accountId) ?? rowValues(row);
      const searchVisible = !query || ancestorMatched || ownMatch || children.length > 0;
      const typeVisible = matchesType(row);
      const amountVisible = showZero || hasAmounts(values) || hasAmounts(row.legacySalesReturns);

      if (row.isGroup) {
        if (!searchVisible || (!typeVisible && children.length === 0) || (!amountVisible && children.length === 0)) {
          return [];
        }
        return [{ row, values, depth, hasChildren: (childrenByParent.get(row.accountId) ?? []).length > 0 }, ...children];
      }
      if (!searchVisible || !typeVisible || (!amountVisible && children.length === 0)) return [];
      return [{ row, values: rowValues(row), depth, hasChildren: false }];
    };

    return (childrenByParent.get(null) ?? []).flatMap((row) => visit(row, 0, false, new Set()));
  }, [accountType, childrenByParent, search, showZero, valuesById]);

  const flatRows = React.useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return rows.filter((row) =>
      !row.isGroup &&
      row.isPostable &&
      (!accountType || row.accountType === accountType) &&
      (showZero || hasAmounts(row) || hasAmounts(row.legacySalesReturns)) &&
      matchesAccountSearch(row, query)
    ).map((row): DisplayRow => ({
      row,
      values: rowValues(row),
      depth: 0,
      hasChildren: false
    }));
  }, [accountType, rows, search, showZero]);

  const allGroupIds = React.useMemo(
    () => rows.filter((row) => row.isGroup).map((row) => row.accountId),
    [rows]
  );
  const allExpanded = allGroupIds.length > 0 && allGroupIds.every((id) => expanded.has(id));

  const displayedRows = React.useMemo(() => {
    if (presentation === "flat") return flatRows;
    const result: DisplayRow[] = [];
    for (const item of includedTree) {
      if (item.depth === 0) result.push(item);
      else {
        let current = accountById.get(item.row.parentId ?? "");
        let visible = true;
        while (current) {
          if (!expanded.has(current.accountId) && !search.trim()) visible = false;
          current = current.parentId ? accountById.get(current.parentId) : undefined;
        }
        if (visible) result.push(item);
      }
    }
    return result;
  }, [accountById, expanded, flatRows, includedTree, presentation, search]);

  const selectedView = view === "all" ? "closing" : view;
  const selectedFields = fieldsForView[selectedView];
  const selectedReconciliation = reconciliation[selectedView];
  const allBalanced = reconciliation.opening.balanced && reconciliation.movement.balanced && reconciliation.closing.balanced;
  const hasActivity = rows.some((row) => TRIAL_BALANCE_AMOUNT_FIELDS.some((field) => !isZeroTrialBalanceAmount(row[field])));
  const statusBalanced = view === "all" ? allBalanced : selectedReconciliation.balanced;
  const statusText = !hasActivity
    ? "No posted transactions"
    : view === "all"
    ? allBalanced ? "Balanced" : [
      !reconciliation.opening.balanced && "Opening",
      !reconciliation.movement.balanced && "Movement",
      !reconciliation.closing.balanced && "Closing"
    ].filter(Boolean).join(", ") + " unbalanced"
    : selectedReconciliation.balanced ? "Balanced" : "Unbalanced";
  const summaryDebit = view === "all" ? totals.closingDebit : totals[selectedFields[0]];
  const summaryCredit = view === "all" ? totals.closingCredit : totals[selectedFields[1]];
  const summaryDifference = view === "all" ? reconciliation.closing.difference : selectedReconciliation.difference;
  const activeColumnPairs: Array<[string, TrialBalanceAmountField, string, TrialBalanceAmountField]> = view === "all"
    ? [
      ["Opening Balance", "openingDebit", "Opening Balance", "openingCredit"],
      ["Period Movement", "movementDebit", "Period Movement", "movementCredit"],
      ["Closing Balance", "closingDebit", "Closing Balance", "closingCredit"]
    ]
    : [[
      view === "opening" ? "Opening Balance" : view === "movement" ? "Period Movement" : "Closing Balance",
      selectedFields[0],
      view === "opening" ? "Opening Balance" : view === "movement" ? "Period Movement" : "Closing Balance",
      selectedFields[1]
    ]];

  const renderCell = (amount: TrialBalanceAmount) =>
    isZeroTrialBalanceAmount(amount)
      ? <span className="text-muted-foreground/60" aria-label="Zero">—</span>
      : renderAmount(amount);

  const toggleGroup = (accountId: string) => {
    const next = new Set(expanded);
    if (next.has(accountId)) next.delete(accountId);
    else next.add(accountId);
    onExpandedChange(next);
  };

  return (
    <div className="space-y-4">
      {rows.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 print:hidden">
          <Card className="border-emerald-200/80 bg-emerald-50/70 shadow-sm dark:border-emerald-900/70 dark:bg-emerald-950/25">
            <CardContent className="p-4">
              <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">Total Debit{view === "all" ? " · Closing" : ""}</p>
              <div className="mt-1 text-xl font-semibold text-emerald-700 dark:text-emerald-400">{renderCell(summaryDebit)}</div>
            </CardContent>
          </Card>
          <Card className="border-red-200/80 bg-red-50/70 shadow-sm dark:border-red-900/70 dark:bg-red-950/25">
            <CardContent className="p-4">
              <p className="text-xs font-semibold text-red-800 dark:text-red-300">Total Credit{view === "all" ? " · Closing" : ""}</p>
              <div className="mt-1 text-xl font-semibold text-red-700 dark:text-red-400">{renderCell(summaryCredit)}</div>
            </CardContent>
          </Card>
          <Card className={cn(
            "shadow-sm",
            selectedReconciliation.balanced
              ? "border-amber-200/80 bg-amber-50/70 dark:border-amber-900/70 dark:bg-amber-950/25"
              : "border-red-200/80 bg-red-50/70 dark:border-red-900/70 dark:bg-red-950/25"
          )}>
            <CardContent className="p-4">
              <p className={cn("text-xs font-semibold", selectedReconciliation.balanced ? "text-amber-800 dark:text-amber-300" : "text-red-800 dark:text-red-300")}>
                Balance Difference{view === "all" ? " · Closing" : ""}
              </p>
              <div className={cn("mt-1 text-xl font-semibold", selectedReconciliation.balanced ? "text-amber-800 dark:text-amber-300" : "text-red-700 dark:text-red-400")}>
                {renderCell(summaryDifference)}
              </div>
            </CardContent>
          </Card>
          <Card className={cn(
            "shadow-sm",
            !hasActivity
              ? "border-border/70 bg-muted/40"
              : statusBalanced
              ? "border-blue-200/80 bg-blue-50/70 dark:border-blue-900/70 dark:bg-blue-950/25"
              : "border-red-200/80 bg-red-50/70 dark:border-red-900/70 dark:bg-red-950/25"
          )}>
            <CardContent className="p-4">
              <p className={cn(
                "text-xs font-semibold",
                !hasActivity ? "text-muted-foreground" : statusBalanced ? "text-blue-800 dark:text-blue-300" : "text-red-800 dark:text-red-300"
              )}>Accounting Status · {currency}</p>
              <div className={cn("mt-1 flex items-center gap-2 text-base font-semibold", !hasActivity ? "text-muted-foreground" : statusBalanced ? "text-blue-700 dark:text-blue-400" : "text-red-700 dark:text-red-400")}>
                {hasActivity && !statusBalanced && <AlertTriangle className="h-4 w-4" />}
                {statusText}
              </div>
            </CardContent>
          </Card>
          <p className="text-xs text-muted-foreground sm:col-span-2 xl:col-span-4">
            Company-wide totals are independent of account search and filters. {view === "all" && "Opening, period movement and closing balances are reconciled independently."}
          </p>
        </div>
      )}

      {presentation === "grouped" && allGroupIds.length > 0 && (
        <div className="flex justify-end print:hidden">
          <Button
            type="button"
            size="icon"
            variant="outline"
            title={allExpanded ? "Collapse all account groups" : "Expand all account groups"}
            aria-label={allExpanded ? "Collapse all account groups" : "Expand all account groups"}
            onClick={() => onExpandedChange(allExpanded ? new Set() : new Set(allGroupIds))}
            className="h-8 w-8"
          >
            {allExpanded ? <ChevronsUpDown className="h-4 w-4" /> : <ChevronsDownUp className="h-4 w-4" />}
          </Button>
        </div>
      )}
      <div className="overflow-auto rounded-xl border border-border/60 bg-background print:overflow-visible">
        <table aria-busy={loading} className="w-full min-w-[720px] border-collapse text-sm">
          <thead className="sticky top-0 z-20 bg-muted/95 text-xs uppercase tracking-wide text-muted-foreground backdrop-blur print:static">
            {view === "all" ? (
              <>
                <tr className="border-b border-border/60">
                  <th rowSpan={2} className="sticky left-0 z-30 min-w-[260px] bg-muted/95 px-4 py-2 text-left">Particulars</th>
                  <th colSpan={2} className="px-3 py-2 text-center">Opening Balance</th>
                  <th colSpan={2} className="px-3 py-2 text-center">Period Movement</th>
                  <th colSpan={2} className="px-3 py-2 text-center">Closing Balance</th>
                </tr>
                <tr className="border-b border-border/60">
                  {TRIAL_BALANCE_AMOUNT_FIELDS.map((field) => (
                    <th key={field} className="min-w-[140px] px-3 py-2 text-right">{fieldLabels[field].replace(/^(Opening|Period|Closing) /, "")}</th>
                  ))}
                </tr>
              </>
            ) : (
              <tr className="border-b border-border/60">
                <th className="sticky left-0 z-30 min-w-[260px] bg-muted/95 px-4 py-3 text-left">Particulars</th>
                {activeColumnPairs.flatMap(([label, debitField, , creditField]) => [
                  <th key={`${label}-${debitField}`} className="min-w-[140px] px-3 py-3 text-right">{fieldLabels[debitField]}</th>,
                  <th key={`${label}-${creditField}`} className="min-w-[140px] px-3 py-3 text-right">{fieldLabels[creditField]}</th>
                ])}
              </tr>
            )}
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: 7 }, (_, row) => (
                <tr key={`loading-${row}`} className="border-b border-border/40">
                  <td className="px-3 py-3"><Skeleton className="h-4 w-4/5" /></td>
                  {selectedFields.map((field, column) => (
                    <td key={field} className="px-3 py-3">
                      <Skeleton className={`ml-auto h-4 ${row % 2 === column % 2 ? "w-3/5" : "w-2/5"}`} />
                    </td>
                  ))}
                </tr>
              ))
            ) : displayedRows.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-12 text-center text-muted-foreground">
                  {search.trim() || accountType ? "No accounts match the selected filters." : hasActivity ? "No accounts to display." : "No posted transactions for this period."}
                </td>
              </tr>
            ) : displayedRows.map(({ row, values, depth, hasChildren }) => {
              const isGroup = row.isGroup;
              const isExpanded = expanded.has(row.accountId) || !!search.trim();
              const cellValues = view === "all"
                ? TRIAL_BALANCE_AMOUNT_FIELDS.map((field) => values[field])
                : selectedFields.map((field) => values[field]);
              return (
                <tr
                  key={row.accountId}
                  className={cn(
                    "border-b border-border/40 transition-colors hover:bg-muted/30",
                    isGroup && "bg-muted/10 font-semibold"
                  )}
                >
                  <td className={cn("sticky left-0 z-10 bg-background px-3 py-2", isGroup && "bg-muted/10")}>
                    <div className="flex min-w-0 items-start" style={{ paddingLeft: `${Math.min(depth, 12) * 16}px` }}>
                      {hasChildren ? (
                        <button
                          type="button"
                          className="mr-1 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                          aria-label={`${isExpanded ? "Collapse" : "Expand"} ${row.accountName}`}
                          aria-expanded={isExpanded}
                          onClick={() => toggleGroup(row.accountId)}
                        >
                          {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                        </button>
                      ) : <span className="mr-1 inline-block w-6" />}
                      <div className="min-w-0">
                        {isGroup ? (
                          <span className="flex min-w-0 items-baseline gap-2">
                            {showAccountCodes && <span className="shrink-0 text-[11px] font-medium text-muted-foreground">{row.accountCode}</span>}
                            <span className="truncate">{row.accountName}</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onAccountOpen(row)}
                            className="flex min-w-0 items-baseline gap-2 text-left font-medium text-foreground underline-offset-2 hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            aria-label={`Open General Ledger for ${row.accountName}`}
                          >
                            {showAccountCodes && <span className="shrink-0 text-[11px] font-medium text-muted-foreground">{row.accountCode}</span>}
                            <span className="truncate">{row.accountName}</span>
                          </button>
                        )}
                        <TrialBalanceAccountDetails row={row} view={view} renderAmount={renderAmount} />
                      </div>
                    </div>
                  </td>
                  {cellValues.map((amount, index) => (
                    <td key={`${row.accountId}-${index}`} className={cn("px-3 py-2 text-right tabular-nums", isGroup && "font-semibold")}>
                      {renderCell(amount)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
          {rows.length > 0 && (
            <tfoot className="sticky bottom-0 z-20 border-t-2 border-border bg-muted/95 font-bold text-foreground backdrop-blur print:static">
              <tr>
                <td className="sticky left-0 z-30 bg-muted/95 px-4 py-3">Company Total</td>
                {(view === "all" ? TRIAL_BALANCE_AMOUNT_FIELDS : selectedFields).map((field) => (
                  <td
                    key={`total-${field}`}
                    className={cn(
                      "px-3 py-3 text-right tabular-nums",
                      field.endsWith("Credit") ? "text-red-700 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400"
                    )}
                  >
                    {renderCell(totals[field])}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}
