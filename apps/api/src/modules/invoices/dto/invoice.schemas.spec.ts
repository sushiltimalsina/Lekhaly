import { CreateInvoiceDraftSchema } from "./invoice.schemas";

const ids = {
  partyId: "11111111-1111-4111-8111-111111111111",
  receivableAccountId: "22222222-2222-4222-8222-222222222222",
};

describe("amount-based sales return schema", () => {
  const adjustment = {
    type: "sales_return", date: "2026-12-09T00:00:00.000Z", ...ids,
    returnStockMode: "financial_only",
    items: [{ qty: 0, rate: 0, adjustmentAmount: 15.25 }]
  };

  it("accepts an explicit net adjustment with no physical quantity", () => {
    expect(CreateInvoiceDraftSchema.safeParse(adjustment).success).toBe(true);
  });

  it("rejects physical quantity or rate on an amount-only adjustment", () => {
    expect(CreateInvoiceDraftSchema.safeParse({ ...adjustment, items: [{ qty: 1, rate: 0, adjustmentAmount: 15 }] }).success).toBe(false);
    expect(CreateInvoiceDraftSchema.safeParse({ ...adjustment, items: [{ qty: 0, rate: 1, adjustmentAmount: 15 }] }).success).toBe(false);
  });

  it("limits amount-only adjustments to financial-only returns and cents precision", () => {
    expect(CreateInvoiceDraftSchema.safeParse({ ...adjustment, returnStockMode: "physical" }).success).toBe(false);
    expect(CreateInvoiceDraftSchema.safeParse({ ...adjustment, items: [{ qty: 0, rate: 0, adjustmentAmount: 15.251 }] }).success).toBe(false);
    expect(CreateInvoiceDraftSchema.safeParse({ ...adjustment, items: [{ qty: 0, rate: 0 }] }).success).toBe(false);
  });

  it("keeps normal sales quantities strictly positive", () => {
    expect(CreateInvoiceDraftSchema.safeParse({
      type: "sales", date: "2026-12-09T00:00:00.000Z", ...ids,
      items: [{ itemId: "33333333-3333-4333-8333-333333333333", qty: 0, rate: 0 }]
    }).success).toBe(false);
  });

  it("rejects export zero-rating until eligibility evidence is structured and verifiable", () => {
    const sale = {
      type: "sales", supplyType: "export", date: "2026-12-09T00:00:00.000Z", ...ids,
      items: [{ itemId: "33333333-3333-4333-8333-333333333333", qty: 1, rate: 100 }]
    };
    expect(CreateInvoiceDraftSchema.safeParse(sale).success).toBe(false);
    const result = CreateInvoiceDraftSchema.safeParse({ ...sale, supplyEvidenceReference: "DOC-1" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues.map((issue) => issue.message)).toContain(
      "Export zero-rating is unavailable until structured eligibility and evidence checks are supported."
    );
  });
});
