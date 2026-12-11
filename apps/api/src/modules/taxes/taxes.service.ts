import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../common/prisma/prisma.service";
import type { AuthUser } from "../../common/auth/auth.types";
import { resolveAdDate } from "../../common/date/nepali-date";

@Injectable()
export class TaxesService {
  constructor(private prisma: PrismaService) {}

  async list(user: AuthUser, filters: { isActive?: boolean; q?: string }) {
    const where: Prisma.TaxCodeWhereInput = { companyId: user.companyId };
    if (filters.isActive !== undefined) where.isActive = filters.isActive;
    if (filters.q) where.name = { contains: filters.q, mode: "insensitive" };

    return this.prisma.taxCode.findMany({
      where,
      orderBy: [{ sortOrder: "asc" }, { name: "desc" }]
    });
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
    return this.prisma.taxCode.create({
      data: {
        companyId: user.companyId,
        name: input.name,
        rate: new Prisma.Decimal(input.rate),
        isInclusive: Boolean(input.isInclusive),
        inputTaxAccountId: input.inputTaxAccountId,
        outputTaxAccountId: input.outputTaxAccountId
      }
    });
  }

  async update(user: AuthUser, id: string, input: any) {
    const tax = await this.prisma.taxCode.findFirst({ where: { id, companyId: user.companyId } });
    if (!tax) throw new NotFoundException("Tax code not found");

    return this.prisma.taxCode.update({
      where: { id: tax.id },
      data: {
        name: input.name ?? tax.name,
        rate: input.rate !== undefined ? new Prisma.Decimal(input.rate) : tax.rate,
        isInclusive: input.isInclusive ?? tax.isInclusive,
        inputTaxAccountId: input.inputTaxAccountId ?? tax.inputTaxAccountId,
        outputTaxAccountId: input.outputTaxAccountId ?? tax.outputTaxAccountId
      }
    });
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
      include: { voucher: true, taxCode: true }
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
        taxCodeId: line.taxCodeId
      }];
    });
    return [...recordedRows, ...legacyRows].sort((a, b) => a.date.getTime() - b.date.getTime());
  }

  async vatReport(user: AuthUser, from?: Date, to?: Date, fromBs?: string, toBs?: string) {
    const fromResolved = from || (fromBs ? resolveAdDate(undefined, fromBs).date : undefined);
    const toResolved = to || (toBs ? resolveAdDate(undefined, toBs).date : undefined);
    const rows = await this.buildVatRegister(user.companyId, fromResolved, toResolved);
    return { rows };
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
