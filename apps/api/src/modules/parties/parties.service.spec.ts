import { BadRequestException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PartiesService } from "./parties.service";

describe("PartiesService", () => {
  let service: PartiesService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      party: {
        create: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn()
      },
      chartOfAccount: {
        findFirst: jest.fn(),
        findMany: jest.fn()
      },
      voucherLine: {
        groupBy: jest.fn()
      }
    };
    service = new PartiesService(prisma);
  });

  it("links customer parties to the default receivable account", async () => {
    prisma.chartOfAccount.findFirst.mockResolvedValue({ id: "ar-1" });
    prisma.party.create.mockResolvedValue({ id: "party-1", type: "customer" });

    await service.create({ companyId: "company-1" } as any, {
      companyId: "company-1",
      type: "customer",
      name: "Alice Customer"
    } as any);

    expect(prisma.chartOfAccount.findFirst).toHaveBeenCalledWith({
      where: { companyId: "company-1", type: "asset", controlPurpose: "trade_receivable", isActive: true, isPostable: true },
      orderBy: [{ code: "asc" }]
    });
    expect(prisma.party.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        companyId: "company-1",
        type: "customer",
        name: "Alice Customer",
        receivableAccountId: "ar-1"
      })
    });
  });

  it("links supplier parties to the default payable account", async () => {
    prisma.chartOfAccount.findFirst.mockResolvedValue({ id: "ap-1" });
    prisma.party.create.mockResolvedValue({ id: "party-2", type: "supplier" });

    await service.create({ companyId: "company-1" } as any, {
      companyId: "company-1",
      type: "supplier",
      name: "Bob Vendor"
    } as any);

    expect(prisma.chartOfAccount.findFirst).toHaveBeenCalledWith({
      where: { companyId: "company-1", type: "liability", controlPurpose: "trade_payable", isActive: true, isPostable: true },
      orderBy: [{ code: "asc" }]
    });
    expect(prisma.party.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        companyId: "company-1",
        type: "supplier",
        name: "Bob Vendor",
        payableAccountId: "ap-1"
      })
    });
  });

  it("rejects customer creation when no receivable account exists", async () => {
    prisma.chartOfAccount.findFirst.mockResolvedValue(null);

    await expect(service.create({ companyId: "company-1" } as any, {
      companyId: "company-1",
      type: "customer",
      name: "Missing AR"
    } as any)).rejects.toThrow(BadRequestException);
  });

  it("rejects non-control accounts when linking a customer to a receivable account", async () => {
    prisma.chartOfAccount.findFirst.mockResolvedValue(null);

    await expect(service.create({ companyId: "company-1" } as any, {
      companyId: "company-1",
      type: "customer",
      name: "Bad Customer",
      receivableAccountId: "wrong-account-id"
    } as any)).rejects.toThrow(BadRequestException);
  });

  it("validates configured trade control purpose instead of requiring COA codes 1121 and 3111", async () => {
    prisma.chartOfAccount.findFirst.mockResolvedValue({ id: "custom-ar-1" });
    prisma.party.create.mockResolvedValue({ id: "party-custom", type: "customer", receivableAccountId: "custom-ar-1" });

    await service.create({ companyId: "company-1" } as any, {
      type: "customer", name: "Mapped Customer", receivableAccountId: "custom-ar-1"
    } as any);

    expect(prisma.chartOfAccount.findFirst).toHaveBeenCalledWith({ where: {
      companyId: "company-1", id: "custom-ar-1", type: "asset", controlPurpose: "trade_receivable", isActive: true, isPostable: true
    } });
  });

  it("includes both-role parties in customer and supplier portal filtering", async () => {
    prisma.party.findMany.mockResolvedValue([]);
    await service.list({ companyId: "company-1" } as any, { type: "customer" });
    expect(prisma.party.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { companyId: "company-1", type: { in: ["customer", "both"] } }
    }));
  });

  it("derives separate trade AR/AP totals from control-purpose accounts only", async () => {
    prisma.party.findMany.mockResolvedValue([{ id: "party-1", type: "both", name: "Dual Party" }]);
    prisma.chartOfAccount.findMany.mockResolvedValue([
      { id: "ar-1", controlPurpose: "trade_receivable" },
      { id: "ap-1", controlPurpose: "trade_payable" }
    ]);
    prisma.voucherLine.groupBy.mockResolvedValue([
      { partyId: "party-1", accountId: "ar-1", _sum: { debit: new Prisma.Decimal(150), credit: new Prisma.Decimal(20) } },
      { partyId: "party-1", accountId: "ap-1", _sum: { debit: new Prisma.Decimal(10), credit: new Prisma.Decimal(90) } },
      { partyId: "party-1", accountId: "cash-1", _sum: { debit: new Prisma.Decimal(999), credit: new Prisma.Decimal(0) } }
    ]);

    const result = await service.list({ companyId: "company-1" } as any, { type: "customer", includeBalance: true });
    expect(result[0].tradeReceivableBalance.toString()).toBe("130");
    expect(result[0].tradePayableBalance.toString()).toBe("80");
    expect(result[0].netFinancialExposure.toString()).toBe("50");
  });
});
