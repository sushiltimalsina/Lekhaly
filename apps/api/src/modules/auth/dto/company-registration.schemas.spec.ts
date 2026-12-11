import { CompanyRegistrationCreateSchema, CompanyRegistrationUpdateSchema, CompanySchema } from "./auth.schemas";

describe("company profile fields", () => {
  it("accepts supported profile fields and rejects non-HTTP website schemes", () => {
    expect(CompanySchema.parse({
      taxRegistrationStatus: "pending",
      tradeName: "Lekhaly Trading",
      website: "https://example.test",
      country: "Nepal",
      businessActivity: "Retail",
      businessRegistrationDate: "2026-01-01T00:00:00.000Z"
    })).toMatchObject({ taxRegistrationStatus: "pending", tradeName: "Lekhaly Trading", country: "Nepal" });
    expect(CompanySchema.safeParse({ website: "javascript:alert(1)" }).success).toBe(false);
  });
});

describe("company registration schemas", () => {
  it("accepts registration categories as validated identifiers without imposing an office master list", () => {
    expect(CompanyRegistrationCreateSchema.parse({ type: "municipal_business", number: " REG-1 " })).toMatchObject({
      type: "municipal_business", number: "REG-1"
    });
  });

  it("rejects invalid types, empty numbers, and expiry before issue date", () => {
    expect(CompanyRegistrationCreateSchema.safeParse({ type: "Municipal Business", number: "1" }).success).toBe(false);
    expect(CompanyRegistrationCreateSchema.safeParse({ type: "municipal_business", number: " " }).success).toBe(false);
    expect(CompanyRegistrationCreateSchema.safeParse({
      type: "municipal_business", number: "1", issuedAt: "2026-02-01T00:00:00.000Z", expiresAt: "2026-01-01T00:00:00.000Z"
    }).success).toBe(false);
  });

  it("requires a field for updates and does not permit changing the registration type", () => {
    expect(CompanyRegistrationUpdateSchema.safeParse({}).success).toBe(false);
    expect(CompanyRegistrationUpdateSchema.safeParse({ type: "dftqc" }).success).toBe(false);
    expect(CompanyRegistrationUpdateSchema.parse({ number: "REG-2" })).toEqual({ number: "REG-2" });
  });
});
