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
      where: { companyId, type: accountType, code: accountCode, isActive: true, isPostable: true }
    });

    if (!account) {
      throw new BadRequestException(
        type === "receivable"
          ? "Accounts Receivable account (1121) is missing. Please configure the COA first."
          : "Accounts Payable account (3111) is missing. Please configure the COA first."
      );
    }

    return account.id;
  }

  private async validateControlAccount(companyId: string, type: "receivable" | "payable", accountId?: string | null) {
    if (!accountId) return null;

    const accountCode = type === "receivable" ? "1121" : "3111";
    const accountType = type === "receivable" ? "asset" : "liability";

    const account = await this.prisma.chartOfAccount.findFirst({
      where: {
        companyId,
        id: accountId,
        type: accountType,
        code: accountCode,
        isActive: true,
        isPostable: true
      }
    });

    if (!account) {
      throw new BadRequestException(
        type === "receivable"
          ? "Receivable account must be a valid, active, postable Accounts Receivable control account (1121)."
          : "Payable account must be a valid, active, postable Accounts Payable control account (3111)."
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

  async list(
    user: AuthUser,
    filters: { type?: string; isActive?: boolean; q?: string; skip?: number; take?: number; includeBalance?: boolean }
  ) {
    const where: Prisma.PartyWhereInput = { companyId: user.companyId };
    if (filters.type) where.type = filters.type as any;
    if (filters.isActive !== undefined) where.isActive = filters.isActive;
    if (filters.q) where.name = { contains: filters.q, mode: "insensitive" };

    const parties = await this.prisma.party.findMany({
      where,
      orderBy: { name: "asc" },
      skip: filters.skip ? Number(filters.skip) : 0,
      take: filters.take ? Number(filters.take) : 1000
    });

    if (filters.includeBalance || String(filters.includeBalance) === 'true') {
      const partyIds = parties.map(p => p.id);

      const balances = await this.prisma.voucherLine.groupBy({
        by: ['partyId'],
        where: {
          companyId: user.companyId,
          partyId: { in: partyIds, not: null },
          voucher: { status: "posted" }
        },
        _sum: {
          debit: true,
          credit: true
        }
      });

      const balanceMap = new Map(
        balances.map(b => [
          b.partyId,
          (Number(b._sum.debit) || 0) - (Number(b._sum.credit) || 0)
        ])
      );

      return parties.map(p => ({
        ...p,
        closingBalance: balanceMap.get(p.id) || 0
      }));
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
