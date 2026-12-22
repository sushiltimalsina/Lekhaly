export type BalanceSheetAmount = string | number;
export type BalanceSheetClass = "current" | "current_quick" | "non_current";
export type ReportingFramework = "nfrs" | "nfrs_sme" | "nas_me" | "nas_npo";

export type BalanceSheetComparisonMode =
  | "none"
  | "previous-fiscal-year-end"
  | "same-date-last-year"
  | "previous-month-end"
  | "custom";

export type BalanceSheetReportRow = {
  accountId: string | null;
  accountCode: string | null;
  name: string;
  type: "asset" | "liability" | "equity";
  section: "assets" | "liabilities" | "equity";
  parentId: string | null;
  isGroup: boolean;
  isPostable: boolean;
  isActive: boolean;
  level: number;
  isContra: boolean;
  balance: BalanceSheetAmount;
  subtotal: BalanceSheetAmount;
  comparativeBalance: BalanceSheetAmount | null;
  comparativeSubtotal: BalanceSheetAmount | null;
  varianceBalance: BalanceSheetAmount | null;
  varianceSubtotal: BalanceSheetAmount | null;
  classification: "current" | "non-current" | null;
  accountClassification?: BalanceSheetClass | null;
  quickAsset?: boolean;
  calculatedKind?: "prior-profit" | "current-profit";
  isCalculated: boolean;
};

export type BalanceSheetReportTotals = {
  assets: BalanceSheetAmount;
  liabilities: BalanceSheetAmount;
  equity: BalanceSheetAmount;
  currentPeriodProfit: BalanceSheetAmount;
  priorPeriodProfit?: BalanceSheetAmount;
  equityIncludingProfit: BalanceSheetAmount;
  liabilitiesAndEquity: BalanceSheetAmount;
  balanceDifference: BalanceSheetAmount;
  balanced: boolean;
};

export type BalanceSheetReportResponse = {
  company: {
    id: string;
    name: string;
    baseCurrency: string;
    tradeName: string | null;
    ownerName: string | null;
    legalStructure: string | null;
    industry: string | null;
    address: string | null;
    country: string | null;
    panNumber: string | null;
    vatNumber: string | null;
    companyRegistrationNumber: string | null;
  };
  reportingFramework: string | null;
  reportingFrameworkCode?: ReportingFramework | null;
  canConfigure?: boolean;
  canViewChartOfAccounts?: boolean;
  asOf: string;
  period: { from: string | null; to: string };
  fiscalSession: {
    id: string;
    name: string;
    startDate: string;
    endDate: string;
    previousEndDate: string | null;
  } | null;
  datePresets: {
    today: string;
    thisMonthEnd: string;
    previousMonthEnd: string;
    thisFiscalYearEnd: string | null;
    previousFiscalYearEnd: string | null;
  };
  rows: BalanceSheetReportRow[];
  totals: BalanceSheetReportTotals;
  ratios: {
    workingCapital: BalanceSheetAmount | null;
    currentRatio: BalanceSheetAmount | null;
    quickRatio: BalanceSheetAmount | null;
    liabilitiesToAssetsPercent: BalanceSheetAmount | null;
    equityToAssetsPercent: BalanceSheetAmount | null;
  };
  classification: {
    configured: boolean;
    unclassifiedAssetAccounts: number;
    unclassifiedLiabilityAccounts: number;
    reason: string;
    maturity?: Record<"assets" | "liabilities", { current: BalanceSheetAmount; nonCurrent: BalanceSheetAmount; unclassified: BalanceSheetAmount }>;
  };
  integrity: {
    pendingVoucherCount: number;
    pendingVoucherThrough?: string;
    pendingVouchers?: Array<{ id: string; voucherNumber: string | null; voucherType: string; voucherDate: string; status: "draft" | "pending_post" }>;
  };
  comparison: {
    mode: BalanceSheetComparisonMode;
    asOf: string;
    period: { from: string | null; to: string };
    totals: BalanceSheetReportTotals;
    variances: Omit<BalanceSheetReportTotals, "balanced">;
  } | null;
};
