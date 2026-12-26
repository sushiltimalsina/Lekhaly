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
      const original = { companyId, voucherType: { not: "reversal" as const } };
      const [posted, reversed, taxCodes, registerMappings] = await Promise.all([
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
        db.taxCode.findMany({ where: { companyId }, select: { id: true, inputTaxAccountId: true, outputTaxAccountId: true } }),
        db.vatRegisterLine.findMany({
          where: { companyId, voucher: { companyId, AND: [history, accountingDateWhere(period)] } },
          select: { taxCodeId: true, inputTaxAccountIdSnapshot: true, outputTaxAccountIdSnapshot: true }
        })
      ]);
      const currentCodes = new Map(taxCodes.map((code) => [code.id, code]));
      const inputIds = new Set(taxCodes.flatMap((code) => code.inputTaxAccountId ? [code.inputTaxAccountId] : []));
      const outputIds = new Set(taxCodes.flatMap((code) => code.outputTaxAccountId ? [code.outputTaxAccountId] : []));
      for (const row of registerMappings) {
        const current = row.taxCodeId ? currentCodes.get(row.taxCodeId) : undefined;
        const inputAccount = row.inputTaxAccountIdSnapshot ?? current?.inputTaxAccountId;
        const outputAccount = row.outputTaxAccountIdSnapshot ?? current?.outputTaxAccountId;
        if (inputAccount) inputIds.add(inputAccount);
        if (outputAccount) outputIds.add(outputAccount);
      }
      const mappedIds = [...new Set([...inputIds, ...outputIds])];
      const accounts = await db.chartOfAccount.findMany({
        where: { companyId, OR: [{ code: { in: ["1122", "3112"] } }, { id: { in: mappedIds } }] },
        select: { id: true, code: true, name: true }
      });
      const [grouped, ledgerDetails] = accounts.length ? await Promise.all([db.voucherLine.groupBy({
        by: ["accountId"], where: { companyId, accountId: { in: accounts.map((account) => account.id) }, voucher: movement },
        _sum: { debit: true, credit: true }
      }), db.voucherLine.findMany({
        where: { companyId, accountId: { in: accounts.map((account) => account.id) }, voucher: movement },
        select: {
          accountId: true, voucherId: true, debit: true, credit: true,
          voucher: { select: {
            voucherNumber: true, voucherDate: true, voucherType: true, memo: true, purchaseDocumentKind: true,
            party: { select: { name: true } },
            lines: { select: { account: { select: { name: true, type: true } }, item: { select: { name: true, group: { select: { name: true } } } } } }
          } }
        },
        orderBy: [{ voucher: { voucherDate: "asc" } }, { lineNo: "asc" }]
      })]) : [[], []];
      const sums = new Map(grouped.map((row) => [row.accountId, row._sum]));
      const rows = accounts.map((account) => {
        const input = inputIds.has(account.id) || account.code === "1122";
        const output = outputIds.has(account.id) || account.code === "3112";
        const debit = sums.get(account.id)?.debit ?? zero;
        const credit = sums.get(account.id)?.credit ?? zero;
        return {
          account, role: input && output ? "ambiguous" : input ? "input" : "output", debit, credit,
          details: ledgerDetails.filter((line) => line.accountId === account.id).map((line) => ({
            voucherId: line.voucherId, voucherNumber: line.voucher.voucherNumber,
            date: line.voucher.voucherDate, voucherType: line.voucher.voucherType,
            partyName: line.voucher.party?.name ?? null, memo: line.voucher.memo,
            debit: line.debit, credit: line.credit,
            source: line.voucher.voucherType === "sales_invoice" || line.voucher.voucherType === "sales_return" ? "sales"
              : line.voucher.voucherType === "purchase" || line.voucher.voucherType === "purchase_return"
                ? line.voucher.lines.some((entry) => entry.account.type === "asset" && /fixed|property|plant|equipment|vehicle|furniture/i.test(`${entry.account.name} ${entry.item?.name ?? ""} ${entry.item?.group?.name ?? ""}`)) ? "fixed_asset"
                  : line.voucher.lines.some((entry) => entry.account.type === "expense") ? "expense" : "purchase"
                : "other"
          }))
        };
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
