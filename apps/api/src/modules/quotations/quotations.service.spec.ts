import { BadRequestException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { QuotationsService } from "./quotations.service";
import { idempotencyRequestHash } from "../../common/idempotency/idempotency";

describe("Quotation create idempotency", () => {
  const user = { sub: "user-1", companyId: "company-1" } as any;
  const input = {
    partyId: "customer-1",
    quotationDate: new Date("2026-12-08T00:00:00Z"),
    items: [{ itemId: "item-1", qty: 1, rate: 5 }]
  };

  it("persists a complete new quotation as a draft", async () => {
    const savedQuotation = { id: "quotation-1", status: "draft", quotationNo: "QT-1" };
    const transaction = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      apiIdempotency: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({})
      },
      fiscalSession: {
        update: jest.fn().mockResolvedValue({
          quotationPrefix: "QT-",
          quotationSuffix: "26/27",
          startDate: new Date("2026-07-16T00:00:00.000Z"),
          endDate: new Date("2027-07-15T00:00:00.000Z"),
          nextQuotationNumber: 2
        })
      },
      quotation: {
        create: jest.fn().mockResolvedValue(savedQuotation)
      }
    };
    const prisma = {
      apiIdempotency: { findUnique: jest.fn().mockResolvedValue(null) },
      item: { findMany: jest.fn().mockResolvedValue([{ id: "00000000-0000-4000-8000-000000000002" }]) },
      party: { findFirst: jest.fn().mockResolvedValue({ id: "00000000-0000-4000-8000-000000000001" }) },
      taxCode: { findMany: jest.fn().mockResolvedValue([]) },
      company: {
        findFirst: jest.fn().mockResolvedValue({ activeFiscalSessionId: "fiscal-1" }),
        findUnique: jest.fn().mockResolvedValue({ id: "company-1", fiscalSessions: [{ id: "fiscal-1" }] })
      },
      $transaction: jest.fn(async (callback: (tx: any) => Promise<any>) => callback(transaction))
    };
    const service = new QuotationsService(prisma as any);
    const completeInput = {
      partyId: "00000000-0000-4000-8000-000000000001",
      quotationDate: new Date("2026-12-10T00:00:00.000Z"),
      items: [{ itemId: "00000000-0000-4000-8000-000000000002", qty: 1, rate: 125 }]
    };

    await expect(service.create(user, completeInput, "save-quotation-1")).resolves.toEqual(savedQuotation);
    expect(transaction.quotation.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        companyId: "company-1",
        partyId: completeInput.partyId,
        status: "draft",
        quotationNo: "QT-1-26/27"
      })
    }));
  });

  it("uses the active fiscal-year suffix when converting a quotation to a sales order", async () => {
    const quotation = {
      id: "quotation-1",
      partyId: "customer-1",
      items: [{
        itemId: "item-1",
        qty: new Prisma.Decimal(1),
        rate: new Prisma.Decimal(5),
        amount: new Prisma.Decimal(5),
        taxAmount: new Prisma.Decimal(0)
      }],
      sundries: [],
      subtotal: new Prisma.Decimal(5),
      vatAmount: new Prisma.Decimal(0),
      total: new Prisma.Decimal(5),
      draftData: null
    };
    const tx = {
      fiscalSession: {
        update: jest.fn().mockResolvedValue({
          orderPrefix: "SO-",
          orderSuffix: "26/27",
          startDate: new Date("2026-07-16T00:00:00Z"),
          endDate: new Date("2027-07-15T00:00:00Z"),
          nextOrderNumber: 3
        })
      },
      salesOrder: { create: jest.fn().mockResolvedValue({ id: "order-1" }) }
    };
    const prisma = {
      quotation: { findFirst: jest.fn().mockResolvedValue(quotation) },
      company: {
        findFirst: jest.fn().mockResolvedValue({ activeFiscalSessionId: "fiscal-1" }),
        findUnique: jest.fn().mockResolvedValue({ id: "company-1", fiscalSessions: [{ id: "fiscal-1" }] })
      },
      $transaction: jest.fn((run: (client: typeof tx) => unknown) => run(tx))
    };
    const service = new QuotationsService(prisma as any);

    await service.convertToSalesOrder(user, "quotation-1");

    expect(tx.fiscalSession.update).toHaveBeenCalledWith({
      where: { id: "fiscal-1" },
      data: { nextOrderNumber: { increment: 1 } }
    });
    expect(tx.salesOrder.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ orderNo: "SO-2-26/27" })
    }));
  });

  it("requires a bounded Idempotency-Key before creating a quotation", async () => {
    const service = new QuotationsService({} as any);
    await expect(service.create(user, input as any, undefined)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.create(user, input as any, "x".repeat(201))).rejects.toBeInstanceOf(BadRequestException);
  });

  it("replays an identical quotation response and validates the tenant/action key", async () => {
    const response = { id: "quotation-1", quotationNo: "QT-1" };
    const prisma = {
      apiIdempotency: {
        findUnique: jest.fn().mockResolvedValue({
          requestHash: idempotencyRequestHash(input),
          responseJson: response
        })
      }
    };
    const service = new QuotationsService(prisma as any);

    await expect(service.create(user, input as any, "retry-1")).resolves.toEqual(response);
    expect(prisma.apiIdempotency.findUnique).toHaveBeenCalledWith({
      where: { companyId_key_action: { companyId: "company-1", key: "retry-1", action: "quotation.create" } }
    });
  });

  describe("Quotation list", () => {
    it("returns drafts and issued quotations when no status filter is applied", async () => {
      const data = [
        { id: "draft-1", status: "draft" },
        { id: "sent-1", status: "sent" }
      ];
      const prisma = {
        quotation: {
          count: jest.fn().mockResolvedValue(data.length),
          findMany: jest.fn().mockResolvedValue(data)
        },
        $transaction: jest.fn((queries: Promise<any>[]) => Promise.all(queries))
      };
      const service = new QuotationsService(prisma as any);

      await expect(service.list({ companyId: "company-1" } as any, {})).resolves.toEqual({
        data,
        meta: { total: 2, page: 1, lastPage: 1 }
      });
      expect(prisma.quotation.count).toHaveBeenCalledWith({ where: { companyId: "company-1" } });
      expect(prisma.quotation.findMany).toHaveBeenCalledWith(expect.objectContaining({
        where: { companyId: "company-1" },
        skip: 0,
        take: 50
      }));
    });
  });

  describe("incomplete quotation transitions", () => {
    it("does not allow a date-only draft to be sent", async () => {
      const prisma = {
        quotation: {
          findFirst: jest.fn().mockResolvedValue({
            status: "draft",
            partyId: null,
            items: [],
            subtotal: null,
            draftData: { quotationDate: "2026-12-10T00:00:00.000Z" }
          }),
          update: jest.fn()
        }
      };
      const service = new QuotationsService(prisma as any);

      await expect(service.updateStatus(user, "quotation-1", "sent" as any))
        .rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.quotation.update).not.toHaveBeenCalled();
    });

    it("changes a complete draft to sent when posted", async () => {
      const sentQuotation = { id: "quotation-1", status: "sent" };
      const prisma = {
        quotation: {
          findFirst: jest.fn().mockResolvedValue({
            status: "draft",
            partyId: "customer-1",
            items: [{ id: "item-1" }],
            subtotal: 125,
            draftData: null
          }),
          update: jest.fn().mockResolvedValue(sentQuotation)
        }
      };
      const service = new QuotationsService(prisma as any);

      await expect(service.updateStatus(user, "quotation-1", "sent" as any)).resolves.toEqual(sentQuotation);
      expect(prisma.quotation.update).toHaveBeenCalledWith({
        where: { id: "quotation-1" },
        data: { status: "sent" }
      });
    });
  });
});
