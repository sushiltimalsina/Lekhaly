import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { VoucherType } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import type {
  AccountSummaryQuery, ForecastQuery, LedgerBook, LedgerBookExportQuery, LedgerBookQuery, ReportPageQuery,
  VoucherRegister, VoucherRegisterExportQuery, VoucherRegisterQuery
} from "./dto/operations-report.schemas";
import { encodeReportPdf } from "./report-pdf-export";
import { encodeReportTable } from "./report-table-export";
import { forecastWindow, trailingMean } from "./reporting-forecast";
import {
  accountingDateLabel, accountingDateWhere, postedVoucherWhere, reportingMetadata, resolveReportingPeriod
} from "./reporting-period";
import type { ReportingPeriod } from "./reporting-period";

const zero = new Prisma.Decimal(0);
const amounts = { debit: true, credit: true } as const;
const ledgerAccountSelect = {
  id: true, code: true, name: true, type: true, parentId: true, controlPurpose: true,
  isGroup: true, isPostable: true
} satisfies Prisma.ChartOfAccountSelect;
const sourceSelect = {
  id: true, voucherNumber: true, voucherDate: true, voucherDateBs: true, voucherType: true, status: true,
  referenceNo: true, memo: true, postedAt: true, voidedAt: true, reversalOfVoucherId: true,
  originalPurchaseId: true, vendorInvoiceNo: true,
  documentCurrency: true, documentExchangeRate: true,
  reversalOfVoucher: { select: { companyId: true, documentCurrency: true, documentExchangeRate: true } },
  invoice: { select: { id: true, companyId: true, invoiceNo: true, originalInvoiceId: true } },
  party: { select: { id: true, companyId: true, name: true } },
  reversals: { where: { status: "posted", voucherType: "reversal" }, select: { id: true, companyId: true } }
} satisfies Prisma.VoucherSelect;
type Source = Prisma.VoucherGetPayload<{ select: typeof sourceSelect }>;

const ledgerSort = [
  { voucher: { voucherDate: "asc" } }, { voucherId: "asc" }, { lineNo: "asc" }, { id: "asc" }
] satisfies Prisma.VoucherLineOrderByWithRelationInput[];

function paginate(query: ReportPageQuery, total: number) {
  return { page: query.page, pageSize: query.pageSize, total };
}

function windowFor(query: ReportPageQuery) {
  return { skip: (query.page - 1) * query.pageSize, take: query.pageSize };
}

type Movement = { debit: Prisma.Decimal | null; credit: Prisma.Decimal | null };
function net(movement?: Movement) {
  return (movement?.debit ?? zero).sub(movement?.credit ?? zero);
}

function sourceReference(source: Source, period: ReportingPeriod) {
  const { invoice, party, reversals, reversalOfVoucher, ...voucher } = source;
  const original = reversalOfVoucher?.companyId === period.companyId ? reversalOfVoucher : null;
  return {
    ...voucher,
    documentCurrency: original?.documentCurrency ?? voucher.documentCurrency ?? period.currency,
    documentExchangeRate: original?.documentExchangeRate ?? voucher.documentExchangeRate,
    accountingDate: accountingDateLabel(voucher.voucherDate, period.timezone),
    reversalVoucherId: reversals.find((entry) => entry.companyId === period.companyId)?.id ?? null,
    invoiceId: invoice?.companyId === period.companyId ? invoice.id : null,
    invoiceNumber: invoice?.companyId === period.companyId ? invoice.invoiceNo : null,
    originalInvoiceId: invoice?.companyId === period.companyId ? invoice.originalInvoiceId : null,
    partyId: party?.companyId === period.companyId ? party.id : null,
    partyName: party?.companyId === period.companyId ? party.name : null
  };
}

@Injectable()
export class OperationsReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async expenseForecast(companyId: string, query: ForecastQuery) {
    return this.prisma.$transaction(async (db) => {
      const company = await db.company.findUnique({ where: { id: companyId }, select: { timezone: true } });
      if (!company) throw new NotFoundException("Company not found");
      const window = forecastWindow(query, company.timezone);
      const period = await resolveReportingPeriod(db, companyId, { from: window.from, to: window.to });
      const expensePostings: Prisma.VoucherWhereInput = {
        ...postedVoucherWhere(companyId),
        NOT: [{ voucherType: "opening" }, { reversalOfVoucher: { voucherType: "opening" } }]
      };
      const actuals = await Promise.all(window.history.map(async ({ month, from, to }) => {
        const subperiod = await resolveReportingPeriod(db, companyId, { from, to });
        const aggregate = await db.voucherLine.aggregate({
          where: {
            companyId, account: { companyId, type: "expense", isGroup: false, isPostable: true },
            voucher: { AND: [expensePostings, accountingDateWhere(subperiod)] }
          },
          _sum: amounts, _count: { _all: true }
        });
        return { month, kind: "actual", netExpense: aggregate._count._all ? net(aggregate._sum) : null };
      }));
      const projected = trailingMean(actuals.map((row) => row.netExpense));
      return {
        metadata: reportingMetadata(period), method: "trailing-monthly-mean", available: projected !== null,
        reason: projected === null ? "Every history month needs a posted expense movement" : null,
        actuals, forecast: projected === null ? [] : window.projected.map((month) => ({
          month, kind: "forecast", netExpense: projected
        }))
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 20_000 });
  }

  async bankReconciliation(companyId: string, statementId: string, query: ReportPageQuery) {
    return this.prisma.$transaction(async (db) => {
      const statement = await db.bankStatement.findFirst({
        where: { id: statementId, companyId, bankAccount: { companyId, account: { companyId } } },
        select: { id: true, periodFrom: true, periodTo: true, openingBalance: true, closingBalance: true,
          bankAccount: { select: { id: true, bankName: true, accountId: true } } }
      });
      if (!statement) throw new NotFoundException("Bank statement not found");
      const dates = await resolveReportingPeriod(db, companyId, {
        from: statement.periodFrom.toISOString().slice(0, 10), to: statement.periodTo.toISOString().slice(0, 10)
      });
      const history = postedVoucherWhere(companyId);
      const lines = { companyId, statementId };
      const ledger = { companyId, accountId: statement.bankAccount.accountId };
      const [total, bankRows, movement, opening, inPeriod] = await Promise.all([
        db.bankStatementLine.count({ where: lines }),
        db.bankStatementLine.findMany({
          where: lines, ...windowFor(query), orderBy: [{ date: "asc" }, { id: "asc" }],
          select: { id: true, date: true, dateBs: true, description: true, debitCredit: true, amount: true,
            reference: true, currency: true, matchedVoucher: { select: { id: true, companyId: true } },
            matchedLine: { select: { id: true, companyId: true } } }
        }),
        db.bankStatementLine.groupBy({
          by: ["debitCredit", "currency"], where: lines, _sum: { amount: true }, _count: { _all: true }
        }),
        db.voucherLine.aggregate({
          where: { ...ledger, voucher: { AND: [history, accountingDateWhere(dates, true)] } }, _sum: amounts
        }),
        db.voucherLine.aggregate({
          where: { ...ledger, voucher: { AND: [history, accountingDateWhere(dates)] } }, _sum: amounts
        })
      ]);
      const comparable = movement.every((row) =>
        row.currency === dates.currency && ["debit", "credit"].includes(row.debitCredit));
      const ledgerOpening = net(opening._sum);
      const ledgerMovement = net(inPeriod._sum);
      const ledgerClosing = ledgerOpening.add(ledgerMovement);
      const bankMovement = comparable ? movement.reduce((sum, row) =>
        row.debitCredit === "credit" ? sum.add(row._sum.amount ?? zero) : sum.sub(row._sum.amount ?? zero), zero) : null;
      return {
        metadata: reportingMetadata(dates), statementId, bankAccount: statement.bankAccount,
        statement: { openingBalance: statement.openingBalance, closingBalance: statement.closingBalance,
          movement: bankMovement, arithmeticDifference: bankMovement === null ? null
            : statement.closingBalance.sub(statement.openingBalance.add(bankMovement)) },
        ledger: { openingBalance: ledgerOpening, movement: ledgerMovement, closingBalance: ledgerClosing },
        closingDifference: comparable && total > 0 ? statement.closingBalance.sub(ledgerClosing) : null,
        rows: bankRows.map(({ matchedVoucher, matchedLine, ...row }) => ({
          ...row, matchedVoucherId: matchedVoucher?.companyId === companyId ? matchedVoucher.id : null,
          matchedLineId: matchedLine?.companyId === companyId ? matchedLine.id : null
        })),
        statementMovementByCurrency: movement.map((row) => ({
          currency: row.currency, side: row.debitCredit, amount: row._sum.amount ?? zero, count: row._count._all
        })).sort((a, b) => a.currency.localeCompare(b.currency) || a.side.localeCompare(b.side)),
        pagination: paginate(query, total)
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }

  async ledgerBook(companyId: string, book: LedgerBook, query: LedgerBookQuery) {
    if (book === "account" && !query.accountId) throw new BadRequestException("accountId is required");
    return this.prisma.$transaction(async (db) => {
      const period = await resolveReportingPeriod(db, companyId, query);
      const accountScope: Prisma.ChartOfAccountWhereInput = {
        companyId, isGroup: false, isPostable: true,
        ...(book === "cash" || book === "bank" ? { controlPurpose: book } : {}),
        ...(book === "expense" ? { type: "expense" } : {})
      };
      if (query.accountId && !await db.chartOfAccount.findFirst({
        where: { ...accountScope, id: query.accountId }, select: { id: true }
      })) throw new NotFoundException("Report account not found");
      if (query.partyId && !await db.party.findFirst({
        where: { id: query.partyId, companyId }, select: { id: true }
      })) throw new NotFoundException("Party not found");

      const scope = { companyId, accountId: query.accountId, partyId: query.partyId, account: accountScope };
      const history = postedVoucherWhere(companyId);
      const search = query.q?.trim();
      const where: Prisma.VoucherLineWhereInput = {
        ...scope,
        voucher: { AND: [history, accountingDateWhere(period)] },
        ...(search ? { OR: [
          { description: { contains: search, mode: "insensitive" } },
          { account: { OR: [
            { code: { contains: search, mode: "insensitive" } },
            { name: { contains: search, mode: "insensitive" } }
          ] } },
          { party: { name: { contains: search, mode: "insensitive" } } },
          { voucher: { OR: [
            { voucherNumber: { contains: search, mode: "insensitive" } },
            { referenceNo: { contains: search, mode: "insensitive" } },
            { memo: { contains: search, mode: "insensitive" } }
          ] } }
        ] } : {})
      };
      const [lines, total, opening, movement] = await Promise.all([
        db.voucherLine.findMany({
          where, orderBy: ledgerSort, ...windowFor(query),
          include: { account: { select: ledgerAccountSelect }, voucher: { select: sourceSelect },
            party: { select: { companyId: true, id: true, name: true } } }
        }),
        db.voucherLine.count({ where }),
        period.start && db.voucherLine.aggregate({
          where: { ...scope, voucher: { AND: [history, accountingDateWhere(period, true)] } }, _sum: amounts
        }),
        db.voucherLine.aggregate({ where, _sum: amounts })
      ]);

      const openingBalance = net(opening ? opening._sum : undefined);
      let running = openingBalance;
      const first = lines[0];
      if (query.page > 1 && first) {
        const prior = await db.voucherLine.aggregate({
          where: { AND: [where, { OR: [
            { voucher: { voucherDate: { lt: first.voucher.voucherDate } } },
            { voucher: { voucherDate: first.voucher.voucherDate }, voucherId: { lt: first.voucherId } },
            { voucherId: first.voucherId, lineNo: { lt: first.lineNo } },
            { voucherId: first.voucherId, lineNo: first.lineNo, id: { lt: first.id } }
          ] }] },
          _sum: amounts
        });
        running = running.add(net(prior._sum));
      }
      const rows = lines.map(({ voucher, party, ...line }) => {
        running = running.add(line.debit).sub(line.credit);
        return {
          id: line.id, lineNo: line.lineNo, account: line.account, description: line.description,
          debit: line.debit, credit: line.credit, runningBalance: running,
          party: party?.companyId === companyId ? { id: party.id, name: party.name } : null,
          source: sourceReference(voucher, period)
        };
      });
      return {
        metadata: reportingMetadata(period), book, accountId: query.accountId ?? null, partyId: query.partyId ?? null,
        rows, pagination: paginate(query, total),
        totals: { openingBalance, debit: movement._sum.debit ?? zero, credit: movement._sum.credit ?? zero,
          closingBalance: openingBalance.add(net(movement._sum)) }
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }

  async exportLedgerBook(
    companyId: string,
    book: LedgerBook,
    query: Omit<LedgerBookExportQuery, "format">,
    format: "csv" | "xlsx" | "pdf"
  ) {
    if (book === "account" && !query.accountId) throw new BadRequestException("accountId is required");
    const report = await this.prisma.$transaction(async (db) => {
      const period = await resolveReportingPeriod(db, companyId, query);
      const accountScope: Prisma.ChartOfAccountWhereInput = {
        companyId, isGroup: false, isPostable: true,
        ...(book === "cash" || book === "bank" ? { controlPurpose: book } : {}),
        ...(book === "expense" ? { type: "expense" } : {})
      };
      if (query.accountId && !await db.chartOfAccount.findFirst({
        where: { ...accountScope, id: query.accountId }, select: { id: true }
      })) throw new NotFoundException("Report account not found");
      if (query.partyId && !await db.party.findFirst({
        where: { id: query.partyId, companyId }, select: { id: true }
      })) throw new NotFoundException("Party not found");

      const scope = { companyId, accountId: query.accountId, partyId: query.partyId, account: accountScope };
      const history = postedVoucherWhere(companyId);
      const search = query.q?.trim();
      const where: Prisma.VoucherLineWhereInput = {
        ...scope,
        voucher: { AND: [history, accountingDateWhere(period)] },
        ...(search ? { OR: [
          { description: { contains: search, mode: "insensitive" } },
          { account: { OR: [
            { code: { contains: search, mode: "insensitive" } },
            { name: { contains: search, mode: "insensitive" } }
          ] } },
          { party: { name: { contains: search, mode: "insensitive" } } },
          { voucher: { OR: [
            { voucherNumber: { contains: search, mode: "insensitive" } },
            { referenceNo: { contains: search, mode: "insensitive" } },
            { memo: { contains: search, mode: "insensitive" } }
          ] } }
        ] } : {})
      };
      const [lines, opening, movement] = await Promise.all([
        db.voucherLine.findMany({
          where, orderBy: ledgerSort,
          include: { account: { select: ledgerAccountSelect }, voucher: { select: sourceSelect },
            party: { select: { companyId: true, id: true, name: true } } }
        }),
        period.start && db.voucherLine.aggregate({
          where: { ...scope, voucher: { AND: [history, accountingDateWhere(period, true)] } }, _sum: amounts
        }),
        db.voucherLine.aggregate({ where, _sum: amounts })
      ]);
      const openingBalance = net(opening ? opening._sum : undefined);
      let running = openingBalance;
      const rows = lines.map(({ voucher, party, ...line }) => {
        running = running.add(line.debit).sub(line.credit);
        return {
          date: sourceReference(voucher, period).accountingDate,
          voucherNumber: voucher.voucherNumber ?? "",
          voucherType: voucher.voucherType,
          status: voucher.status,
          accountCode: line.account.code,
          accountName: line.account.name,
          partyName: party?.companyId === companyId ? party.name : "",
          description: line.description ?? "",
          debit: line.debit,
          credit: line.credit,
          runningBalance: running
        };
      });
      return {
        metadata: reportingMetadata(period), openingBalance,
        debit: movement._sum.debit ?? zero, credit: movement._sum.credit ?? zero,
        closingBalance: openingBalance.add(net(movement._sum)), rows
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 120_000 });

    const table: Array<Array<string | Prisma.Decimal | null>> = [
      ["Report", `${book === "general" ? "General Ledger" : `${book[0].toUpperCase()}${book.slice(1)} Book`}`],
      ["Company", report.metadata.companyName],
      ["From", report.metadata.from ?? "Open"],
      ["To", report.metadata.to ?? "Current"],
      ["Opening balance", report.openingBalance],
      ["Debit", report.debit],
      ["Credit", report.credit],
      ["Closing balance", report.closingBalance],
      ["Accounting date", "Voucher", "Type", "Status", "Account code", "Account", "Party", "Description", "Debit", "Credit", "Running balance"],
      ...report.rows.map((row) => [
        row.date, row.voucherNumber, row.voucherType, row.status, row.accountCode, row.accountName, row.partyName,
        row.description, row.debit, row.credit, row.runningBalance
      ])
    ];
    const fileName = `${book}-ledger-${report.metadata.to ?? "current"}.${format}`;
    if (format === "pdf") {
      const lines = table.map((row) => row.map((cell) =>
        cell instanceof Prisma.Decimal ? cell.toFixed(2) : String(cell ?? "")
      ).join(" | "));
      return {
        report: "ledger-book", format, fileName, metadata: report.metadata,
        ...(await encodeReportPdf(table[0][1] as string, lines, "landscape"))
      };
    }
    return {
      report: "ledger-book", format, fileName, metadata: report.metadata,
      ...encodeReportTable(format, table, "Ledger Book")
    };
  }

  async accountSummary(companyId: string, query: AccountSummaryQuery, mode: "groups" | "opening" | "cash-bank") {
    return this.prisma.$transaction(async (db) => {
      const period = await resolveReportingPeriod(db, companyId, query);
      const history = postedVoucherWhere(companyId);
      const where = {
        companyId,
        account: {
          companyId, isGroup: false, isPostable: true,
          ...(mode === "cash-bank" ? { controlPurpose: { in: ["cash", "bank"] as ("cash" | "bank")[] } } : {})
        }
      };
      const [accounts, opening, movements] = await Promise.all([
        db.chartOfAccount.findMany({ where: { companyId }, select: ledgerAccountSelect, orderBy: { code: "asc" } }),
        period.start ? db.voucherLine.groupBy({
          by: ["accountId"], where: { ...where, voucher: { AND: [history, accountingDateWhere(period, true)] } }, _sum: amounts
        }) : [],
        mode !== "opening" ? db.voucherLine.groupBy({
          by: ["accountId"], where: { ...where, voucher: { AND: [history, accountingDateWhere(period)] } }, _sum: amounts
        }) : []
      ]);
      const accountById = new Map(accounts.map((account) => [account.id, account]));
      const group = query.groupId ? accountById.get(query.groupId) : undefined;
      if (query.groupId && !group?.isGroup) throw new NotFoundException("Account group not found");
      const openingByAccount = new Map(opening.map((row) => [row.accountId, row._sum]));
      const movementsByAccount = new Map(movements.map((row) => [row.accountId, row._sum]));
      const balances = new Map<string, { openingBalance: Prisma.Decimal; debit: Prisma.Decimal; credit: Prisma.Decimal }>();
      const empty = () => ({ openingBalance: zero, debit: zero, credit: zero });
      const accumulate = (id: string, amount: ReturnType<typeof empty>) => {
        const current = balances.get(id) ?? empty();
        balances.set(id, {
          openingBalance: current.openingBalance.add(amount.openingBalance),
          debit: current.debit.add(amount.debit), credit: current.credit.add(amount.credit)
        });
      };
      for (const account of accounts) {
        if (account.isGroup || !account.isPostable) continue;
        if (mode === "cash-bank" && account.controlPurpose !== "cash" && account.controlPurpose !== "bank") continue;
        const movement = movementsByAccount.get(account.id);
        const amount = { openingBalance: net(openingByAccount.get(account.id)),
          debit: movement?.debit ?? zero, credit: movement?.credit ?? zero };
        accumulate(account.id, amount);
        if (mode !== "groups") continue;
        const seen = new Set([account.id]);
        let parentId = account.parentId;
        while (parentId && !seen.has(parentId) && accountById.has(parentId)) {
          seen.add(parentId);
          accumulate(parentId, amount);
          parentId = accountById.get(parentId)!.parentId;
        }
      }
      const selected = accounts.filter((account) => mode === "groups"
        ? account.parentId === (group?.id ?? null)
        : !account.isGroup && balances.has(account.id));
      const allRows = selected.map((account) => {
        const balance = balances.get(account.id) ?? empty();
        return { account, ...balance, closingBalance: balance.openingBalance.add(balance.debit).sub(balance.credit) };
      });
      const total = allRows.reduce((sum, row) => ({
        openingBalance: sum.openingBalance.add(row.openingBalance),
        debit: sum.debit.add(row.debit), credit: sum.credit.add(row.credit)
      }), empty());
      const { skip, take } = windowFor(query);
      return {
        metadata: reportingMetadata(period), mode, groupId: group?.id ?? null,
        rows: allRows.slice(skip, skip + take), pagination: paginate(query, allRows.length),
        totals: { ...total, closingBalance: total.openingBalance.add(total.debit).sub(total.credit) }
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }

  async voucherRegister(companyId: string, register: VoucherRegister, query: VoucherRegisterQuery) {
    return this.prisma.$transaction(async (db) => {
      const period = await resolveReportingPeriod(db, companyId, query);
      if (query.partyId && !await db.party.findFirst({
        where: { companyId, id: query.partyId }, select: { id: true }
      })) throw new NotFoundException("Party not found");
      const typeByRegister: Partial<Record<VoucherRegister, VoucherType>> = {
        journal: "journal", payment: "payment", receipt: "receipt", contra: "contra", reversal: "reversal"
      };
      const voucherType = typeByRegister[register];
      const history: Prisma.VoucherWhereInput = register === "unposted"
        ? { status: { in: ["draft", "pending_post"] }, postedAt: null }
        : postedVoucherWhere(companyId);
      const foreignSource: Prisma.VoucherWhereInput = {
        companyId, voucherType: { not: "reversal" },
        documentCurrency: { not: period.currency }
      };
      const foreign: Prisma.VoucherWhereInput[] = register === "foreign-currency"
        ? [{ OR: [foreignSource, { voucherType: "reversal", reversalOfVoucher: foreignSource }] }]
        : register === "exchange-rate-history" ? [foreignSource] : [];
      const where: Prisma.VoucherWhereInput = {
        companyId, partyId: query.partyId, voucherType,
        status: register === "voided" ? "void" : undefined,
        AND: [history, accountingDateWhere(period), ...foreign,
          ...(query.q?.trim() ? [{ OR: [
            { voucherNumber: { contains: query.q.trim(), mode: "insensitive" as const } },
            { referenceNo: { contains: query.q.trim(), mode: "insensitive" as const } },
            { memo: { contains: query.q.trim(), mode: "insensitive" as const } },
            { party: { name: { contains: query.q.trim(), mode: "insensitive" as const } } }
          ] }] : [])
        ]
      };
      const [vouchers, total, totals] = await Promise.all([
        db.voucher.findMany({
          where, orderBy: [{ voucherDate: "asc" }, { id: "asc" }], ...windowFor(query), select: sourceSelect
        }),
        db.voucher.count({ where }),
        db.voucherLine.aggregate({ where: { companyId, account: { companyId }, voucher: where }, _sum: amounts })
      ]);
      const sums = vouchers.length ? await db.voucherLine.groupBy({
        by: ["voucherId"],
        where: { companyId, account: { companyId }, voucherId: { in: vouchers.map((voucher) => voucher.id) } },
        _sum: amounts
      }) : [];
      const sumsByVoucher = new Map(sums.map((summary) => [summary.voucherId, summary._sum]));
      return {
        metadata: reportingMetadata(period), register, pagination: paginate(query, total),
        rows: vouchers.map((voucher) => ({
          ...sourceReference(voucher, period),
          debit: sumsByVoucher.get(voucher.id)?.debit ?? zero,
          credit: sumsByVoucher.get(voucher.id)?.credit ?? zero
        })),
        totals: { debit: totals._sum.debit ?? zero, credit: totals._sum.credit ?? zero }
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }

  async exportDayBook(
    companyId: string,
    query: Omit<VoucherRegisterExportQuery, "format">,
    format: "csv" | "xlsx" | "pdf"
  ) {
    const report = await this.prisma.$transaction(async (db) => {
      const period = await resolveReportingPeriod(db, companyId, query);
      if (query.partyId && !await db.party.findFirst({
        where: { companyId, id: query.partyId }, select: { id: true }
      })) throw new NotFoundException("Party not found");
      const where: Prisma.VoucherWhereInput = {
        companyId, partyId: query.partyId,
        AND: [postedVoucherWhere(companyId), accountingDateWhere(period),
          ...(query.q?.trim() ? [{ OR: [
            { voucherNumber: { contains: query.q.trim(), mode: "insensitive" as const } },
            { referenceNo: { contains: query.q.trim(), mode: "insensitive" as const } },
            { memo: { contains: query.q.trim(), mode: "insensitive" as const } },
            { party: { name: { contains: query.q.trim(), mode: "insensitive" as const } } }
          ] }] : [])
        ]
      };
      const [vouchers, totals] = await Promise.all([
        db.voucher.findMany({ where, orderBy: [{ voucherDate: "asc" }, { id: "asc" }], select: sourceSelect }),
        db.voucherLine.aggregate({ where: { companyId, account: { companyId }, voucher: where }, _sum: amounts })
      ]);
      const sums = vouchers.length ? await db.voucherLine.groupBy({
        by: ["voucherId"],
        where: { companyId, account: { companyId }, voucherId: { in: vouchers.map((voucher) => voucher.id) } },
        _sum: amounts
      }) : [];
      const sumsByVoucher = new Map(sums.map((summary) => [summary.voucherId, summary._sum]));
      return {
        metadata: reportingMetadata(period),
        debit: totals._sum.debit ?? zero, credit: totals._sum.credit ?? zero,
        rows: vouchers.map((voucher) => ({
          source: sourceReference(voucher, period),
          debit: sumsByVoucher.get(voucher.id)?.debit ?? zero,
          credit: sumsByVoucher.get(voucher.id)?.credit ?? zero
        }))
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 120_000 });
    const table: Array<Array<string | Prisma.Decimal | null>> = [
      ["Report", "Day Book"], ["Company", report.metadata.companyName],
      ["From", report.metadata.from ?? "Open"], ["To", report.metadata.to ?? "Current"],
      ["Debit", report.debit], ["Credit", report.credit],
      ["Accounting date", "Voucher", "Type", "Status", "Party", "Debit", "Credit"],
      ...report.rows.map(({ source, debit, credit }) => [
        source.accountingDate, source.voucherNumber ?? "", source.voucherType, source.status,
        source.partyName ?? "", debit, credit
      ])
    ];
    const fileName = `day-book-${report.metadata.to ?? "current"}.${format}`;
    if (format === "pdf") {
      const lines = table.map((row) => row.map((cell) =>
        cell instanceof Prisma.Decimal ? cell.toFixed(2) : String(cell ?? "")
      ).join(" | "));
      return {
        report: "day-book", format, fileName, metadata: report.metadata,
        ...(await encodeReportPdf("Day Book", lines, "landscape"))
      };
    }
    return {
      report: "day-book", format, fileName, metadata: report.metadata,
      ...encodeReportTable(format, table, "Day Book")
    };
  }
}
