import { BadRequestException } from "@nestjs/common";
import { Prisma, PrismaClient } from "@prisma/client";
import { findSalesReturnsAccount } from "../../modules/accounts/coa-seeder.service";
import { adToBsDate, normalizeFiscalYearSuffix } from "../date/nepali-date";
import { lockCompanyPosting } from "./posting-lock";

export const SALES_RETURN_RECLASSIFICATION = "sales_return_reclassification";

type Options = {
  companyId: string;
  voucherNumber: string;
  sourceAccountCode: string;
  amount: Prisma.Decimal;
  apply?: boolean;
};

export async function reclassifySalesReturn(db: PrismaClient, options: Options) {
  const { companyId, voucherNumber, sourceAccountCode, amount, apply } = options;
  if (!amount.isFinite() || amount.lte(0) || amount.decimalPlaces() > 2) {
    throw new BadRequestException("Enter the positive merchandise amount of the return");
  }

  return db.$transaction(async (tx) => {
    await lockCompanyPosting(tx, companyId);
    const source = await tx.voucher.findUnique({
      where: { companyId_voucherNumber: { companyId, voucherNumber } },
      include: { invoice: true, lines: { include: { account: true } } }
    });
    if (source?.voucherType !== "sales_return" || source.status !== "posted" ||
        source.invoice?.type !== "sales_return" || source.invoice.status !== "posted" ||
        source.invoice.companyId !== companyId || !source.invoice.subtotal?.eq(amount)) {
      throw new BadRequestException("The posted credit note must match the requested merchandise amount");
    }

    const account = await findSalesReturnsAccount(tx, companyId);
    const oldLines = source.lines.filter((line) =>
      line.companyId === companyId && line.account.companyId === companyId &&
      line.account.code === sourceAccountCode && line.account.type === "income" &&
      !line.account.isContra && line.account.isActive && line.account.isPostable &&
      line.debit.gt(0) && line.credit.isZero()
    );
    const oldAccount = oldLines[0]?.account;
    if (!account || !oldAccount || !oldLines.reduce((sum, line) => sum.add(line.debit), new Prisma.Decimal(0)).eq(amount)) {
      throw new BadRequestException("The merchandise debit must match the old sales ledger exactly");
    }

    const existing = await tx.voucher.findFirst({
      where: { companyId, revisionOfVoucherId: source.id, source: SALES_RETURN_RECLASSIFICATION, status: "posted" }
    });
    const plan = { creditNote: voucherNumber, fromAccount: oldAccount.code, toAccountId: account.id, amount: amount.toFixed(2) };
    if (existing) return { ...plan, journal: existing.voucherNumber, applied: true };

    const postedAt = new Date();
    const company = await tx.company.findUniqueOrThrow({ where: { id: companyId } });
    const session = await tx.fiscalSession.findFirst({
      where: { companyId, id: company.activeFiscalSessionId ?? "", isLocked: false }
    });
    if (!session || source.fiscalSessionId !== session.id || source.voucherDate < session.startDate || source.voucherDate > postedAt ||
        postedAt < session.startDate || postedAt > session.endDate || (company.lockDate && postedAt <= company.lockDate)) {
      throw new BadRequestException("The credit note and adjustment must be in the same unlocked active fiscal year");
    }
    if (!apply) return { ...plan, applied: false };

    const prefix = session.journalPrefix.replace(/-$/, "");
    const suffix = normalizeFiscalYearSuffix(session.journalSuffix, session.startDate, session.endDate).replace(/^-/, "");
    const number = [prefix, session.nextJournalNumber, suffix].filter(Boolean).join("-");
    const memo = `Sales return reclassification for ${voucherNumber}`;
    const journal = await tx.voucher.create({
      data: {
        companyId,
        voucherType: "journal",
        source: SALES_RETURN_RECLASSIFICATION,
        status: "posted",
        revisionOfVoucherId: source.id,
        referenceNo: voucherNumber,
        voucherDate: postedAt,
        voucherDateBs: adToBsDate(postedAt),
        postedAt,
        voucherNumber: number,
        fiscalSessionId: session.id,
        documentCurrency: company.baseCurrency,
        memo,
        lines: {
          create: [
            { companyId, lineNo: 1, accountId: account.id, debit: amount, description: memo },
            { companyId, lineNo: 2, accountId: oldAccount.id, credit: amount, description: memo }
          ]
        }
      }
    });
    await tx.fiscalSession.update({ where: { id: session.id }, data: { nextJournalNumber: { increment: 1 } } });
    await tx.auditLog.create({
      data: { companyId, actorType: "system", action: SALES_RETURN_RECLASSIFICATION, entityType: "Voucher", entityId: journal.id }
    });
    return { ...plan, journal: journal.voucherNumber, applied: true };
  }, { maxWait: 15_000, timeout: 30_000 });
}
