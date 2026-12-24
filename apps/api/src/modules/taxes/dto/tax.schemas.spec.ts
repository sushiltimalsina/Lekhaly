import { TaxCodeSchema, WithholdingTaxRuleSchema } from "./tax.schemas";

describe("tax configuration schemas", () => {
  it("keeps standard, zero-rated and exempt treatment explicit", () => {
    expect(TaxCodeSchema.safeParse({ name: "VAT", rate: 13, treatment: "standard" }).success).toBe(true);
    expect(TaxCodeSchema.safeParse({ name: "Export", rate: 0, treatment: "zero_rated" }).success).toBe(true);
    expect(TaxCodeSchema.safeParse({ name: "Exempt", rate: 0, treatment: "exempt" }).success).toBe(true);
    expect(TaxCodeSchema.safeParse({ name: "Exempt", rate: 13, treatment: "exempt" }).success).toBe(false);
  });

  it("accepts configurable TDS legal reference and category data without supplying legal rates", () => {
    const parsed = WithholdingTaxRuleSchema.safeParse({
      code: "TDS-LOCAL", name: "Configured rule", rate: 0, threshold: 0,
      effectiveFrom: "2026-01-01", payableAccountId: "11111111-1111-4111-8111-111111111111",
      legalReference: "Verified reference", applicableCategories: ["Configured category"]
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.rate).toBe(0);
  });
});
