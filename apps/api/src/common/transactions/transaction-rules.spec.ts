import { Prisma } from "@prisma/client";
import { allocateReturnAmount, requireReturnReason, returnableSerialNumbers, returnQuantity, validateReturnSerials } from "./return-allocation";
import { requireMatchingFulfillment } from "./fulfilled-quantity";
import { purchaseVat } from "./purchase-vat";
import { deriveDueDate, isVatBillSundryName, isVatRegistered, requireImportedGoodsHsCode, requireSupplierVatEvidence, validateRegistrationIdentifiers } from "./transaction-validation";
import { CreateInvoiceDraftSchema } from "../../modules/invoices/dto/invoice.schemas";
import { CreateSalesOrderSchema } from "../../modules/sales-orders/dto/sales-order.schemas";
import { CreatePurchaseOrderSchema } from "../../modules/purchase-orders/dto/purchase-order.schemas";

const decimal = (value: number | string) => new Prisma.Decimal(value);

describe("Return allocation", () => {
  it("allocates the final rounding cent across multiple returns", () => {
    const total = decimal("10.00");
    const original = decimal(3);
    const first = allocateReturnAmount(total, original, decimal(0), decimal(1), decimal(0));
    const second = allocateReturnAmount(total, original, decimal(1), decimal(1), first);
    const third = allocateReturnAmount(total, original, decimal(2), decimal(1), first.add(second));
    expect([first, second, third].map((amount) => amount.toFixed(2))).toEqual(["3.33", "3.34", "3.33"]);
    expect(first.add(second).add(third).equals(total)).toBe(true);
  });

  it.each([0, -1, 0.001, 2.01])("rejects an invalid or excessive quantity of %s", (quantity) => {
    expect(() => returnQuantity(quantity, decimal(5), decimal(3))).toThrow();
  });

  it("requires an explanation for an Other return", () => {
    expect(() => requireReturnReason("other:")).toThrow("explain");
    expect(requireReturnReason(" Other: price correction ")).toBe("Other: price correction");
  });

  it("rejects already returned and unrelated serials", () => {
    expect(() => validateReturnSerials(["A", "B"], ["b"], ["B"])).toThrow();
    expect(() => validateReturnSerials(["A"], ["B"], [])).toThrow();
    expect(() => validateReturnSerials(["A", "B"], ["a"], ["b"])).not.toThrow();
  });

  it("returns only original serials not already returned, using case-insensitive matching", () => {
    expect(returnableSerialNumbers(["SN-A", "SN-B", "SN-C"], ["sn-b"])).toEqual(["SN-A", "SN-C"]);
  });
});

describe("Fulfillment quantities", () => {
  it("matches a full invoice against several receipts without moving the stock again", () => {
    expect(() => requireMatchingFulfillment(
      [{ itemId: "goods", qty: decimal(3) }],
      [{ itemId: "goods", qty: decimal("1.33") }, { itemId: "goods", qty: decimal("1.67") }],
      "goods receipt"
    )).not.toThrow();
  });

  it("rejects a partially fulfilled invoice and a different item with the same quantity", () => {
    const invoice = [{ itemId: "goods", qty: decimal(3) }];
    expect(() => requireMatchingFulfillment(invoice, [{ itemId: "goods", qty: decimal(2) }], "dispatch")).toThrow();
    expect(() => requireMatchingFulfillment(invoice, [{ itemId: "other", qty: decimal(3) }], "dispatch")).toThrow();
  });
});

describe("Purchase VAT", () => {
  const tax = { rate: decimal(13), isInclusive: false };
  it.each([[null, "0.00", "13.00"], [0, "0.00", "13.00"], [50, "6.50", "6.50"], [100, "13.00", "0.00"]])(
    "splits VAT according to %s percent eligibility",
    (percentage, recovered, capitalized) => {
      const result = purchaseVat(decimal(100), tax, percentage === null ? null : decimal(percentage), true, true);
      expect(result.recoverable.toFixed(2)).toBe(recovered);
      expect(result.nonRecoverable.toFixed(2)).toBe(capitalized);
    }
  );

  it("extracts VAT from a tax-inclusive amount and capitalizes the unrecovered amount", () => {
    const result = purchaseVat(decimal(113), { ...tax, isInclusive: true }, decimal(20), true, true);
    expect(result.net.toFixed(2)).toBe("100.00");
    expect(result.recoverable.toFixed(2)).toBe("2.60");
    expect(result.nonRecoverable.toFixed(2)).toBe("10.40");
  });

  it("rejects claims without an eligible supplier invoice or company registration", () => {
    expect(() => purchaseVat(decimal(100), tax, decimal(100), true, false)).toThrow("supplier");
    expect(() => purchaseVat(decimal(100), tax, decimal(50), false, true)).toThrow("registration");
    expect(purchaseVat(decimal(100), tax, null, false, true).nonRecoverable.toFixed(2)).toBe("13.00");
  });

  it("does not infer input VAT from item treatment when the supplier invoice does not show VAT", () => {
    const result = purchaseVat(decimal(100), tax, decimal(0), true, false);
    expect(result.totalVat.toFixed(2)).toBe("0.00");
    expect(result.net.toFixed(2)).toBe("100.00");
    expect(result.nonRecoverable.toFixed(2)).toBe("0.00");
    expect(() => purchaseVat(decimal(100), tax, decimal(20), true, false)).toThrow("supplier");
  });

  it("treats documented import VAT as a separate evidence path for recovery and cost", () => {
    const recovered = purchaseVat(decimal(100), tax, decimal(100), true, true);
    expect(recovered.totalVat.toFixed(2)).toBe("13.00");
    expect(recovered.recoverable.toFixed(2)).toBe("13.00");

    const nonRecoverable = purchaseVat(decimal(100), tax, decimal(0), false, true);
    expect(nonRecoverable.totalVat.toFixed(2)).toBe("13.00");
    expect(nonRecoverable.nonRecoverable.toFixed(2)).toBe("13.00");
    expect(() => purchaseVat(decimal(100), tax, decimal(100), false, true)).toThrow("VAT registration");
  });
});

describe("Conditional transaction validation", () => {
  it("requires an item or service on every sales invoice line", () => {
    const base = {
      type: "sales" as const,
      partyId: "11111111-1111-4111-8111-111111111111",
      receivableAccountId: "22222222-2222-4222-8222-222222222222",
      date: new Date("2026-12-06T00:00:00.000Z"),
      items: [{ qty: 1, rate: 10 }]
    };
    expect(CreateInvoiceDraftSchema.safeParse(base).success).toBe(false);
    expect(CreateInvoiceDraftSchema.safeParse({ ...base, items: [{ ...base.items[0], itemId: "33333333-3333-4333-8333-333333333333" }] }).success).toBe(true);
  });

  it.each([
    ["sales", CreateSalesOrderSchema],
    ["purchase", CreatePurchaseOrderSchema]
  ] as const)("requires an item or service on every %s order line", (_kind, schema) => {
    const base = {
      partyId: "11111111-1111-4111-8111-111111111111",
      orderDate: new Date("2026-12-06T00:00:00.000Z"),
      items: [{ qty: 1, rate: 10 }]
    };
    expect(schema.safeParse(base).success).toBe(false);
    expect(schema.safeParse({ ...base, items: [{ ...base.items[0], itemId: "33333333-3333-4333-8333-333333333333" }] }).success).toBe(true);
  });

  it("derives due dates from configured party credit days without shifting the calendar date", () => {
    expect(deriveDueDate(new Date("2026-12-06T00:00:00.000Z"), 30)?.toISOString()).toBe("2027-01-05T00:00:00.000Z");
    expect(deriveDueDate(new Date("2026-12-06T00:00:00.000Z"), 0)).toBeUndefined();
    expect(deriveDueDate(new Date("2026-12-06T00:00:00.000Z"), null)).toBeUndefined();
  });
  it("distinguishes PAN registration from VAT registration", () => {
    expect(isVatRegistered("pan_registered", "123456789")).toBe(false);
    expect(isVatRegistered("vat_registered", null)).toBe(true);
    expect(isVatRegistered("unknown", null)).toBe(false);
    expect(isVatRegistered("unknown", "123456789")).toBe(true);
  });

  it("recognizes VAT bill sundries without treating unrelated charges as tax", () => {
    expect(isVatBillSundryName("VAT 13%" )).toBe(true);
    expect(isVatBillSundryName("Value Added Tax" )).toBe(true);
    expect(isVatBillSundryName("Freight" )).toBe(false);
    expect(isVatBillSundryName("Discount" )).toBe(false);
  });

  it("requires the identifier that matches an explicitly selected registration status", () => {
    expect(() => validateRegistrationIdentifiers({ status: "vat_registered", panNumber: "111", label: "Supplier" })).toThrow("VAT number");
    expect(() => validateRegistrationIdentifiers({ status: "pan_registered", vatNumber: "222", label: "Customer" })).toThrow("PAN number");
    expect(() => validateRegistrationIdentifiers({ status: "pan_registered", panNumber: "111", label: "Supplier" })).not.toThrow();
    expect(() => validateRegistrationIdentifiers({ status: "unregistered_individual", label: "Customer" })).not.toThrow();
  });

  it("requires invoice evidence and both VAT registrations before input VAT recovery", () => {
    expect(() => requireSupplierVatEvidence({
      companyStatus: "pan_registered", companyVatNumber: null,
      supplierStatus: "vat_registered", supplierVatNumber: "123",
      hasSupplierInvoice: true, recoveryPercent: decimal(100)
    })).toThrow("VAT-registered purchasing company");
    expect(() => requireSupplierVatEvidence({
      companyStatus: "vat_registered", companyVatNumber: "123",
      supplierStatus: "unregistered_business", supplierVatNumber: null,
      hasSupplierInvoice: true, recoveryPercent: decimal(50)
    })).toThrow("VAT-registered supplier");
    expect(() => requireSupplierVatEvidence({
      companyStatus: "vat_registered", companyVatNumber: "123",
      supplierStatus: "vat_registered", supplierVatNumber: "456",
      hasSupplierInvoice: false, recoveryPercent: decimal(100)
    })).toThrow("supplier's VAT invoice");
    expect(() => requireSupplierVatEvidence({
      companyStatus: "pan_registered", supplierStatus: "unregistered_individual",
      hasSupplierInvoice: false, recoveryPercent: decimal(0)
    })).not.toThrow();
  });

  it("requires HS classification only for goods explicitly classified as imported", () => {
    expect(() => requireImportedGoodsHsCode({ type: "goods", origin: "imported", hsCode: null })).toThrow("four HS code digits");
    expect(() => requireImportedGoodsHsCode({ type: "goods", origin: "imported", hsCode: "123" })).toThrow("four HS code digits");
    expect(() => requireImportedGoodsHsCode({ type: "goods", origin: "imported", hsCode: "ABCD" })).toThrow("four HS code digits");
    expect(() => requireImportedGoodsHsCode({ type: "goods", origin: "imported", hsCode: "8471" })).not.toThrow();
    expect(() => requireImportedGoodsHsCode({ type: "goods", origin: "imported", hsCode: "8471.30" })).not.toThrow();
    expect(() => requireImportedGoodsHsCode({ type: "goods", origin: "domestic", hsCode: null })).not.toThrow();
    expect(() => requireImportedGoodsHsCode({ type: "services", origin: "imported", hsCode: null })).not.toThrow();
    expect(() => requireImportedGoodsHsCode({ type: "goods", origin: "unknown", hsCode: null })).not.toThrow();
  });
});
