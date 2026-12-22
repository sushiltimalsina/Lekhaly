export type ReportAmount = string | number;

export type ProfitLossReportRow = {
  accountId: string;
  accountCode: string;
  name: string;
  type: "income" | "expense";
  section: "income" | "other-income" | "cogs" | "expense" | "finance-costs" | "tax";
  groupName?: string;
  kind?: "sales-return";
  amount: ReportAmount;
  label: string;
};

export type ProfitLossReportResponse = {
  companyName?: string;
  currency?: string;
  reportingFramework?: string | null;
  period?: { from: string | null; to: string | null };
  comparisonPeriod?: { from: string | null; to: string | null } | null;
  rows: ProfitLossReportRow[];
  totalIncome: ReportAmount;
  totalExpense: ReportAmount;
  totalRevenue: ReportAmount;
  costOfSales: ReportAmount;
  grossProfit: ReportAmount;
  operatingExpenses: ReportAmount;
  operatingProfit: ReportAmount;
  otherIncome: ReportAmount;
  financeCosts: ReportAmount;
  profitBeforeTax: ReportAmount;
  incomeTax: ReportAmount;
  netProfit: ReportAmount;
};
