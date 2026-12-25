import { BadRequestException, Injectable } from "@nestjs/common";
import { PrismaService } from "../../common/prisma/prisma.service";
import type { AuthUser } from "../../common/auth/auth.types";
import { isCompanyVatRegistered, isVat13TradeType } from "../../common/transactions/transaction-validation";

@Injectable()
export class SaleTypesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(user: AuthUser, data: { name: string; isActive?: boolean }) {
    const name = data.name.trim();
    const company = await this.prisma.company.findUnique({ where: { id: user.companyId }, select: { taxRegistrationStatus: true } });
    if (isVat13TradeType(name) && !isCompanyVatRegistered(company?.taxRegistrationStatus)) {
      throw new BadRequestException("VAT 13% trade type is available only to a VAT-registered company.");
    }
    return this.prisma.tradeType.create({ data: { companyId: user.companyId, name, appliesTo: "sales", isActive: data.isActive ?? true } });
  }

  async list(user: AuthUser, query: { isActive?: "true" | "false"; take?: number }) {
    const [company, data] = await Promise.all([
      this.prisma.company.findUnique({ where: { id: user.companyId }, select: { taxRegistrationStatus: true } }),
      this.prisma.tradeType.findMany({ where: { companyId: user.companyId, appliesTo: { in: ["both", "sales"] }, ...(query.isActive ? { isActive: query.isActive === "true" } : {}) }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], take: query.take || 100 })
    ]);
    return { data: isCompanyVatRegistered(company?.taxRegistrationStatus) ? data : data.filter((type) => !isVat13TradeType(type.name)) };
  }

  async updateSortOrder(user: AuthUser, rows: { id: string; sortOrder: number }[]) {
    await this.prisma.$transaction(rows.map((row) => this.prisma.tradeType.updateMany({ where: { id: row.id, companyId: user.companyId, appliesTo: { in: ["both", "sales"] } }, data: { sortOrder: row.sortOrder } })));
    return { success: true };
  }
}
