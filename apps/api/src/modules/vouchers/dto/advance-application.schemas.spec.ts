import {
  CreatePartyAdvanceApplicationSchema,
  ListPartyAdvanceApplicationsSchema,
  ReversePartyAdvanceApplicationSchema
} from "./voucher.schemas";

const partyId = "11111111-1111-4111-8111-111111111111";
const invoiceId = "22222222-2222-4222-8222-222222222222";

describe("party advance application contracts", () => {
  it("accepts partial allocations across distinct invoices and a selected dual role", () => {
    const result = CreatePartyAdvanceApplicationSchema.safeParse({
      partyId,
      partyRole: "supplier",
      allocations: [
        { targetVoucherId: invoiceId, amount: 10.25 },
        { targetVoucherId: "33333333-3333-4333-8333-333333333333", amount: 4 }
      ]
    });
    expect(result.success).toBe(true);
  });

  it("rejects repeated invoices, excess decimal precision, and nonpositive amounts", () => {
    const repeated = CreatePartyAdvanceApplicationSchema.safeParse({
      partyId,
      allocations: [
        { targetVoucherId: invoiceId, amount: 1 },
        { targetVoucherId: invoiceId, amount: 2 }
      ]
    });
    const precision = CreatePartyAdvanceApplicationSchema.safeParse({
      partyId,
      allocations: [{ targetVoucherId: invoiceId, amount: 1.001 }]
    });
    const zero = CreatePartyAdvanceApplicationSchema.safeParse({
      partyId,
      allocations: [{ targetVoucherId: invoiceId, amount: 0 }]
    });
    expect(repeated.success).toBe(false);
    expect(precision.success).toBe(false);
    expect(zero.success).toBe(false);
  });

  it("allows distinct opening details for one opening voucher but rejects duplicate unaged allocations", () => {
    const openingVoucherId = "44444444-4444-4444-8444-444444444444";
    const distinctDetails = CreatePartyAdvanceApplicationSchema.safeParse({
      partyId,
      allocations: [
        { targetVoucherId: openingVoucherId, openingDetailId: invoiceId, amount: 10 },
        { targetVoucherId: openingVoucherId, openingDetailId: "55555555-5555-4555-8555-555555555555", amount: 15 },
        { targetVoucherId: openingVoucherId, amount: 5 }
      ]
    });
    const duplicateUnaged = CreatePartyAdvanceApplicationSchema.safeParse({
      partyId,
      allocations: [
        { targetVoucherId: openingVoucherId, amount: 5 },
        { targetVoucherId: openingVoucherId, amount: 6 }
      ]
    });
    expect(distinctDetails.success).toBe(true);
    expect(duplicateUnaged.success).toBe(false);
  });

  it("validates historical listing dates and reversal reasons", () => {
    expect(ListPartyAdvanceApplicationsSchema.safeParse({ partyId, asOf: "2026-04-15" }).success).toBe(true);
    expect(ListPartyAdvanceApplicationsSchema.safeParse({ partyId: "invalid" }).success).toBe(false);
    expect(ReversePartyAdvanceApplicationSchema.safeParse({ reason: "Correct invoice allocation" }).success).toBe(true);
    expect(ReversePartyAdvanceApplicationSchema.safeParse({
      reason: "Correct invoice allocation", voucherDate: "2026-12-07"
    }).success).toBe(true);
    expect(ReversePartyAdvanceApplicationSchema.safeParse({ reason: "wrong" }).success).toBe(false);
  });
});
