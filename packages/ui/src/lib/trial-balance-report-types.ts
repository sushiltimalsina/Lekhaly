export type TrialBalanceAmount = string | number;

export type TrialBalanceBalanceView = "opening" | "movement" | "closing" | "all";

export type TrialBalanceReportRow = {
  accountId: string;
  accountCode: string;
  accountName: string;
  accountType: string;
  parentId: string | null;
  isGroup: boolean;
  isPostable: boolean;
  isActive: boolean;
  level: number;
  openingDebit: TrialBalanceAmount;
  openingCredit: TrialBalanceAmount;
  movementDebit: TrialBalanceAmount;
  movementCredit: TrialBalanceAmount;
  closingDebit: TrialBalanceAmount;
  closingCredit: TrialBalanceAmount;
  subtotal: TrialBalanceReportTotals;
  revenueNet?: Record<Exclude<TrialBalanceBalanceView, "all">, TrialBalanceAmount>;
  legacySalesReturns?: TrialBalanceReportTotals;
  debit: TrialBalanceAmount;
  credit: TrialBalanceAmount;
};

export type TrialBalanceReportTotals = {
  openingDebit: TrialBalanceAmount;
  openingCredit: TrialBalanceAmount;
  movementDebit: TrialBalanceAmount;
  movementCredit: TrialBalanceAmount;
  closingDebit: TrialBalanceAmount;
  closingCredit: TrialBalanceAmount;
};

export type TrialBalanceReconciliation = {
  difference: TrialBalanceAmount;
  balanced: boolean;
};

export type TrialBalanceReportResponse = {
  company: {
    id: string;
    name: string;
    baseCurrency: string;
  };
  period: {
    from?: string | null;
    to?: string | null;
  };
  rows: TrialBalanceReportRow[];
  totals: TrialBalanceReportTotals;
  reconciliation: {
    opening: TrialBalanceReconciliation;
    movement: TrialBalanceReconciliation;
    closing: TrialBalanceReconciliation;
  };
  totalDebit: TrialBalanceAmount;
  totalCredit: TrialBalanceAmount;
  balanced: boolean;
};

export const TRIAL_BALANCE_AMOUNT_FIELDS = [
  "openingDebit",
  "openingCredit",
  "movementDebit",
  "movementCredit",
  "closingDebit",
  "closingCredit"
] as const;

export type TrialBalanceAmountField = (typeof TRIAL_BALANCE_AMOUNT_FIELDS)[number];

export function isZeroTrialBalanceAmount(value: TrialBalanceAmount): boolean {
  return /^[+-]?0+(?:\.0+)?(?:e[+-]?\d+)?$/i.test(String(value));
}
