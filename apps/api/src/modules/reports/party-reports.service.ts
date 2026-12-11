import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { AuthUser } from "../../common/auth/auth.types";
import { PrismaService } from "../../common/prisma/prisma.service";
import { PartiesService } from "../parties/parties.service";
import type { PartyReportQuery } from "./dto/operations-report.schemas";
import { localDateLabel, parseAccountingDate } from "./reporting-period";

const zero = new Prisma.Decimal(0);
type AgingSide = Awaited<ReturnType<PartiesService["aging"]>>["receivable"];
function compareToControl(side: AgingSide) {
  const documentBalance = Object.values(side.totals).reduce((amount, value) => amount.add(value), zero);
  const subledgerBalance = documentBalance.add(side.unagedOpeningBalance).sub(side.unappliedCreditTotal);
  return {
    documentBalance, dueBuckets: side.totals, unagedOpeningBalance: side.unagedOpeningBalance,
    unappliedCreditTotal: side.unappliedCreditTotal, subledgerBalance,
    controlBalance: side.controlBalance, difference: side.controlBalance.sub(subledgerBalance)
  };
}

@Injectable()
export class PartyReportsService {
  constructor(private readonly prisma: PrismaService, private readonly parties: PartiesService) {}

  private async context(companyId: string, query: PartyReportQuery) {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId }, select: { name: true, baseCurrency: true, timezone: true }
    });
    if (!company) throw new NotFoundException("Company not found");
    const asOf = parseAccountingDate(query.asOf, query.asOfBs) ?? localDateLabel(new Date(), company.timezone);
    return { companyId, companyName: company.name, currency: company.baseCurrency, timezone: company.timezone, asOf };
  }

  async reconciliation(user: AuthUser, partyId: string, query: PartyReportQuery) {
    const metadata = await this.context(user.companyId, query);
    const party = await this.prisma.party.findFirst({
      where: { companyId: user.companyId, id: partyId },
      select: { id: true, name: true, type: true, creditLimit: true, receivableAccountId: true, payableAccountId: true }
    });
    if (!party) throw new NotFoundException("Party not found");
    const aging = await this.parties.aging(user, partyId, { asOf: new Date(metadata.asOf) });
    const receivable = compareToControl(aging.receivable);
    const payable = compareToControl(aging.payable);
    const exposure = Prisma.Decimal.max(receivable.controlBalance, zero);
    return {
      metadata, party, receivable, payable,
      reconciled: receivable.difference.isZero() && payable.difference.isZero(),
      credit: {
        configuredLimit: party.creditLimit,
        receivableExposure: exposure,
        availableCredit: party.creditLimit?.sub(exposure) ?? null
      }
    };
  }

  async relatedParties(user: AuthUser, query: PartyReportQuery) {
    const metadata = await this.context(user.companyId, query);
    const date = new Date(metadata.asOf);
    const where: Prisma.PartyWhereInput = {
      companyId: user.companyId, relatedPartyType: { notIn: ["none", ""] },
      AND: [
        { OR: [{ relatedPartyFrom: null }, { relatedPartyFrom: { lte: date } }] },
        { OR: [{ relatedPartyTo: null }, { relatedPartyTo: { gte: date } }] }
      ]
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.party.findMany({
        where, select: { id: true, name: true, type: true, relatedPartyType: true, relatedPartyFrom: true, relatedPartyTo: true },
        orderBy: [{ name: "asc" }, { id: "asc" }], skip: (query.page - 1) * query.pageSize, take: query.pageSize
      }),
      this.prisma.party.count({ where })
    ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    return { metadata, rows, pagination: { page: query.page, pageSize: query.pageSize, total } };
  }
}
