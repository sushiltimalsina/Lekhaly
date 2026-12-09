import { CreateVoucherDraftSchema } from "./voucher.schemas";

const uuid = "00000000-0000-4000-8000-000000000001";
const base = {
  voucherType: "purchase_return" as const,
  voucherDate: "2026-12-09",
  partyId: uuid,
  originalPurchaseId: uuid,
  returnReason: "Supplier invoice price adjustment",
  returnStockMode: "financial_only" as const,
  lines: [{ accountId: uuid, itemId: uuid, originalLineId: uuid, qty: 0, adjustmentAmount: 25 }]
};

describe("purchase return adjustment request schema", () => {
  it("accepts a zero-quantity monetary adjustment in financial-only mode", () => {
    expect(CreateVoucherDraftSchema.safeParse(base).success).toBe(true);
  });

  it("rejects monetary adjustments that carry a physical quantity", () => {
    const parsed = CreateVoucherDraftSchema.safeParse({ ...base, lines: [{ ...base.lines[0], qty: 1 }] });
    expect(parsed.success).toBe(false);
  });

  it("rejects monetary adjustments outside purchase returns", () => {
    const parsed = CreateVoucherDraftSchema.safeParse({ ...base, voucherType: "purchase" });
    expect(parsed.success).toBe(false);
  });

  it("rejects precision beyond currency cents", () => {
    const parsed = CreateVoucherDraftSchema.safeParse({ ...base, lines: [{ ...base.lines[0], adjustmentAmount: 1.001 }] });
    expect(parsed.success).toBe(false);
  });
});
