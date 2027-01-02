import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { CoaControlPurpose, Prisma } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import type { AuthUser } from "../../common/auth/auth.types";
import { resolveAdDate } from "../../common/date/nepali-date";
import { VouchersService } from "../vouchers/vouchers.service";
import { lockCompanyPosting } from "../../common/transactions/posting-lock";
import { isCompanyVatRegistered } from "../../common/transactions/transaction-validation";

@Injectable()
export class TaxesService {
  constructor(private prisma: PrismaService, private vouchers?: VouchersService) {}

  async listTdsRemittances(user: AuthUser) {
    return this.prisma.tdsRemittance.findMany({
      where: { companyId: user.companyId }, include: { allocations: true },
      orderBy: [{ remittanceDate: "desc" }, { createdAt: "desc" }]
    });
  }

  async createTdsRemittance(user: AuthUser, input: {
    reference: string; remittanceDate: Date; remittanceDateBs?: string; bankAccountId: string;
    allocations: Array<{ withholdingVoucherLineId: string; amount: number }>;
  }) {
    const reference = input.reference.trim();
    const existing = await this.prisma.tdsRemittance.findFirst({ where: { companyId: user.companyId, reference } });
    if (existing) throw new ConflictException("A TDS remittance with this reference already exists.");
    const amount = input.allocations.reduce((sum, row) => sum.add(new Prisma.Decimal(row.amount)), new Prisma.Decimal(0));
    const remittance = await this.prisma.$transaction(async (tx) => {
      await lockCompanyPosting(tx, user.companyId);
      const bank = await tx.bankAccount.findFirst({ where: { companyId: user.companyId, OR: [{ id: input.bankAccountId }, { accountId: input.bankAccountId }] }, include: { account: { select: { id: true, isActive: true, isPostable: true, type: true, controlPurpose: true } } } });
      const directAccount = bank ? null : await tx.chartOfAccount.findFirst({ where: { id: input.bankAccountId, companyId: user.companyId }, select: { id: true, isActive: true, isPostable: true, type: true, controlPurpose: true } });
      const bankLedger = bank?.account ?? directAccount;
      if (!bankLedger || !bankLedger.isActive || !bankLedger.isPostable || bankLedger.type !== "asset" || bankLedger.controlPurpose !== "bank") {
        throw new BadRequestException("Choose an active bank account mapped to an asset ledger.");
      }
      const ids = input.allocations.map((row) => row.withholdingVoucherLineId);
      const sourceLines = await tx.voucherLine.findMany({
        where: { id: { in: ids }, companyId: user.companyId, withholdingRuleId: { not: null }, voucher: { companyId: user.companyId, status: "posted", voucherType: "payment" } },
        include: { withholdingRule: { select: { direction: true, payableAccountId: true } }, voucher: { select: { voucherNumber: true } } }
      });
      if (sourceLines.length !== ids.length) throw new BadRequestException("Every allocation must reference a posted payment withholding entry in this company.");
      const byId = new Map(sourceLines.map((row) => [row.id, row]));
      for (const allocation of input.allocations) {
        const source = byId.get(allocation.withholdingVoucherLineId)!;
        if ((source.withholdingDirectionSnapshot ?? source.withholdingRule?.direction) !== "withheld_by_company" ||
          !(source.withholdingAccountIdSnapshot ?? source.withholdingRule?.payableAccountId) ||
          source.accountId !== (source.withholdingAccountIdSnapshot ?? source.withholdingRule?.payableAccountId) ||
          !source.credit.gt(source.debit)) {
          throw new BadRequestException("Remittances can only settle credit balances on mapped TDS payable entries.");
        }
        const allocated = await tx.tdsRemittanceAllocation.aggregate({
          where: { withholdingVoucherLineId: source.id, remittance: { companyId: user.companyId, status: { in: ["draft", "posted"] } } },
          _sum: { amount: true }
        });
        const outstanding = source.credit.sub(source.debit).sub(allocated._sum.amount ?? new Prisma.Decimal(0));
        if (new Prisma.Decimal(allocation.amount).gt(outstanding)) {
          throw new BadRequestException(`Remittance exceeds outstanding TDS for withholding entry ${source.id}.`);
        }
      }
      return tx.tdsRemittance.create({ data: {
        companyId: user.companyId, reference, remittanceDate: input.remittanceDate,
        remittanceDateBs: input.remittanceDateBs || null, bankAccountId: bank?.id ?? bankLedger.id,
        amount, createdByUserId: user.sub,
        allocations: { create: input.allocations.map((row) => ({ withholdingVoucherLineId: row.withholdingVoucherLineId, amount: new Prisma.Decimal(row.amount) })) }
      }, include: { allocations: true } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return this.postTdsRemittance(user, remittance.id);
  }

  async postTdsRemittance(user: AuthUser, id: string) {
    const remittance = await this.prisma.tdsRemittance.findFirst({ where: { id, companyId: user.companyId }, include: { allocations: true } });
    if (!remittance) throw new NotFoundException("TDS remittance not found.");
    if (remittance.status === "posted") return remittance;
    if (remittance.status !== "draft") throw new ConflictException("Only a draft TDS remittance can be posted.");
    const sourceIds = remittance.allocations.map((row) => row.withholdingVoucherLineId);
    const sourceLines = await this.prisma.voucherLine.findMany({ where: { id: { in: sourceIds }, companyId: user.companyId }, include: { withholdingRule: { select: { payableAccountId: true } } } });
    const totals = new Map<string, Prisma.Decimal>();
    for (const source of sourceLines) {
      const accountId = source.withholdingAccountIdSnapshot ?? source.withholdingRule?.payableAccountId;
      if (!accountId) throw new BadRequestException("The TDS payable mapping is missing for a remittance allocation.");
      const allocated = remittance.allocations.find((row) => row.withholdingVoucherLineId === source.id)!;
      totals.set(accountId, (totals.get(accountId) ?? new Prisma.Decimal(0)).add(allocated.amount));
    }
    const bank = await this.prisma.bankAccount.findFirst({ where: { companyId: user.companyId, OR: [{ id: remittance.bankAccountId }, { accountId: remittance.bankAccountId }] }, select: { accountId: true } });
    const bankAccountId = bank?.accountId ?? remittance.bankAccountId;
    const memo = `TDS remittance ${remittance.reference}`;
    if (!this.vouchers) throw new BadRequestException("Voucher posting is unavailable.");
    const draft = await this.vouchers.createDraft(user, {
      voucherType: "payment", voucherDate: remittance.remittanceDate, voucherDateBs: remittance.remittanceDateBs ?? undefined,
      referenceNo: remittance.reference, memo,
      lines: [
        ...[...totals].map(([accountId, value]) => ({ accountId, debit: value.toNumber(), credit: 0, description: memo })),
        { accountId: bankAccountId, debit: 0, credit: remittance.amount.toNumber(), description: memo }
      ]
    }, `tds-remittance:${remittance.id}:draft`);
    const voucherId = (draft as { id: string }).id;
    await this.prisma.tdsRemittance.update({ where: { id: remittance.id }, data: { postingVoucherId: voucherId } });
    await this.vouchers.post(user, voucherId, `tds-remittance:${remittance.id}:post`);
    return this.prisma.tdsRemittance.update({ where: { id: remittance.id }, data: { status: "posted" }, include: { allocations: true } });
  }

  async reverseTdsRemittance(user: AuthUser, id: string, idempotencyKey?: string) {
    const row = await this.prisma.tdsRemittance.findFirst({ where: { id, companyId: user.companyId } });
    if (!row) throw new NotFoundException("TDS remittance not found.");
    if (row.status === "reversed") return row;
    if (row.status !== "posted" || !row.postingVoucherId) throw new ConflictException("Only a posted TDS remittance can be reversed.");
    if (!this.vouchers) throw new BadRequestException("Voucher reversal is unavailable.");
    const result = await this.vouchers.void(user, row.postingVoucherId, idempotencyKey ?? `tds-remittance:${id}:reverse`);
    const reversalVoucherId = (result as { reversalVoucherId: string }).reversalVoucherId;
    return this.prisma.tdsRemittance.update({ where: { id }, data: { status: "reversed", reversalVoucherId } });
  }

  async listTdsCertificates(user: AuthUser) {
    return this.prisma.tdsCertificate.findMany({ where: { companyId: user.companyId }, include: { matches: true }, orderBy: [{ certificateDate: "desc" }, { createdAt: "desc" }] });
  }

  async createTdsCertificate(user: AuthUser, input: { partyId: string; reference: string; certificateDate: Date; certificateDateBs?: string; direction: string; amount: number }) {
    const party = await this.prisma.party.findFirst({ where: { id: input.partyId, companyId: user.companyId }, select: { id: true } });
    if (!party) throw new NotFoundException("Party not found.");
    return this.prisma.tdsCertificate.create({ data: {
      companyId: user.companyId, partyId: input.partyId, reference: input.reference.trim(), certificateDate: input.certificateDate,
      certificateDateBs: input.certificateDateBs || null, direction: input.direction, amount: new Prisma.Decimal(input.amount)
    } });
  }

  async matchTdsCertificate(user: AuthUser, certificateId: string, input: { withholdingVoucherLineId: string; amount: number }) {
    return this.prisma.$transaction(async (tx) => {
      await lockCompanyPosting(tx, user.companyId);
      const certificate = await tx.tdsCertificate.findFirst({ where: { id: certificateId, companyId: user.companyId }, include: { matches: true } });
      if (!certificate) throw new NotFoundException("TDS certificate not found.");
      const source = await tx.voucherLine.findFirst({ where: { id: input.withholdingVoucherLineId, companyId: user.companyId, withholdingRuleId: { not: null }, voucher: { companyId: user.companyId, status: "posted", voucherType: { in: ["payment", "receipt"] } } }, include: { withholdingRule: { select: { direction: true } }, voucher: { select: { partyId: true, status: true } } } });
      if (!source || (source.partyId ?? source.voucher.partyId) !== certificate.partyId || source.voucher.status !== "posted") throw new BadRequestException("Select a posted withholding entry for the same party.");
      const direction = source.withholdingDirectionSnapshot ?? source.withholdingRule?.direction;
      const expected = certificate.direction === "issued_to_supplier" ? "withheld_by_company" : "withheld_from_company";
      if (direction !== expected) throw new BadRequestException("Certificate direction does not match the withholding entry.");
      const certMatched = certificate.matches.reduce((sum, row) => sum.add(row.amount), new Prisma.Decimal(0));
      const entryMatches = await tx.tdsCertificateMatch.aggregate({ where: { withholdingVoucherLineId: source.id }, _sum: { amount: true } });
      const entryAmount = source.debit.gt(0) ? source.debit : source.credit;
      if (certMatched.add(input.amount).gt(certificate.amount) || (entryMatches._sum.amount ?? new Prisma.Decimal(0)).add(input.amount).gt(entryAmount)) {
        throw new BadRequestException("Certificate match exceeds the certificate or withholding entry amount.");
      }
      const match = await tx.tdsCertificateMatch.create({ data: { certificateId, withholdingVoucherLineId: source.id, amount: new Prisma.Decimal(input.amount) } });
      const matched = certMatched.add(input.amount);
      await tx.tdsCertificate.update({ where: { id: certificateId }, data: { matchingStatus: matched.eq(certificate.amount) ? "matched" : "partial" } });
      return match;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  private async validateTaxMappings(companyId: string, input: { name?: string; rate?: number; treatment?: string; isActive?: boolean; inputTaxAccountId?: string | null; outputTaxAccountId?: string | null }, existing?: { name: string; rate: Prisma.Decimal; treatment: string; isActive: boolean; inputTaxAccountId: string | null; outputTaxAccountId: string | null }) {
    const name = input.name ?? existing?.name ?? "";
    const active = input.isActive ?? existing?.isActive ?? false;
    const rate = input.rate ?? existing?.rate.toNumber() ?? 0;
    const treatment = input.treatment ?? existing?.treatment ?? "standard";
    const inputId = input.inputTaxAccountId === undefined ? existing?.inputTaxAccountId : input.inputTaxAccountId;
    const outputId = input.outputTaxAccountId === undefined ? existing?.outputTaxAccountId : input.outputTaxAccountId;
    const mappings = [inputId, outputId].filter(Boolean) as string[];
    if (mappings.length) {
      const accounts = await this.prisma.chartOfAccount.findMany({ where: { companyId, id: { in: mappings }, isActive: true, isPostable: true }, select: { id: true, type: true } });
      if (accounts.length !== new Set(mappings).size) throw new BadRequestException("Select active, postable tax ledger accounts belonging to this company.");
      if (inputId && accounts.find((account) => account.id === inputId)?.type !== "asset") throw new BadRequestException("The input tax account must be an asset account.");
      if (outputId && accounts.find((account) => account.id === outputId)?.type !== "liability") throw new BadRequestException("The output tax account must be a liability account.");
    }
    if (active && treatment === "standard" && rate > 0 && !inputId && !outputId) {
      throw new BadRequestException("Map an input tax account, an output tax account, or both before enabling this standard-rated tax code.");
    }
    if (treatment !== "standard" && rate !== 0) throw new BadRequestException("Zero-rated and exempt tax treatments must have a 0% rate.");
  }

  async withholdingSummary(user: AuthUser, from?: Date, to?: Date) {
    const rows = await this.prisma.voucherLine.findMany({
      where: {
        companyId: user.companyId,
        withholdingRuleId: { not: null },
        voucher: { status: "posted", ...(to ? { voucherDate: { lte: to } } : {}) }
      },
      select: { debit: true, credit: true, withholdingDirectionSnapshot: true, voucher: { select: { voucherDate: true } }, withholdingRule: { select: { direction: true, code: true, name: true } } }
    });
    const remittances = await this.prisma.tdsRemittance.findMany({
      where: { companyId: user.companyId, status: "posted", ...(to ? { remittanceDate: { lte: to } } : {}) },
      include: { allocations: { select: { amount: true } } }
    });
    let payable = new Prisma.Decimal(0);
    let receivable = new Prisma.Decimal(0);
    for (const row of rows) {
      const direction = row.withholdingDirectionSnapshot ?? row.withholdingRule?.direction;
      if (direction === "withheld_by_company") payable = payable.add(row.credit).sub(row.debit);
      if (direction === "withheld_from_company") receivable = receivable.add(row.debit).sub(row.credit);
    }
    const remitted = remittances.flatMap((row) => row.allocations).reduce((sum, allocation) => sum.add(allocation.amount), new Prisma.Decimal(0));
    payable = payable.sub(remitted);
    const entries = from || to ? rows.filter((row) => (!from || row.voucher.voucherDate >= from) && (!to || row.voucher.voucherDate <= to)).length : rows.length;
    return { payable: payable.toFixed(2), receivable: receivable.toFixed(2), netPayable: payable.sub(receivable).toFixed(2), entries };
  }

  async withholdingReconciliation(user: AuthUser, from?: Date, to?: Date) {
    const dateWhere = from || to ? { gte: from, lte: to } : undefined;
    const lines = await this.prisma.voucherLine.findMany({
      where: { companyId: user.companyId, withholdingRuleId: { not: null }, voucher: { companyId: user.companyId, status: "posted", ...(dateWhere ? { voucherDate: dateWhere } : {}) } },
      include: { voucher: { select: { id: true, voucherNumber: true, voucherDate: true } }, withholdingRule: { select: { direction: true, payableAccountId: true, receivableAccountId: true } } }
    });
    const remittances = await this.prisma.tdsRemittance.findMany({
      where: { companyId: user.companyId, status: "posted", ...(dateWhere ? { remittanceDate: dateWhere } : {}) },
      include: { allocations: true }
    });
    const accountIds = new Set<string>();
    const register = new Map<string, Prisma.Decimal>();
    const sourceDetails: Array<{ accountId: string; voucherId: string; voucherNumber: string | null; amount: string; kind: "withholding" | "remittance" }> = [];
    const sourceByLine = new Map(lines.map((line) => [line.id, line]));
    for (const line of lines) {
      const direction = line.withholdingDirectionSnapshot ?? line.withholdingRule?.direction;
      const accountId = line.withholdingAccountIdSnapshot ?? (direction === "withheld_by_company"
        ? line.withholdingRule?.payableAccountId : line.withholdingRule?.receivableAccountId);
      if (!accountId) continue;
      accountIds.add(accountId);
      const signed = line.credit.sub(line.debit);
      register.set(accountId, (register.get(accountId) ?? new Prisma.Decimal(0)).add(signed));
      sourceDetails.push({ accountId, voucherId: line.voucherId, voucherNumber: line.voucher.voucherNumber, amount: signed.toFixed(2), kind: "withholding" });
    }
    for (const remittance of remittances) {
      for (const allocation of remittance.allocations) {
        const source = sourceByLine.get(allocation.withholdingVoucherLineId) ?? await this.prisma.voucherLine.findFirst({
          where: { id: allocation.withholdingVoucherLineId, companyId: user.companyId },
          include: { voucher: { select: { id: true, voucherNumber: true, voucherDate: true } }, withholdingRule: { select: { payableAccountId: true } } }
        });
        const accountId = source?.withholdingAccountIdSnapshot ?? source?.withholdingRule?.payableAccountId;
        if (!accountId) continue;
        accountIds.add(accountId);
        register.set(accountId, (register.get(accountId) ?? new Prisma.Decimal(0)).sub(allocation.amount));
        sourceDetails.push({ accountId, voucherId: remittance.postingVoucherId ?? remittance.id, voucherNumber: remittance.reference, amount: allocation.amount.neg().toFixed(2), kind: "remittance" });
      }
    }
    const ids = [...accountIds];
    const [accounts, glLines] = await Promise.all([
      ids.length ? this.prisma.chartOfAccount.findMany({ where: { companyId: user.companyId, id: { in: ids } }, select: { id: true, code: true, name: true } }) : Promise.resolve([] as Array<{ id: string; code: string; name: string }>),
      ids.length ? this.prisma.voucherLine.findMany({ where: { companyId: user.companyId, accountId: { in: ids }, voucher: { companyId: user.companyId, status: "posted", ...(dateWhere ? { voucherDate: dateWhere } : {}) } }, select: { accountId: true, debit: true, credit: true, voucherId: true, voucher: { select: { voucherNumber: true } } } }) : Promise.resolve([] as Array<{ accountId: string; debit: Prisma.Decimal; credit: Prisma.Decimal; voucherId: string; voucher: { voucherNumber: string | null } }>)
    ]);
    const ledger = new Map<string, Prisma.Decimal>();
    for (const line of glLines) ledger.set(line.accountId, (ledger.get(line.accountId) ?? new Prisma.Decimal(0)).add(line.credit).sub(line.debit));
    const rows = accounts.map((account) => {
      const registerMovement = register.get(account.id) ?? new Prisma.Decimal(0);
      const ledgerMovement = ledger.get(account.id) ?? new Prisma.Decimal(0);
      const details = glLines.filter((line) => line.accountId === account.id).map((line) => ({
        voucherId: line.voucherId, voucherNumber: line.voucher.voucherNumber,
        amount: line.credit.sub(line.debit).toFixed(2), kind: "ledger" as const
      }));
      return { account, registerMovement: registerMovement.toFixed(2), ledgerMovement: ledgerMovement.toFixed(2), difference: ledgerMovement.sub(registerMovement).toFixed(2), sourceDetails: sourceDetails.filter((line) => line.accountId === account.id), ledgerDetails: details };
    }).sort((a, b) => a.account.code.localeCompare(b.account.code));
    return { from: from?.toISOString() ?? null, to: to?.toISOString() ?? null, rows, reconciled: rows.every((row) => new Prisma.Decimal(row.difference).isZero()) };
  }

  async withholdingRegister(user: AuthUser, from?: Date, to?: Date) {
    const rows = await this.prisma.voucherLine.findMany({
      where: {
        companyId: user.companyId,
        withholdingRuleId: { not: null },
        voucher: { status: "posted", ...(from || to ? { voucherDate: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}) }
      },
      include: {
        voucher: { select: { id: true, voucherNumber: true, voucherType: true, voucherDate: true, voucherDateBs: true, party: { select: { id: true, name: true } } } },
        party: { select: { id: true, name: true } },
        account: { select: { id: true, code: true, name: true } },
        withholdingRule: { select: { id: true, code: true, name: true, direction: true, rate: true, calculationBase: true, legalReference: true } }
      },
      orderBy: [{ voucher: { voucherDate: "asc" } }, { lineNo: "asc" }]
    });
    const allocated = rows.length ? await this.prisma.tdsRemittanceAllocation.groupBy({
      by: ["withholdingVoucherLineId"],
      where: { withholdingVoucherLineId: { in: rows.map((row) => row.id) }, remittance: { companyId: user.companyId, status: { in: ["draft", "posted"] } } },
      _sum: { amount: true }
    }) : [];
    const allocatedByLine = new Map(allocated.map((row) => [row.withholdingVoucherLineId, row._sum.amount ?? new Prisma.Decimal(0)]));
    return rows.map((row) => ({
      id: row.id,
      voucherId: row.voucherId,
      voucherNumber: row.voucher.voucherNumber,
      voucherType: row.voucher.voucherType,
      date: row.voucher.voucherDate,
      dateBs: row.voucher.voucherDateBs,
      party: row.party ?? row.voucher.party,
      account: row.account,
      rule: row.withholdingRule ? {
        id: row.withholdingRule.id,
        code: row.withholdingCodeSnapshot ?? row.withholdingRule.code,
        name: row.withholdingNameSnapshot ?? row.withholdingRule.name,
        direction: row.withholdingDirectionSnapshot ?? row.withholdingRule.direction,
        rate: row.withholdingRateSnapshot ?? row.withholdingRule.rate,
        calculationBase: row.withholdingCalculationBaseSnapshot ?? row.withholdingRule.calculationBase,
        legalReference: row.withholdingLegalReferenceSnapshot ?? row.withholdingRule.legalReference
      } : null,
      base: row.withholdingBaseAmount?.toFixed(2) ?? "0.00",
      amount: row.credit.gt(0) ? row.credit.toFixed(2) : row.debit.toFixed(2),
      outstandingAmount: (row.credit.sub(row.debit).sub(allocatedByLine.get(row.id) ?? new Prisma.Decimal(0))).toFixed(2),
      direction: row.withholdingDirectionSnapshot ?? row.withholdingRule?.direction ?? null
    }));
  }

  async listWithholdingRules(user: AuthUser, filters: { isActive?: boolean; q?: string }) {
    const company = await this.prisma.company.findFirst({ where: { id: user.companyId }, select: { tdsEnabled: true } });
    if (!company?.tdsEnabled) return [];
    return this.prisma.withholdingTaxRule.findMany({
      where: { companyId: user.companyId, ...(filters.isActive === undefined ? {} : { isActive: filters.isActive }), ...(filters.q ? { OR: [{ code: { contains: filters.q, mode: "insensitive" } }, { name: { contains: filters.q, mode: "insensitive" } }] } : {}) },
      include: { payableAccount: { select: { id: true, code: true, name: true } }, receivableAccount: { select: { id: true, code: true, name: true } } },
      orderBy: [{ isActive: "desc" }, { effectiveFrom: "desc" }, { code: "asc" }]
    });
  }

  async saveWithholdingRule(user: AuthUser, input: any, id?: string) {
    const company = await this.prisma.company.findFirst({ where: { id: user.companyId }, select: { tdsEnabled: true } });
    if (!company?.tdsEnabled) throw new BadRequestException("Enable TDS in company tax configuration before configuring withholding rules.");
    if (input.isActive !== false && input.direction === "withheld_by_company" && !input.payableAccountId) {
      throw new BadRequestException("An active TDS rule withheld by the company requires a TDS payable ledger account.");
    }
    if (input.isActive !== false && input.direction === "withheld_from_company" && !input.receivableAccountId) {
      throw new BadRequestException("An active TDS rule withheld from the company requires a TDS receivable ledger account.");
    }
    const accountIds = [input.payableAccountId, input.receivableAccountId].filter(Boolean) as string[];
    if (accountIds.length) {
      const accounts = await this.prisma.chartOfAccount.findMany({ where: { companyId: user.companyId, id: { in: accountIds }, isActive: true, isPostable: true }, select: { id: true, type: true } });
      if (accounts.length !== accountIds.length) throw new BadRequestException("Select active, postable ledger accounts belonging to this company.");
      if (input.payableAccountId && accounts.find((account) => account.id === input.payableAccountId)?.type !== "liability") throw new BadRequestException("The TDS payable mapping must be a liability account.");
      if (input.receivableAccountId && accounts.find((account) => account.id === input.receivableAccountId)?.type !== "asset") throw new BadRequestException("The TDS receivable mapping must be an asset account.");
    }
    const data = {
      code: input.code,
      name: input.name,
      appliesTo: input.appliesTo,
      direction: input.direction,
      calculationBase: input.calculationBase,
      triggerEvent: input.triggerEvent ?? "payment",
      legalReference: input.legalReference?.trim() || null,
      applicableCategories: input.applicableCategories ?? [],
      rate: new Prisma.Decimal(input.rate),
      threshold: new Prisma.Decimal(input.threshold ?? 0),
      effectiveFrom: input.effectiveFrom,
      effectiveTo: input.effectiveTo ?? null,
      payableAccountId: input.payableAccountId ?? null,
      receivableAccountId: input.receivableAccountId ?? null,
      ...(input.isActive === undefined ? {} : { isActive: input.isActive })
    };
    if (!id) return this.prisma.withholdingTaxRule.create({ data: { companyId: user.companyId, ...data, isActive: data.isActive ?? false } });
    const existing = await this.prisma.withholdingTaxRule.findFirst({ where: { id, companyId: user.companyId } });
    if (!existing) throw new NotFoundException("Withholding tax rule not found");
    return this.prisma.withholdingTaxRule.update({ where: { id }, data });
  }

  async archiveWithholdingRule(user: AuthUser, id: string) {
    const existing = await this.prisma.withholdingTaxRule.findFirst({ where: { id, companyId: user.companyId } });
    if (!existing) throw new NotFoundException("Withholding tax rule not found");
    return this.prisma.withholdingTaxRule.update({ where: { id }, data: { isActive: false } });
  }

  async list(user: AuthUser, filters: { isActive?: boolean; q?: string }) {
    const where: Prisma.TaxCodeWhereInput = { companyId: user.companyId };
    if (filters.isActive !== undefined) where.isActive = filters.isActive;
    if (filters.q) where.name = { contains: filters.q, mode: "insensitive" };

    return this.prisma.taxCode.findMany({ where, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  }

  async updateSortOrder(user: AuthUser, data: { id: string; sortOrder: number }[]) {
    const queries = data.map((item) =>
      this.prisma.taxCode.update({
        where: { id: item.id, companyId: user.companyId },
        data: { sortOrder: item.sortOrder },
      }),
    );
    await this.prisma.$transaction(queries);
    return { success: true };
  }

  async get(user: AuthUser, id: string) {
    const tax = await this.prisma.taxCode.findFirst({ where: { id, companyId: user.companyId } });
    if (!tax) throw new NotFoundException("Tax code not found");
    return tax;
  }

  async create(user: AuthUser, input: any) {
    if (input.isActive === true && !(await this.companyIsVatRegistered(user.companyId))) throw new BadRequestException("Active VAT codes are available only to a VAT-registered company.");
    await this.validateTaxMappings(user.companyId, input);
    return this.prisma.taxCode.create({
      data: {
        companyId: user.companyId,
        name: input.name,
        rate: new Prisma.Decimal(input.rate),
        treatment: input.treatment ?? "standard",
        legalReference: input.legalReference?.trim() || null,
        isInclusive: Boolean(input.isInclusive),
        isActive: input.isActive ?? false,
        inputTaxAccountId: input.inputTaxAccountId,
        outputTaxAccountId: input.outputTaxAccountId
      }
    });
  }

  async update(user: AuthUser, id: string, input: any) {
    const tax = await this.prisma.taxCode.findFirst({ where: { id, companyId: user.companyId } });
    if (!tax) throw new NotFoundException("Tax code not found");
    const nextActive = input.isActive ?? tax.isActive;
    if (nextActive && !(await this.companyIsVatRegistered(user.companyId))) throw new BadRequestException("Active VAT codes are available only to a VAT-registered company.");
    await this.validateTaxMappings(user.companyId, input, tax);

    return this.prisma.taxCode.update({
      where: { id: tax.id },
      data: {
        name: input.name ?? tax.name,
        rate: input.rate !== undefined ? new Prisma.Decimal(input.rate) : tax.rate,
        treatment: input.treatment ?? tax.treatment,
        legalReference: input.legalReference === undefined ? tax.legalReference : input.legalReference?.trim() || null,
        isInclusive: input.isInclusive ?? tax.isInclusive,
        isActive: input.isActive ?? tax.isActive,
        inputTaxAccountId: input.inputTaxAccountId === undefined ? tax.inputTaxAccountId : input.inputTaxAccountId,
        outputTaxAccountId: input.outputTaxAccountId === undefined ? tax.outputTaxAccountId : input.outputTaxAccountId
      }
    });
  }

  private async companyIsVatRegistered(companyId: string) {
    const company = await this.prisma.company.findUnique({ where: { id: companyId }, select: { taxRegistrationStatus: true } });
    return isCompanyVatRegistered(company?.taxRegistrationStatus);
  }

  async remove(user: AuthUser, id: string) {
    const tax = await this.prisma.taxCode.findFirst({ where: { id, companyId: user.companyId } });
    if (!tax) throw new NotFoundException("Tax code not found");

    return this.prisma.taxCode.update({
      where: { id: tax.id },
      data: { isActive: false }
    });
  }

  async buildVatRegister(companyId: string, from?: Date, to?: Date) {
    const voucherDate = from || to ? { gte: from, lte: to } : undefined;
    const recordedRows = await this.prisma.vatRegisterLine.findMany({
      where: { companyId, voucher: { status: "posted", voucherDate } },
      include: {
        party: { select: { id: true, name: true } },
        taxCode: { select: { id: true, name: true, rate: true, treatment: true, inputTaxAccountId: true, outputTaxAccountId: true } },
        voucher: { select: {
          voucherNumber: true, voucherDate: true, voucherType: true, issuerSnapshot: true,
            reversalOfVoucher: { select: { voucherType: true } },
          party: { select: { id: true, name: true } },
          lines: { select: { taxCodeId: true, taxAmount: true, account: { select: { id: true, name: true, type: true, controlPurpose: true } }, item: { select: { name: true, group: { select: { name: true } } } } } }
        } }
      },
      orderBy: [{ date: "asc" }, { id: "asc" }]
    });
    const where: Prisma.VoucherLineWhereInput = {
      companyId,
      taxCodeId: { not: null },
      voucher: {
        status: "posted", voucherDate, vatRegisterLines: { none: { companyId } },
        voucherType: { not: "reversal" }
      }
    };

    const lines = await this.prisma.voucherLine.findMany({
      where,
      include: {
        voucher: { include: {
          party: { select: { id: true, name: true } },
          lines: { select: { taxCodeId: true, taxAmount: true, account: { select: { id: true, name: true, type: true, controlPurpose: true } }, item: { select: { name: true, group: { select: { name: true } } } } } }
        } },
        taxCode: true, account: { select: { name: true, type: true } }
      }
    });

    const legacyRows = lines.flatMap((line) => {
      const voucherType = line.voucher.voucherType;
      const isReturn = voucherType === "sales_return" || voucherType === "purchase_return";
      const type = voucherType === "sales_invoice" || voucherType === "sales_return" || voucherType === "receipt"
        ? "sales" : voucherType === "purchase" || voucherType === "purchase_return" || voucherType === "payment"
          ? "purchase" : line.credit.gt(0) ? "sales" : "purchase";
      const value = line.debit.gt(0) ? line.debit : line.credit;
      const taxAccount = line.accountId && [line.taxCode?.inputTaxAccountId, line.taxCode?.outputTaxAccountId].includes(line.accountId);
      if (!line.itemId && value.equals(line.taxAmount) && (taxAccount || ["Tax", "Output VAT"].includes(line.description || ""))) return [];
      return [{
        voucherId: line.voucherId,
        date: line.voucher.voucherDate,
        partyId: line.partyId ?? line.voucher.partyId ?? null,
        taxableAmount: isReturn ? value.neg() : value,
        vatAmount: isReturn ? line.taxAmount.neg() : line.taxAmount,
        type,
        taxCodeId: line.taxCodeId,
        taxCode: line.taxCode,
        inputTaxAccountIdSnapshot: line.taxCode?.inputTaxAccountId ?? null,
        outputTaxAccountIdSnapshot: line.taxCode?.outputTaxAccountId ?? null,
        rateSnapshot: line.taxCode?.rate ?? null,
        treatmentSnapshot: line.taxCode?.treatment ?? null,
        companyTaxRegistrationStatusSnapshot: line.voucher.issuerSnapshot && typeof line.voucher.issuerSnapshot === "object" && !Array.isArray(line.voucher.issuerSnapshot)
          ? String((line.voucher.issuerSnapshot as Prisma.JsonObject).taxRegistrationStatus ?? "unknown") : "unknown",
        companyVatEffectiveDateSnapshot: line.voucher.issuerSnapshot && typeof line.voucher.issuerSnapshot === "object" && !Array.isArray(line.voucher.issuerSnapshot) && typeof (line.voucher.issuerSnapshot as Prisma.JsonObject).vatEffectiveDate === "string"
          ? new Date(String((line.voucher.issuerSnapshot as Prisma.JsonObject).vatEffectiveDate)) : null,
        nonRecoverableVatAmount: new Prisma.Decimal(0),
        taxCodeNameSnapshot: line.taxCode?.name ?? null,
        voucher: line.voucher,
        party: line.voucher.party,
        sourceAccount: line.account
      }];
    });
    const rawRows = [
      ...recordedRows.map((row) => ({ ...row, taxCode: row.taxCode ?? null, sourceAccount: null })),
      ...legacyRows
    ];
    const mappedAccountIds = [...new Set(rawRows.flatMap((row) => {
      const accountId = row.type === "sales"
        ? row.outputTaxAccountIdSnapshot ?? row.taxCode?.outputTaxAccountId
        : row.inputTaxAccountIdSnapshot ?? row.taxCode?.inputTaxAccountId;
      return accountId ? [accountId] : [];
    }))];
    const mappedAccounts = mappedAccountIds.length ? await this.prisma.chartOfAccount.findMany({
      where: { companyId, id: { in: mappedAccountIds } }, select: { id: true, code: true, name: true }
    }) : [];
    const accountById = new Map(mappedAccounts.map((account) => [account.id, account]));
    const classifySource = (voucherType: string, voucherLines: Array<{ taxCodeId: string | null; taxAmount: Prisma.Decimal; account: { id: string; name: string; type: string; controlPurpose: CoaControlPurpose }; item: { name: string; group: { name: string } | null } | null }>, taxCodeId: string | null, vatAmount: Prisma.Decimal, mappedAccountId: string | null) => {
      if (voucherType === "sales_invoice" || voucherType === "sales_return") return "sales";
      if (voucherType !== "purchase" && voucherType !== "purchase_return") return "other";
      const matchingLines = voucherLines.filter((entry) => entry.taxCodeId === taxCodeId && entry.account.id !== mappedAccountId && entry.taxAmount.abs().equals(vatAmount.abs()));
      const sourceLines = matchingLines.length ? matchingLines : voucherLines.filter((entry) => entry.account.id !== mappedAccountId);
      const fixedAsset = sourceLines.some((entry) => entry.account.type === "asset" && (entry.account.controlPurpose === "fixed_asset" || /fixed|property|plant|equipment|vehicle|furniture/i.test(`${entry.account.name} ${entry.item?.name ?? ""} ${entry.item?.group?.name ?? ""}`)));
      if (fixedAsset) return "fixed_asset";
      if (sourceLines.some((entry) => entry.account.type === "expense")) return "expense";
      return "purchase";
    };
    return rawRows.map((row) => {
      const voucher = row.voucher;
      const voucherType = voucher && "reversalOfVoucher" in voucher
        ? voucher.reversalOfVoucher?.voucherType ?? voucher.voucherType
        : voucher?.voucherType ?? "other";
      const partyRegistration = "partyTaxRegistrationStatusSnapshot" in row ? row.partyTaxRegistrationStatusSnapshot : null;
      const transactionType = "transactionTypeSnapshot" in row ? row.transactionTypeSnapshot : null;
      const evidenceReference = "evidenceReferenceSnapshot" in row ? row.evidenceReferenceSnapshot : null;
      const evidenceDate = "evidenceDateSnapshot" in row ? row.evidenceDateSnapshot : null;
      const accountId = row.type === "sales"
        ? row.outputTaxAccountIdSnapshot ?? row.taxCode?.outputTaxAccountId ?? null
        : row.inputTaxAccountIdSnapshot ?? row.taxCode?.inputTaxAccountId ?? null;
      return {
        id: "id" in row ? row.id : undefined,
        voucherId: row.voucherId,
        documentNumber: row.voucher?.voucherNumber ?? null,
        date: row.date,
        partyId: row.partyId,
        partyName: row.party?.name ?? row.voucher?.party?.name ?? null,
        taxableAmount: row.taxableAmount,
        vatAmount: row.vatAmount,
        type: row.type,
        source: classifySource(voucherType, voucher?.lines ?? [], row.taxCodeId, row.vatAmount, accountId),
        taxCodeId: row.taxCodeId,
        taxCodeName: row.taxCodeNameSnapshot ?? row.taxCode?.name ?? null,
        treatment: row.treatmentSnapshot ?? row.taxCode?.treatment ?? null,
        supplyCategory: "supplyCategorySnapshot" in row ? row.supplyCategorySnapshot ?? null : null,
        companyTaxRegistrationStatus: row.companyTaxRegistrationStatusSnapshot ?? "unknown",
        companyVatEffectiveDate: row.companyVatEffectiveDateSnapshot ?? null,
        partyTaxRegistrationStatus: partyRegistration ?? null,
        transactionType: transactionType ?? "domestic",
        evidenceReference: evidenceReference ?? null,
        evidenceDate: evidenceDate ?? null,
        nonRecoverableVatAmount: row.nonRecoverableVatAmount ?? new Prisma.Decimal(0),
        vatChargedAmount: row.type === "purchase"
          ? row.vatAmount.add(row.nonRecoverableVatAmount ?? 0)
          : row.vatAmount,
        vatExplanation: this.vatExplanation({
          type: row.type,
          treatment: row.treatmentSnapshot ?? row.taxCode?.treatment ?? null,
          vatAmount: row.vatAmount,
          nonRecoverableVatAmount: row.nonRecoverableVatAmount ?? new Prisma.Decimal(0),
          companyTaxRegistrationStatus: row.companyTaxRegistrationStatusSnapshot ?? "unknown",
          companyVatEffectiveDate: row.companyVatEffectiveDateSnapshot ?? null,
          date: row.date
        }),
        rate: row.rateSnapshot ?? row.taxCode?.rate ?? null,
        mappedVatAccount: accountId ? accountById.get(accountId) ?? null : null
      };
    }).sort((a, b) => a.date.getTime() - b.date.getTime() || (a.documentNumber ?? "").localeCompare(b.documentNumber ?? ""));
  }

  private vatExplanation(args: {
    type: string;
    treatment: string | null;
    vatAmount: Prisma.Decimal;
    nonRecoverableVatAmount: Prisma.Decimal;
    companyTaxRegistrationStatus: string;
    companyVatEffectiveDate: Date | null;
    date: Date;
  }) {
    if (args.type === "purchase" && args.nonRecoverableVatAmount.gt(0)) {
      return `VAT charged ${args.nonRecoverableVatAmount.toFixed(2)}, nonrecoverable`;
    }
    if (args.treatment === "exempt") return "Exempt item";
    if (args.treatment === "zero_rated") return "Zero-rated item";
    if (args.treatment === "unclassified") return "Unclassified item: review tax treatment";
    if (!args.vatAmount.isZero()) return null;
    if (args.companyTaxRegistrationStatus === "pan_registered") return "No VAT charged: PAN-only company";
    if (args.companyTaxRegistrationStatus === "vat_registered" && args.companyVatEffectiveDate) {
      const dateDay = Date.UTC(args.date.getUTCFullYear(), args.date.getUTCMonth(), args.date.getUTCDate());
      const effectiveDay = Date.UTC(args.companyVatEffectiveDate.getUTCFullYear(), args.companyVatEffectiveDate.getUTCMonth(), args.companyVatEffectiveDate.getUTCDate());
      if (dateDay < effectiveDay) return "No VAT charged: before VAT effective date";
    }
    if (args.companyTaxRegistrationStatus !== "vat_registered") return "No VAT charged: company not VAT registered";
    return args.treatment === "standard" ? "Standard-rated item, no VAT charged" : null;
  }

  async vatReport(user: AuthUser, from?: Date, to?: Date, fromBs?: string, toBs?: string) {
    const fromResolved = from || (fromBs ? resolveAdDate(undefined, fromBs).date : undefined);
    const toResolved = to || (toBs ? resolveAdDate(undefined, toBs).date : undefined);
    const rows = await this.buildVatRegister(user.companyId, fromResolved, toResolved);
    return { rows };
  }

  async taxableTurnoverMonitoring(user: AuthUser, asOf = new Date()) {
    const end = new Date(Date.UTC(asOf.getUTCFullYear(), asOf.getUTCMonth(), asOf.getUTCDate(), 23, 59, 59, 999));
    const start = new Date(end);
    start.setUTCDate(1);
    start.setUTCMonth(start.getUTCMonth() - 11);
    start.setUTCHours(0, 0, 0, 0);
    const [company, invoices] = await Promise.all([
      this.prisma.company.findUnique({ where: { id: user.companyId }, select: { taxRegistrationStatus: true, vatEffectiveDate: true, trackTaxableExemptSales: true } }),
      this.prisma.invoice.findMany({
        where: { companyId: user.companyId, status: "posted", type: { in: ["sales", "sales_return"] }, date: { gte: start, lte: end } },
        select: { id: true, type: true, date: true, items: { select: { amount: true, taxTreatmentSnapshot: true, supplyCategorySnapshot: true } } }
      })
    ]);
    const total = () => new Prisma.Decimal(0);
    let goods = total(); let services = total(); let unclassified = total(); let exempt = total();
    for (const invoice of invoices) {
      const sign = invoice.type === "sales_return" ? -1 : 1;
      for (const line of invoice.items) {
        const amount = line.amount.mul(sign);
        if (line.taxTreatmentSnapshot === "unclassified") { unclassified = unclassified.add(amount); continue; }
        if (line.taxTreatmentSnapshot === "exempt") { exempt = exempt.add(amount); continue; }
        if (line.taxTreatmentSnapshot !== "standard" && line.taxTreatmentSnapshot !== "zero_rated") continue;
        if (line.supplyCategorySnapshot === "services") services = services.add(amount);
        else if (line.supplyCategorySnapshot === "goods") goods = goods.add(amount);
        else unclassified = unclassified.add(amount);
      }
    }
    const mixed = goods.gt(0) && services.gt(0);
    const activity = mixed ? "mixed" : services.gt(0) ? "services" : "goods";
    const effectiveDate = new Date("2024-07-16T00:00:00.000Z");
    const currentCriteriaApplies = end >= effectiveDate;
    const goodsThreshold = new Prisma.Decimal(5_000_000);
    const servicesThreshold = new Prisma.Decimal(currentCriteriaApplies ? 3_000_000 : 2_000_000);
    const applicableThreshold = activity === "goods" ? goodsThreshold : servicesThreshold;
    const knownTaxableTurnover = goods.add(services);
    return {
      period: { from: start, to: end, months: 12 },
      activity,
      amounts: {
        goodsTaxableSales: goods.toFixed(2), servicesTaxableSales: services.toFixed(2),
        knownTaxableSales: knownTaxableTurnover.toFixed(2), exemptSales: exempt.toFixed(2),
        unclassifiedSales: unclassified.toFixed(2)
      },
      criteria: {
        source: "IRD VAT Rules Rule 7 and VAT Act Section 9 small-business exemption; indicator only",
        effectiveFrom: currentCriteriaApplies ? effectiveDate : null,
        goodsThresholdNpr: goodsThreshold.toFixed(2),
        servicesOrMixedThresholdNpr: servicesThreshold.toFixed(2),
        applicableThresholdNpr: applicableThreshold.toFixed(2),
        thresholdIndicator: knownTaxableTurnover.gte(applicableThreshold) ? "review_registration" : "below_threshold",
        usesRecordedSalesOnly: true,
        limitation: "This is a software monitoring indicator based on saved sales classifications. It excludes purchases and unclassified turnover from the threshold comparison and does not assess special mandatory-registration rules or decide legal registration status. Review the full facts with the IRD or a qualified adviser."
      },
      company: {
        taxRegistrationStatus: company?.taxRegistrationStatus ?? "unknown",
        vatEffectiveDate: company?.vatEffectiveDate ?? null,
        trackingEnabled: isCompanyVatRegistered(company?.taxRegistrationStatus) || Boolean(company?.trackTaxableExemptSales)
      }
    };
  }

  async taxCodeReport(user: AuthUser, from?: Date, to?: Date, fromBs?: string, toBs?: string) {
    const fromResolved = from || (fromBs ? resolveAdDate(undefined, fromBs).date : undefined);
    const toResolved = to || (toBs ? resolveAdDate(undefined, toBs).date : undefined);
    const [rows, company] = await Promise.all([
      this.buildVatRegister(user.companyId, fromResolved, toResolved),
      this.prisma.company.findUnique({ where: { id: user.companyId }, select: { taxRegistrationStatus: true } }),
    ]);
    const taxCodes = isCompanyVatRegistered(company?.taxRegistrationStatus)
      ? await this.prisma.taxCode.findMany({
        where: { companyId: user.companyId, isActive: true },
        include: {
          inputTaxAccount: { select: { id: true, code: true, name: true } },
          outputTaxAccount: { select: { id: true, code: true, name: true } },
        },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      })
      : [];
    return { taxCodes, rows };
  }

  async listReportableTaxCodes(user: AuthUser) {
    const company = await this.prisma.company.findUnique({ where: { id: user.companyId }, select: { taxRegistrationStatus: true } });
    if (!isCompanyVatRegistered(company?.taxRegistrationStatus)) return [];
    return this.prisma.taxCode.findMany({
      where: { companyId: user.companyId, isActive: true },
      select: { id: true, name: true, rate: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    });
  }

  async vatSummary(user: AuthUser, from?: Date, to?: Date, fromBs?: string, toBs?: string) {
    const fromResolved = from || (fromBs ? resolveAdDate(undefined, fromBs).date : undefined);
    const toResolved = to || (toBs ? resolveAdDate(undefined, toBs).date : undefined);
    const rows = await this.buildVatRegister(user.companyId, fromResolved, toResolved);
    let totalSalesVat = new Prisma.Decimal(0);
    let totalPurchaseVat = new Prisma.Decimal(0);
    for (const row of rows) {
      if (row.type === "sales") totalSalesVat = totalSalesVat.add(row.vatAmount);
      if (row.type === "purchase") totalPurchaseVat = totalPurchaseVat.add(row.vatAmount);
    }
    return {
      totalSalesVat,
      totalPurchaseVat,
      netVat: totalSalesVat.sub(totalPurchaseVat)
    };
  }
}
