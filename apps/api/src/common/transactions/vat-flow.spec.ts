import { BadRequestException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { calculateOutputVat, isCompanyVatRegistered, isCompanyVatRegisteredOnDate, isVatRegistered, requireSupplierVatEvidence } from "./transaction-validation";
import { purchaseVat } from "./purchase-vat";

const d = (value: number) => new Prisma.Decimal(value);

describe("VAT flow decisions", () => {
  const transactionDate = new Date("2026-07-01T00:00:00.000Z");

  it("charges standard output VAT only for VAT-registered companies", () => {
    expect(calculateOutputVat(d(100), { rate: d(13), treatment: "standard" }, "vat_registered", null, transactionDate).toFixed(2)).toBe("13.00");
    expect(calculateOutputVat(d(100), { rate: d(13), treatment: "standard" }, "pan_registered", null, transactionDate).toFixed(2)).toBe("0.00");
    expect(isCompanyVatRegistered("pan_registered")).toBe(false);
  });

  it.each(["zero_rated", "exempt"]) ("keeps %s distinct while charging zero VAT", (treatment) => {
    expect(calculateOutputVat(d(100), { rate: d(0), treatment }, "vat_registered", null, transactionDate).toFixed(2)).toBe("0.00");
  });

  it("uses VAT registration effective date against the invoice date", () => {
    const effectiveDate = new Date("2026-07-02T00:00:00.000Z");
    expect(isCompanyVatRegisteredOnDate("vat_registered", effectiveDate, transactionDate)).toBe(false);
    expect(isCompanyVatRegisteredOnDate("vat_registered", effectiveDate, new Date("2026-07-02T16:00:00.000Z"))).toBe(true);
    expect(calculateOutputVat(d(100), { rate: d(13), treatment: "standard" }, "vat_registered", effectiveDate, transactionDate).toFixed(2)).toBe("0.00");
  });

  it("requires an explicit VAT registration status even when a legacy VAT number is stored", () => {
    expect(isVatRegistered("unknown", "123456789")).toBe(false);
    expect(isVatRegistered("vat_registered", "123456789")).toBe(true);
    expect(isVatRegistered("pan_registered", "123456789")).toBe(false);
    expect(() => requireSupplierVatEvidence({
      companyStatus: "vat_registered", companyVatNumber: "111111111",
      supplierStatus: "unknown", supplierVatNumber: "123456789",
      hasSupplierInvoice: true, recoveryPercent: d(100)
    })).toThrow("Recoverable input VAT requires a VAT-registered vendor");
  });

  it("does not create input VAT when the supplier document has no VAT", () => {
    const result = purchaseVat(d(100), { rate: d(13), isInclusive: false }, d(0), true, false);
    expect(result.totalVat.toFixed(2)).toBe("0.00");
    expect(result.recoverable.toFixed(2)).toBe("0.00");
  });

  it("recognizes VAT on a valid supplier invoice only for the eligible buyer", () => {
    const result = purchaseVat(d(100), { rate: d(13), isInclusive: false }, d(100), true, true);
    expect(result.totalVat.toFixed(2)).toBe("13.00");
    expect(result.recoverable.toFixed(2)).toBe("13.00");
    expect(() => requireSupplierVatEvidence({
      companyStatus: "pan_registered", supplierStatus: "vat_registered", supplierVatNumber: "123456789",
      hasSupplierInvoice: true, recoveryPercent: d(100)
    })).toThrow(BadRequestException);
  });

  it("treats supplier VAT as purchase cost when the buyer is PAN-only", () => {
    const result = purchaseVat(d(100), { rate: d(13), isInclusive: false }, d(0), false, true);
    expect(result.totalVat.toFixed(2)).toBe("13.00");
    expect(result.recoverable.toFixed(2)).toBe("0.00");
    expect(result.nonRecoverable.toFixed(2)).toBe("13.00");
  });

  it("rejects unsupported tax treatments", () => {
    expect(() => calculateOutputVat(d(100), { rate: d(13), treatment: "unknown" }, "vat_registered", null, transactionDate)).toThrow(BadRequestException);
  });
});
