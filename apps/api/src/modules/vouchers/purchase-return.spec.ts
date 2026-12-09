import { Prisma } from "@prisma/client";
import { assertPhysicalReturnCarryingValue, calculatePurchaseReturn } from "./purchase-return";

const dec = (value: number) => new Prisma.Decimal(value);
const date = new Date("2026-12-06");
const details = {
  originalPurchaseId: "original", returnReason: "Wrong quantity", returnStockMode: "financial_only",
  supplierCreditNoteNo: "CN-1", supplierCreditNoteDate: date
};
const line = (overrides: Record<string, unknown>) => ({
  id: "item-line", accountId: "cost", itemId: "item", partyId: null, qty: dec(3),
  item: { id: "item", type: "services", trackInventory: false },
  debit: dec(100), credit: dec(0), taxAmount: dec(13), taxCodeId: "tax", serialNumbers: [], ...overrides
});
const request = { itemId: "item", originalLineId: "item-line", qty: 1 };

function fixture(purchaseReturns: Array<{ lines: ReturnType<typeof line>[] }> = []) {
  const findFirst = jest.fn().mockResolvedValue({
    id: "original", partyId: "vendor", voucherDate: date, purchaseReturns,
    lines: [
      line({}),
      line({ id: "discount", itemId: null, qty: dec(0), taxCodeId: null, taxAmount: dec(0), debit: dec(0), credit: dec(1) }),
      line({ id: "payable", itemId: null, partyId: "vendor", accountId: "ap", taxCodeId: null, debit: dec(0), credit: dec(112) })
    ]
  });
  return { findFirst, tx: { voucher: { findFirst } } as unknown as Prisma.TransactionClient };
}

describe("Source-backed purchase returns", () => {
  it("allows physical returns when supplier credit matches current carrying value", () => {
    expect(() => assertPhysicalReturnCarryingValue(dec(30), dec(30))).not.toThrow();
  });

  it("rejects physical returns when carrying value needs an unapproved variance treatment", () => {
    expect(() => assertPhysicalReturnCarryingValue(dec(30), dec(29.99)))
      .toThrow("approved return variance treatment is required");
  });

  it("uses source quantities, payable, VAT and the allocated discount for a partial credit", async () => {
    const { findFirst, tx } = fixture();
    const result = await calculatePurchaseReturn(tx, "company", "vendor", date, details, [request]);
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "original", companyId: "company", status: "posted", voucherType: "purchase" }
    }));
    expect(result.lines).toEqual([
      expect.objectContaining({ originalLineId: "item-line", accountId: "cost", credit: 33.33, taxAmount: 4.33 }),
      expect.objectContaining({ originalLineId: "discount", debit: 0.33 }),
      expect.objectContaining({ accountId: "ap", partyId: "vendor", debit: 37.33 })
    ]);
  });

  it("counts earlier credits toward the quantity cap", async () => {
    const { tx } = fixture([{ lines: [line({ originalLineId: "item-line", qty: dec(2) })] }]);
    await expect(calculatePurchaseReturn(tx, "company", "vendor", date, details, [{ ...request, qty: 2 }]))
      .rejects.toThrow("remaining 1");
  });

  it("rejects a different supplier and an unrelated original line", async () => {
    const { tx } = fixture();
    await expect(calculatePurchaseReturn(tx, "company", "other", date, details, [request])).rejects.toThrow("supplier");
    await expect(calculatePurchaseReturn(tx, "company", "vendor", date, details, [{ ...request, originalLineId: "other" }]))
      .rejects.toThrow("original purchase");
  });

  it("requires supplier credit note details to adjust input VAT", async () => {
    const { tx } = fixture();
    await expect(calculatePurchaseReturn(tx, "company", "vendor", date, {
      ...details, supplierCreditNoteNo: null, supplierCreditNoteDate: null
    }, [request])).rejects.toThrow("input VAT");
  });

  it("supports a monetary service-line adjustment without inventing quantity", async () => {
    const { tx } = fixture();
    const result = await calculatePurchaseReturn(tx, "company", "vendor", date, details, [{
      itemId: "item", originalLineId: "item-line", qty: 0, adjustmentAmount: 25
    }]);
    expect(result.lines).toEqual([
      expect.objectContaining({ originalLineId: "item-line", accountId: "cost", itemId: "item", qty: 0, credit: 25, taxAmount: 3.25 }),
      expect.objectContaining({ originalLineId: "discount", debit: 0.25 }),
      expect.objectContaining({ accountId: "ap", partyId: "vendor", debit: 28 })
    ]);
  });

  it("rejects a monetary adjustment against an inventory line until valuation treatment is approved", async () => {
    const { tx } = fixture();
    const findFirst = (tx.voucher.findFirst as jest.Mock);
    findFirst.mockResolvedValueOnce({
      id: "original", partyId: "vendor", voucherDate: date, purchaseReturns: [],
      lines: [line({ item: { id: "item", type: "goods", trackInventory: true } }),
        line({ id: "payable", itemId: null, partyId: "vendor", accountId: "ap", taxCodeId: null, debit: dec(0), credit: dec(112) })]
    });
    await expect(calculatePurchaseReturn(tx, "company", "vendor", date, details, [{
      itemId: "item", originalLineId: "item-line", qty: 0, adjustmentAmount: 25
    }])).rejects.toThrow("inventory valuation treatment is approved");
  });

  it("caps monetary adjustments at the remaining original service value", async () => {
    const { tx } = fixture([{ lines: [line({ originalLineId: "item-line", qty: dec(0), credit: dec(80), taxAmount: dec(10.4) })] }]);
    await expect(calculatePurchaseReturn(tx, "company", "vendor", date, details, [{
      itemId: "item", originalLineId: "item-line", qty: 0, adjustmentAmount: 21
    }])).rejects.toThrow("remaining line value 20.00");
  });
});
