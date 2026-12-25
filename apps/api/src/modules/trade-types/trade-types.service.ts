import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma/prisma.service";
import type { AuthUser } from "../../common/auth/auth.types";
import { isCompanyVatRegistered, isVat13TradeType } from "../../common/transactions/transaction-validation";

type Scope = "both" | "sales" | "purchases";
@Injectable()
export class TradeTypesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: AuthUser, query: { appliesTo?: Scope; isActive?: "true" | "false"; take?: number }) {
    const appliesTo = query.appliesTo;
    const [company, types] = await Promise.all([this.prisma.company.findUnique({ where: { id: user.companyId }, select: { taxRegistrationStatus: true } }), this.prisma.tradeType.findMany({
      where: { companyId: user.companyId, ...(appliesTo && appliesTo !== "both" ? { appliesTo: { in: ["both", appliesTo] } } : appliesTo ? { appliesTo: "both" } : {}), ...(query.isActive ? { isActive: query.isActive === "true" } : {}) },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }], take: Math.min(query.take || 100, 500),
    })]);
    return { data: isCompanyVatRegistered(company?.taxRegistrationStatus) ? types : types.filter((type) => !isVat13TradeType(type.name)) };
  }

  async create(user: AuthUser, input: { name: string; appliesTo?: Scope; isActive?: boolean }) {
    const name = input.name.trim();
    if (!name) throw new BadRequestException("Trade type name is required.");
    if (isVat13TradeType(name) && !(await this.companyIsVatRegistered(user.companyId))) throw new BadRequestException("VAT 13% trade type is available only to a VAT-registered company.");
    return this.prisma.tradeType.create({ data: { companyId: user.companyId, name, appliesTo: input.appliesTo ?? "both", isActive: input.isActive ?? true } });
  }

  async update(user: AuthUser, id: string, input: { name?: string; appliesTo?: Scope; isActive?: boolean }) {
    const current = await this.prisma.tradeType.findFirst({ where: { id, companyId: user.companyId } });
    if (!current) throw new NotFoundException("Trade type not found.");
    if (input.name !== undefined && !input.name.trim()) throw new BadRequestException("Trade type name is required.");
    if (isVat13TradeType(input.name ?? current.name) && !(await this.companyIsVatRegistered(user.companyId))) throw new BadRequestException("VAT 13% trade type is available only to a VAT-registered company.");
    return this.prisma.tradeType.update({ where: { id }, data: { ...(input.name !== undefined ? { name: input.name.trim() } : {}), ...(input.appliesTo ? { appliesTo: input.appliesTo } : {}), ...(input.isActive !== undefined ? { isActive: input.isActive } : {}) } });
  }

  async reorder(user: AuthUser, rows: { id: string; sortOrder: number }[]) {
    await this.prisma.$transaction(rows.map((row) => this.prisma.tradeType.updateMany({ where: { id: row.id, companyId: user.companyId }, data: { sortOrder: row.sortOrder } })));
    return { success: true };
  }

  async remove(user: AuthUser, id: string) {
    const deleted = await this.prisma.tradeType.deleteMany({ where: { id, companyId: user.companyId } });
    if (!deleted.count) throw new NotFoundException("Trade type not found.");
    return { success: true };
  }

  private async companyIsVatRegistered(companyId: string) {
    const company = await this.prisma.company.findUnique({ where: { id: companyId }, select: { taxRegistrationStatus: true } });
    return isCompanyVatRegistered(company?.taxRegistrationStatus);
  }
}
