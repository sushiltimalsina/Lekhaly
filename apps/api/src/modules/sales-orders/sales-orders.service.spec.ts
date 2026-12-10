import { BadRequestException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { SalesOrdersService } from "./sales-orders.service";
import { idempotencyRequestHash } from "../../common/idempotency/idempotency";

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

describe("Sales order creation idempotency", () => {
  it("adds the active fiscal-year suffix to the generated sales order number", async () => {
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
          orderPrefix: "SO-",
          orderSuffix: "26/27",
          startDate: new Date("2026-07-16T00:00:00Z"),
          endDate: new Date("2027-07-15T00:00:00Z"),
          nextOrderNumber: 8
        })
      },
      salesOrder: { create: jest.fn().mockResolvedValue({ id: "order-1", status: "draft" }) }
    };
    const prisma = {
      apiIdempotency: { findUnique: jest.fn().mockResolvedValue(null) },
      company: {
        findFirst: jest.fn().mockResolvedValue({ activeFiscalSessionId: "fiscal-1" }),
        findUnique: jest.fn().mockResolvedValue({ fiscalSessions: [{ id: "fiscal-1" }] })
      },
      $transaction: jest.fn((run: (client: typeof tx) => unknown) => run(tx))
    };
    const service = new SalesOrdersService(prisma as any, {} as any);
    jest.spyOn(service as any, "prepareOrder").mockResolvedValue({ partyId: input.partyId });

    await service.create(user, input as any, "create-order-1");

    expect(tx.salesOrder.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ orderNo: "SO-7-26/27" })
    }));
  });

  it("replays an identical request before revalidating mutable catalog data", async () => {
    const user = { sub: "user-1", companyId: "company-1" } as any;
    const input = { partyId: "customer-1", orderDate: new Date("2026-12-08T00:00:00Z"), items: [{ itemId: "item-1", qty: 1, rate: 5 }] };
    const response = { id: "order-1", orderNo: "SO-1" };
    const prisma = { apiIdempotency: { findUnique: jest.fn().mockResolvedValue({ requestHash: idempotencyRequestHash(input), responseJson: response }) } };
    const service = new SalesOrdersService(prisma as any, {} as any);

    await expect(service.create(user, input as any, "retry-1")).resolves.toEqual(response);
    expect(prisma.apiIdempotency.findUnique).toHaveBeenCalledWith({
      where: { companyId_key_action: { companyId: user.companyId, key: "retry-1", action: "sales-order.create" } }
    });
  });

  describe("Sales order incomplete draft persistence", () => {
    it("updates the existing draft id and round-trips partial fields", async () => {
      const user = { sub: "user-1", companyId: "company-1" } as any;
      const tx = {
        $queryRaw: jest.fn().mockResolvedValue([{ id: "order-1" }]),
        salesOrder: {
          findUniqueOrThrow: jest.fn().mockResolvedValue({ id: "order-1", status: "draft" }),
          update: jest.fn().mockResolvedValue({ id: "order-1" }),
          create: jest.fn()
        }
      };
      const prisma = {
        salesOrder: {
          findFirst: jest.fn().mockResolvedValue({
            status: "draft",
            draftData: { orderDate: new Date("2026-12-10T00:00:00.000Z").toISOString() }
          })
        },
        $transaction: (run: (client: typeof tx) => unknown) => run(tx)
      };
      const service = new SalesOrdersService(prisma as any, {} as any);

      await service.update(user, "order-1", { memo: "in progress" } as any);

      expect(tx.salesOrder.create).not.toHaveBeenCalled();
      expect(tx.salesOrder.update).toHaveBeenCalledWith(expect.objectContaining({
        where: { id: "order-1" },
        data: expect.objectContaining({
          draftData: expect.objectContaining({ memo: "in progress" })
        })
      }));
    });
  });
});
