import { Injectable } from "@nestjs/common";
import { Prisma, type BalanceSheetClass, type Company, type ReportingFramework } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import { SALES_RETURN_RECLASSIFICATION } from "../../common/transactions/sales-return-reclassification";
import { adToBsDate, bsFiscalYearRange, getCurrentBsDate, resolveAdDate } from "../../common/date/nepali-date";
import { resolveBalanceSheetClass } from "../accounts/balance-sheet-classification";
import { saveReportingFramework } from "../../common/transactions/reporting-framework";
import { OutboxService } from "../outbox/outbox.service";
import { PartiesService } from "../parties/parties.service";
import * as XLSX from "xlsx";
import { protectSpreadsheetText } from "../../common/exports/spreadsheet-csv";
import { resolveProfitLossPeriod, type ProfitLossFilters } from "./profit-loss-period";
import { encodeReportPdf } from "./report-pdf-export";

type ReportFilters = { from?: Date; fromBs?: string; to?: Date; toBs?: string; fiscalPeriod?: "current" | "previous" };
type BalanceSheetFilters = ReportFilters & {
  asOf?: Date;
  asOfBs?: string;
  compareAsOf?: Date;
  compareAsOfBs?: string;
  comparison?: "none" | "previous-fiscal-year-end" | "same-date-last-year" | "previous-month-end" | "custom";
  search?: string;
};
type BalanceSheetRow = {
  accountId: string | null;
  accountCode: string | null;
  name: string;
  type: string;
  section: "assets" | "liabilities" | "equity";
  parentId: string | null;
  isGroup: boolean;
  isPostable: boolean;
  isActive: boolean;
  level: number;
  isContra: boolean;
  balance: Prisma.Decimal;
  subtotal: Prisma.Decimal;
  comparativeBalance: Prisma.Decimal | null;
  comparativeSubtotal: Prisma.Decimal | null;
  varianceBalance: Prisma.Decimal | null;
  varianceSubtotal: Prisma.Decimal | null;
  classification: "current" | "non-current" | null;
  accountClassification?: BalanceSheetClass | null;
  quickAsset?: boolean;
  calculatedKind?: "prior-profit" | "current-profit";
  isCalculated: boolean;
};
type PartyAgingFilters = ReportFilters & { asOf?: Date; asOfBs?: string; q?: string };
type LedgerFilters = { accountId?: string; partyId?: string; from?: Date; fromBs?: string; to?: Date; toBs?: string };
type ProfitLossSection = "income" | "other-income" | "cogs" | "expense" | "finance-costs" | "tax";
type TrialBalanceField = "openingDebit" | "openingCredit" | "movementDebit" | "movementCredit" | "closingDebit" | "closingCredit";
type TrialBalanceView = "opening" | "movement" | "closing";
type TrialBalanceAmounts = Record<TrialBalanceField, Prisma.Decimal>;
type TrialBalanceActivity = Pick<TrialBalanceAmounts, "movementDebit" | "movementCredit"> & {
  openingDebitGross: Prisma.Decimal;
  openingCreditGross: Prisma.Decimal;
};
type TrialBalanceNotes = {
  revenueNet?: Record<TrialBalanceView, Prisma.Decimal>;
  legacySalesReturns?: TrialBalanceAmounts;
};
type TrialBalanceExportFilters = {
  search?: string;
  accountType?: "asset" | "liability" | "equity" | "income" | "expense";
  showZero?: boolean;
  presentation?: "grouped" | "flat";
};

const profitLossTotals = [
  ["Net Revenue", "totalRevenue", "income"],
  ["Cost of Sales", "costOfSales", "cogs"],
  ["Gross Profit", "grossProfit"],
  ["Operating Expenses", "operatingExpenses", "expense"],
  ["Operating Profit", "operatingProfit"],
  ["Other Income", "otherIncome", "other-income"],
  ["Finance Costs", "financeCosts", "finance-costs"],
  ["Profit Before Tax", "profitBeforeTax"],
  ["Income Tax Expense", "incomeTax", "tax"],
  ["Net Profit", "netProfit"]
] as const;

type ProfitLossExport = Awaited<ReturnType<ReportsService["profitAndLoss"]>>;

const dayMs = 86_400_000;
const rolloverVoucherFields = {
  voucherType: true, source: true, voucherNumber: true, memo: true, fiscalSessionId: true
} satisfies Prisma.VoucherSelect;

function wasCarriedForward(voucher: Prisma.VoucherGetPayload<{ select: typeof rolloverVoucherFields }> | null) {
  if (voucher?.voucherType !== "opening") return false;
  return voucher.source === "fiscal_rollover" || (
    !!voucher.fiscalSessionId && voucher.voucherNumber === `OB-${voucher.fiscalSessionId}` &&
    !!voucher.memo?.startsWith("Opening balances carried forward from ")
  );
}
const frameworkLabels: Record<ReportingFramework, string> = {
  nfrs: "NFRS",
  nfrs_sme: "NFRS for SMEs",
  nas_me: "NAS for Micro Entities",
  nas_npo: "NAS for Not-for-Profit Organizations"
};

function companyLocalDate(timezone: string): Date {
  const [year, month, day] = new Intl.DateTimeFormat("sv-SE", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date()).split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function previousCalendarYear(date: Date): Date {
  const previous = new Date(date);
  const month = previous.getUTCMonth();
  previous.setUTCFullYear(previous.getUTCFullYear() - 1);
  if (previous.getUTCMonth() !== month) previous.setUTCDate(0);
  return previous;
}

function postedVoucherScope(companyId: string): Prisma.VoucherWhereInput {
  return {
    companyId,
    OR: [
      { status: "posted" },
      // Include an original posting and its reversal on their respective voucher dates.
      { status: "void", reversals: { some: { companyId, status: "posted" } } }
    ]
  };
}

const returnVoucherSelection = {
  voucherType: true,
  source: true,
  reversalOfVoucher: { select: { voucherType: true, source: true } }
} satisfies Prisma.VoucherSelect;

function isLegacySalesReturn(line: {
  account: { type: string; isContra: boolean };
  debit: Prisma.Decimal;
  credit: Prisma.Decimal;
  voucher?: Prisma.VoucherGetPayload<{ select: typeof returnVoucherSelection }> | null;
}) {
  const { account, voucher } = line;
  return account.type === "income" && !account.isContra && !!voucher && (
    (voucher.voucherType === "sales_return" && line.debit.gt(line.credit)) ||
    (voucher.reversalOfVoucher?.voucherType === "sales_return" && line.credit.gt(line.debit)) ||
    voucher.source === SALES_RETURN_RECLASSIFICATION ||
    voucher.reversalOfVoucher?.source === SALES_RETURN_RECLASSIFICATION
  );
}

function classifyTrialBalanceActivity(activity: TrialBalanceActivity): TrialBalanceAmounts {
  const openingNet = activity.openingDebitGross.sub(activity.openingCreditGross);
  const closingNet = openingNet.add(activity.movementDebit).sub(activity.movementCredit);
  return {
    openingDebit: Prisma.Decimal.max(openingNet, 0),
    openingCredit: Prisma.Decimal.max(openingNet.neg(), 0),
    movementDebit: activity.movementDebit,
    movementCredit: activity.movementCredit,
    closingDebit: Prisma.Decimal.max(closingNet, 0),
    closingCredit: Prisma.Decimal.max(closingNet.neg(), 0)
  };
}

function profitLossSection(type: "income" | "expense", section: string | null | undefined): ProfitLossSection {
  if (section === "other_income") return "other-income";
  if (section === "cost_of_sales") return "cogs";
  if (section === "finance_costs") return "finance-costs";
  if (section === "income_tax") return "tax";
  return type === "income" ? "income" : "expense";
}

@Injectable()
export class ReportsService {
  constructor(private prisma: PrismaService, private outbox: OutboxService, private parties: PartiesService) {}

  private async getCompany(companyId: string) {
    const company = await this.prisma.company.findUnique({ where: { id: companyId } });
    if (!company) throw new Error("Company not found");
    return company;
  }

  private async resolveReportRange(companyId: string, filters: ReportFilters) {
    if (filters.from || filters.to || filters.fromBs || filters.toBs) {
      return {
        from: filters.from || (filters.fromBs ? resolveAdDate(undefined, filters.fromBs).date : undefined),
        to: filters.to || (filters.toBs ? resolveAdDate(undefined, filters.toBs).date : undefined)
      };
    }
    const company = await this.getCompany(companyId);
    const currentBs = getCurrentBsDate();
    const fy = bsFiscalYearRange(currentBs, company.fiscalYearStartMonth || 4);
    return { from: fy.from, to: fy.to };
  }

  private sumLines(lines: { debit: Prisma.Decimal; credit: Prisma.Decimal }[]) {
    let debit = new Prisma.Decimal(0);
    let credit = new Prisma.Decimal(0);
    for (const line of lines) {
      debit = debit.add(line.debit);
      credit = credit.add(line.credit);
    }
    return { debit, credit };
  }

  private applyDateFilter(filters: { from?: Date; to?: Date }) {
    const from = filters.from;
    const to = filters.to;
    if (!from && !to) return undefined;
    const voucherDate: Prisma.DateTimeFilter = {};
    if (from) voucherDate.gte = from;
    if (to) voucherDate.lte = to;
    return voucherDate;
  }

  private formatAmount(value: Prisma.Decimal) {
    return value.toFixed(2);
  }

  private formatDateRange(range: { from?: Date; to?: Date }) {
    if (!range.from && !range.to) return "All dates";
    const from = range.from ? range.from.toISOString().slice(0, 10) : "Start";
    const to = range.to ? range.to.toISOString().slice(0, 10) : "End";
    return `${from} to ${to}`;
  }

  private buildTrialBalanceText(
    data: Awaited<ReturnType<ReportsService["trialBalance"]>>,
    range: { from?: Date; to?: Date },
    balanceView: "opening" | "movement" | "closing",
    allColumns: boolean,
    filters: TrialBalanceExportFilters
  ) {
    const columnPairs = allColumns
      ? [["Opening Debit", "openingDebit"], ["Opening Credit", "openingCredit"], ["Period Debit", "movementDebit"], ["Period Credit", "movementCredit"], ["Closing Debit", "closingDebit"], ["Closing Credit", "closingCredit"]] as const
      : balanceView === "opening"
        ? [["Opening Debit", "openingDebit"], ["Opening Credit", "openingCredit"]] as const
        : balanceView === "movement"
          ? [["Period Debit", "movementDebit"], ["Period Credit", "movementCredit"]] as const
          : [["Closing Debit", "closingDebit"], ["Closing Credit", "closingCredit"]] as const;
    const lines = [
      data.company.name,
      "TRIAL BALANCE",
      `Period: ${this.formatDateRange(range)}`,
      `Currency: ${data.company.baseCurrency}`,
      `Search: ${filters.search || "None"}`,
      `Account type: ${filters.accountType || "All"}`,
      `Show zero balances: ${filters.showZero ? "Yes" : "No"}`,
      `Presentation: ${filters.presentation || "Grouped"}`,
      "",
      ["Account Code", "Account Name", ...columnPairs.map(([label]) => label)].join(" | ")
    ];
    for (const row of data.rows) {
      lines.push([
        row.accountCode,
        filters.presentation === "flat" ? row.accountName : `${"  ".repeat(Math.max(0, row.level))}${row.accountName}`,
        ...columnPairs.map(([, field]) => this.formatAmount(row.isGroup ? row.subtotal[field] : row[field]))
      ].join(" | "));
      const detail = this.trialBalanceDetail(row, balanceView, allColumns);
      if (detail) lines.push(`  ${detail}`);
    }
    lines.push(
      "",
      `Opening totals | ${this.formatAmount(data.totals.openingDebit)} | ${this.formatAmount(data.totals.openingCredit)} | ${data.reconciliation.opening.balanced ? "Balanced" : "Unbalanced"}`,
      `Movement totals | ${this.formatAmount(data.totals.movementDebit)} | ${this.formatAmount(data.totals.movementCredit)} | ${data.reconciliation.movement.balanced ? "Balanced" : "Unbalanced"}`,
      `Closing totals | ${this.formatAmount(data.totals.closingDebit)} | ${this.formatAmount(data.totals.closingCredit)} | ${data.reconciliation.closing.balanced ? "Balanced" : "Unbalanced"}`
    );
    return lines.join("\n");
  }

  private trialBalanceDetail(row: TrialBalanceNotes, view: TrialBalanceView, allColumns: boolean) {
    const views: TrialBalanceView[] = allColumns ? ["opening", "movement", "closing"] : [view];
    const labels = { opening: "Opening", movement: "Period", closing: "Closing" };
    const formatSide = (amount: Prisma.Decimal, side: "Dr" | "Cr") => `${this.formatAmount(amount)} ${side}`;
    if (row.revenueNet) {
      const net = row.revenueNet;
      return views.map((key) => {
        const amount = net[key];
        return `Net ${labels[key].toLowerCase()} ${amount.isZero() ? this.formatAmount(amount) : formatSide(amount.abs(), amount.isNeg() ? "Dr" : "Cr")}`;
      }).join(", ");
    }
    const returns = row.legacySalesReturns;
    if (!returns) return "";
    const amounts = views.flatMap((key) => {
      const debit = returns[`${key}Debit`];
      const credit = returns[`${key}Credit`];
      const sides = [debit.isZero() ? "" : formatSide(debit, "Dr"), credit.isZero() ? "" : formatSide(credit, "Cr")].filter(Boolean);
      return sides.length ? [`${allColumns ? `${labels[key]} ` : ""}${sides.join(" / ")}`] : [];
    });
    return amounts.length ? `Includes sales returns posted to this ledger (${amounts.join(", ")})` : "";
  }

  private buildProfitLossText(
    data: ProfitLossExport,
    range: { from?: Date; to?: Date }
  ) {
    const lines = [data.companyName, `Period: ${this.formatDateRange(range)}`, `Amounts in ${data.currency}`, ""];
    for (const [label, field, section] of profitLossTotals) {
      if (section) {
        for (const row of data.rows.filter((entry) => entry.section === section)) {
          lines.push(`${row.label} | ${this.formatAmount(row.amount)}`);
        }
      }
      lines.push(`${label} | ${this.formatAmount(data[field])}`, "");
    }
    return lines.join("\n");
  }

  private buildBalanceSheetText(
    data: Awaited<ReturnType<ReportsService["balanceSheet"]>>,
    rows = data.rows,
    filters: {
      search?: string;
      accountType?: string;
      showZero?: boolean;
      presentation?: "grouped" | "flat";
    } = {}
  ) {
    const lines = [
      data.company.name,
      "BALANCE SHEET",
      `As of: ${data.asOf.toISOString().slice(0, 10)}`,
      `Currency: ${data.company.baseCurrency}`,
      `Owner: ${data.company.ownerName || "Not configured"}`,
      `Legal structure: ${data.company.legalStructure || "Not configured"}`,
      `Reporting framework: ${data.reportingFramework ?? "Not configured"}`,
      `Search: ${filters.search || "None"}`,
      `Account type: ${filters.accountType || "All"}`,
      `Show zero balances: ${filters.showZero ? "Yes" : "No"}`,
      `Presentation: ${filters.presentation || "Grouped"}`,
      data.comparison ? `Comparative as of: ${data.comparison.asOf.toISOString().slice(0, 10)}` : "",
      "",
      "Account | Classification | Balance | Comparative balance | Variance"
    ];
    for (const section of ["assets", "liabilities", "equity"] as const) {
      lines.push("", section.toUpperCase());
      for (const row of rows.filter((entry) => entry.section === section)) {
        const indent = filters.presentation === "flat" ? "" : "  ".repeat(Math.max(0, row.level));
        const label = `${indent}${row.accountCode ? `${row.accountCode} ` : ""}${row.name}`;
        const amount = row.isGroup ? row.subtotal : row.balance;
        const comparativeAmount = row.isGroup ? row.comparativeSubtotal : row.comparativeBalance;
        lines.push([
          label,
          row.classification ?? "",
          this.formatAmount(amount),
          comparativeAmount ? this.formatAmount(comparativeAmount) : "",
          row.isGroup
            ? row.varianceSubtotal ? this.formatAmount(row.varianceSubtotal) : ""
            : row.varianceBalance ? this.formatAmount(row.varianceBalance) : ""
        ].join(" | "));
      }
      const total = section === "assets"
        ? data.totals.assets
        : section === "liabilities"
          ? data.totals.liabilities
          : data.totals.equity;
      lines.push(`${section === "equity" ? "Posted equity" : `Total ${section}`} | ${this.formatAmount(total)}`);
    }
    lines.push(
      "",
      `Untransferred prior-period earnings | ${this.formatAmount(data.totals.priorPeriodProfit)}`,
      `Untransferred current period profit or loss | ${this.formatAmount(data.totals.currentPeriodProfit)}`,
      `Total equity including untransferred earnings | ${this.formatAmount(data.totals.equityIncludingProfit)}`,
      `Total liabilities and equity | ${this.formatAmount(data.totals.liabilitiesAndEquity)}`,
      `Balance difference | ${this.formatAmount(data.totals.balanceDifference)}`,
      `Balanced | ${data.totals.balanced ? "true" : "false"}`,
      `Draft or pending vouchers excluded | ${data.integrity.pendingVoucherCount}`,
      `Current/non-current classification configured | ${data.classification.configured ? "true" : "false"}`,
      ...this.balanceSheetMaturityRows(data.classification.maturity).map(([label, amount]) => `${label} | ${this.formatAmount(amount)}`)
    );
    if (data.comparison) {
      lines.push(
        "",
        `Comparative assets | ${this.formatAmount(data.comparison.totals.assets)}`,
        `Comparative liabilities | ${this.formatAmount(data.comparison.totals.liabilities)}`,
        `Comparative total equity | ${this.formatAmount(data.comparison.totals.equityIncludingProfit)}`
      );
    }
    return lines.join("\n");
  }

  private balanceSheetMaturityRows(maturity: Awaited<ReturnType<ReportsService["balanceSheet"]>>["classification"]["maturity"]) {
    return [
      ["Current assets", maturity.assets.current], ["Non-current assets", maturity.assets.nonCurrent], ["Unclassified assets", maturity.assets.unclassified],
      ["Current liabilities", maturity.liabilities.current], ["Non-current liabilities", maturity.liabilities.nonCurrent], ["Unclassified liabilities", maturity.liabilities.unclassified]
    ] as const;
  }

  private toCsv(rows: Array<Record<string, unknown>>) {
    if (rows.length === 0) return "";
    const headers = Object.keys(rows[0]);
    const escape = (value: unknown) => {
      if (value === null || value === undefined) return "";
      const raw = String(value);
      const text = /^-?\d+(?:\.\d+)?$/.test(raw) ? raw : protectSpreadsheetText(raw);
      if (/[,"\r\n]/.test(text)) {
        return `"${text.replace(/\"/g, "\"\"")}"`;
      }
      return text;
    };
    const lines = [headers.join(",")];
    for (const row of rows) {
      lines.push(headers.map((key) => escape(row[key])).join(","));
    }
    return lines.join("\n");
  }

  private buildTrialBalanceCsv(
    data: Awaited<ReturnType<ReportsService["trialBalance"]>>,
    balanceView: "opening" | "movement" | "closing",
    allColumns: boolean,
    filters: TrialBalanceExportFilters
  ) {
    const fields = allColumns
      ? ["openingDebit", "openingCredit", "movementDebit", "movementCredit", "closingDebit", "closingCredit"] as const
      : balanceView === "opening"
        ? ["openingDebit", "openingCredit"] as const
        : balanceView === "movement"
          ? ["movementDebit", "movementCredit"] as const
          : ["closingDebit", "closingCredit"] as const;
    const labels: Record<TrialBalanceField, string> = {
      openingDebit: "openingDebit",
      openingCredit: "openingCredit",
      movementDebit: "periodDebit",
      movementCredit: "periodCredit",
      closingDebit: "closingDebit",
      closingCredit: "closingCredit"
    };
    const header = {
      company: data.company.name,
      period: this.formatDateRange(data.period),
      currency: data.company.baseCurrency,
      search: filters.search ?? "",
      accountType: filters.accountType ?? "all",
      showZero: String(filters.showZero === true),
      presentation: filters.presentation ?? "grouped"
    };
    const totalValues = {
      openingDebit: this.formatAmount(data.totals.openingDebit),
      openingCredit: this.formatAmount(data.totals.openingCredit),
      movementDebit: this.formatAmount(data.totals.movementDebit),
      movementCredit: this.formatAmount(data.totals.movementCredit),
      closingDebit: this.formatAmount(data.totals.closingDebit),
      closingCredit: this.formatAmount(data.totals.closingCredit)
    };
    const rows = [
      ...data.rows.map((row) => ({
        ...header,
        accountCode: row.accountCode,
        accountName: filters.presentation === "flat" ? row.accountName : `${"  ".repeat(Math.max(0, row.level))}${row.accountName}`,
        ...Object.fromEntries(fields.map((field) => [labels[field], this.formatAmount(row.isGroup ? row.subtotal[field] : row[field])])),
        openingBalanced: "",
        movementBalanced: "",
        closingBalanced: "",
        detail: this.trialBalanceDetail(row, balanceView, allColumns)
      })),
      {
        ...header,
        accountCode: "",
        accountName: "TOTAL",
        ...Object.fromEntries(fields.map((field) => [labels[field], totalValues[field]])),
        openingBalanced: String(data.reconciliation.opening.balanced),
        movementBalanced: String(data.reconciliation.movement.balanced),
        closingBalanced: String(data.reconciliation.closing.balanced),
        detail: ""
      }
    ];
    return this.toCsv(rows);
  }

  private filterTrialBalanceExportRows(
    rows: Awaited<ReturnType<ReportsService["trialBalance"]>>["rows"],
    filters: TrialBalanceExportFilters
  ) {
    const query = filters.search?.trim().toLocaleLowerCase() ?? "";
    const matchingGroups = new Set(
      rows.filter((row) =>
        row.isGroup && query && `${row.accountCode} ${row.accountName}`.toLocaleLowerCase().includes(query)
      ).map((row) => row.accountId)
    );
    const byId = new Map(rows.map((row) => [row.accountId, row]));
    const included = new Set<string>();
    for (const row of rows) {
      if (filters.accountType && row.accountType !== filters.accountType) continue;
      const amounts = row.isGroup ? row.subtotal : row;
      const hasBalance = [
        amounts.openingDebit, amounts.openingCredit, amounts.movementDebit,
        amounts.movementCredit, amounts.closingDebit, amounts.closingCredit
      ].some((amount) => !amount.isZero()) || Object.values(row.legacySalesReturns ?? {}).some((amount) => !amount.isZero());
      if (!filters.showZero && !hasBalance) continue;

      const searchableName = `${row.accountCode} ${row.accountName}${row.legacySalesReturns ? " sales returns" : ""}`;
      let matchesSearch = !query || searchableName.toLocaleLowerCase().includes(query);
      let currentId = row.parentId;
      const visited = new Set<string>();
      while (!matchesSearch && currentId && !visited.has(currentId)) {
        visited.add(currentId);
        if (matchingGroups.has(currentId)) matchesSearch = true;
        currentId = byId.get(currentId)?.parentId ?? null;
      }
      if (!matchesSearch) continue;

      included.add(row.accountId);
      currentId = row.parentId;
      visited.clear();
      while (currentId && !visited.has(currentId)) {
        visited.add(currentId);
        included.add(currentId);
        currentId = byId.get(currentId)?.parentId ?? null;
      }
    }
    return rows.filter((row) =>
      included.has(row.accountId) && (filters.presentation !== "flat" || !row.isGroup)
    );
  }

  private buildProfitLossCsv(data: ProfitLossExport, previous?: ProfitLossExport) {
    const rows: Array<Record<string, string>> = [];
    const append = (statement: ProfitLossExport, period: string) => {
      const periodColumn: Record<string, string> = previous ? { period } : {};
      for (const row of statement.rows) {
        const label = row.amount.lt(0) ? `Less: ${row.label}` : row.label;
        rows.push({ section: row.section, group: row.groupName ?? "", label, amount: this.formatAmount(row.amount), ...periodColumn });
      }
      for (const [label, field] of profitLossTotals) {
        rows.push({ section: "summary", group: "", label, amount: this.formatAmount(statement[field]), ...periodColumn });
      }
    };
    append(data, "Current");
    if (previous) append(previous, "Comparative");
    return this.toCsv(rows);
  }

  private buildBalanceSheetCsv(
    data: Awaited<ReturnType<ReportsService["balanceSheet"]>>,
    rows = data.rows,
    filters: {
      search?: string;
      showZero?: boolean;
      presentation?: "grouped" | "flat";
      accountType?: string;
      includeInactive?: boolean;
    } = {}
  ) {
    const metadata = {
      company: data.company.name,
      asOf: data.asOf.toISOString().slice(0, 10),
      comparativeAsOf: data.comparison?.asOf.toISOString().slice(0, 10) ?? "",
      currency: data.company.baseCurrency,
      legalStructure: data.company.legalStructure ?? "",
      owner: data.company.ownerName ?? "",
      reportingFramework: data.reportingFramework ?? "",
      search: filters.search ?? "",
      accountType: filters.accountType ?? "all",
      showZero: String(filters.showZero === true),
      includeInactive: String(filters.includeInactive === true),
      presentation: filters.presentation ?? "grouped",
      pendingVoucherCount: String(data.integrity.pendingVoucherCount)
    };
    const summaryRow = (accountName: string, value: string, comparativeValue = "", variance = "") => ({
      ...metadata,
      section: "summary",
      accountCode: "",
      accountName,
      type: "",
      level: "",
      isGroup: "",
      directBalance: value,
      groupSubtotal: "",
      parentId: "",
      comparativeBalance: comparativeValue,
      comparativeSubtotal: "",
      varianceBalance: variance,
      varianceSubtotal: "",
      classification: "",
      calculated: ""
    });
    return this.toCsv([
      ...rows.map((row) => ({
        ...metadata,
        section: row.section,
        accountCode: row.accountCode ?? "",
        accountName: `${filters.presentation === "flat" ? "" : "  ".repeat(Math.max(0, row.level))}${row.name}`,
        parentId: row.parentId ?? "",
        type: row.type,
        level: String(row.level),
        isGroup: String(row.isGroup),
        directBalance: this.formatAmount(row.balance),
        groupSubtotal: this.formatAmount(row.subtotal),
        comparativeBalance: row.comparativeBalance ? this.formatAmount(row.comparativeBalance) : "",
        comparativeSubtotal: row.comparativeSubtotal ? this.formatAmount(row.comparativeSubtotal) : "",
        varianceBalance: row.varianceBalance ? this.formatAmount(row.varianceBalance) : "",
        varianceSubtotal: row.varianceSubtotal ? this.formatAmount(row.varianceSubtotal) : "",
        classification: row.classification ?? "",
        calculated: String(row.isCalculated)
      })),
      ...this.balanceSheetMaturityRows(data.classification.maturity).map(([label, amount]) => summaryRow(label, this.formatAmount(amount))),
      summaryRow(
        "Total Assets",
        this.formatAmount(data.totals.assets),
        data.comparison ? this.formatAmount(data.comparison.totals.assets) : "",
        data.comparison ? this.formatAmount(data.comparison.variances.assets) : ""
      ),
      summaryRow(
        "Total Liabilities",
        this.formatAmount(data.totals.liabilities),
        data.comparison ? this.formatAmount(data.comparison.totals.liabilities) : "",
        data.comparison ? this.formatAmount(data.comparison.variances.liabilities) : ""
      ),
      summaryRow(
        "Total Equity Including Untransferred Earnings",
        this.formatAmount(data.totals.equityIncludingProfit),
        data.comparison ? this.formatAmount(data.comparison.totals.equityIncludingProfit) : "",
        data.comparison ? this.formatAmount(data.comparison.variances.equityIncludingProfit) : ""
      ),
      summaryRow(
        "Total Liabilities and Equity",
        this.formatAmount(data.totals.liabilitiesAndEquity),
        data.comparison ? this.formatAmount(data.comparison.totals.liabilitiesAndEquity) : "",
        data.comparison ? this.formatAmount(data.comparison.variances.liabilitiesAndEquity) : ""
      ),
      summaryRow(
        "Balance Difference",
        this.formatAmount(data.totals.balanceDifference),
        data.comparison ? this.formatAmount(data.comparison.totals.balanceDifference) : "",
        data.comparison ? this.formatAmount(data.comparison.variances.balanceDifference) : ""
      ),
      summaryRow("Balanced", String(data.totals.balanced))
    ]);
  }

  private filterBalanceSheetExportRows(
    rows: BalanceSheetRow[],
    search?: string,
    showZero = false,
    accountType?: "asset" | "liability" | "equity",
    includeInactive = false
  ) {
    rows = rows.filter((row) =>
      (!accountType || row.type === accountType) &&
      (includeInactive || row.isActive || row.isGroup || row.isCalculated)
    );
    const query = search?.trim().toLocaleLowerCase() ?? "";
    const byId = new Map(rows.filter((row) => row.accountId).map((row) => [row.accountId!, row]));
    const included = new Set<string>();
    const addAncestors = (row: BalanceSheetRow) => {
      if (!row.accountId) return;
      let current: BalanceSheetRow | undefined = row;
      const visited = new Set<string>();
      while (current?.accountId && !visited.has(current.accountId)) {
        visited.add(current.accountId);
        included.add(current.accountId);
        current = current.parentId ? byId.get(current.parentId) : undefined;
      }
    };
    const matchingRows = rows.filter((row) =>
      !query || `${row.accountCode ?? ""} ${row.name}`.toLocaleLowerCase().includes(query)
    );
    for (const match of matchingRows) {
      addAncestors(match);
      if (!match.isGroup || !match.accountId) continue;
      for (const candidate of rows) {
        let parentId = candidate.parentId;
        const visited = new Set<string>();
        while (parentId && !visited.has(parentId)) {
          if (parentId === match.accountId) {
            addAncestors(candidate);
            break;
          }
          visited.add(parentId);
          parentId = byId.get(parentId)?.parentId ?? null;
        }
      }
    }

    const nonZeroRows = rows.filter((row) => {
      if (row.isGroup && row.isActive) return true;
      const comparativeHasBalance = (amount: Prisma.Decimal | null) => amount !== null && !amount.isZero();
      if (row.isCalculated) return !row.balance.isZero() || comparativeHasBalance(row.comparativeBalance);
      const balance = row.isGroup ? row.subtotal : row.balance;
      const comparative = row.isGroup ? row.comparativeSubtotal : row.comparativeBalance;
      return !balance.isZero() || comparativeHasBalance(comparative);
    });
    const candidates = showZero ? rows : nonZeroRows;
    if (!query) {
      for (const row of candidates) addAncestors(row);
    }
    return candidates.filter((row) => row.isCalculated
      ? (!query || `${row.name}`.toLocaleLowerCase().includes(query)) &&
        (showZero || !row.balance.isZero() || (row.comparativeBalance !== null && !row.comparativeBalance.isZero()))
      : !!row.accountId && included.has(row.accountId));
  }

  async trialBalance(companyId: string, filters: ReportFilters) {
    const company = await this.getCompany(companyId);
    const { range, voucherDate } = await resolveProfitLossPeriod(this.prisma, company, filters);
    const beforeStart = voucherDate.gte;
    const untilEnd = voucherDate.lt || voucherDate.lte;
    const [accounts, lines] = await Promise.all([
      this.prisma.chartOfAccount.findMany({
        where: { companyId },
        select: {
          id: true,
          code: true,
          name: true,
          type: true,
          reportSection: true,
          parentId: true,
          isGroup: true,
          isPostable: true,
          isActive: true,
          level: true
        },
        orderBy: [{ code: "asc" }, { name: "asc" }]
      }),
      this.prisma.voucherLine.findMany({
        where: {
          companyId,
          voucher: {
            ...postedVoucherScope(companyId),
            ...(untilEnd ? { voucherDate: { lt: untilEnd } } : {})
          }
        },
        include: {
          account: true,
          voucher: { select: { voucherDate: true, ...returnVoucherSelection } }
        }
      })
    ]);

    type Balance = TrialBalanceActivity & {
      accountId: string;
      accountCode: string;
      accountName: string;
      accountType: string;
      parentId: string | null;
      isGroup: boolean;
      isPostable: boolean;
      isActive: boolean;
      level: number;
      reportSection: string | null;
    };
    const trialBalanceAccountsById = new Map(accounts.map((account) => [account.id, account]));
    const trialBalanceAccounts = accounts.map((account) => {
      let parentId = account.parentId;
      let inheritedType: string | null = null;
      const visited = new Set<string>();
      while (parentId && !visited.has(parentId)) {
        visited.add(parentId);
        const parent = trialBalanceAccountsById.get(parentId);
        if (!parent) break;
        if (parent.isGroup) inheritedType = parent.type;
        parentId = parent.parentId;
      }
      return inheritedType ? { ...account, type: inheritedType } : account;
    });
    const zero = () => new Prisma.Decimal(0);
    const emptyActivity = (): TrialBalanceActivity => ({
      openingDebitGross: zero(), openingCreditGross: zero(), movementDebit: zero(), movementCredit: zero()
    });
    const addActivity = (activity: TrialBalanceActivity, line: { debit: Prisma.Decimal; credit: Prisma.Decimal }, isOpening: boolean) => {
      if (isOpening) {
        activity.openingDebitGross = activity.openingDebitGross.add(line.debit);
        activity.openingCreditGross = activity.openingCreditGross.add(line.credit);
      } else {
        activity.movementDebit = activity.movementDebit.add(line.debit);
        activity.movementCredit = activity.movementCredit.add(line.credit);
      }
    };
    const balances = new Map<string, Balance>();
    const legacyReturnsByAccount = new Map<string, TrialBalanceActivity>();
    for (const account of trialBalanceAccounts) {
      balances.set(account.id, {
        accountId: account.id,
        accountCode: account.code,
        accountName: account.name,
        accountType: account.type,
        parentId: account.parentId,
        isGroup: account.isGroup,
        isPostable: account.isPostable,
        isActive: account.isActive,
        level: account.level,
        reportSection: account.reportSection,
        ...emptyActivity()
      });
    }

    for (const line of lines) {
      let balance = balances.get(line.accountId);
      if (!balance) {
        balance = {
          accountId: line.accountId,
          accountCode: line.account.code,
          accountName: line.account.name,
          accountType: line.account.type,
          reportSection: line.account.reportSection ?? null,
          parentId: line.account.parentId ?? null,
          isGroup: line.account.isGroup ?? false,
          isPostable: line.account.isPostable ?? true,
          isActive: line.account.isActive ?? true,
          level: line.account.level ?? 0,
          ...emptyActivity()
        };
        balances.set(line.accountId, balance);
      }

      const isOpening = !!beforeStart && !!line.voucher?.voucherDate && line.voucher.voucherDate < beforeStart;
      addActivity(balance, line, isOpening);
      if (isLegacySalesReturn(line)) {
        const returns = legacyReturnsByAccount.get(line.accountId) ?? emptyActivity();
        addActivity(returns, line, isOpening);
        legacyReturnsByAccount.set(line.accountId, returns);
      }
    }

    const rows = Array.from(balances.values())
      .map((row) => {
        const amounts = classifyTrialBalanceActivity(row);
        return {
          accountId: row.accountId,
          accountCode: row.accountCode,
          accountName: row.accountName,
          accountType: row.accountType,
          reportSection: row.reportSection,
          parentId: row.parentId,
          isGroup: row.isGroup,
          isPostable: row.isPostable,
          isActive: row.isActive,
          level: row.level,
          ...amounts,
          debit: amounts.closingDebit,
          credit: amounts.closingCredit
        };
      })
      .sort((left, right) => left.accountCode.localeCompare(right.accountCode) || left.accountName.localeCompare(right.accountName));

    const childrenByParent = new Map<string, typeof rows>();
    for (const row of rows) {
      if (!row.parentId) continue;
      const children = childrenByParent.get(row.parentId) ?? [];
      children.push(row);
      childrenByParent.set(row.parentId, children);
    }
    const subtotalById = new Map<string, Record<TrialBalanceField, Prisma.Decimal>>();
    const subtotalFor = (row: (typeof rows)[number], ancestors: Set<string>): Record<TrialBalanceField, Prisma.Decimal> => {
      if (ancestors.has(row.accountId)) {
        return {
          openingDebit: zero(),
          openingCredit: zero(),
          movementDebit: zero(),
          movementCredit: zero(),
          closingDebit: zero(),
          closingCredit: zero()
        };
      }
      const cached = subtotalById.get(row.accountId);
      if (cached) return cached;
      const path = new Set(ancestors);
      path.add(row.accountId);
      const subtotal: Record<TrialBalanceField, Prisma.Decimal> = {
        openingDebit: row.openingDebit,
        openingCredit: row.openingCredit,
        movementDebit: row.movementDebit,
        movementCredit: row.movementCredit,
        closingDebit: row.closingDebit,
        closingCredit: row.closingCredit
      };
      for (const child of childrenByParent.get(row.accountId) ?? []) {
        const childSubtotal = subtotalFor(child, path);
        for (const field of Object.keys(subtotal) as TrialBalanceField[]) {
          subtotal[field] = subtotal[field].add(childSubtotal[field]);
        }
      }
      subtotalById.set(row.accountId, subtotal);
      return subtotal;
    };
    const rowsWithSubtotals = rows.map((row) => {
      const subtotal = subtotalFor(row, new Set());
      const notes: TrialBalanceNotes = {};
      if (row.isGroup && row.accountType === "income" && row.reportSection === "operating_income") {
        notes.revenueNet = {
          opening: subtotal.openingCredit.sub(subtotal.openingDebit),
          movement: subtotal.movementCredit.sub(subtotal.movementDebit),
          closing: subtotal.closingCredit.sub(subtotal.closingDebit)
        };
      }
      const legacyReturns = legacyReturnsByAccount.get(row.accountId);
      if (legacyReturns) notes.legacySalesReturns = classifyTrialBalanceActivity(legacyReturns);
      return { ...row, subtotal, ...notes };
    });

    const sum = (field: "openingDebit" | "openingCredit" | "movementDebit" | "movementCredit" | "closingDebit" | "closingCredit") =>
      rows.reduce((total, row) => total.add(row[field]), zero());
    const totals = {
      openingDebit: sum("openingDebit"),
      openingCredit: sum("openingCredit"),
      movementDebit: sum("movementDebit"),
      movementCredit: sum("movementCredit"),
      closingDebit: sum("closingDebit"),
      closingCredit: sum("closingCredit")
    };
    const reconciliation = {
      opening: { difference: totals.openingDebit.sub(totals.openingCredit).abs(), balanced: totals.openingDebit.equals(totals.openingCredit) },
      movement: { difference: totals.movementDebit.sub(totals.movementCredit).abs(), balanced: totals.movementDebit.equals(totals.movementCredit) },
      closing: { difference: totals.closingDebit.sub(totals.closingCredit).abs(), balanced: totals.closingDebit.equals(totals.closingCredit) }
    };
    return {
      company: {
        id: company.id,
        name: company.name,
        baseCurrency: company.baseCurrency,
        tradeName: company.tradeName ?? null,
        ownerName: company.ownerName ?? null,
        legalStructure: company.legalStructure ?? null,
        industry: company.industry ?? null,
        address: company.address ?? null,
        country: company.country ?? null,
        panNumber: company.panNumber ?? null,
        vatNumber: company.vatNumber ?? null,
        companyRegistrationNumber: company.companyRegistrationNumber ?? null
      },
      reportingFramework: null,
      period: range,
      rows: rowsWithSubtotals,
      totals,
      reconciliation,
      totalDebit: totals.closingDebit,
      totalCredit: totals.closingCredit,
      balanced: reconciliation.closing.balanced
    };
  }

  async profitAndLoss(companyId: string, filters: ProfitLossFilters) {
    const company = await this.getCompany(companyId);
    const { range, comparison, voucherDate } = await resolveProfitLossPeriod(this.prisma, company, filters);
    const [lines, groups] = await Promise.all([
      this.prisma.voucherLine.findMany({
        where: {
          companyId,
          account: { companyId },
          voucher: {
            ...postedVoucherScope(companyId),
            NOT: [{ voucherType: "opening" }, { reversalOfVoucher: { voucherType: "opening" } }],
            voucherDate
          }
        },
        include: {
          account: true,
          voucher: { select: returnVoucherSelection }
        }
      }),
      this.prisma.chartOfAccount.findMany({
        where: { companyId },
        select: { id: true, parentId: true, name: true, code: true, level: true, type: true, isGroup: true, reportSection: true }
      })
    ]);

    const accountsById = new Map(groups.map((account) => [account.id, account]));
    const accountGroupFor = (parentId: string | null) => {
      return parentId ? accountsById.get(parentId) : undefined;
    };
    const reportSectionFor = (account: { parentId: string | null; reportSection: string | null }) => {
      if (account.reportSection) return account.reportSection;
      let currentId = account.parentId;
      const visited = new Set<string>();
      while (currentId && !visited.has(currentId)) {
        visited.add(currentId);
        const group = accountsById.get(currentId);
        if (!group) break;
        if (group.reportSection) return group.reportSection;
        currentId = group.parentId;
      }
      return null;
    };
    const financialTypeFor = (account: { type: string; parentId: string | null }) => {
      let currentId = account.parentId;
      let inheritedType: string | null = null;
      const visited = new Set<string>();
      while (currentId && !visited.has(currentId)) {
        visited.add(currentId);
        const group = accountsById.get(currentId);
        if (!group) break;
        if (group.isGroup) inheritedType = group.type;
        currentId = group.parentId;
      }
      return inheritedType ?? account.type;
    };

    const byRow = new Map<string, {
      accountId: string;
      accountCode: string;
      name: string;
      type: "income" | "expense";
      section: ProfitLossSection;
      groupName?: string;
      kind?: "sales-return";
      isContra: boolean;
      amount: Prisma.Decimal;
    }>();

    for (const line of lines) {
      const type = financialTypeFor(line.account);
      if (type !== "income" && type !== "expense") continue;
      const accountGroup = accountGroupFor(line.account.parentId);
      const section = profitLossSection(type, reportSectionFor(line.account));
      const amount = type === "income"
        ? line.credit.sub(line.debit)
        : line.debit.sub(line.credit);
      const reportSection = reportSectionFor(line.account);
      const isContra = line.account.isContra || reportSection === "sales_returns" || reportSection === "sales_discounts";
      const isSalesReturnsAccount = type === "income" && reportSection === "sales_returns";
      const legacyReturn = isLegacySalesReturn({ ...line, account: { ...line.account, type } });
      const rowKey = legacyReturn ? `${line.accountId}:sales-return` : line.accountId;
      const current = byRow.get(rowKey);

      if (current) {
        current.amount = current.amount.add(amount);
      } else {
        byRow.set(rowKey, {
          accountId: line.accountId,
          accountCode: line.account.code,
          name: legacyReturn ? `Sales Returns (${line.account.name})` : line.account.name,
          type,
          section,
          groupName: accountGroup?.name,
          isContra,
          ...(isSalesReturnsAccount || legacyReturn ? { kind: "sales-return" } : {}),
          amount
        });
      }
    }

    const rows = Array.from(byRow.values())
      .filter((row) => row.kind !== "sales-return" || !row.amount.isZero())
      .sort((left, right) => left.accountCode.localeCompare(right.accountCode, undefined, { numeric: true })
        || Number(Boolean(left.kind)) - Number(Boolean(right.kind)))
      .map((row) => ({
        ...row,
        label: `${row.accountCode} ${row.name}`
      }));
    const incomeRows = rows.filter((row) => row.type === "income");
    const expenseRows = rows.filter((row) => row.type === "expense");

    const totalIncome = incomeRows.reduce((acc, r) => acc.add(r.amount), new Prisma.Decimal(0));
    const totalExpense = expenseRows.reduce((acc, r) => acc.add(r.amount), new Prisma.Decimal(0));
    const totalRevenue = rows.filter((row) => row.section === "income")
      .reduce((acc, row) => acc.add(row.amount), new Prisma.Decimal(0));
    const costOfSales = rows.filter((row) => row.section === "cogs")
      .reduce((acc, row) => acc.add(row.amount), new Prisma.Decimal(0));
    const operatingExpenses = rows.filter((row) => row.section === "expense")
      .reduce((acc, row) => acc.add(row.amount), new Prisma.Decimal(0));
    const otherIncome = rows.filter((row) => row.section === "other-income")
      .reduce((acc, row) => acc.add(row.amount), new Prisma.Decimal(0));
    const financeCosts = rows.filter((row) => row.section === "finance-costs")
      .reduce((acc, row) => acc.add(row.amount), new Prisma.Decimal(0));
    const incomeTax = rows.filter((row) => row.section === "tax")
      .reduce((acc, row) => acc.add(row.amount), new Prisma.Decimal(0));
    const grossProfit = totalRevenue.sub(costOfSales);
    const operatingProfit = grossProfit.sub(operatingExpenses);
    const profitBeforeTax = operatingProfit.add(otherIncome).sub(financeCosts);
    const netProfit = profitBeforeTax.sub(incomeTax);

    return {
      companyName: company.name,
      currency: company.baseCurrency,
      reportingFramework: company.reportingFramework ? frameworkLabels[company.reportingFramework] : null,
      period: { from: range.from ?? null, to: range.to ?? null },
      comparisonPeriod: comparison ? { from: comparison.from ?? null, to: comparison.to ?? null } : null,
      rows,
      income: incomeRows,
      expense: expenseRows,
      totalIncome,
      totalExpense,
      totalRevenue,
      costOfSales,
      grossProfit,
      operatingExpenses,
      operatingProfit,
      otherIncome,
      financeCosts,
      profitBeforeTax,
      incomeTax,
      netProfit
    };
  }

  async setReportingFramework(companyId: string, userId: string, framework: ReportingFramework) {
    return saveReportingFramework(this.prisma, companyId, userId, framework);
  }

  private async balanceSheetSnapshot(companyId: string, company: Company, asOf: Date) {
    const { voucherDate } = await resolveProfitLossPeriod(this.prisma, company, { to: asOf });
    const session = await this.prisma.fiscalSession.findFirst({
      where: { companyId, startDate: voucherDate, endDate: { gte: new Date(asOf.toISOString().slice(0, 10)) } },
      orderBy: { startDate: "desc" },
      select: { id: true, name: true, startDate: true, endDate: true }
    });
    const previousSession = session ? await this.prisma.fiscalSession.findFirst({
      where: { companyId, endDate: { lt: session.startDate } },
      orderBy: { endDate: "desc" },
      select: { endDate: true }
    }) : null;
    const fiscalStart = session
      ? new Date(session.startDate.toISOString().slice(0, 10))
      : bsFiscalYearRange(adToBsDate(asOf), company.fiscalYearStartMonth || 4).from;
    const { voucherDate: periodStart } = await resolveProfitLossPeriod(this.prisma, company, { from: fiscalStart });
    const unposted = { companyId, status: { in: ["draft", "pending_post"] }, voucherDate } satisfies Prisma.VoucherWhereInput;
    const [accounts, lines, pendingVoucherCount, pendingVouchers] = await Promise.all([
      this.prisma.chartOfAccount.findMany({
        where: { companyId },
        select: {
          id: true,
          code: true,
          name: true,
          type: true,
          balanceSheetClass: true,
          controlPurpose: true,
          parentId: true,
          isGroup: true,
          isPostable: true,
          isActive: true,
          level: true,
          isContra: true
        },
        orderBy: [{ code: "asc" }, { name: "asc" }]
      }),
      this.prisma.voucherLine.findMany({
        where: {
          companyId,
          voucher: {
            ...postedVoucherScope(companyId), voucherDate
          }
        },
        select: {
          accountId: true, debit: true, credit: true,
          voucher: { select: { voucherDate: true, ...rolloverVoucherFields, reversalOfVoucher: { select: rolloverVoucherFields } } }
        }
      }),
      this.prisma.voucher.count({ where: unposted }),
      this.prisma.voucher.findMany({
        where: unposted, take: 10, orderBy: [{ voucherDate: "desc" }, { id: "asc" }],
        select: { id: true, voucherNumber: true, voucherType: true, voucherDate: true, status: true }
      })
    ]);

    // Resolve type through the full parent chain so old custom subgroups inherit
    // from their configured root even if a stored subgroup type is stale.
    const storedAccountsById = new Map(accounts.map((account) => [account.id, account]));
    const effectiveTypeFor = (account: (typeof accounts)[number]) => {
      let parentId = account.parentId;
      let inheritedType: string | null = null;
      const visited = new Set<string>();
      while (parentId && !visited.has(parentId)) {
        visited.add(parentId);
        const parent = storedAccountsById.get(parentId);
        if (!parent) break;
        if (parent.isGroup) inheritedType = parent.type;
        parentId = parent.parentId;
      }
      return inheritedType ?? account.type;
    };
    const effectiveAccounts = accounts.map((account) => ({ ...account, type: effectiveTypeFor(account) }));
    const accountById = new Map(effectiveAccounts.map((account) => [account.id, account]));
    const balances = new Map<string, Prisma.Decimal>(
      effectiveAccounts.map((account) => [account.id, new Prisma.Decimal(0)])
    );
    let currentPeriodProfit = new Prisma.Decimal(0);
    let priorPeriodProfit = new Prisma.Decimal(0);
    for (const line of lines) {
      if (!line.accountId) continue;
      // Generated openings repeat existing ledger movements. Genuine opening entries are included.
      if (wasCarriedForward(line.voucher) || wasCarriedForward(line.voucher.reversalOfVoucher)) continue;
      const account = accountById.get(line.accountId);
      if (!account) continue;
      if (account.type === "income" || account.type === "expense") {
        const result = line.credit.sub(line.debit);
        if (periodStart.gte && line.voucher.voucherDate < periodStart.gte) priorPeriodProfit = priorPeriodProfit.add(result);
        else currentPeriodProfit = currentPeriodProfit.add(result);
        continue;
      }
      const debitNormal = account.type === "asset";
      const net = debitNormal ? line.debit.sub(line.credit) : line.credit.sub(line.debit);
      balances.set(account.id, (balances.get(account.id) ?? new Prisma.Decimal(0)).add(net));
    }

    const childrenByParent = new Map<string, string[]>();
    for (const account of effectiveAccounts) {
      if (!account.parentId) continue;
      const parent = accountById.get(account.parentId);
      if (!parent || parent.type !== account.type) continue;
      const children = childrenByParent.get(account.parentId) ?? [];
      children.push(account.id);
      childrenByParent.set(account.parentId, children);
    }
    const subtotalFor = (accountId: string, path = new Set<string>()): Prisma.Decimal => {
      if (path.has(accountId)) return new Prisma.Decimal(0);
      const nextPath = new Set(path).add(accountId);
      return (childrenByParent.get(accountId) ?? []).reduce(
        (sum, childId) => sum.add(subtotalFor(childId, nextPath)),
        balances.get(accountId) ?? new Prisma.Decimal(0)
      );
    };
    const rows: BalanceSheetRow[] = effectiveAccounts.filter((account) => account.type !== "income" && account.type !== "expense").map((account) => {
      const balance = balances.get(account.id) ?? new Prisma.Decimal(0);
      const { classification } = resolveBalanceSheetClass(account, accountById);
      return {
        accountId: account.id,
        accountCode: account.code,
        name: account.name,
        type: account.type,
        section: account.type === "asset" ? "assets" : account.type === "liability" ? "liabilities" : "equity",
        parentId: account.parentId,
        isGroup: account.isGroup,
        isPostable: account.isPostable,
        isActive: account.isActive,
        level: account.level,
        isContra: account.isContra,
        balance,
        subtotal: subtotalFor(account.id),
        comparativeBalance: null as Prisma.Decimal | null,
        comparativeSubtotal: null as Prisma.Decimal | null,
        varianceBalance: null as Prisma.Decimal | null,
        varianceSubtotal: null as Prisma.Decimal | null,
        classification: classification === "non_current" ? "non-current" : classification ? "current" : null,
        accountClassification: account.balanceSheetClass,
        quickAsset: account.type === "asset" && classification === "current_quick",
        isCalculated: false
      };
    });

    const sumType = (type: string) => effectiveAccounts
      .filter((account) => account.type === type)
      .reduce((sum, account) => sum.add(balances.get(account.id) ?? new Prisma.Decimal(0)), new Prisma.Decimal(0));
    const totalAssets = sumType("asset");
    const totalLiabilities = sumType("liability");
    const totalEquity = sumType("equity");
    const equityIncludingProfit = totalEquity.add(priorPeriodProfit).add(currentPeriodProfit);
    const liabilitiesAndEquity = totalLiabilities.add(equityIncludingProfit);
    const balanceDifference = totalAssets.sub(liabilitiesAndEquity);
    const unclassified = rows.filter((row) => row.type !== "equity" && !row.classification && !row.balance.isZero());
    const unclassifiedAssetAccounts = unclassified.filter((row) => row.type === "asset").length;
    const unclassifiedLiabilityAccounts = unclassified.filter((row) => row.type === "liability").length;
    const configured = unclassified.length === 0;
    const sumRows = (matches: (row: BalanceSheetRow) => boolean) => rows.reduce(
      (sum, row) => matches(row) ? sum.add(row.balance) : sum, new Prisma.Decimal(0)
    );
    const classifiedTotals = (type: "asset" | "liability") => ({
      current: sumRows((row) => row.type === type && row.classification === "current"),
      nonCurrent: sumRows((row) => row.type === type && row.classification === "non-current"),
      unclassified: sumRows((row) => row.type === type && !row.classification)
    });
    const maturity = { assets: classifiedTotals("asset"), liabilities: classifiedTotals("liability") };
    const currentLiabilities = maturity.liabilities.current;
    const quickAssets = sumRows((row) => row.quickAsset === true);
    const canComputeRatio = configured && currentLiabilities.gt(0);
    const percentOfAssets = (amount: Prisma.Decimal) => totalAssets.isZero()
      ? null
      : amount.mul(100).div(totalAssets).toDecimalPlaces(2);

    return {
      company: {
        id: company.id, name: company.name, baseCurrency: company.baseCurrency,
        ownerName: company.ownerName, legalStructure: company.legalStructure, tradeName: company.tradeName,
        industry: company.industry, address: company.address, country: company.country,
        panNumber: company.panNumber, vatNumber: company.vatNumber, companyRegistrationNumber: company.companyRegistrationNumber
      },
      reportingFramework: company.reportingFramework ? frameworkLabels[company.reportingFramework] : null,
      reportingFrameworkCode: company.reportingFramework ?? null,
      asOf,
      period: { from: fiscalStart, to: asOf },
      fiscalSession: session ? {
        id: session.id,
        name: session.name,
        startDate: session.startDate,
        endDate: session.endDate,
        previousEndDate: previousSession?.endDate ?? null
      } : null,
      rows,
      totals: {
        assets: totalAssets,
        liabilities: totalLiabilities,
        equity: totalEquity,
        currentPeriodProfit,
        priorPeriodProfit,
        equityIncludingProfit,
        liabilitiesAndEquity,
        balanceDifference,
        balanced: balanceDifference.isZero()
      },
      ratios: {
        workingCapital: configured ? maturity.assets.current.sub(currentLiabilities) : null,
        currentRatio: canComputeRatio ? maturity.assets.current.div(currentLiabilities).toDecimalPlaces(2) : null,
        quickRatio: canComputeRatio ? quickAssets.div(currentLiabilities).toDecimalPlaces(2) : null,
        liabilitiesToAssetsPercent: percentOfAssets(totalLiabilities),
        equityToAssetsPercent: percentOfAssets(equityIncludingProfit)
      },
      classification: {
        configured,
        unclassifiedAssetAccounts,
        unclassifiedLiabilityAccounts,
        maturity,
        reason: configured ? "All accounts with balances are classified." : "Classify asset and liability accounts with balances to calculate liquidity."
      },
      integrity: {
        pendingVoucherCount, pendingVouchers,
        pendingVoucherThrough: voucherDate.lt ? new Date((voucherDate.lt as Date).getTime() - 1) : asOf
      }
    };
  }

  private async resolveBalanceSheetComparison(
    companyId: string,
    asOf: Date,
    filters: BalanceSheetFilters
  ): Promise<{ mode: NonNullable<BalanceSheetFilters["comparison"]>; date: Date } | null> {
    const mode = filters.comparison ?? (filters.compareAsOf || filters.compareAsOfBs ? "custom" : "none");
    if (mode === "none") return null;
    if (mode === "custom") {
      const date = filters.compareAsOf
        ?? (filters.compareAsOfBs ? resolveAdDate(undefined, filters.compareAsOfBs).date : undefined);
      return date ? { mode, date } : null;
    }
    if (mode === "same-date-last-year") return { mode, date: previousCalendarYear(asOf) };
    if (mode === "previous-month-end") {
      return { mode, date: new Date(Date.UTC(asOf.getUTCFullYear(), asOf.getUTCMonth(), 0)) };
    }
    const session = await this.prisma.fiscalSession.findFirst({
      where: { companyId, startDate: { lte: asOf } },
      orderBy: { startDate: "desc" },
      select: { startDate: true }
    });
    if (!session) return null;
    const previousSession = await this.prisma.fiscalSession.findFirst({
      where: { companyId, endDate: { lt: session.startDate } },
      orderBy: { endDate: "desc" },
      select: { endDate: true }
    });
    return previousSession ? { mode, date: previousSession.endDate } : null;
  }

  async balanceSheet(companyId: string, filters: BalanceSheetFilters) {
    const company = await this.getCompany(companyId);
    const timezone = company.timezone || "Asia/Kathmandu";
    const asOf = filters.asOf
      ?? (filters.asOfBs ? resolveAdDate(undefined, filters.asOfBs).date : undefined)
      ?? filters.to
      ?? (filters.toBs ? resolveAdDate(undefined, filters.toBs).date : undefined)
      ?? companyLocalDate(timezone);
    const current = await this.balanceSheetSnapshot(companyId, company, asOf);
    const comparison = await this.resolveBalanceSheetComparison(companyId, asOf, filters);
    const comparative = comparison
      ? await this.balanceSheetSnapshot(companyId, company, comparison.date)
      : null;
    const comparativeById = new Map(comparative?.rows.map((row) => [row.accountId, row]) ?? []);
    const rows = current.rows.map((row) => {
      const previous = comparativeById.get(row.accountId);
      return {
        ...row,
        comparativeBalance: previous?.balance ?? null,
        comparativeSubtotal: previous?.subtotal ?? null,
        varianceBalance: previous ? row.balance.sub(previous.balance) : null,
        varianceSubtotal: previous ? row.subtotal.sub(previous.subtotal) : null
      };
    });
    for (const [field, name, calculatedKind] of [
      ["priorPeriodProfit", "Untransferred prior-period earnings", "prior-profit"],
      ["currentPeriodProfit", "Untransferred current period profit or loss", "current-profit"]
    ] as const) {
      const balance = current.totals[field];
      const comparativeBalance = comparative?.totals[field] ?? null;
      if (balance.isZero() && (!comparativeBalance || comparativeBalance.isZero())) continue;
      rows.push({
        accountId: null,
        accountCode: null,
        name,
        type: "equity",
        section: "equity",
        parentId: null,
        isGroup: false,
        isPostable: false,
        isActive: true,
        level: 0,
        isContra: false,
        balance,
        subtotal: balance,
        comparativeBalance,
        comparativeSubtotal: comparativeBalance,
        varianceBalance: comparativeBalance ? balance.sub(comparativeBalance) : null,
        varianceSubtotal: comparativeBalance ? balance.sub(comparativeBalance) : null,
        classification: null,
        calculatedKind,
        isCalculated: true
      });
    }
    const reportRows = filters.search?.trim()
      ? this.filterBalanceSheetExportRows(rows, filters.search, true, undefined, true)
      : rows;
    return {
      ...current,
      rows: reportRows,
      datePresets: (() => {
        const today = companyLocalDate(timezone);
        return {
          today,
          thisMonthEnd: new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 0)),
          previousMonthEnd: new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 0)),
          thisFiscalYearEnd: current.fiscalSession?.endDate ?? null,
          previousFiscalYearEnd: current.fiscalSession?.previousEndDate ?? null
        };
      })(),
      comparison: comparative && comparison ? {
        mode: comparison.mode,
        asOf: comparative.asOf,
        period: comparative.period,
        totals: comparative.totals,
        variances: {
          assets: current.totals.assets.sub(comparative.totals.assets),
          liabilities: current.totals.liabilities.sub(comparative.totals.liabilities),
          equity: current.totals.equity.sub(comparative.totals.equity),
          currentPeriodProfit: current.totals.currentPeriodProfit.sub(comparative.totals.currentPeriodProfit),
          priorPeriodProfit: current.totals.priorPeriodProfit.sub(comparative.totals.priorPeriodProfit),
          equityIncludingProfit: current.totals.equityIncludingProfit.sub(comparative.totals.equityIncludingProfit),
          liabilitiesAndEquity: current.totals.liabilitiesAndEquity.sub(comparative.totals.liabilitiesAndEquity),
          balanceDifference: current.totals.balanceDifference.sub(comparative.totals.balanceDifference)
        }
      } : null
    };
  }

  async changesInEquity(companyId: string, filters: ProfitLossFilters) {
    const company = await this.getCompany(companyId);
    const period = await resolveProfitLossPeriod(this.prisma, company, filters);
    const end = period.range.to ?? companyLocalDate(company.timezone || "Asia/Kathmandu");
    const start = period.range.from ?? new Date(end.getTime());
    const openingDate = new Date(start);
    openingDate.setUTCDate(openingDate.getUTCDate() - 1);
    const [opening, closing] = await Promise.all([
      this.balanceSheetSnapshot(companyId, company, openingDate),
      this.balanceSheetSnapshot(companyId, company, end)
    ]);
    const equityRows = (snapshot: typeof opening) => snapshot.rows
      .filter((row) => row.type === "equity" && !row.isGroup)
      .map((row) => ({ id: row.accountId ?? row.calculatedKind ?? row.name, code: row.accountCode, name: row.name, amount: row.balance }));
    const before = equityRows(opening);
    const after = equityRows(closing);
    const openingById = new Map(before.map((row) => [row.id, row]));
    const closingById = new Map(after.map((row) => [row.id, row]));
    const ids = [...new Set([...openingById.keys(), ...closingById.keys()])];
    const zero = new Prisma.Decimal(0);
    const rows = ids.map((id) => {
      const prior = openingById.get(id); const current = closingById.get(id);
      return { accountId: current?.id ?? prior?.id ?? id, accountCode: current?.code ?? prior?.code ?? null,
        name: current?.name ?? prior?.name ?? "Equity", opening: prior?.amount ?? zero,
        movement: (current?.amount ?? zero).sub(prior?.amount ?? zero), closing: current?.amount ?? zero };
    }).sort((a, b) => (a.accountCode ?? "").localeCompare(b.accountCode ?? "") || a.name.localeCompare(b.name));
    const total = (key: "opening" | "movement" | "closing") => rows.reduce((sum, row) => sum.add(row[key]), zero);
    const openingTotal = total("opening"); const closingTotal = total("closing");
    return { metadata: { companyName: company.name, currency: company.baseCurrency, from: start, to: end },
      basis: "Posted equity-ledger balances and untransferred reported profit or loss; OCI and owner transaction classifications depend on ledger mapping.",
      rows, totals: { opening: openingTotal, movement: total("movement"), closing: closingTotal },
      reconciliationDifference: closingTotal.sub(openingTotal).sub(total("movement")) };
  }

  async partyAging(companyId: string, filters: PartyAgingFilters) {
    const asOf = filters.asOf
      || (filters.asOfBs ? resolveAdDate(undefined, filters.asOfBs).date : undefined)
      || filters.to
      || (filters.toBs ? resolveAdDate(undefined, filters.toBs).date : undefined)
      || new Date();
    const parties = await this.prisma.party.findMany({
      where: {
        companyId,
        ...(filters.q?.trim() ? { name: { contains: filters.q.trim(), mode: "insensitive" as const } } : {})
      },
      select: { id: true, name: true },
      orderBy: [{ name: "asc" }, { id: "asc" }]
    });
    const results: Array<{ party: { id: string; name: string }; aging: Awaited<ReturnType<PartiesService["aging"]>> }> = [];
    // Each party aging calculation runs several database queries. Keep the number
    // of concurrent parties bounded so a large contact list cannot exhaust the
    // connection pool and turn the report into a 500 response.
    for (let offset = 0; offset < parties.length; offset += 4) {
      const batch = parties.slice(offset, offset + 4);
      results.push(...await Promise.all(batch.map(async (party) => ({
        party,
        aging: await this.parties.aging({ companyId } as any, party.id, { asOf })
      }))));
    }
    const zero = () => new Prisma.Decimal(0);
    const sumSide = (side: "receivable" | "payable") => ({
      totals: {
        current: results.reduce((total, row) => total.add(row.aging[side].totals.current), zero()),
        "1_30": results.reduce((total, row) => total.add(row.aging[side].totals["1_30"]), zero()),
        "31_60": results.reduce((total, row) => total.add(row.aging[side].totals["31_60"]), zero()),
        "61_90": results.reduce((total, row) => total.add(row.aging[side].totals["61_90"]), zero()),
        over_90: results.reduce((total, row) => total.add(row.aging[side].totals.over_90), zero()),
        undated: results.reduce((total, row) => total.add(row.aging[side].totals.undated), zero())
      },
      grossOutstanding: results.reduce((total, row) => {
        const agingSide = row.aging[side];
        const bucketTotal = Object.values(agingSide.totals).reduce(
          (sum, amount) => sum.add(amount),
          zero()
        );
        return total.add(bucketTotal).add(agingSide.unagedOpeningBalance);
      }, zero()),
      overdue: results.reduce((total, row) => {
        const totals = row.aging[side].totals;
        return total.add(totals["1_30"]).add(totals["31_60"]).add(totals["61_90"]).add(totals.over_90);
      }, zero()),
      unagedOpeningBalance: results.reduce((total, row) => total.add(row.aging[side].unagedOpeningBalance), zero()),
      controlBalance: results.reduce((total, row) => total.add(row.aging[side].controlBalance), zero()),
      unappliedCredits: results.flatMap(({ party, aging }) => (aging[side].unappliedCredits ?? []).map((credit) => ({
        partyId: party.id,
        partyName: party.name,
        ...credit
      }))),
      unappliedCreditTotal: results.reduce((total, row) => {
        const sideResult = row.aging[side];
        const creditTotal = sideResult.unappliedCreditTotal
          ?? (sideResult.unappliedCredits ?? []).reduce((sum, credit) => sum.add(credit.outstanding), zero());
        return total.add(creditTotal);
      }, zero())
    });
    const rows = results.map(({ party, aging }) => {
      const withGrossSide = (side: "receivable" | "payable") => {
        const sideAging = aging[side];
        return {
          ...sideAging,
          grossOutstanding: Object.values(sideAging.totals).reduce((total, amount) => total.add(amount), zero())
            .add(sideAging.unagedOpeningBalance),
          overdue: sideAging.totals["1_30"].add(sideAging.totals["31_60"])
            .add(sideAging.totals["61_90"]).add(sideAging.totals.over_90)
        };
      };
      const legacyBuckets = {
        "0-30": aging.receivable.totals.current.add(aging.receivable.totals["1_30"])
          .sub(aging.payable.totals.current).sub(aging.payable.totals["1_30"]),
        "31-60": aging.receivable.totals["31_60"].sub(aging.payable.totals["31_60"]),
        "61-90": aging.receivable.totals["61_90"].sub(aging.payable.totals["61_90"]),
        "91+": aging.receivable.totals.over_90.sub(aging.payable.totals.over_90)
      };
      return {
        partyId: party.id,
        partyName: party.name,
        buckets: legacyBuckets,
        total: aging.receivable.controlBalance.sub(aging.payable.controlBalance),
        customerAdvanceBalance: aging.customerAdvanceBalance ?? zero(),
        supplierAdvanceBalance: aging.supplierAdvanceBalance ?? zero(),
        receivable: withGrossSide("receivable"),
        payable: withGrossSide("payable")
      };
    });
    return {
      asOf: results[0]?.aging.asOf ?? asOf,
      rows,
      receivable: sumSide("receivable"),
      payable: sumSide("payable"),
      advances: {
        customer: results.reduce((total, row) => total.add(row.aging.customerAdvanceBalance ?? zero()), zero()),
        supplier: results.reduce((total, row) => total.add(row.aging.supplierAdvanceBalance ?? zero()), zero())
      }
    };
  }

  async partyLedger(companyId: string, filters: LedgerFilters) {
    const range = await this.resolveReportRange(companyId, {
      from: filters.from,
      fromBs: filters.fromBs,
      to: filters.to,
      toBs: filters.toBs
    });
    const voucherDate = this.applyDateFilter(range);

    let openingBalance = new Prisma.Decimal(0);

    // 1. Calculate Opening Balance (vouchers before 'from' date)
    if (range.from) {
      const prevSummaries = await this.prisma.voucherLine.aggregate({
        where: {
          companyId,
          accountId: filters.accountId || undefined,
          partyId: filters.partyId || undefined,
          voucher: {
            ...postedVoucherScope(companyId),
            voucherDate: { lt: range.from }
          }
        },
        _sum: { debit: true, credit: true }
      });
      openingBalance = (prevSummaries._sum.debit || new Prisma.Decimal(0)).sub(prevSummaries._sum.credit || new Prisma.Decimal(0));
    }

    // 2. Fetch Periodic Lines
    const whereClause: any = {
      companyId,
      voucher: {
        ...postedVoucherScope(companyId),
        ...(voucherDate ? { voucherDate } : {})
      }
    };
    if (filters.accountId) whereClause.accountId = filters.accountId;
    if (filters.partyId) whereClause.partyId = filters.partyId;

    const lines = await this.prisma.voucherLine.findMany({
      where: whereClause,
      include: { voucher: { include: { party: true, invoice: true } }, account: true, party: true }
    });

    let running = openingBalance;
    const rows = lines
      .sort((a, b) => a.voucher.voucherDate.getTime() - b.voucher.voucherDate.getTime())
      .map((line) => {
        const debit = line.debit;
        const credit = line.credit;
        running = running.add(debit).sub(credit);

        // Improve memo: use voucher memo if available, otherwise account name
        const memo = line.voucher.memo || line.account.name + (line.party ? ` — ${line.party.name}` : "");

        return {
          voucherId: line.voucher.id,
          invoiceId: line.voucher.invoice?.id || null,
          invoiceNumber: line.voucher.invoice?.invoiceNo || null,
          vendorInvoiceNo: line.voucher.vendorInvoiceNo || null,
          date: line.voucher.voucherDate,
          dateBs: line.voucher.voucherDateBs || null,
          ref: line.voucher.voucherNumber,
          memo,
          voucherType: line.voucher.voucherType,
          partyName: line.party?.name || line.voucher.party?.name || null,
          debit,
          credit,
          balance: running
        };
      });

    return {
      accountId: filters.accountId,
      partyId: filters.partyId,
      openingBalance,
      rows,
      balance: running
    };
  }

  async exportPdf(
    companyId: string,
    input: ProfitLossFilters & {
      report: string;
      format?: string;
      asOf?: Date;
      asOfBs?: string;
      compareAsOf?: Date;
      compareAsOfBs?: string;
      comparison?: BalanceSheetFilters["comparison"];
      balanceView?: "opening" | "movement" | "closing";
      allColumns?: boolean;
      accountType?: TrialBalanceExportFilters["accountType"];
      search?: string;
      showZero?: boolean;
      includeInactive?: boolean;
      presentation?: TrialBalanceExportFilters["presentation"];
      compare?: boolean;
      partyId?: string;
      accountId?: string;
    },
    actorUserId: string
  ) {
    const filters = {
      from: input.from,
      to: input.to,
      fromBs: input.fromBs,
      toBs: input.toBs,
      fiscalPeriod: input.fiscalPeriod,
      asOf: input.asOf,
      asOfBs: input.asOfBs,
      compareAsOf: input.compareAsOf,
      compareAsOfBs: input.compareAsOfBs,
      comparison: input.comparison,
      search: input.search
    };
    let range: { from?: Date; to?: Date } =
      input.report === "profit-loss" || input.report === "trial-balance" || input.report === "balance-sheet"
        ? {}
        : await this.resolveReportRange(companyId, filters);
    let data: any;
    let comparisonData: ProfitLossExport | undefined;
    let contentText = "";
    let contentType = "application/pdf";
    let format = input.format || "pdf";

    if (input.report === "trial-balance") {
      data = await this.trialBalance(companyId, filters);
      range = data.period;
      const balanceView = input.balanceView || "closing";
      const exportFilters: TrialBalanceExportFilters = {
        search: input.search,
        accountType: input.accountType,
        showZero: input.showZero,
        presentation: input.presentation
      };
      data = {
        ...data,
        rows: this.filterTrialBalanceExportRows(data.rows, exportFilters)
      };
      contentText =
        format === "csv"
          ? this.buildTrialBalanceCsv(data, balanceView, input.allColumns === true, exportFilters)
          : this.buildTrialBalanceText(data, range, balanceView, input.allColumns === true, exportFilters);
    } else if (input.report === "profit-loss") {
      const statement = await this.profitAndLoss(companyId, { ...filters, fiscalPeriod: input.fiscalPeriod });
      data = statement;
      range = { from: statement.period.from ?? undefined, to: statement.period.to ?? undefined };
      const prior = statement.comparisonPeriod;
      if (input.compare && prior?.from && prior.to) {
        comparisonData = await this.profitAndLoss(companyId, { from: prior.from, to: prior.to });
      }
      contentText =
        format === "csv" ? this.buildProfitLossCsv(statement, comparisonData) : this.buildProfitLossText(statement, range);
      if (comparisonData && format === "pdf") {
        contentText += "\nComparative period\n" + this.buildProfitLossText(comparisonData, {
          from: comparisonData.period.from ?? undefined,
          to: comparisonData.period.to ?? undefined
        });
      }
    } else if (input.report === "balance-sheet") {
      const statement = await this.balanceSheet(companyId, filters);
      range = { from: statement.period.from ?? undefined, to: statement.asOf };
      const exportRows = this.filterBalanceSheetExportRows(
        statement.rows,
        input.search,
        input.showZero === true,
        input.accountType === "asset" || input.accountType === "liability" || input.accountType === "equity"
          ? input.accountType
          : undefined,
        input.includeInactive === true
      );
      data = { ...statement, rows: exportRows };
      contentText =
        format === "csv"
          ? this.buildBalanceSheetCsv(data, exportRows, {
            search: input.search,
            showZero: input.showZero,
            presentation: input.presentation,
            accountType: input.accountType,
            includeInactive: input.includeInactive
          })
          : this.buildBalanceSheetText(data, exportRows, {
            search: input.search,
            accountType: input.accountType,
            showZero: input.showZero,
            presentation: input.presentation
          });
    } else if (input.report === "party-aging") {
      data = await this.partyAging(companyId, { ...filters, asOf: input.asOf, asOfBs: input.asOfBs, q: input.search });
      const agingColumns = [
        "Party", "0-30", "31-60", "61-90", "91+", "Total",
        "AR not due", "AR 1-30", "AR 31-60", "AR 61-90", "AR over 90", "AR undated", "AR unaged opening", "AR control balance", "AR unapplied credits",
        "AP not due", "AP 1-30", "AP 31-60", "AP 61-90", "AP over 90", "AP undated", "AP unaged opening", "AP control balance", "AP unapplied credits"
      ];
      const exportValues = (row: any) => {
        const value = (amount: unknown) => Number(amount ?? 0);
        const sideValues = (side: "receivable" | "payable") => [
          value(row[side]?.totals.current), value(row[side]?.totals["1_30"]), value(row[side]?.totals["31_60"]),
          value(row[side]?.totals["61_90"]), value(row[side]?.totals.over_90), value(row[side]?.totals.undated),
          value(row[side]?.unagedOpeningBalance), value(row[side]?.controlBalance), value(row[side]?.unappliedCreditTotal)
        ];
        return [row.partyName, row.buckets["0-30"], row.buckets["31-60"], row.buckets["61-90"], row.buckets["91+"], row.total,
          ...sideValues("receivable"), ...sideValues("payable")];
      };
      contentText = format === "csv"
        ? this.rowsToCsv(agingColumns, (data.rows || []).map(exportValues))
        : `Party aging\nAs of ${data.asOf.toISOString()}\n${(data.rows || []).map((row: any) => `${row.partyName}: AR ${row.receivable.controlBalance}; AP ${row.payable.controlBalance}`).join("\n")}`;
    } else if (input.report === "ledger") {
      data = await this.partyLedger(companyId, { ...filters, partyId: input.partyId, accountId: input.accountId });
      contentText = format === "csv"
        ? this.rowsToCsv(["Date", "Reference", "Party", "Memo", "Debit", "Credit", "Balance"], (data.rows || []).map((row: any) => [row.date, row.ref, row.partyName, row.memo, row.debit, row.credit, row.balance]))
        : `Ledger\nOpening balance: ${data.openingBalance}\n${(data.rows || []).map((row: any) => `${row.date.toISOString()} ${row.ref || ""} ${row.memo || ""} ${row.debit} ${row.credit} ${row.balance}`).join("\n")}`;
    } else {
      data = { message: "Unknown report" };
      contentText = "Unknown report";
    }

    let contentBase64: string;
    if (format === "xlsx") {
      const rows: Record<string, unknown>[] = [];
      if (input.report === "trial-balance") {
        const fields = input.allColumns
          ? [
            ["Opening Debit", "openingDebit"],
            ["Opening Credit", "openingCredit"],
            ["Period Debit", "movementDebit"],
            ["Period Credit", "movementCredit"],
            ["Closing Debit", "closingDebit"],
            ["Closing Credit", "closingCredit"]
          ] as const
          : input.balanceView === "opening"
            ? [["Opening Debit", "openingDebit"], ["Opening Credit", "openingCredit"]] as const
            : input.balanceView === "movement"
              ? [["Period Debit", "movementDebit"], ["Period Credit", "movementCredit"]] as const
              : [["Closing Debit", "closingDebit"], ["Closing Credit", "closingCredit"]] as const;
        for (const row of data.rows) {
          const detail = this.trialBalanceDetail(row, input.balanceView ?? "closing", input.allColumns === true);
          rows.push({
            Code: row.accountCode,
            Account: input.presentation === "flat" ? row.accountName : `${"  ".repeat(Math.max(0, row.level))}${row.accountName}`,
            ...Object.fromEntries(fields.map(([label, field]) => [label, Number(row.isGroup ? row.subtotal[field] : row[field])])),
            ...(detail ? { Details: detail } : {})
          });
        }
        if (rows.length === 0) rows.push({ Code: "", Account: "No ledger accounts" });
        rows.push({
          Code: "",
          Account: "Total",
          ...Object.fromEntries(fields.map(([label, field]) => [label, Number(data.totals[field])]))
        });
      } else if (input.report === "profit-loss") {
        for (const row of data.rows || []) {
          rows.push({
            Section: row.section,
            Group: row.groupName ?? "",
            Account: row.label,
            Amount: Number(row.amount)
          });
        }
        for (const [label, field] of profitLossTotals) {
          rows.push({ Section: "Summary", Group: "", Account: label, Amount: Number(data[field]) });
        }
      } else if (input.report === "balance-sheet") {
        for (const row of data.rows) {
          rows.push({
            Section: row.section,
            Code: row.accountCode ?? "",
            Account: `${input.presentation === "flat" ? "" : "  ".repeat(Math.max(0, row.level))}${row.name}`,
            Balance: Number(row.balance),
            "Group subtotal": Number(row.subtotal),
            "Comparative balance": row.comparativeBalance === null ? "" : Number(row.comparativeBalance),
            "Comparative subtotal": row.comparativeSubtotal === null ? "" : Number(row.comparativeSubtotal),
            "Variance balance": row.varianceBalance === null ? "" : Number(row.varianceBalance),
            "Variance subtotal": row.varianceSubtotal === null ? "" : Number(row.varianceSubtotal),
            Calculated: row.isCalculated
          });
        }
        rows.push(
          ...this.balanceSheetMaturityRows(data.classification.maturity).map(([label, amount]) => ({ Section: "Summary", Account: label, Balance: Number(amount) })),
          { Section: "Summary", Code: "", Account: "Total assets", Balance: Number(data.totals.assets) },
          { Section: "Summary", Code: "", Account: "Total liabilities", Balance: Number(data.totals.liabilities) },
          { Section: "Summary", Code: "", Account: "Total equity including untransferred earnings", Balance: Number(data.totals.equityIncludingProfit) },
          { Section: "Summary", Code: "", Account: "Liabilities and equity", Balance: Number(data.totals.liabilitiesAndEquity) },
          { Section: "Summary", Code: "", Account: "Balance difference", Balance: Number(data.totals.balanceDifference) },
          { Section: "Summary", Code: "", Account: "Balanced", Balance: data.totals.balanced }
        );
      } else if (input.report === "party-aging") {
        for (const row of data.rows || []) {
          rows.push({
            Party: row.partyName,
            "0-30": Number(row.buckets["0-30"]),
            "31-60": Number(row.buckets["31-60"]),
            "61-90": Number(row.buckets["61-90"]),
            "91+": Number(row.buckets["91+"]),
            Total: Number(row.total),
            "AR not due": Number(row.receivable.totals.current),
            "AR 1-30": Number(row.receivable.totals["1_30"]),
            "AR 31-60": Number(row.receivable.totals["31_60"]),
            "AR 61-90": Number(row.receivable.totals["61_90"]),
            "AR over 90": Number(row.receivable.totals.over_90),
            "AR undated": Number(row.receivable.totals.undated),
            "AR unaged opening": Number(row.receivable.unagedOpeningBalance),
            "AR control balance": Number(row.receivable.controlBalance),
            "AR unapplied credits": Number(row.receivable.unappliedCreditTotal),
            "AP not due": Number(row.payable.totals.current),
            "AP 1-30": Number(row.payable.totals["1_30"]),
            "AP 31-60": Number(row.payable.totals["31_60"]),
            "AP 61-90": Number(row.payable.totals["61_90"]),
            "AP over 90": Number(row.payable.totals.over_90),
            "AP undated": Number(row.payable.totals.undated),
            "AP unaged opening": Number(row.payable.unagedOpeningBalance),
            "AP control balance": Number(row.payable.controlBalance),
            "AP unapplied credits": Number(row.payable.unappliedCreditTotal)
          });
        }
      } else if (input.report === "ledger") {
        rows.push({ Date: "", Reference: "", Party: "", Memo: "Opening balance", Debit: "", Credit: "", Balance: Number(data.openingBalance) });
        for (const row of data.rows || []) rows.push({ Date: row.date, Reference: row.ref, Party: row.partyName, Memo: row.memo, Debit: Number(row.debit), Credit: Number(row.credit), Balance: Number(row.balance) });
        rows.push({ Date: "", Reference: "", Party: "", Memo: "Closing balance", Debit: "", Credit: "", Balance: Number(data.balance) });
      }
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(rows), "Report");
      if (input.report === "trial-balance") {
        XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
          ["Company", data.company.name],
          ["Report", "Trial Balance"],
          ["Period", this.formatDateRange(data.period)],
          ["Base currency", data.company.baseCurrency],
          ["Search", input.search || "None"],
          ["Account type", input.accountType || "All"],
          ["Show zero balances", input.showZero === true ? "Yes" : "No"],
          ["Presentation", input.presentation || "Grouped"],
          ["Opening balanced", data.reconciliation.opening.balanced],
          ["Period movement balanced", data.reconciliation.movement.balanced],
          ["Closing balanced", data.reconciliation.closing.balanced]
        ]), "Statement details");
      }
      if (input.report === "profit-loss") {
        XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
          ["Company", data.companyName], ["Period", this.formatDateRange(range)], ["Currency", data.currency],
          ...(comparisonData ? [["Comparative period", this.formatDateRange({
            from: comparisonData.period.from ?? undefined,
            to: comparisonData.period.to ?? undefined
          })]] : [])
        ]), "Statement details");
        if (comparisonData) {
          const previousRows = comparisonData.rows.map((row) => ({
            Section: row.section, Group: row.groupName ?? "", Account: row.label, Amount: Number(row.amount)
          }));
          XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet([
            ...previousRows,
            ...profitLossTotals.map(([label, field]) => ({
              Section: "Summary", Group: "", Account: label, Amount: Number(comparisonData[field])
            }))
          ]), "Comparative period");
        }
      }
      if (input.report === "balance-sheet") {
        XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
          ["Company", data.company.name],
          ["As of", data.asOf.toISOString().slice(0, 10)],
          ["Comparative as of", data.comparison?.asOf.toISOString().slice(0, 10) ?? ""],
          ["Currency", data.company.baseCurrency],
          ["Owner", data.company.ownerName ?? "Not configured"],
          ["Legal structure", data.company.legalStructure ?? "Not configured"],
          ["Reporting framework", data.reportingFramework ?? "Not configured"],
          ["Search", input.search || "None"],
          ["Show zero balances", input.showZero === true ? "Yes" : "No"],
          ["Presentation", input.presentation || "Grouped"],
          ["Total assets", Number(data.totals.assets)],
          ["Total liabilities", Number(data.totals.liabilities)],
          ["Equity including current profit", Number(data.totals.equityIncludingProfit)],
          ["Balance difference", Number(data.totals.balanceDifference)],
          ["Balanced", data.totals.balanced],
          ["Draft or pending vouchers excluded", data.integrity.pendingVoucherCount],
          ["Current/non-current classification configured", data.classification.configured],
          ["Classification note", data.classification.reason]
        ]), "Statement details");
      }
      contentBase64 = XLSX.write(workbook, { type: "base64", bookType: "xlsx" });
    } else if (format === "pdf") {
      const title = input.report === "profit-loss" ? "Statement of Profit or Loss" : input.report.replaceAll("-", " ");
      const orientation = input.report === "trial-balance" && input.allColumns ? "landscape" : "portrait";
      contentBase64 = (await encodeReportPdf(title, contentText.split("\n"), orientation)).contentBase64;
    } else {
      contentBase64 = Buffer.from(contentText, "utf8").toString("base64");
    }
    const dateStamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const extension = format === "xlsx" ? "xlsx" : format === "csv" ? "csv" : "pdf";
    if (format === "csv") {
      contentType = "text/csv";
    } else if (format === "xlsx") {
      contentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    }
    const fileName = `${input.report}-${dateStamp}.${extension}`;

    const exportEvent = await this.outbox.enqueue(companyId, "report.export", {
      report: input.report,
      format,
      from: range.from?.toISOString() ?? null,
      to: range.to?.toISOString() ?? null,
      asOf: input.report === "balance-sheet"
        ? data.asOf.toISOString()
        : input.asOf?.toISOString() ?? null,
      asOfBs: input.asOfBs ?? null,
      compareAsOf: input.report === "balance-sheet"
        ? data.comparison?.asOf.toISOString() ?? null
        : input.compareAsOf?.toISOString() ?? null,
      compareAsOfBs: input.compareAsOfBs ?? null,
      comparison: input.comparison ?? null,
      search: input.search ?? null,
      accountType: input.accountType ?? null,
      showZero: input.showZero ?? null,
      includeInactive: input.includeInactive ?? null,
      presentation: input.presentation ?? null,
      partyId: input.partyId || null,
      accountId: input.accountId || null,
      fileName,
      actorUserId
    });

    return {
      report: input.report,
      exportId: exportEvent.id,
      generatedAt: new Date(),
      format,
      fileName,
      contentType,
      contentBase64,
      period: {
        from: range.from ? range.from.toISOString() : null,
        to: range.to ? range.to.toISOString() : null,
        ...(input.report === "party-aging" ? { asOf: data.asOf.toISOString() } : {})
      },
      data
    };
  }

  private rowsToCsv(headers: string[], rows: unknown[][]) {
    const cell = (value: unknown) => {
      const raw = value instanceof Date ? value.toISOString().slice(0, 10)
        : typeof value === "string" ? protectSpreadsheetText(value) : String(value ?? "");
      return `"${raw.replace(/"/g, '""')}"`;
    };
    return [headers.map(cell).join(","), ...rows.map((row) => row.map(cell).join(","))].join("\n");
  }
}
