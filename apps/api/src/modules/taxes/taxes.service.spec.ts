import { Prisma } from "@prisma/client";
import type { AuthUser } from "../../common/auth/auth.types";
import { TaxesService } from "./taxes.service";

describe("TaxesService", () => {
  let service: TaxesService;
  let prisma: any;
  const user = { sub: "user-1", companyId: "company-1" } as AuthUser;

  beforeEach(() => {
    prisma = {
      taxCode: { findMany: jest.fn(), findFirst: jest.fn(), create: jest.fn(), update: jest.fn() },
      vatRegisterLine: { findMany: jest.fn().mockResolvedValue([]) },
      voucherLine: { findMany: jest.fn() }
    };
    service = new TaxesService(prisma);
  });

  it("builds VAT summary", async () => {
    prisma.voucherLine.findMany.mockResolvedValue([
      {
        voucherId: "v-1",
        voucher: { voucherDate: new Date() },
        partyId: null,
        debit: new Prisma.Decimal(0),
        credit: new Prisma.Decimal(100),
        taxAmount: new Prisma.Decimal(13),
        taxCodeId: "tax-1"
      },
      {
        voucherId: "v-2",
        voucher: { voucherDate: new Date() },
        partyId: null,
        debit: new Prisma.Decimal(100),
        credit: new Prisma.Decimal(0),
        taxAmount: new Prisma.Decimal(10),
        taxCodeId: "tax-2"
      }
    ]);

    const summary = await service.vatSummary(user, undefined, undefined);
    expect(summary.totalSalesVat.toString()).toBe("13");
    expect(summary.totalPurchaseVat.toString()).toBe("10");
    expect(summary.netVat.toString()).toBe("3");
  });

  it("combines recorded VAT and signed legacy returns without including generated VAT posting lines", async () => {
    const date = new Date();
    const vat = new Prisma.Decimal(13);
    const line = {
      voucherId: "legacy-return", voucher: { voucherDate: date, voucherType: "sales_return" },
      debit: new Prisma.Decimal(100), credit: new Prisma.Decimal(0), taxAmount: vat, taxCodeId: "vat"
    };
    prisma.vatRegisterLine.findMany.mockResolvedValue([
      { voucherId: "new-invoice", date, type: "sales", vatAmount: vat.mul(2) }
    ]);
    prisma.voucherLine.findMany.mockResolvedValue([
      line,
      { ...line, debit: vat, description: "Output VAT" }
    ]);
    const result = await service.vatSummary(user);
    expect(result.totalSalesVat.toString()).toBe("13");
    expect(prisma.voucherLine.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ voucher: expect.objectContaining({ vatRegisterLines: { none: { companyId: user.companyId } } }) })
    }));
  });
});
