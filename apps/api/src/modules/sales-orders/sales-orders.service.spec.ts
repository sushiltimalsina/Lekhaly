import { BadRequestException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { SalesOrdersService } from "./sales-orders.service";

describe("Sales order invoice conversion", () => {
  const user = { sub: "user-1", companyId: "company-1" } as any;
  const invoice = { id: "invoice-1", status: "draft" };
  const order = {
    id: "order-1",
    orderNo: "SO-1",
    partyId: "customer-1",
    status: "open",
    paymentMethodId: "cash",
    saleTypeId: "retail",
    terms: "Payment due in 30 days",
    dueDate: new Date("2030-01-10T00:00:00.000Z"),
    dueDateBs: "2086-09-26",
    items: [{
      itemId: "item-1",
      qty: new Prisma.Decimal(2),
      rate: new Prisma.Decimal(50),
      warehouseId: "warehouse-1",
      batchNo: "batch-1",
      serialNumbers: ["serial-1", "serial-2"],
    }],
    sundries: [{ name: "VAT", type: "add", amount: new Prisma.Decimal(13) }],
  };

  function setup() {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: order.id }]),
      salesOrder: { findUniqueOrThrow: jest.fn(), update: jest.fn() },
      billSundry: { findMany: jest.fn().mockResolvedValue([{ id: "vat", name: "VAT" }]) },
    };
    const prisma = { $transaction: (run: (client: typeof tx) => unknown) => run(tx) };
    const invoices = { createDraft: jest.fn().mockResolvedValue(invoice) };
    return { tx, invoices, service: new SalesOrdersService(prisma as any, invoices as any) };
  }

  it("creates a linked draft with the order terms and original tax treatment, then reuses it", async () => {
    const { tx, invoices, service } = setup();
    tx.salesOrder.findUniqueOrThrow.mockResolvedValueOnce(order).mockResolvedValueOnce({ ...order, invoice });

    await expect(service.convertToInvoice(user, order.id)).resolves.toBe(invoice);
    await expect(service.convertToInvoice(user, order.id)).resolves.toBe(invoice);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(2);
    expect(invoices.createDraft).toHaveBeenCalledTimes(1);
    expect(invoices.createDraft).toHaveBeenCalledWith(user, expect.objectContaining({
      type: "sales",
      partyId: "customer-1",
      referenceNo: "SO-1",
      termsText: order.terms,
      dueDate: order.dueDate,
      dueDateBs: order.dueDateBs,
      paymentMethodId: order.paymentMethodId,
      saleTypeId: order.saleTypeId,
      items: [expect.objectContaining({
        itemId: "item-1",
        qty: 2,
        rate: 50,
        taxCodeIds: [],
        warehouseId: "warehouse-1",
        batchNo: "batch-1",
        serialNumbers: ["serial-1", "serial-2"],
      })],
      sundries: [expect.objectContaining({ billSundryId: "vat", amount: 13 })],
    }), undefined, undefined, { tx, salesOrderId: order.id });
  });

  it("rejects a cancelled order without an invoice", async () => {
    const { tx, invoices, service } = setup();
    tx.salesOrder.findUniqueOrThrow.mockResolvedValue({ ...order, status: "cancelled" });

    await expect(service.convertToInvoice(user, order.id)).rejects.toBeInstanceOf(BadRequestException);
    expect(invoices.createDraft).not.toHaveBeenCalled();
  });

  it("confirms a draft order when one-click invoice conversion succeeds", async () => {
    const { tx, invoices, service } = setup();
    tx.salesOrder.findUniqueOrThrow.mockResolvedValue({ ...order, status: "draft" });
    invoices.createDraft.mockRejectedValueOnce(new BadRequestException("Draft could not be saved"));

    await expect(service.convertToInvoice(user, order.id)).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.salesOrder.update).not.toHaveBeenCalled();

    await expect(service.convertToInvoice(user, order.id)).resolves.toBe(invoice);
    expect(tx.salesOrder.update).toHaveBeenCalledWith({ where: { id: order.id }, data: { status: "open" } });
  });
});
