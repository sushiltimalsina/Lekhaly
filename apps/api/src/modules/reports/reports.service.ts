import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import { bsFiscalYearRange, getCurrentBsDate, resolveAdDate } from "../../common/date/nepali-date";
import { OutboxService } from "../outbox/outbox.service";
import { PartiesService } from "../parties/parties.service";
import * as XLSX from "xlsx";
import { encodeReportPdf } from "./report-pdf-export";
import { protectSpreadsheetText } from "../../common/exports/spreadsheet-csv";

type ReportFilters = { from?: Date; fromBs?: string; to?: Date; toBs?: string };
type PartyAgingFilters = ReportFilters & { asOf?: Date; asOfBs?: string };
type LedgerFilters = { accountId?: string; partyId?: string; from?: Date; fromBs?: string; to?: Date; toBs?: string };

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
    data: { rows: Array<{ accountCode: string; accountName: string; debit: Prisma.Decimal; credit: Prisma.Decimal }> },
    range: { from?: Date; to?: Date }
  ) {
    const lines: string[] = [];
    lines.push("TRIAL BALANCE");
    lines.push(`Period: ${this.formatDateRange(range)}`);
    lines.push("");
    lines.push("Account Code | Account Name | Debit | Credit");
    for (const row of data.rows) {
      lines.push(
        `${row.accountCode} | ${row.accountName} | ${this.formatAmount(row.debit)} | ${this.formatAmount(row.credit)}`
      );
    }
    return lines.join("\n");
  }

  private buildProfitLossText(
    data: {
      income: Array<{ label: string; amount: Prisma.Decimal }>;
      expense: Array<{ label: string; amount: Prisma.Decimal }>;
      totalIncome: Prisma.Decimal;
      totalExpense: Prisma.Decimal;
      netProfit: Prisma.Decimal;
    },
    range: { from?: Date; to?: Date }
  ) {
    const lines: string[] = [];
    lines.push("PROFIT AND LOSS");
    lines.push(`Period: ${this.formatDateRange(range)}`);
    lines.push("");
    lines.push("Income");
    for (const row of data.income) {
      const label = row.amount.lessThan(new Prisma.Decimal(0)) ? `Less: ${row.label}` : row.label;
      lines.push(`${label} | ${this.formatAmount(row.amount)}`);
    }
    lines.push(`Total Income | ${this.formatAmount(data.totalIncome)}`);
    lines.push("");
    lines.push("Expense");
    for (const row of data.expense) {
      const label = row.amount.lessThan(new Prisma.Decimal(0)) ? `Less: ${row.label}` : row.label;
      lines.push(`${label} | ${this.formatAmount(row.amount)}`);
    }
    lines.push(`Total Expense | ${this.formatAmount(data.totalExpense)}`);
    lines.push("");
    lines.push(`Net Profit | ${this.formatAmount(data.netProfit)}`);
    return lines.join("\n");
  }

  private buildBalanceSheetText(
    data: {
      assets: Array<{ label: string; amount: Prisma.Decimal }>;
      liabilities: Array<{ label: string; amount: Prisma.Decimal }>;
      equity: Array<{ label: string; amount: Prisma.Decimal }>;
      totalAssets: Prisma.Decimal;
      totalLiabilities: Prisma.Decimal;
      totalEquity: Prisma.Decimal;
      netProfit: Prisma.Decimal;
      totalEquityWithProfit: Prisma.Decimal;
      balanced: boolean;
    },
    range: { from?: Date; to?: Date }
  ) {
    const lines: string[] = [];
    lines.push("BALANCE SHEET");
    lines.push(`As of: ${this.formatDateRange(range)}`);
    lines.push("");
    lines.push("Assets");
    for (const row of data.assets) {
      lines.push(`${row.label} | ${this.formatAmount(row.amount)}`);
    }
    lines.push(`Total Assets | ${this.formatAmount(data.totalAssets)}`);
    lines.push("");
    lines.push("Liabilities");
    for (const row of data.liabilities) {
      lines.push(`${row.label} | ${this.formatAmount(row.amount)}`);
    }
    lines.push(`Total Liabilities | ${this.formatAmount(data.totalLiabilities)}`);
    lines.push("");
    lines.push("Equity");
    for (const row of data.equity) {
      lines.push(`${row.label} | ${this.formatAmount(row.amount)}`);
    }
    lines.push(`Total Equity | ${this.formatAmount(data.totalEquity)}`);
    lines.push(`Net Profit | ${this.formatAmount(data.netProfit)}`);
    lines.push(`Total Equity With Profit | ${this.formatAmount(data.totalEquityWithProfit)}`);
    lines.push(`Balanced | ${data.balanced ? "true" : "false"}`);
    return lines.join("\n");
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

  private buildTrialBalanceCsv(data: {
    rows: Array<{ accountCode: string; accountName: string; debit: Prisma.Decimal; credit: Prisma.Decimal }>;
    totalDebit: Prisma.Decimal;
    totalCredit: Prisma.Decimal;
  }) {
    const rows = data.rows.map((row) => ({
      accountCode: row.accountCode,
      accountName: row.accountName,
      debit: this.formatAmount(row.debit),
      credit: this.formatAmount(row.credit)
    }));
    rows.push({
      accountCode: "TOTAL",
      accountName: "",
      debit: this.formatAmount(data.totalDebit),
      credit: this.formatAmount(data.totalCredit)
    });
    return this.toCsv(rows);
  }

  private buildProfitLossCsv(data: {
    rows: Array<{ label: string; section: string; groupName?: string; amount: Prisma.Decimal }>;
    totalRevenue: Prisma.Decimal;
    costOfSales: Prisma.Decimal;
    grossProfit: Prisma.Decimal;
    operatingExpenses: Prisma.Decimal;
    operatingProfit: Prisma.Decimal;
    otherIncome: Prisma.Decimal;
    financeCosts: Prisma.Decimal;
    profitBeforeTax: Prisma.Decimal;
    incomeTax: Prisma.Decimal;
    netProfit: Prisma.Decimal;
  }) {
    const rows: Array<Record<string, string>> = [];
    for (const row of data.rows) {
      const label = row.amount.lessThan(new Prisma.Decimal(0)) ? `Less: ${row.label}` : row.label;
      rows.push({ section: row.section, group: row.groupName ?? "", label, amount: this.formatAmount(row.amount) });
    }
    rows.push({ section: "summary", group: "", label: "Net Revenue", amount: this.formatAmount(data.totalRevenue) });
    rows.push({ section: "summary", group: "", label: "Cost of Sales", amount: this.formatAmount(data.costOfSales) });
    rows.push({ section: "summary", group: "", label: "Gross Profit", amount: this.formatAmount(data.grossProfit) });
    rows.push({ section: "summary", group: "", label: "Operating Expenses", amount: this.formatAmount(data.operatingExpenses) });
    rows.push({ section: "summary", group: "", label: "Operating Profit", amount: this.formatAmount(data.operatingProfit) });
    rows.push({ section: "summary", group: "", label: "Other Income", amount: this.formatAmount(data.otherIncome) });
    rows.push({ section: "summary", group: "", label: "Finance Costs", amount: this.formatAmount(data.financeCosts) });
    rows.push({ section: "summary", group: "", label: "Profit Before Tax", amount: this.formatAmount(data.profitBeforeTax) });
    rows.push({ section: "summary", group: "", label: "Income Tax Expense", amount: this.formatAmount(data.incomeTax) });
    rows.push({ section: "summary", group: "", label: "Net Profit", amount: this.formatAmount(data.netProfit) });
    return this.toCsv(rows);
  }

  private buildBalanceSheetCsv(data: {
    assets: Array<{ label: string; amount: Prisma.Decimal }>;
    liabilities: Array<{ label: string; amount: Prisma.Decimal }>;
    equity: Array<{ label: string; amount: Prisma.Decimal }>;
    totalAssets: Prisma.Decimal;
    totalLiabilities: Prisma.Decimal;
    totalEquity: Prisma.Decimal;
    netProfit: Prisma.Decimal;
    totalEquityWithProfit: Prisma.Decimal;
    balanced: boolean;
  }) {
    const rows: Array<Record<string, string>> = [];
    for (const row of data.assets) {
      rows.push({ section: "assets", label: row.label, amount: this.formatAmount(row.amount) });
    }
    rows.push({ section: "assets", label: "Total Assets", amount: this.formatAmount(data.totalAssets) });
    for (const row of data.liabilities) {
      rows.push({ section: "liabilities", label: row.label, amount: this.formatAmount(row.amount) });
    }
    rows.push({ section: "liabilities", label: "Total Liabilities", amount: this.formatAmount(data.totalLiabilities) });
    for (const row of data.equity) {
      rows.push({ section: "equity", label: row.label, amount: this.formatAmount(row.amount) });
    }
    rows.push({ section: "equity", label: "Total Equity", amount: this.formatAmount(data.totalEquity) });
    rows.push({ section: "equity", label: "Net Profit", amount: this.formatAmount(data.netProfit) });
    rows.push({
      section: "equity",
      label: "Total Equity With Profit",
      amount: this.formatAmount(data.totalEquityWithProfit)
    });
    rows.push({ section: "summary", label: "Balanced", amount: data.balanced ? "true" : "false" });
    return this.toCsv(rows);
  }

  async trialBalance(companyId: string, filters: ReportFilters) {
    const range = await this.resolveReportRange(companyId, filters);
    const voucherDate = this.applyDateFilter(range);
    const lines = await this.prisma.voucherLine.findMany({
      where: {
        companyId,
        voucher: {
          status: "posted",
          ...(voucherDate ? { voucherDate } : {})
        }
      },
      include: { account: true }
    });

    const byAccount = new Map<string, { code: string; name: string; debit: Prisma.Decimal; credit: Prisma.Decimal }>();
    for (const line of lines) {
      const key = line.accountId;
      const curr = byAccount.get(key) || {
        code: line.account.code,
        name: line.account.name,
        debit: new Prisma.Decimal(0),
        credit: new Prisma.Decimal(0)
      };
      curr.debit = curr.debit.add(line.debit);
      curr.credit = curr.credit.add(line.credit);
      byAccount.set(key, curr);
    }

    const rows = Array.from(byAccount.values()).map((row) => ({
      accountCode: row.code,
      accountName: row.name,
      debit: row.debit,
      credit: row.credit
    }));

    const totals = this.sumLines(rows);
    const balanced = totals.debit.equals(totals.credit);
    return { rows, totalDebit: totals.debit, totalCredit: totals.credit, balanced };
  }

  async profitAndLoss(companyId: string, filters: ReportFilters) {
    const range = await this.resolveReportRange(companyId, filters);
    const voucherDate = this.applyDateFilter(range);
    const [lines, groups] = await Promise.all([
      this.prisma.voucherLine.findMany({
        where: {
          companyId,
          voucher: {
            status: "posted",
            ...(voucherDate ? { voucherDate } : {})
          }
        },
        include: { account: true }
      }),
      this.prisma.chartOfAccount.findMany({
        where: { companyId, type: { in: ["income", "expense"] }, isGroup: true },
        select: { id: true, parentId: true, name: true, code: true, level: true }
      })
    ]);

    const groupsById = new Map(groups.map((group) => [group.id, group]));
    const groupPathFor = (parentId: string | null) => {
      const path: string[] = [];
      let currentId = parentId;
      const visited = new Set<string>();

      while (currentId && !visited.has(currentId)) {
        visited.add(currentId);
        const group = groupsById.get(currentId);
        if (!group) break;
        path.push(group.name);
        currentId = group.parentId;
      }

      return path;
    };
    const accountGroupFor = (parentId: string | null) => {
      return parentId ? groupsById.get(parentId) : undefined;
    };
    const reportingGroupFor = (parentId: string | null) => {
      let currentId = parentId;
      let fallback: (typeof groups)[number] | undefined;
      const visited = new Set<string>();

      while (currentId && !visited.has(currentId)) {
        visited.add(currentId);
        const group = groupsById.get(currentId);
        if (!group) break;
        if (group.level === 1) return group;
        if (group.level > 0) fallback = group;
        currentId = group.parentId;
      }

      return fallback;
    };

    const byAccount = new Map<string, {
      accountId: string;
      accountCode: string;
      name: string;
      type: "income" | "expense";
      section: "income" | "other-income" | "cogs" | "expense" | "finance-costs" | "tax";
      groupName?: string;
      amount: Prisma.Decimal;
    }>();

    for (const line of lines) {
      if (line.account.type !== "income" && line.account.type !== "expense") continue;
      const group = reportingGroupFor(line.account.parentId);
      const accountGroup = accountGroupFor(line.account.parentId);
      const groupPath = groupPathFor(line.account.parentId);
      const classification = [line.account.name, ...groupPath].join(" ").toLowerCase();
      const isOtherIncome = line.account.type === "income" && /other income/.test(classification);
      const isCostOfSales = line.account.type === "expense" &&
        /cost of sales|cost of goods sold|direct costs?|cogs/.test(classification);
      const isFinanceCost = line.account.type === "expense" && /finance costs?|interest expense/.test(classification);
      const isIncomeTax = line.account.type === "expense" && /income tax|tax expenses?/.test(classification);
      const section = line.account.type === "income"
        ? isOtherIncome ? "other-income" : "income"
        : isCostOfSales ? "cogs" : isFinanceCost ? "finance-costs" : isIncomeTax ? "tax" : "expense";
      const amount = line.account.type === "income"
        ? line.credit.sub(line.debit)
        : line.debit.sub(line.credit);
      const current = byAccount.get(line.accountId);

      if (current) {
        current.amount = current.amount.add(amount);
      } else {
        byAccount.set(line.accountId, {
          accountId: line.accountId,
          accountCode: line.account.code,
          name: line.account.name,
          type: line.account.type,
          section,
          groupName: accountGroup?.name ?? group?.name,
          amount
        });
      }
    }

    const rows = Array.from(byAccount.values())
      .sort((left, right) => left.accountCode.localeCompare(right.accountCode, undefined, { numeric: true }))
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
    const netProfit = totalIncome.sub(totalExpense);

    return {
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

  async balanceSheet(companyId: string, filters: ReportFilters) {
    const range = await this.resolveReportRange(companyId, filters);
    const voucherDate = this.applyDateFilter(range);
    const lines = await this.prisma.voucherLine.findMany({
      where: {
        companyId,
        voucher: {
          status: "posted",
          ...(voucherDate ? { voucherDate } : {})
        }
      },
      include: { account: true }
    });

    const assets = new Map<string, Prisma.Decimal>();
    const liabilities = new Map<string, Prisma.Decimal>();
    const equity = new Map<string, Prisma.Decimal>();
    const income = new Map<string, Prisma.Decimal>();
    const expense = new Map<string, Prisma.Decimal>();

    for (const line of lines) {
      const key = `${line.account.code} ${line.account.name}`;
      if (line.account.type === "asset") {
        const net = line.debit.sub(line.credit);
        assets.set(key, (assets.get(key) || new Prisma.Decimal(0)).add(net));
      }
      if (line.account.type === "liability") {
        const net = line.credit.sub(line.debit);
        liabilities.set(key, (liabilities.get(key) || new Prisma.Decimal(0)).add(net));
      }
      if (line.account.type === "equity") {
        const net = line.credit.sub(line.debit);
        equity.set(key, (equity.get(key) || new Prisma.Decimal(0)).add(net));
      }
      if (line.account.type === "income") {
        const net = line.credit.sub(line.debit);
        income.set(key, (income.get(key) || new Prisma.Decimal(0)).add(net));
      }
      if (line.account.type === "expense") {
        const net = line.debit.sub(line.credit);
        expense.set(key, (expense.get(key) || new Prisma.Decimal(0)).add(net));
      }
    }

    const assetRows = Array.from(assets.entries()).map(([label, amount]) => ({ label, amount }));
    const liabilityRows = Array.from(liabilities.entries()).map(([label, amount]) => ({ label, amount }));
    const equityRows = Array.from(equity.entries()).map(([label, amount]) => ({ label, amount }));

    const totalAssets = assetRows.reduce((acc, r) => acc.add(r.amount), new Prisma.Decimal(0));
    const totalLiabilities = liabilityRows.reduce((acc, r) => acc.add(r.amount), new Prisma.Decimal(0));
    const totalEquity = equityRows.reduce((acc, r) => acc.add(r.amount), new Prisma.Decimal(0));
    const totalIncome = Array.from(income.values()).reduce((acc, v) => acc.add(v), new Prisma.Decimal(0));
    const totalExpense = Array.from(expense.values()).reduce((acc, v) => acc.add(v), new Prisma.Decimal(0));
    const netProfit = totalIncome.sub(totalExpense);
    const totalEquityWithProfit = totalEquity.add(netProfit);
    const balanced = totalAssets.equals(totalLiabilities.add(totalEquityWithProfit));

    return {
      assets: assetRows,
      liabilities: liabilityRows,
      equity: equityRows,
      totalAssets,
      totalLiabilities,
      totalEquity,
      netProfit,
      totalEquityWithProfit,
      balanced
    };
  }

  async partyAging(companyId: string, filters: PartyAgingFilters) {
    const asOf = filters.asOf
      || (filters.asOfBs ? resolveAdDate(undefined, filters.asOfBs).date : undefined)
      || filters.to
      || (filters.toBs ? resolveAdDate(undefined, filters.toBs).date : undefined)
      || new Date();
    const parties = await this.prisma.party.findMany({
      where: { companyId },
      select: { id: true, name: true },
      orderBy: [{ name: "asc" }, { id: "asc" }]
    });
    const results = await Promise.all(parties.map(async (party) => ({
      party,
      aging: await this.parties.aging({ companyId } as any, party.id, { asOf })
    })));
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
      unagedOpeningBalance: results.reduce((total, row) => total.add(row.aging[side].unagedOpeningBalance), zero()),
      controlBalance: results.reduce((total, row) => total.add(row.aging[side].controlBalance), zero())
    });
    const rows = results.map(({ party, aging }) => {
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
        receivable: aging.receivable,
        payable: aging.payable
      };
    });
    return { asOf: results[0]?.aging.asOf ?? asOf, rows, receivable: sumSide("receivable"), payable: sumSide("payable") };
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
            status: "posted",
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
        status: "posted",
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
    input: PartyAgingFilters & { report: string; format?: string; partyId?: string; accountId?: string },
    actorUserId: string
  ) {
    const filters = { from: input.from, to: input.to, fromBs: input.fromBs, toBs: input.toBs };
    const range = await this.resolveReportRange(companyId, filters);
    let data: any;
    let contentText = "";
    let contentType = "application/pdf";
    let format = input.format || "pdf";

    if (input.report === "trial-balance") {
      data = await this.trialBalance(companyId, filters);
      contentText =
        format === "csv" ? this.buildTrialBalanceCsv(data) : this.buildTrialBalanceText(data, range);
    } else if (input.report === "profit-loss") {
      data = await this.profitAndLoss(companyId, filters);
      contentText =
        format === "csv" ? this.buildProfitLossCsv(data) : this.buildProfitLossText(data, range);
    } else if (input.report === "balance-sheet") {
      data = await this.balanceSheet(companyId, filters);
      contentText =
        format === "csv" ? this.buildBalanceSheetCsv(data) : this.buildBalanceSheetText(data, range);
    } else if (input.report === "party-aging") {
      data = await this.partyAging(companyId, { ...filters, asOf: input.asOf, asOfBs: input.asOfBs });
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
        for (const row of data.rows || []) rows.push({ Code: row.accountCode, Account: row.accountName, Debit: Number(row.debit), Credit: Number(row.credit) });
        rows.push({ Code: "", Account: "Total", Debit: Number(data.totalDebit), Credit: Number(data.totalCredit) });
      } else if (input.report === "profit-loss") {
        for (const row of data.rows || []) {
          rows.push({
            Section: row.section,
            Group: row.groupName ?? "",
            Account: row.label,
            Amount: Number(row.amount)
          });
        }
        for (const [label, amount] of [
          ["Net Revenue", data.totalRevenue],
          ["Cost of Sales", data.costOfSales],
          ["Gross Profit", data.grossProfit],
          ["Operating Expenses", data.operatingExpenses],
          ["Operating Profit", data.operatingProfit],
          ["Other Income", data.otherIncome],
          ["Finance Costs", data.financeCosts],
          ["Profit Before Tax", data.profitBeforeTax],
          ["Income Tax Expense", data.incomeTax],
          ["Net Profit", data.netProfit]
        ]) {
          rows.push({ Section: "Summary", Group: "", Account: label, Amount: Number(amount) });
        }
      } else if (input.report === "balance-sheet") {
        for (const section of ["assets", "liabilities", "equity"] as const) {
          for (const row of data[section] || []) rows.push({ Section: section[0].toUpperCase() + section.slice(1), Account: row.label, Amount: Number(row.amount) });
        }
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
      contentBase64 = XLSX.write(workbook, { type: "base64", bookType: "xlsx" });
    } else if (format === "pdf") {
      const file = await encodeReportPdf("Lekhaly Report", contentText.split("\n"));
      contentBase64 = file.contentBase64;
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
      asOf: input.report === "party-aging" ? data.asOf.toISOString() : null,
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
        asOf: input.report === "party-aging" ? data.asOf.toISOString() : null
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
