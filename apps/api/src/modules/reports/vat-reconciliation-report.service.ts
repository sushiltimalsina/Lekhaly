import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import type { ReportingPeriodQuery } from "./dto/operations-report.schemas";
import { accountingDateWhere, postedVoucherWhere, reportingMetadata, resolveReportingPeriod } from "./reporting-period";

const zero = new Prisma.Decimal(0);
type VatSide = "output" | "input";
type EntryStatus = "matched" | "mismatched" | "register_only" | "gl_only";

@Injectable()
export class VatReconciliationReportService {
  constructor(private readonly prisma: PrismaService) {}

  async run(companyId: string, query: ReportingPeriodQuery) {
    return this.prisma.$transaction(async (db) => {
      const period = await resolveReportingPeriod(db, companyId, query);
      const movement = { AND: [postedVoucherWhere(companyId), accountingDateWhere(period)] };
      const [taxCodes, registerLines] = await Promise.all([
        db.taxCode.findMany({ where: { companyId }, select: { id: true, inputTaxAccountId: true, outputTaxAccountId: true } }),
        db.vatRegisterLine.findMany({
          where: { companyId, voucher: movement },
          select: {
            id: true, voucherId: true, date: true, type: true, taxCodeId: true, vatAmount: true,
            inputTaxAccountIdSnapshot: true, outputTaxAccountIdSnapshot: true,
            voucher: { select: { voucherNumber: true, voucherDate: true, voucherType: true, party: { select: { name: true } } } }
          },
          orderBy: [{ date: "asc" }, { id: "asc" }]
        })
      ]);

      const codeById = new Map(taxCodes.map((code) => [code.id, code]));
      const inputIds = new Set(taxCodes.flatMap((code) => code.inputTaxAccountId ? [code.inputTaxAccountId] : []));
      const outputIds = new Set(taxCodes.flatMap((code) => code.outputTaxAccountId ? [code.outputTaxAccountId] : []));
      for (const line of registerLines) {
        const current = line.taxCodeId ? codeById.get(line.taxCodeId) : undefined;
        const inputId = line.inputTaxAccountIdSnapshot ?? current?.inputTaxAccountId;
        const outputId = line.outputTaxAccountIdSnapshot ?? current?.outputTaxAccountId;
        if (inputId) inputIds.add(inputId);
        if (outputId) outputIds.add(outputId);
      }

      const accounts = await db.chartOfAccount.findMany({
        where: { companyId, OR: [{ code: { in: ["1122", "3112", "1140", "3120"] } }, { id: { in: [...new Set([...inputIds, ...outputIds])] } }] },
        select: { id: true, code: true, name: true }, orderBy: [{ code: "asc" }, { name: "asc" }]
      });
      for (const account of accounts) {
        if (account.code === "1122" || account.code === "1140") inputIds.add(account.id);
        if (account.code === "3112" || account.code === "3120") outputIds.add(account.id);
      }
      const accountById = new Map(accounts.map((account) => [account.id, account]));
      const ledgerLines = accounts.length ? await db.voucherLine.findMany({
        where: { companyId, accountId: { in: accounts.map((account) => account.id) }, voucher: movement },
        select: {
          voucherId: true, accountId: true, debit: true, credit: true,
          voucher: { select: { voucherNumber: true, voucherDate: true, voucherType: true, party: { select: { name: true } } } }
        },
        orderBy: [{ voucher: { voucherDate: "asc" } }, { lineNo: "asc" }]
      }) : [];

      type DraftEntry = {
        id: string; side: VatSide; accountId: string | null; voucherId: string; voucherNumber: string | null;
        date: Date; partyName: string | null; registerAmount: Prisma.Decimal; glMovement: Prisma.Decimal;
        hasRegister: boolean; hasLedger: boolean;
      };
      const entryMap = new Map<string, DraftEntry>();
      const keyOf = (side: VatSide, voucherId: string, accountId: string | null) => `${side}|${voucherId}|${accountId ?? "unmapped"}`;
      const getEntry = (args: Omit<DraftEntry, "registerAmount" | "glMovement" | "hasRegister" | "hasLedger">) => {
        const key = keyOf(args.side, args.voucherId, args.accountId);
        let entry = entryMap.get(key);
        if (!entry) {
          entry = { ...args, registerAmount: zero, glMovement: zero, hasRegister: false, hasLedger: false };
          entryMap.set(key, entry);
        }
        return entry;
      };

      for (const line of registerLines) {
        const current = line.taxCodeId ? codeById.get(line.taxCodeId) : undefined;
        const side: VatSide = line.type === "sales" ? "output" : "input";
        const accountId = side === "output"
          ? line.outputTaxAccountIdSnapshot ?? current?.outputTaxAccountId ?? null
          : line.inputTaxAccountIdSnapshot ?? current?.inputTaxAccountId ?? null;
        const entry = getEntry({
          id: line.id, side, accountId, voucherId: line.voucherId,
          voucherNumber: line.voucher.voucherNumber, date: line.voucher.voucherDate,
          partyName: line.voucher.party?.name ?? null
        });
        entry.registerAmount = entry.registerAmount.add(line.vatAmount);
        entry.hasRegister = true;
      }

      for (const line of ledgerLines) {
        const sides: VatSide[] = [];
        if (inputIds.has(line.accountId)) sides.push("input");
        if (outputIds.has(line.accountId)) sides.push("output");
        for (const side of sides) {
          const entry = getEntry({
            id: `gl:${line.voucherId}:${line.accountId}:${side}`, side, accountId: line.accountId,
            voucherId: line.voucherId, voucherNumber: line.voucher.voucherNumber,
            date: line.voucher.voucherDate, partyName: line.voucher.party?.name ?? null
          });
          entry.glMovement = entry.glMovement.add(side === "output" ? line.credit.sub(line.debit) : line.debit.sub(line.credit));
          entry.hasLedger = true;
        }
      }

      const entries = [...entryMap.values()].map((entry) => {
        const difference = entry.glMovement.sub(entry.registerAmount);
        const status: EntryStatus = !entry.hasRegister ? "gl_only"
          : !entry.hasLedger ? "register_only"
            : difference.isZero() ? "matched" : "mismatched";
        const account = entry.accountId ? accountById.get(entry.accountId) ?? null : null;
        return {
          id: entry.id, side: entry.side, account,
          voucherId: entry.voucherId, voucherNumber: entry.voucherNumber,
          date: entry.date, partyName: entry.partyName,
          registerAmount: entry.registerAmount, glMovement: entry.glMovement, difference, status
        };
      }).sort((a, b) => a.date.getTime() - b.date.getTime() || (a.voucherNumber ?? "").localeCompare(b.voucherNumber ?? "") || (a.account?.code ?? "").localeCompare(b.account?.code ?? ""));

      const comparison = (side: VatSide) => {
        const sideEntries = entries.filter((entry) => entry.side === side);
        const registerTotal = sideEntries.reduce((sum, entry) => sum.add(entry.registerAmount), zero);
        const glMovement = sideEntries.reduce((sum, entry) => sum.add(entry.glMovement), zero);
        const difference = glMovement.sub(registerTotal);
        const exceptionCount = sideEntries.filter((entry) => entry.status !== "matched").length;
        return { registerTotal, glMovement, difference, status: exceptionCount ? "exceptions" : "matched", entryCount: sideEntries.length, exceptionCount };
      };
      const output = comparison("output");
      const input = comparison("input");
      return {
        metadata: reportingMetadata(period), basis: "activity_during_period" as const,
        comparisons: { output, input }, accounts,
        entries,
        reconciled: output.exceptionCount === 0 && input.exceptionCount === 0,
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }
}
