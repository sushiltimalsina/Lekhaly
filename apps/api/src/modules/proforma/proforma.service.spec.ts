import { ConflictException } from "@nestjs/common";
import { ProformaService } from "./proforma.service";

describe("ProformaService offline replay protection", () => {
  const user = { sub: "user-1", companyId: "company-1" } as any;
  const input = {
    deviceId: "device-1",
    clientId: "client-record-1",
    voucherType: "receipt",
    payload: { voucherDate: "2026-12-02", lines: [{ accountId: "account-1", debit: 10 }] },
  };

  function setup(existing: any) {
    const prisma: any = {
      deviceUserLink: { findFirst: jest.fn().mockResolvedValue({ deviceId: "device-1" }) },
      device: { findUnique: jest.fn().mockResolvedValue({ id: "device-1", companyId: "company-1", proformaPrefix: "PRF" }) },
      proformaInvoice: { findUnique: jest.fn().mockResolvedValue(existing) },
      $transaction: jest.fn(),
    };
    return { prisma, service: new ProformaService(prisma, {} as any) };
  }

  it("returns the prior proforma for a repeated client record ID", async () => {
    const existing = { ...input, id: "proforma-1", localNumber: "PRF-001", memo: null, createdAt: new Date("2026-12-02T00:00:00.000Z") };
    const { prisma, service } = setup(existing);

    const result = await service.create(user, input);

    expect(result.id).toBe("proforma-1");
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("rejects a repeated client record ID with changed data", async () => {
    const existing = { ...input, id: "proforma-1", localNumber: "PRF-001", payload: { changed: true }, memo: null };
    const { prisma, service } = setup(existing);

    await expect(service.create(user, input)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
