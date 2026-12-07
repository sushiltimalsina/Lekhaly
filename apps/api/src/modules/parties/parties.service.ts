import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import type { AuthUser } from "../../common/auth/auth.types";
import { validateRegistrationIdentifiers } from "../../common/transactions/transaction-validation";

@Injectable()
export class PartiesService {
  constructor(private prisma: PrismaService) { }

  private async resolveDefaultControlAccount(companyId: string, type: "receivable" | "payable") {
    const accountCode = type === "receivable" ? "1121" : "3111";
    const accountType = type === "receivable" ? "asset" : "liability";
    const account = await this.prisma.chartOfAccount.findFirst({
      where: { companyId, type: accountType, controlPurpose: type === "receivable" ? "trade_receivable" : "trade_payable", isActive: true, isPostable: true },
      orderBy: [{ code: "asc" }]
    });

    if (!account) {
      throw new BadRequestException(
        type === "receivable"
          ? "A trade receivable control account is missing. Configure an active postable asset ledger with trade receivable purpose."
          : "A trade payable control account is missing. Configure an active postable liability ledger with trade payable purpose."
      );
    }

    return account.id;
  }

  private async validateControlAccount(companyId: string, type: "receivable" | "payable", accountId?: string | null) {
    if (!accountId) return null;

    const accountType = type === "receivable" ? "asset" : "liability";

    const account = await this.prisma.chartOfAccount.findFirst({
      where: {
        companyId,
        id: accountId,
        type: accountType,
        controlPurpose: type === "receivable" ? "trade_receivable" : "trade_payable",
        isActive: true,
        isPostable: true
      }
    });

    if (!account) {
      throw new BadRequestException(
        type === "receivable"
          ? "Receivable account must be a company-owned, active, postable trade receivable asset account."
          : "Payable account must be a company-owned, active, postable trade payable liability account."
      );
    }

    return account.id;
  }

  async create(user: AuthUser, input: Prisma.PartyCreateInput) {
    const partyType = input.type ?? "customer";
    const taxRegistrationStatus = (input as any).taxRegistrationStatus ?? (input.vatNumber ? "vat_registered" : "unknown");
    validateRegistrationIdentifiers({
      status: taxRegistrationStatus, panNumber: input.panNumber, vatNumber: input.vatNumber, label: "Party"
    });
    const data: any = {
      companyId: user.companyId,
      type: partyType,
      name: input.name,
      email: input.email,
      phone: input.phone,
      address: input.address,
      panNumber: input.panNumber,
      vatNumber: input.vatNumber,
      taxRegistrationStatus,
      creditDays: (input as any).creditDays ?? null
    };

    if (partyType === "customer" || partyType === "both") {
      data.receivableAccountId = await this.validateControlAccount(
        user.companyId,
        "receivable",
        (input as any).receivableAccountId
      ) ?? await this.resolveDefaultControlAccount(user.companyId, "receivable");
    }

    if (partyType === "supplier" || partyType === "both") {
      data.payableAccountId = await this.validateControlAccount(
        user.companyId,
        "payable",
        (input as any).payableAccountId
      ) ?? await this.resolveDefaultControlAccount(user.companyId, "payable");
    }

    return this.prisma.party.create({
      data
    });
  }

  async update(user: AuthUser, id: string, input: Prisma.PartyUpdateInput) {
    const party = await this.prisma.party.findFirst({
      where: { id, companyId: user.companyId }
    });
    if (!party) throw new NotFoundException("Party not found");

    const nextType = (input.type ?? party.type) as any;
    const data: any = { ...input };
    const nextRegistration = (input as any).taxRegistrationStatus ?? party.taxRegistrationStatus;
    validateRegistrationIdentifiers({
      status: nextRegistration,
      panNumber: input.panNumber === undefined ? party.panNumber : input.panNumber as string | null,
      vatNumber: input.vatNumber === undefined ? party.vatNumber : input.vatNumber as string | null,
      label: "Party"
    });

    if (nextType === "customer" || nextType === "both") {
      data.receivableAccountId = await this.validateControlAccount(
        user.companyId,
        "receivable",
        (input as any).receivableAccountId ?? party.receivableAccountId
      ) ?? await this.resolveDefaultControlAccount(user.companyId, "receivable");
    }

    if (nextType === "supplier" || nextType === "both") {
      data.payableAccountId = await this.validateControlAccount(
        user.companyId,
        "payable",
        (input as any).payableAccountId ?? party.payableAccountId
      ) ?? await this.resolveDefaultControlAccount(user.companyId, "payable");
    }

    return this.prisma.party.update({
      where: { id },
      data
    });
  }

  async get(user: AuthUser, id: string) {
    const party = await this.prisma.party.findFirst({
      where: { id, companyId: user.companyId }
    });
    if (!party) throw new NotFoundException("Party not found");
    return party;
  }

  async statement(user: AuthUser, id: string, filters: { from?: Date; to?: Date; type?: "receivable" | "payable" }) {
    const party = await this.get(user, id);
    const accounts = await this.prisma.chartOfAccount.findMany({
      where: {
        companyId: user.companyId,
        controlPurpose: filters.type === "receivable" ? "trade_receivable" : filters.type === "payable" ? "trade_payable" : { in: ["trade_receivable", "trade_payable"] }
      },
      select: { id: true, code: true, name: true, controlPurpose: true }
    });
    const purposeByAccount = new Map(accounts.map((account) => [account.id, account.controlPurpose]));
    if (!accounts.length) return { partyId: party.id, partyName: party.name, from: filters.from ?? null, to: filters.to ?? new Date(), receivable: null, payable: null };
    const purposes = ["trade_receivable", "trade_payable"] as const;
    const openingBalances = Object.fromEntries(purposes.map((purpose) => [purpose, new Prisma.Decimal(0)])) as Record<typeof purposes[number], Prisma.Decimal>;
    if (filters.from) {
      const openingLines = await this.prisma.voucherLine.findMany({
        where: { companyId: user.companyId, partyId: id, accountId: { in: accounts.map((a) => a.id) }, voucher: { status: "posted", voucherDate: { lt: filters.from } } },
        select: { accountId: true, debit: true, credit: true }
      });
      for (const line of openingLines) {
        const purpose = purposeByAccount.get(line.accountId);
        if (purpose === "trade_receivable") openingBalances[purpose] = openingBalances[purpose].add(line.debit).sub(line.credit);
        else if (purpose === "trade_payable") openingBalances[purpose] = openingBalances[purpose].add(line.credit).sub(line.debit);
      }
    }
    const to = filters.to ?? new Date();
    const lines = await this.prisma.voucherLine.findMany({
      where: {
        companyId: user.companyId,
        partyId: id,
        accountId: { in: accounts.map((a) => a.id) },
        voucher: { status: "posted", voucherDate: { ...(filters.from ? { gte: filters.from } : {}), lte: to } }
      },
      include: { voucher: true, account: { select: { code: true, name: true, controlPurpose: true } } },
      orderBy: [{ voucher: { voucherDate: "asc" } }, { voucher: { voucherNumber: "asc" } }, { lineNo: "asc" }]
    });
    const running = { ...openingBalances };
    const movements = lines.map((line) => {
      const purpose = purposeByAccount.get(line.accountId);
      const receivable = purpose === "trade_receivable";
      const debit = receivable ? line.debit : line.credit;
      const credit = receivable ? line.credit : line.debit;
      const key = purpose as typeof purposes[number];
      running[key] = running[key].add(debit).sub(credit);
      return {
        date: line.voucher.voucherDate,
        voucherId: line.voucherId,
        voucherNumber: line.voucher.voucherNumber,
        voucherType: line.voucher.voucherType,
        referenceNo: line.voucher.referenceNo,
        description: line.description ?? line.voucher.memo ?? line.voucher.voucherType,
        accountCode: line.account.code,
        accountName: line.account.name,
        type: receivable ? "receivable" : "payable",
        debit,
        credit,
        balance: running[key]
      };
    });
    return {
      partyId: party.id,
      partyName: party.name,
      from: filters.from ?? null,
      to,
      receivable: filters.type === "payable" ? null : { openingBalance: openingBalances.trade_receivable, closingBalance: running.trade_receivable },
      payable: filters.type === "receivable" ? null : { openingBalance: openingBalances.trade_payable, closingBalance: running.trade_payable },
      movements: movements.filter((movement) => filters.type === "receivable" ? movement.type === "receivable" : filters.type === "payable" ? movement.type === "payable" : true)
    };
  }

  async list(
    user: AuthUser,
    filters: { type?: string; isActive?: boolean; q?: string; skip?: number; take?: number; includeBalance?: boolean }
  ): Promise<any[]> {
    const where: Prisma.PartyWhereInput = { companyId: user.companyId };
    if (filters.type === "customer") where.type = { in: ["customer", "both"] };
    else if (filters.type === "supplier") where.type = { in: ["supplier", "both"] };
    else if (filters.type) where.type = filters.type as any;
    if (filters.isActive !== undefined) where.isActive = filters.isActive;
    if (filters.q) where.OR = [
      { name: { contains: filters.q, mode: "insensitive" } },
      { email: { contains: filters.q, mode: "insensitive" } },
      { phone: { contains: filters.q, mode: "insensitive" } },
      { panNumber: { contains: filters.q, mode: "insensitive" } },
      { vatNumber: { contains: filters.q, mode: "insensitive" } }
    ];

    const parties = await this.prisma.party.findMany({
      where,
      orderBy: { name: "asc" },
      skip: filters.skip ? Number(filters.skip) : 0,
      take: filters.take ? Number(filters.take) : 1000
    });

    if (filters.includeBalance || String(filters.includeBalance) === 'true') {
      const partyIds = parties.map(p => p.id);
      if (!partyIds.length) return [];
      const [controlAccounts, balances] = await Promise.all([
        this.prisma.chartOfAccount.findMany({
          where: { companyId: user.companyId, controlPurpose: { in: ["trade_receivable", "trade_payable"] } },
          select: { id: true, controlPurpose: true }
        }),
        this.prisma.voucherLine.groupBy({
          by: ["partyId", "accountId"],
          where: {
            companyId: user.companyId,
            partyId: { in: partyIds, not: null },
            voucher: { status: "posted" }
          },
          _sum: { debit: true, credit: true }
        })
      ]);
      const purposeByAccount = new Map(controlAccounts.map(account => [account.id, account.controlPurpose]));
      const balanceByParty = new Map<string, { receivable: Prisma.Decimal; payable: Prisma.Decimal }>();
      for (const balance of balances) {
        if (!balance.partyId) continue;
        const purpose = purposeByAccount.get(balance.accountId);
        if (purpose !== "trade_receivable" && purpose !== "trade_payable") continue;
        const total = balanceByParty.get(balance.partyId) ?? {
          receivable: new Prisma.Decimal(0), payable: new Prisma.Decimal(0)
        };
        const debit = balance._sum.debit ?? new Prisma.Decimal(0);
        const credit = balance._sum.credit ?? new Prisma.Decimal(0);
        if (purpose === "trade_receivable") total.receivable = total.receivable.add(debit).sub(credit);
        else total.payable = total.payable.add(credit).sub(debit);
        balanceByParty.set(balance.partyId, total);
      }

      return parties.map(p => {
        const balances = balanceByParty.get(p.id) ?? {
          receivable: new Prisma.Decimal(0), payable: new Prisma.Decimal(0)
        };
        return {
          ...p,
          tradeReceivableBalance: balances.receivable,
          tradePayableBalance: balances.payable,
          netFinancialExposure: balances.receivable.sub(balances.payable),
          closingBalance: balances.receivable.sub(balances.payable)
        };
      });
    }

    return parties;
  }

  async remove(user: AuthUser, id: string) {
    const party = await this.prisma.party.findFirst({
      where: { id, companyId: user.companyId }
    });
    if (!party) throw new NotFoundException("Party not found");

    const [lineUsage, voucherUsage] = await Promise.all([
      this.prisma.voucherLine.count({
        where: { companyId: user.companyId, partyId: id }
      }),
      this.prisma.voucher.count({
        where: { companyId: user.companyId, partyId: id }
      })
    ]);
    if (lineUsage + voucherUsage > 0) throw new BadRequestException("Party is referenced by vouchers");

    return this.prisma.party.update({
      where: { id },
      data: { isActive: false }
    });
  }

  async restore(user: AuthUser, id: string) {
    const party = await this.prisma.party.findFirst({
      where: { id, companyId: user.companyId }
    });
    if (!party) throw new NotFoundException("Party not found");

    return this.prisma.party.update({
      where: { id },
      data: { isActive: true }
    });
  }
}
