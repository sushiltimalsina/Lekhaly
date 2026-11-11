import { BadRequestException } from "@nestjs/common";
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
        findFirst: jest.fn()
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
      where: { companyId: "company-1", type: "asset", code: "1121", isActive: true, isPostable: true }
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
      where: { companyId: "company-1", type: "liability", code: "3111", isActive: true, isPostable: true }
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
});
