import { Prisma } from "@prisma/client";
import { PurchaseOrdersService } from "./purchase-orders.service";
import { idempotencyRequestHash } from "../../common/idempotency/idempotency";

describe("Purchase order invoice conversion", () => {
  it("carries VAT and discounts into a linked purchase draft and reuses the draft", async () => {
    const user = { sub: "user-1", companyId: "company-1" } as any;
    const invoice = { id: "invoice-1", status: "draft" };
    const order = {
      orderNo: "PO-1",
      partyId: "vendor-1",
      status: "received",
      vendorRef: "QUOTE-1",
      terms: "Delivery included",
      dueDate: new Date("2030-01-10T00:00:00.000Z"),
      dueDateBs: "2086-09-26",
      items: [{
        itemId: "item-1",
        item: { expenseAccountId: "expense" },
        qty: new Prisma.Decimal(2),
        amount: new Prisma.Decimal(100),
        taxAmount: new Prisma.Decimal(0),
      }],
      sundries: [
        { name: "VAT", type: "add", billSundryId: "vat", amount: new Prisma.Decimal(13) },
        { name: "Discount", type: "less", billSundryId: "discount", amount: new Prisma.Decimal(5) },
      ],
    };
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: "order-1" }]),
      purchaseOrder: {
        findUniqueOrThrow: jest.fn().mockResolvedValueOnce(order).mockResolvedValueOnce({ ...order, invoice }),
      },
      inventorySettings: { findUnique: jest.fn().mockResolvedValue(null) },
      billSundry: { findMany: jest.fn().mockResolvedValue([
        { id: "vat", name: "VAT", accountId: "output-vat" },
        { id: "discount", name: "Discount", accountId: "discount-account" },
      ]) },
      chartOfAccount: { findFirst: jest.fn().mockResolvedValue({ id: "input-vat" }) },
    };
    const prisma = { $transaction: (run: (client: typeof tx) => unknown) => run(tx) };
    const vouchers = { createDraft: jest.fn().mockResolvedValue(invoice) };
    const service = new PurchaseOrdersService(prisma as any, vouchers as any);

    await expect(service.convertToPurchase(user, "order-1")).resolves.toBe(invoice);
    await expect(service.convertToPurchase(user, "order-1")).resolves.toBe(invoice);
    expect(vouchers.createDraft).toHaveBeenCalledTimes(1);
    expect(vouchers.createDraft).toHaveBeenCalledWith(user, expect.objectContaining({
      voucherType: "purchase",
      referenceNo: "PO-1",
      termsText: "Delivery included",
      dueDate: order.dueDate,
      dueDateBs: order.dueDateBs,
      lines: [
        expect.objectContaining({ accountId: "expense", itemId: "item-1", qty: 2, debit: 100 }),
        expect.objectContaining({ accountId: "input-vat", debit: 13 }),
        expect.objectContaining({ accountId: "discount-account", credit: 5 }),
        { partyId: "vendor-1", credit: 108 },
      ],
    }), undefined, { tx, purchaseOrderId: "order-1" });
    expect(vouchers.createDraft.mock.calls[0][1].vendorInvoiceNo).toBeUndefined();
  });
});

describe("Purchase order creation idempotency", () => {
  it("adds the active fiscal-year suffix to the generated purchase order number", async () => {
    const user = { sub: "user-1", companyId: "company-1" } as any;
    const input = {
      partyId: "00000000-0000-4000-8000-000000000001",
      orderDate: new Date("2026-12-08T00:00:00Z"),
      status: "draft" as const,
      items: [{ itemId: "00000000-0000-4000-8000-000000000002", qty: 1, rate: 5 }]
    };
    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      apiIdempotency: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue({}) },
      fiscalSession: {
        update: jest.fn().mockResolvedValue({
          purchaseOrderPrefix: "PO-",
          purchaseOrderSuffix: "26/27",
          startDate: new Date("2026-07-16T00:00:00Z"),
          endDate: new Date("2027-07-15T00:00:00Z"),
          nextPurchaseOrderNumber: 12
        })
      },
      purchaseOrder: { create: jest.fn().mockResolvedValue({ id: "purchase-order-1", status: "draft" }) }
    };
    const prisma = {
      apiIdempotency: { findUnique: jest.fn().mockResolvedValue(null) },
      company: {
        findFirst: jest.fn().mockResolvedValue({ activeFiscalSessionId: "fiscal-1" }),
        findUnique: jest.fn().mockResolvedValue({ fiscalSessions: [{ id: "fiscal-1" }] })
      },
      $transaction: jest.fn((run: (client: typeof tx) => unknown) => run(tx))
    };
    const service = new PurchaseOrdersService(prisma as any, {} as any);
    jest.spyOn(service as any, "prepareOrder").mockResolvedValue({ partyId: input.partyId });

    await service.create(user, input as any, "create-purchase-order-1");

    expect(tx.purchaseOrder.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ orderNo: "PO-11-26/27" })
    }));
  });

  it("replays an identical request before revalidating mutable catalog data", async () => {
    const user = { sub: "user-1", companyId: "company-1" } as any;
    const input = { partyId: "supplier-1", orderDate: new Date("2026-12-08T00:00:00Z"), items: [{ itemId: "item-1", qty: 1, rate: 5 }] };
    const response = { id: "purchase-order-1", orderNo: "PO-1" };
    const prisma = { apiIdempotency: { findUnique: jest.fn().mockResolvedValue({ requestHash: idempotencyRequestHash(input), responseJson: response }) } };
    const service = new PurchaseOrdersService(prisma as any, {} as any);

    await expect(service.create(user, input as any, "retry-1")).resolves.toEqual(response);
    expect(prisma.apiIdempotency.findUnique).toHaveBeenCalledWith({
      where: { companyId_key_action: { companyId: user.companyId, key: "retry-1", action: "purchase-order.create" } }
    });
  });
});
