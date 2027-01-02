import { Prisma } from "@prisma/client";
import { TaxesService } from "./taxes.service";

describe("TaxesService VAT classification", () => {
  it.each([
    ["standard", "pan_registered", "No VAT charged: PAN-only company"],
    ["standard", "vat_registered", "Standard-rated item, no VAT charged"],
    ["exempt", "pan_registered", "Exempt item"],
    ["zero_rated", "pan_registered", "Zero-rated item"],
    ["unclassified", "pan_registered", "Unclassified item: review tax treatment"]
  ])("keeps %s treatment distinct for %s", (treatment, status, explanation) => {
    const service = new TaxesService({} as any);
    const actual = (service as any).vatExplanation({
      type: "sales", treatment, vatAmount: new Prisma.Decimal(0),
      nonRecoverableVatAmount: new Prisma.Decimal(0), companyTaxRegistrationStatus: status,
      companyVatEffectiveDate: null, date: new Date("2026-01-01T00:00:00.000Z")
    });
    expect(actual).toBe(explanation);
  });

  it("reports a rolling sales window by goods, services and unclassified treatment without changing company status", async () => {
    const prisma = {
      company: { findUnique: jest.fn().mockResolvedValue({ taxRegistrationStatus: "pan_registered", vatEffectiveDate: null, trackTaxableExemptSales: true }) },
      invoice: { findMany: jest.fn().mockResolvedValue([
        { type: "sales", items: [
          { amount: new Prisma.Decimal(5_000_000), taxTreatmentSnapshot: "standard", supplyCategorySnapshot: "goods" },
          { amount: new Prisma.Decimal(3_100_000), taxTreatmentSnapshot: "zero_rated", supplyCategorySnapshot: "services" },
          { amount: new Prisma.Decimal(200_000), taxTreatmentSnapshot: "unclassified", supplyCategorySnapshot: "goods" },
          { amount: new Prisma.Decimal(100_000), taxTreatmentSnapshot: "exempt", supplyCategorySnapshot: "goods" }
        ] }
      ]) }
    };
    const service = new TaxesService(prisma as any);
    const result = await service.taxableTurnoverMonitoring({ companyId: "company-1" } as any, new Date("2026-01-02T00:00:00.000Z"));
    expect(result.activity).toBe("mixed");
    expect(result.amounts).toMatchObject({ goodsTaxableSales: "5000000.00", servicesTaxableSales: "3100000.00", unclassifiedSales: "200000.00", exemptSales: "100000.00" });
    expect(result.criteria.thresholdIndicator).toBe("review_registration");
    expect(result.company.taxRegistrationStatus).toBe("pan_registered");
    expect(prisma.company.findUnique).toHaveBeenCalledTimes(1);
  });
});
