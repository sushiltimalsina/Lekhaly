import { BadRequestException, ConflictException } from "@nestjs/common";
import { findIdempotentResponse, idempotencyRequestHash, requireIdempotencyKey } from "./idempotency";

describe("request idempotency", () => {
  it("hashes JSON objects independently of property insertion order and normalizes dates", () => {
    const date = new Date("2026-12-08T00:00:00.000Z");
    expect(idempotencyRequestHash({ z: 1, nested: { b: 2, a: date } }))
      .toBe(idempotencyRequestHash({ nested: { a: date.toISOString(), b: 2 }, z: 1 }));
  });

  it("requires a bounded non-empty request key", () => {
    expect(() => requireIdempotencyKey("  ")).toThrow(BadRequestException);
    expect(() => requireIdempotencyKey("x".repeat(201))).toThrow(BadRequestException);
    expect(requireIdempotencyKey("  retry-1  ")).toBe("retry-1");
  });

  it("keeps quotation, sales-order and purchase-order create keys in separate action namespaces", async () => {
    const db = { apiIdempotency: { findUnique: jest.fn().mockResolvedValue(null) } };
    const user = { companyId: "tenant-1", sub: "user-1" } as any;
    for (const action of ["quotation.create", "sales-order.create", "purchase-order.create"]) {
      await expect(findIdempotentResponse(db, user, action, "shared-key", "payload-hash")).resolves.toBeNull();
      expect(db.apiIdempotency.findUnique).toHaveBeenCalledWith({
        where: { companyId_key_action: { companyId: "tenant-1", key: "shared-key", action } }
      });
    }
  });

  it("replays only an identical payload within the tenant and action namespace", async () => {
    const db = { apiIdempotency: { findUnique: jest.fn().mockResolvedValue({ requestHash: "same", responseJson: { id: "created-1" } }) } };
    const user = { companyId: "tenant-1", sub: "user-1" } as any;
    await expect(findIdempotentResponse(db, user, "sales-order.create", "key-1", "same"))
      .resolves.toEqual({ id: "created-1" });
    expect(db.apiIdempotency.findUnique).toHaveBeenCalledWith({
      where: { companyId_key_action: { companyId: "tenant-1", key: "key-1", action: "sales-order.create" } }
    });
    await expect(findIdempotentResponse(db, user, "sales-order.create", "key-1", "changed"))
      .rejects.toBeInstanceOf(ConflictException);
  });
});
