import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import type { ReportingPeriodQuery } from "./dto/operations-report.schemas";
import { accountingDateWhere, postedVoucherWhere, reportingMetadata, resolveReportingPeriod } from "./reporting-period";

const zero = new Prisma.Decimal(0);

@Injectable()
export class VatReconciliationReportService {
  constructor(private readonly prisma: PrismaService) {}

  async run(companyId: string, query: ReportingPeriodQuery) {
    return this.prisma.$transaction(async (db) => {
      const period = await resolveReportingPeriod(db, companyId, query);
      const history = postedVoucherWhere(companyId);
      const movement = { AND: [history, accountingDateWhere(period)] };
      const original = { companyId, voucherType: { not: "reversal" as const }, AND: [history] };
      const [posted, reversed, accounts, taxCodes] = await Promise.all([
        db.vatRegisterLine.groupBy({
          by: ["type"], where: { companyId, voucher: { ...original, AND: [history, accountingDateWhere(period)] } },
          _sum: { taxableAmount: true, vatAmount: true }, _count: { _all: true }
        }),
        db.vatRegisterLine.groupBy({
          by: ["type"], where: { companyId, voucher: {
            ...original, reversals: { some: { voucherType: "reversal", AND: [movement] } }
          } },
          _sum: { taxableAmount: true, vatAmount: true }, _count: { _all: true }
        }),
        db.chartOfAccount.findMany({
          where: { companyId, OR: [{ code: { in: ["1122", "3112"] } },
            { inputTaxCodes: { some: { companyId } } }, { outputTaxCodes: { some: { companyId } } }] },
          select: { id: true, code: true, name: true }
        }),
        db.taxCode.findMany({ where: { companyId }, select: { inputTaxAccountId: true, outputTaxAccountId: true } })
      ]);
      const inputIds = new Set(taxCodes.flatMap((code) => code.inputTaxAccountId ? [code.inputTaxAccountId] : []));
      const outputIds = new Set(taxCodes.flatMap((code) => code.outputTaxAccountId ? [code.outputTaxAccountId] : []));
      const grouped = accounts.length ? await db.voucherLine.groupBy({
        by: ["accountId"], where: { companyId, accountId: { in: accounts.map((account) => account.id) }, voucher: movement },
        _sum: { debit: true, credit: true }
      }) : [];
      const sums = new Map(grouped.map((row) => [row.accountId, row._sum]));
      const rows = accounts.map((account) => {
        const input = inputIds.has(account.id) || account.code === "1122";
        const output = outputIds.has(account.id) || account.code === "3112";
        const debit = sums.get(account.id)?.debit ?? zero;
        const credit = sums.get(account.id)?.credit ?? zero;
        return { account, role: input && output ? "ambiguous" : input ? "input" : "output", debit, credit };
      }).sort((a, b) => a.account.code.localeCompare(b.account.code));
      const totals = (type: "sales" | "purchase") => {
        const side = type === "sales" ? "output" : "input";
        const source = posted.find((row) => row.type === type);
        const reversal = reversed.find((row) => row.type === type);
        const registerVat = (source?._sum.vatAmount ?? zero).sub(reversal?._sum.vatAmount ?? zero);
        const ledgerVat = rows.filter((row) => row.role === side).reduce((sum, row) =>
          sum.add(side === "input" ? row.debit.sub(row.credit) : row.credit.sub(row.debit)), zero);
        return {
          registerVat, ledgerVat, difference: ledgerVat.sub(registerVat), registerRows: source?._count._all ?? 0,
          reversalRows: reversal?._count._all ?? 0,
          taxableAmountAcrossTaxCodes: (source?._sum.taxableAmount ?? zero).sub(reversal?._sum.taxableAmount ?? zero)
        };
      };
      const sales = totals("sales");
      const purchases = totals("purchase");
      return {
        metadata: reportingMetadata(period), basis: "accounting", sales, purchases, rows,
        reconciled: sales.difference.isZero() && purchases.difference.isZero() && rows.every((row) => row.role !== "ambiguous"),
        ambiguousAccountCount: rows.filter((row) => row.role === "ambiguous").length
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }
}
