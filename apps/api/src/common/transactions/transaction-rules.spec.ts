import { Prisma } from "@prisma/client";
import { allocateReturnAmount, requireReturnReason, returnQuantity, validateReturnSerials } from "./return-allocation";
import { requireMatchingFulfillment } from "./fulfilled-quantity";
import { purchaseVat } from "./purchase-vat";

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
});
