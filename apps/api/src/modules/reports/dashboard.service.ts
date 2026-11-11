import { Injectable } from "@nestjs/common";
import { Prisma, VoucherType } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import { bsFiscalYearRange, getCurrentBsDate, adToBsDate, bsToAdDate, parseBsDate } from "../../common/date/nepali-date";

@Injectable()
export class DashboardService {
  constructor(private prisma: PrismaService) {}

  async getStats(companyId: string, calendar: "AD" | "BS" = "BS") {
    const company = await this.prisma.company.findUnique({ where: { id: companyId } });
    if (!company) throw new Error("Company not found");

    const now = new Date();
    let curStart, curEnd, prevStart, prevEnd;

    if (calendar === "BS") {
      const { year, month } = parseBsDate(adToBsDate(now));
      
      // Current BS Month
      curStart = bsToAdDate(`${year}-${month.toString().padStart(2, '0')}-01`);
      curEnd = now;

      // Previous BS Month
      let pYear = year;
      let pMonth = month - 1;
      if (pMonth === 0) {
        pMonth = 12;
        pYear -= 1;
      }
      prevStart = bsToAdDate(`${pYear}-${pMonth.toString().padStart(2, '0')}-01`);
      // Last day of previous month is the day before the start of the current month
      prevEnd = new Date(curStart.getTime() - 1);
    } else {
      // Current Gregorian Month
      curStart = new Date(now.getFullYear(), now.getMonth(), 1);
      curEnd = now;

      // Previous Gregorian Month
      prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      prevEnd = new Date(now.getFullYear(), now.getMonth(), 0);
    }

    const controlAccounts = await this.getControlAccountIds(companyId);
    const [curData, prevData] = await Promise.all([
      this.getPeriodSummary(companyId, curStart, curEnd, controlAccounts),
      this.getPeriodSummary(companyId, prevStart, prevEnd, controlAccounts)
    ]);

    // Calculate Trends
    const calcTrend = (cur: Prisma.Decimal, prev: Prisma.Decimal) => {
      if (prev.isZero()) return cur.isZero() ? 0 : 100;
      return cur.sub(prev).div(prev).mul(100).toNumber();
    };

    // Current Balances (Snapshot - ignores periods)
    const snapshot = await this.getCurrentBalances(companyId, controlAccounts);

    // Recent Activity with amounts
    const recentVouchers = await this.prisma.voucher.findMany({
      where: { companyId, status: "posted" },
      orderBy: { postedAt: "desc" },
      take: 6,
      include: { 
        party: true,
        invoice: { select: { id: true, invoiceNo: true } },
        lines: { select: { debit: true, credit: true } }
      }
    });

    const recentActivity = recentVouchers.map(v => {
      const amount = v.lines.reduce((sum, l) => {
        return sum.add(l.debit);
      }, new Prisma.Decimal(0));

      return {
        id: v.id,
        invoiceId: v.invoice?.id,
        invoiceNumber: v.invoice?.invoiceNo,
        partyId: v.partyId,
        type: v.voucherType,
        number: v.voucherNumber,
        partyName: v.party?.name || (v.memo ? v.memo.substring(0, 20) : "Multiple Accounts"),
        amount: amount.toNumber(),
        date: v.voucherDate
      };
    });

    const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
    const [todaySales, todayCollections, overdueInvoices] = await Promise.all([
      this.prisma.invoice.aggregate({
        where: {
          companyId,
          type: "sales",
          status: "posted",
          date: { gte: dayStart, lt: dayEnd }
        },
        _sum: { total: true }
      }),
      this.prisma.voucherLine.aggregate({
        where: {
          companyId,
          voucher: {
            companyId,
            status: "posted",
            voucherType: VoucherType.receipt,
            voucherDate: { gte: dayStart, lt: dayEnd }
          }
        },
        _sum: { debit: true }
      }),
      this.prisma.invoice.findMany({
        where: {
          companyId,
          type: "sales",
          status: "posted",
          dueDate: { lt: dayStart }
        },
        select: { partyId: true, total: true },
        orderBy: { dueDate: "asc" }
      })
    ]);

    const overduePartyIds = Array.from(new Set(overdueInvoices.map((invoice) => invoice.partyId)));
    const overdueLines = overduePartyIds.length
      ? await this.prisma.voucherLine.findMany({
          where: {
            companyId,
            accountId: { in: Array.from(controlAccounts.receivables) },
            partyId: { in: overduePartyIds },
            voucher: { status: "posted" }
          },
          select: { partyId: true, debit: true, credit: true }
        })
      : [];
    const partyBalances = new Map<string, Prisma.Decimal>();
    for (const line of overdueLines) {
      if (!line.partyId) continue;
      const current = partyBalances.get(line.partyId) ?? new Prisma.Decimal(0);
      partyBalances.set(line.partyId, current.add(line.debit).sub(line.credit));
    }

    const overdueTotals = new Map<string, Prisma.Decimal>();
    for (const invoice of overdueInvoices) {
      const current = overdueTotals.get(invoice.partyId) ?? new Prisma.Decimal(0);
      overdueTotals.set(invoice.partyId, current.add(invoice.total));
    }
    const allOverdueCustomers = Array.from(overdueTotals.entries())
      .map(([partyId, due]) => ({
        partyId,
        amount: Prisma.Decimal.min(due, Prisma.Decimal.max(partyBalances.get(partyId) ?? new Prisma.Decimal(0), new Prisma.Decimal(0)))
      }))
      .filter((party) => party.amount.gt(0))
      .sort((a, b) => b.amount.sub(a.amount).toNumber());
    const overdueReceivables = allOverdueCustomers.reduce((sum, party) => sum.add(party.amount), new Prisma.Decimal(0));
    const overdueCustomers = allOverdueCustomers.slice(0, 5);
    const overdueParties = overdueCustomers.length
      ? await this.prisma.party.findMany({
          where: { companyId, id: { in: overdueCustomers.map((party) => party.partyId) } },
          select: { id: true, name: true }
        })
      : [];
    const overduePartyNames = new Map(overdueParties.map((party) => [party.id, party.name]));

    // Health Ratios
    const quickRatio = prevData.payables.isZero() ? 0 : snapshot.cashAtHand.add(snapshot.receivables).div(prevData.payables).toNumber();
    
    // Expenses for last 3 months for burn rate
    const threeMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 3, 1);
    const threeMonthExpenses = await this.prisma.voucherLine.aggregate({
        where: {
            companyId,
            account: { type: "expense" },
            voucher: { status: "posted", voucherDate: { gte: threeMonthsAgo } }
        },
        _sum: { debit: true, credit: true }
    });
    const totalExp = (threeMonthExpenses._sum.debit || new Prisma.Decimal(0)).sub(threeMonthExpenses._sum.credit || new Prisma.Decimal(0));
    const burnRate = totalExp.div(3);
    const runway = burnRate.isZero() ? 99 : snapshot.cashAtHand.div(burnRate).toNumber();

    return {
      revenue: curData.revenue.toNumber(),
      expenses: curData.expenses.toNumber(),
      revenueTrend: calcTrend(curData.revenue, prevData.revenue),
      
      receivables: snapshot.receivables.toNumber(),
      receivablesTrend: calcTrend(snapshot.receivables, prevData.receivables),
      
      payables: snapshot.payables.toNumber(),
      payablesTrend: calcTrend(snapshot.payables, prevData.payables),
      
      cashAtHand: snapshot.cashAtHand.toNumber(),
      cashTrend: calcTrend(snapshot.cashAtHand, prevData.cash),

      quickRatio: Number(quickRatio.toFixed(1)),
      burnRate: burnRate.toNumber(),
      runway: Math.round(runway),
      todaySales: Number(todaySales._sum.total || 0),
      todayCollections: Number(todayCollections._sum.debit || 0),
      overdueReceivables: overdueReceivables.toNumber(),
      overdueCustomers: overdueCustomers.map((party) => ({
        id: party.partyId,
        name: overduePartyNames.get(party.partyId) || "Customer",
        amount: party.amount.toNumber()
      })),
      recentActivity
    };
  }

  private async getControlAccountIds(companyId: string) {
    const [defaultAccounts, parties] = await Promise.all([
      this.prisma.chartOfAccount.findMany({
        where: { companyId, code: { in: ["1121", "3111"] } },
        select: { id: true, code: true }
      }),
      this.prisma.party.findMany({
        where: { companyId },
        select: { receivableAccountId: true, payableAccountId: true }
      })
    ]);

    const receivables = new Set<string>();
    const payables = new Set<string>();
    for (const account of defaultAccounts) {
      if (account.code === "1121") receivables.add(account.id);
      if (account.code === "3111") payables.add(account.id);
    }
    for (const party of parties) {
      if (party.receivableAccountId) receivables.add(party.receivableAccountId);
      if (party.payableAccountId) payables.add(party.payableAccountId);
    }
    return { receivables, payables };
  }

  private async getPeriodSummary(
    companyId: string,
    start: Date,
    end: Date,
    controlAccounts: { receivables: Set<string>; payables: Set<string> }
  ) {
    const lines = await this.prisma.voucherLine.findMany({
      where: {
        companyId,
        voucher: { status: "posted", voucherDate: { gte: start, lte: end } }
      },
      include: { account: true }
    });

    let revenue = new Prisma.Decimal(0);
    let expenses = new Prisma.Decimal(0);
    let receivables = new Prisma.Decimal(0);
    let payables = new Prisma.Decimal(0);
    let cash = new Prisma.Decimal(0);

    for (const line of lines) {
      const val = line.debit.sub(line.credit);
      const absVal = line.credit.sub(line.debit);

      if (line.account.type === "income") revenue = revenue.add(absVal);
      if (line.account.type === "expense") expenses = expenses.add(val);
      
      if (line.account.type === "asset") {
          if (controlAccounts.receivables.has(line.accountId)) receivables = receivables.add(val);
          if (line.account.code.startsWith("10") || line.account.code === "1111" || line.account.code === "1112") cash = cash.add(val);
      }
      if (line.account.type === "liability") {
          if (controlAccounts.payables.has(line.accountId)) payables = payables.add(absVal);
      }
    }

    return { revenue, expenses, receivables, payables, cash };
  }

  private async getCurrentBalances(
    companyId: string,
    controlAccounts: { receivables: Set<string>; payables: Set<string> }
  ) {
    const lines = await this.prisma.voucherLine.findMany({
      where: {
        companyId,
        account: { type: { in: ["asset", "liability"] } },
        voucher: { status: "posted" }
      },
      include: { account: true }
    });

    let receivables = new Prisma.Decimal(0);
    let payables = new Prisma.Decimal(0);
    let cashAtHand = new Prisma.Decimal(0);
    const partyBalances = new Map<string, Prisma.Decimal>();

    for (const line of lines) {
       const debitBalance = line.debit.sub(line.credit);
       const isControlAccount = controlAccounts.receivables.has(line.accountId) ||
         controlAccounts.payables.has(line.accountId);

       if (line.account.type === "asset") {
           if (line.account.code.startsWith("10") || line.account.code === "1111" || line.account.code === "1112") cashAtHand = cashAtHand.add(debitBalance);
       }

       if (isControlAccount) {
           const balanceKey = line.partyId ?? `account:${line.accountId}`;
           partyBalances.set(balanceKey, (partyBalances.get(balanceKey) ?? new Prisma.Decimal(0)).add(debitBalance));
       }
    }

    for (const balance of partyBalances.values()) {
      if (balance.greaterThan(0)) receivables = receivables.add(balance);
      if (balance.lessThan(0)) payables = payables.add(balance.abs());
    }

    return { receivables, payables, cashAtHand };
  }

  async getChartData(companyId: string) {
    const today = new Date();
    const months = [];
    for (let i = 5; i >= 0; i--) {
        const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
        months.push({
            name: d.toLocaleString('default', { month: 'short' }),
            start: new Date(d.getFullYear(), d.getMonth(), 1),
            end: new Date(d.getFullYear(), d.getMonth() + 1, 0),
            revenue: new Prisma.Decimal(0),
            expense: new Prisma.Decimal(0)
        });
    }

    const lines = await this.prisma.voucherLine.findMany({
      where: {
        companyId,
        account: { type: { in: ["income", "expense"] } },
        voucher: { status: "posted", voucherDate: { gte: months[0].start } }
      },
      include: { account: true, voucher: true }
    });

    for (const line of lines) {
        const month = months.find(m => line.voucher.voucherDate >= m.start && line.voucher.voucherDate <= m.end);
        if (!month) continue;

        if (line.account.type === "income") {
            month.revenue = month.revenue.add(line.credit.sub(line.debit));
        } else {
            month.expense = month.expense.add(line.debit.sub(line.credit));
        }
    }

    return months.map(m => ({
        name: m.name,
        revenue: m.revenue,
        expense: m.expense
      }));
  }
}
