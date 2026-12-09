import { BadRequestException } from "@nestjs/common";
import { QuotationsService } from "./quotations.service";
import { idempotencyRequestHash } from "../../common/idempotency/idempotency";

describe("Quotation create idempotency", () => {
  const user = { sub: "user-1", companyId: "company-1" } as any;
  const input = {
    partyId: "customer-1",
    quotationDate: new Date("2026-12-08T00:00:00Z"),
    items: [{ itemId: "item-1", qty: 1, rate: 5 }]
  };

  it("requires a bounded Idempotency-Key before creating a quotation", async () => {
    const service = new QuotationsService({} as any);
    await expect(service.create(user, input as any, undefined)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.create(user, input as any, "x".repeat(201))).rejects.toBeInstanceOf(BadRequestException);
  });

  it("replays an identical quotation response and validates the tenant/action key", async () => {
    const response = { id: "quotation-1", quotationNo: "QT-1" };
    const prisma = {
      apiIdempotency: {
        findUnique: jest.fn().mockResolvedValue({
          requestHash: idempotencyRequestHash(input),
          responseJson: response
        })
      }
    };
    const service = new QuotationsService(prisma as any);

    await expect(service.create(user, input as any, "retry-1")).resolves.toEqual(response);
    expect(prisma.apiIdempotency.findUnique).toHaveBeenCalledWith({
      where: { companyId_key_action: { companyId: "company-1", key: "retry-1", action: "quotation.create" } }
    });
  });
});
