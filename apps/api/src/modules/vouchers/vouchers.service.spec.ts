import { BadRequestException, ForbiddenException, NotFoundException } from "@nestjs/common";
import { Prisma, VoucherStatus, VoucherType } from "@prisma/client";
import type { AuthUser } from "../../common/auth/auth.types";
import { VouchersService } from "./vouchers.service";

describe("VouchersService", () => {
  let service: VouchersService;
  let prisma: any;
  let inventory: any;
  let tx: any;

  const user = { sub: "user-1", companyId: "company-1" } as AuthUser;

  beforeEach(() => {
    prisma = {
      apiIdempotency: {
        findUnique: jest.fn(),
        create: jest.fn()
      },
      voucher: {
        create: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
        update: jest.fn(),
        findUnique: jest.fn()
      },
      voucherLine: {
        deleteMany: jest.fn(),
        createMany: jest.fn(),
        findMany: jest.fn(),
        update: jest.fn()
      },
      voucherSettlementAllocation: {
        aggregate: jest.fn(),
        groupBy: jest.fn(),
        findMany: jest.fn(),
        findFirst: jest.fn(),
        updateMany: jest.fn(),
        create: jest.fn()
      },
      partyAdvanceApplication: {
        aggregate: jest.fn(),
        groupBy: jest.fn(),
        createMany: jest.fn(),
        findMany: jest.fn(),
        updateMany: jest.fn()
      },
      company: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn()
      },
      fiscalSession: {
        update: jest.fn(),
        findFirst: jest.fn()
      },
      inventorySettings: {
        findUnique: jest.fn(),
        create: jest.fn()
      },
      chartOfAccount: {
        findMany: jest.fn(),
        findFirst: jest.fn()
      },
      party: {
        findMany: jest.fn(),
        findFirst: jest.fn()
      },
      partyOpeningBalanceDetail: {
        findMany: jest.fn(),
        aggregate: jest.fn(),
        groupBy: jest.fn()
      },
      item: {
        findMany: jest.fn()
      },
      taxCode: {
        findMany: jest.fn()
      },
      withholdingTaxRule: {
        findMany: jest.fn()
      },
      billSundry: {
        findMany: jest.fn().mockResolvedValue([])
      },
      paymentMethod: {
        findFirst: jest.fn().mockResolvedValue({ id: "method-1" })
      },
      voucherAttachment: {
        findMany: jest.fn(),
        create: jest.fn(),
        findFirst: jest.fn(),
        delete: jest.fn()
      },
      $transaction: jest.fn()
    };

    tx = {
      $queryRaw: jest.fn(),
      apiIdempotency: prisma.apiIdempotency,
      voucher: prisma.voucher,
      voucherLine: prisma.voucherLine,
      voucherSettlementAllocation: prisma.voucherSettlementAllocation,
      partyAdvanceApplication: prisma.partyAdvanceApplication,
      partyOpeningBalanceDetail: prisma.partyOpeningBalanceDetail,
      company: prisma.company,
      fiscalSession: prisma.fiscalSession,
      inventorySettings: prisma.inventorySettings,
      item: prisma.item,
      taxCode: prisma.taxCode,
      withholdingTaxRule: prisma.withholdingTaxRule,
      billSundry: prisma.billSundry,
      paymentMethod: prisma.paymentMethod
    };
    tx.party = prisma.party;
    tx.chartOfAccount = prisma.chartOfAccount;
    prisma.partyOpeningBalanceDetail.findMany.mockResolvedValue([]);
    prisma.partyOpeningBalanceDetail.aggregate.mockResolvedValue({ _sum: { amount: new Prisma.Decimal(0) } });
    prisma.partyOpeningBalanceDetail.groupBy.mockResolvedValue([]);
    prisma.partyAdvanceApplication.findMany.mockResolvedValue([]);
    prisma.partyAdvanceApplication.aggregate.mockResolvedValue({ _sum: { amount: new Prisma.Decimal(0) } });
    prisma.partyAdvanceApplication.groupBy.mockResolvedValue([]);
    prisma.voucherSettlementAllocation.groupBy.mockResolvedValue([]);
    prisma.voucherSettlementAllocation.aggregate.mockResolvedValue({ _sum: { amount: new Prisma.Decimal(0) } });
    prisma.taxCode.findMany.mockResolvedValue([]);

    prisma.$transaction.mockImplementation((callback: (client: typeof tx) => any) => callback(tx));

    inventory = {
      consumeInventoryCost: jest.fn().mockResolvedValue({
        unitCost: new Prisma.Decimal(0),
        amount: new Prisma.Decimal(0),
        consumedQty: new Prisma.Decimal(0)
      }),
      receiveInventoryLayer: jest.fn()
    };

    service = new VouchersService(prisma, inventory);
  });

  it("persists an incomplete sales invoice without inventing a party or line", async () => {
    await service.createDraft(user, {
      voucherType: VoucherType.sales_invoice,
      voucherDate: new Date()
    });

    expect(prisma.voucher.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        voucherType: VoucherType.sales_invoice,
        status: VoucherStatus.draft,
        draftData: { voucherType: VoucherType.sales_invoice, voucherDate: expect.any(String) }
      })
    });
    expect(prisma.voucher.create.mock.calls[0][0].data).not.toHaveProperty("partyId");
    expect(prisma.voucher.create.mock.calls[0][0].data.lines).toBeUndefined();
  });

  it("requires explicit evidence confirmation before accepting customer-withheld TDS on a receipt", async () => {
    const rule = {
      id: "rule-1", direction: "withheld_from_company", appliesTo: "receipt", triggerEvent: "payment",
      effectiveFrom: new Date("2026-01-01T00:00:00.000Z"), effectiveTo: null,
      threshold: new Prisma.Decimal(0), rate: new Prisma.Decimal(5), receivableAccountId: "tds-receivable"
    };
    prisma.company.findUnique.mockResolvedValue({ tdsEnabled: true });
    prisma.chartOfAccount.findMany.mockResolvedValue([
      { id: "tds-receivable", isActive: true, isPostable: true, tdsApplicable: false }
    ]);
    prisma.party.findMany.mockResolvedValue([
      { id: "customer-1", tdsEligible: true, tdsReceivableRuleId: rule.id }
    ]);
    prisma.withholdingTaxRule.findMany.mockResolvedValue([rule]);
    const input = {
      voucherDate: new Date("2026-12-01T00:00:00.000Z"),
      partyId: "customer-1",
      lines: [{ accountId: "tds-receivable", partyId: "customer-1", debit: 5, credit: 0, withholdingRuleId: rule.id, withholdingBaseAmount: 100 }]
    };

    await expect((service as any).validateReferences(user.companyId, input, VoucherType.receipt, prisma))
      .rejects.toThrow("Confirm that the customer or payer actually withheld this TDS");
    await expect((service as any).validateReferences(user.companyId, {
      ...input,
      lines: [{ ...input.lines[0], withholdingConfirmed: true, withholdingCertificateReference: "CERT-42" }]
    }, VoucherType.receipt, prisma)).resolves.toBeUndefined();
  });

  it("requires an explicit exchange rate when creating a foreign-currency voucher", async () => {
    prisma.company.findUnique.mockResolvedValue({ id: user.companyId, baseCurrency: "NPR", lockDate: null });

    await expect(service.createDraft(user, {
      voucherType: VoucherType.journal,
      voucherDate: new Date("2026-09-29T00:00:00.000Z"),
      documentCurrency: "USD",
      lines: [{ accountId: "cash-1", debit: 100 }]
    })).rejects.toThrow("A document exchange rate is required for foreign-currency vouchers");

    await expect(service.createDraft(user, {
      voucherType: VoucherType.journal,
      voucherDate: new Date("2026-09-29T00:00:00.000Z"),
      documentCurrency: "NPR",
      documentExchangeRate: 133,
      lines: [{ accountId: "cash-1", debit: 100 }]
    })).rejects.toThrow("Base-currency vouchers must use an exchange rate of 1");

    expect(prisma.voucher.create).not.toHaveBeenCalled();
  });

  it("requires an exchange rate when changing a base-currency draft to foreign currency", async () => {
    prisma.voucher.findFirst.mockResolvedValue({
      id: "voucher-1",
      companyId: user.companyId,
      voucherType: VoucherType.journal,
      status: VoucherStatus.draft,
      partyId: null,
      voucherDate: new Date("2026-09-29T00:00:00.000Z"),
      documentCurrency: "NPR",
      documentExchangeRate: new Prisma.Decimal(1),
      lines: [{
        accountId: "11111111-1111-4111-8111-111111111111",
        partyId: null,
        itemId: null,
        description: null,
        debit: new Prisma.Decimal(100),
        credit: new Prisma.Decimal(0),
        qty: new Prisma.Decimal(0),
        taxCodeId: null,
        taxAmount: new Prisma.Decimal(0),
        inputVatRecoveryPercent: null,
        warehouseId: null,
        binId: null,
        batchNo: null,
        lotNo: null,
        expiryDate: null,
        expiryDateBs: null,
        serialNumbers: []
      }]
    });
    prisma.company.findUnique.mockResolvedValue({ id: user.companyId, baseCurrency: "NPR", lockDate: null });

    await expect(service.updateDraft(user, "voucher-1", { documentCurrency: "USD" }))
      .rejects.toThrow("A document exchange rate is required when changing to foreign currency");

    expect(prisma.voucher.update).not.toHaveBeenCalled();
  });

  it("allocates a posted receipt to a same-party invoice within both open balances", async () => {
    const source = {
      id: "receipt-1", companyId: user.companyId, partyId: "party-1", voucherType: VoucherType.receipt,
      status: VoucherStatus.posted, documentCurrency: "NPR",
      lines: [{ partyId: "party-1", itemId: null, accountId: "ar-1", debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(100) }]
    };
    const target = {
      id: "invoice-1", companyId: user.companyId, partyId: "party-1", voucherType: VoucherType.sales_invoice,
      status: VoucherStatus.posted, documentCurrency: "NPR",
      lines: [{ partyId: "party-1", itemId: null, accountId: "ar-1", debit: new Prisma.Decimal(80), credit: new Prisma.Decimal(0) }]
    };
    tx.company.findUnique.mockResolvedValue({ baseCurrency: "NPR" });
    tx.voucher.findFirst.mockImplementation(({ where }: any) => Promise.resolve(where.id === source.id ? source : target));
    tx.chartOfAccount.findMany.mockResolvedValue([{ id: "ar-1" }]);
    tx.voucherSettlementAllocation.aggregate.mockResolvedValue({ _sum: { amount: new Prisma.Decimal(0) } });
    tx.voucherSettlementAllocation.create.mockImplementation(({ data }: any) => Promise.resolve({ id: "allocation-1", ...data }));
    tx.apiIdempotency.create.mockResolvedValue({});

    const result = await service.allocateSettlement(user, source.id, { targetVoucherId: target.id, amount: 60 }, "allocate-1");

    expect(result).toMatchObject({
      amount: new Prisma.Decimal(60),
      sourceAvailableAfter: new Prisma.Decimal(40),
      targetOutstandingAfter: new Prisma.Decimal(20)
    });
    expect(tx.voucherSettlementAllocation.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ sourceVoucherId: source.id, targetVoucherId: target.id, accountId: "ar-1" })
    }));
  });

  it("rejects an allocation exceeding the open target balance", async () => {
    const source = {
      id: "receipt-1", companyId: user.companyId, partyId: "party-1", voucherType: VoucherType.receipt,
      status: VoucherStatus.posted, documentCurrency: "NPR",
      lines: [{ partyId: "party-1", itemId: null, accountId: "ar-1", debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(100) }]
    };
    const target = {
      id: "invoice-1", companyId: user.companyId, partyId: "party-1", voucherType: VoucherType.sales_invoice,
      status: VoucherStatus.posted, documentCurrency: "NPR",
      lines: [{ partyId: "party-1", itemId: null, accountId: "ar-1", debit: new Prisma.Decimal(80), credit: new Prisma.Decimal(0) }]
    };
    tx.company.findUnique.mockResolvedValue({ baseCurrency: "NPR" });
    tx.voucher.findFirst.mockImplementation(({ where }: any) => Promise.resolve(where.id === source.id ? source : target));
    tx.chartOfAccount.findMany.mockResolvedValue([{ id: "ar-1" }]);
    tx.voucherSettlementAllocation.aggregate.mockResolvedValue({ _sum: { amount: new Prisma.Decimal(0) } });
    tx.partyAdvanceApplication.aggregate.mockResolvedValue({ _sum: { amount: new Prisma.Decimal(10) } });

    await expect(service.allocateSettlement(user, source.id, { targetVoucherId: target.id, amount: 71 }, "allocate-2"))
      .rejects.toThrow("Allocation exceeds the target invoice outstanding balance");
    expect(tx.partyAdvanceApplication.aggregate).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ targetVoucherId: target.id, controlAccountId: "ar-1", reversedAt: null })
    }));
    expect(tx.voucherSettlementAllocation.create).not.toHaveBeenCalled();
  });

  it("allocates a customer receipt against its linked opening receivable in base currency", async () => {
    const source = {
      id: "receipt-1", companyId: user.companyId, partyId: "party-1", voucherType: VoucherType.receipt,
      status: VoucherStatus.posted, documentCurrency: "NPR",
      lines: [{ partyId: "party-1", itemId: null, accountId: "ar-1", debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(30) }]
    };
    const opening = {
      id: "opening-1", companyId: user.companyId, partyId: null, voucherType: VoucherType.opening,
      status: VoucherStatus.posted, documentCurrency: "USD",
      lines: [{ partyId: "party-1", itemId: null, accountId: "ar-1", debit: new Prisma.Decimal(100), credit: new Prisma.Decimal(0) }]
    };
    tx.company.findUnique.mockResolvedValue({ baseCurrency: "NPR" });
    tx.voucher.findFirst.mockImplementation(({ where }: any) => Promise.resolve(where.id === source.id ? source : opening));
    tx.party.findFirst.mockResolvedValue({ id: "party-1" });
    tx.chartOfAccount.findMany.mockResolvedValue([{ id: "ar-1" }]);
    tx.voucherSettlementAllocation.aggregate.mockResolvedValue({ _sum: { amount: new Prisma.Decimal(0) } });
    tx.voucherSettlementAllocation.create.mockImplementation(({ data }: any) => Promise.resolve({ id: "allocation-1", ...data }));
    tx.apiIdempotency.create.mockResolvedValue({});

    const result = await service.allocateSettlement(user, source.id, { targetVoucherId: opening.id, amount: 25 }, "opening-receipt-1");

    expect(result).toMatchObject({
      amount: new Prisma.Decimal(25),
      sourceAvailableAfter: new Prisma.Decimal(5),
      targetOutstandingAfter: new Prisma.Decimal(75)
    });
    expect(tx.party.findFirst).toHaveBeenCalledWith({
      where: { companyId: user.companyId, id: "party-1", openingVoucherId: opening.id },
      select: { id: true }
    });
    expect(tx.voucherSettlementAllocation.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ partyId: "party-1", accountId: "ar-1", targetVoucherId: opening.id })
    }));
  });

  it("allocates a supplier payment against its linked opening payable", async () => {
    const source = {
      id: "payment-1", companyId: user.companyId, partyId: "party-1", voucherType: VoucherType.payment,
      status: VoucherStatus.posted, documentCurrency: "NPR",
      lines: [{ partyId: "party-1", itemId: null, accountId: "ap-1", debit: new Prisma.Decimal(20), credit: new Prisma.Decimal(0) }]
    };
    const opening = {
      id: "opening-1", companyId: user.companyId, partyId: null, voucherType: VoucherType.opening,
      status: VoucherStatus.posted, documentCurrency: "NPR",
      lines: [{ partyId: "party-1", itemId: null, accountId: "ap-1", debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(80) }]
    };
    tx.company.findUnique.mockResolvedValue({ baseCurrency: "NPR" });
    tx.voucher.findFirst.mockImplementation(({ where }: any) => Promise.resolve(where.id === source.id ? source : opening));
    tx.party.findFirst.mockResolvedValue({ id: "party-1" });
    tx.chartOfAccount.findMany.mockResolvedValue([{ id: "ap-1" }]);
    tx.voucherSettlementAllocation.aggregate.mockResolvedValue({ _sum: { amount: new Prisma.Decimal(0) } });
    tx.voucherSettlementAllocation.create.mockImplementation(({ data }: any) => Promise.resolve({ id: "allocation-1", ...data }));
    tx.apiIdempotency.create.mockResolvedValue({});

    const result = await service.allocateSettlement(user, source.id, { targetVoucherId: opening.id, amount: 20 }, "opening-payment-1");

    expect(result).toMatchObject({
      amount: new Prisma.Decimal(20),
      sourceAvailableAfter: new Prisma.Decimal(0),
      targetOutstandingAfter: new Prisma.Decimal(60)
    });
  });

  it("keeps FIFO and unaged settlement capacity accurate after advance applications", async () => {
    const source = {
      id: "receipt-1", companyId: user.companyId, partyId: "party-1", voucherType: VoucherType.receipt,
      status: VoucherStatus.posted, documentCurrency: "NPR",
      lines: [{ partyId: "party-1", itemId: null, accountId: "ar-1", debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(100) }]
    };
    const opening = {
      id: "opening-1", companyId: user.companyId, partyId: null, voucherType: VoucherType.opening,
      status: VoucherStatus.posted, documentCurrency: "NPR",
      lines: [{ partyId: "party-1", itemId: null, accountId: "ar-1", debit: new Prisma.Decimal(100), credit: new Prisma.Decimal(0) }]
    };
    const details = [
      { id: "detail-old", accountId: "ar-1", referenceNo: "INV-OLD", amount: new Prisma.Decimal(60), dueDate: new Date("2026-01-01"), documentDate: new Date("2025-12-01") },
      { id: "detail-new", accountId: "ar-1", referenceNo: "INV-NEW", amount: new Prisma.Decimal(30), dueDate: new Date("2026-02-01"), documentDate: new Date("2026-01-01") }
    ];
    tx.company.findUnique.mockResolvedValue({ baseCurrency: "NPR" });
    tx.voucher.findFirst.mockImplementation(({ where }: any) => Promise.resolve(where.id === source.id ? source : opening));
    tx.party.findFirst.mockResolvedValue({ id: "party-1" });
    tx.chartOfAccount.findMany.mockResolvedValue([{ id: "ar-1" }]);
    tx.partyOpeningBalanceDetail.findMany.mockResolvedValue(details);
    tx.partyOpeningBalanceDetail.aggregate.mockResolvedValue({ _sum: { amount: new Prisma.Decimal(90) } });
    tx.partyAdvanceApplication.groupBy.mockResolvedValue([
      { openingDetailId: "detail-old", _sum: { amount: new Prisma.Decimal(30) } }
    ]);
    tx.partyAdvanceApplication.aggregate.mockImplementation(({ where }: any) => Promise.resolve({
      _sum: { amount: new Prisma.Decimal(where.openingDetailId === null ? 5 : 35) }
    }));
    tx.voucherSettlementAllocation.create.mockImplementation(({ data }: any) => Promise.resolve({ id: `allocation-${data.openingDetailId ?? "unaged"}`, ...data }));
    tx.apiIdempotency.create.mockResolvedValue({});

    const result = await service.allocateSettlement(
      user, source.id, { targetVoucherId: opening.id, amount: 65 }, "opening-fifo-1"
    );

    expect(result).toMatchObject({
      allocations: [
        { openingDetailId: "detail-old", amount: new Prisma.Decimal(30) },
        { openingDetailId: "detail-new", amount: new Prisma.Decimal(30) },
        { openingDetailId: null, amount: new Prisma.Decimal(5) }
      ],
      unagedOpeningBalanceAfter: new Prisma.Decimal(0)
    });
  });

  it("honors explicit opening invoice selection and sends the remainder to unaged balance", async () => {
    const source = {
      id: "receipt-1", companyId: user.companyId, partyId: "party-1", voucherType: VoucherType.receipt,
      status: VoucherStatus.posted, documentCurrency: "NPR",
      lines: [{ partyId: "party-1", itemId: null, accountId: "ar-1", debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(100) }]
    };
    const opening = {
      id: "opening-1", companyId: user.companyId, partyId: null, voucherType: VoucherType.opening,
      status: VoucherStatus.posted, documentCurrency: "NPR",
      lines: [{ partyId: "party-1", itemId: null, accountId: "ar-1", debit: new Prisma.Decimal(100), credit: new Prisma.Decimal(0) }]
    };
    const detail = {
      id: "detail-picked", accountId: "ar-1", referenceNo: "INV-PICKED",
      amount: new Prisma.Decimal(30), dueDate: new Date("2026-02-01"), documentDate: new Date("2026-01-01")
    };
    tx.company.findUnique.mockResolvedValue({ baseCurrency: "NPR" });
    tx.voucher.findFirst.mockImplementation(({ where }: any) => Promise.resolve(where.id === source.id ? source : opening));
    tx.party.findFirst.mockResolvedValue({ id: "party-1" });
    tx.chartOfAccount.findMany.mockResolvedValue([{ id: "ar-1" }]);
    tx.partyOpeningBalanceDetail.findMany.mockResolvedValue([detail]);
    tx.partyOpeningBalanceDetail.aggregate.mockResolvedValue({ _sum: { amount: new Prisma.Decimal(30) } });
    tx.voucherSettlementAllocation.create.mockImplementation(({ data }: any) => Promise.resolve({ id: "allocation-1", ...data }));
    tx.apiIdempotency.create.mockResolvedValue({});

    const result = await service.allocateSettlement(user, source.id, {
      targetVoucherId: opening.id,
      amount: 25,
      allocationMode: "explicit",
      detailAllocations: [{ detailId: detail.id, amount: 20 }]
    }, "opening-explicit-1");

    expect(result).toMatchObject({
      allocations: [
        { openingDetailId: "detail-picked", amount: new Prisma.Decimal(20) },
        { openingDetailId: null, amount: new Prisma.Decimal(5) }
      ],
      unagedOpeningBalanceAfter: new Prisma.Decimal(65)
    });
  });

  it("reverses settlement allocations with audit details and idempotent persistence", async () => {
    const allocation = { id: "allocation-1", reversedAt: null };
    const reversed = {
      id: "allocation-1",
      reversedAt: new Date("2026-06-01T00:00:00.000Z"),
      reversalDate: new Date("2026-06-01T00:00:00.000Z"),
      reversalReason: "Incorrect invoice"
    };
    tx.company.findUnique.mockResolvedValue({ timezone: "Asia/Kathmandu", activeFiscalSessionId: "fiscal-1" });
    tx.fiscalSession.findFirst.mockResolvedValue({
      id: "fiscal-1", isLocked: false,
      startDate: new Date("2026-01-01T00:00:00.000Z"),
      endDate: new Date("2026-12-31T00:00:00.000Z")
    });
    tx.voucherSettlementAllocation.findFirst
      .mockResolvedValueOnce(allocation)
      .mockResolvedValueOnce(reversed);
    tx.voucherSettlementAllocation.updateMany.mockResolvedValue({ count: 1 });
    tx.apiIdempotency.create.mockResolvedValue({});

    const result = await service.reverseSettlementAllocation(
      user, "receipt-1", allocation.id, "Incorrect invoice", "reverse-allocation-1", new Date("2026-06-01T00:00:00.000Z")
    );

    expect(tx.voucherSettlementAllocation.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: allocation.id, companyId: user.companyId, sourceVoucherId: "receipt-1", reversedAt: null },
      data: expect.objectContaining({
        reversedByUserId: user.sub,
        reversalReason: "Incorrect invoice",
        reversalDate: new Date("2026-06-01T00:00:00.000Z")
      })
    }));
    expect(result).toEqual(reversed);
  });

  it("does not reverse a settlement allocation into a locked fiscal session", async () => {
    tx.voucherSettlementAllocation.findFirst.mockResolvedValue({ id: "allocation-1", reversedAt: null });
    tx.company.findUnique.mockResolvedValue({ timezone: "UTC", activeFiscalSessionId: "fiscal-1" });
    tx.fiscalSession.findFirst.mockResolvedValue({ id: "fiscal-1", isLocked: true });

    await expect(service.reverseSettlementAllocation(
      user,
      "receipt-1",
      "allocation-1",
      "Incorrect invoice",
      "reverse-allocation-locked",
      new Date("2026-06-01T00:00:00.000Z")
    )).rejects.toThrow("active unlocked fiscal session");
    expect(tx.voucherSettlementAllocation.updateMany).not.toHaveBeenCalled();
  });

  it("lists remaining opening trade balances but excludes opening advances", async () => {
    prisma.party.findFirst.mockResolvedValue({ id: "party-1", openingVoucherId: "opening-1" });
    prisma.company.findUnique.mockResolvedValue({ baseCurrency: "NPR" });
    prisma.voucher.findMany.mockResolvedValue([]);
    prisma.voucher.findFirst.mockResolvedValue({
      id: "opening-1",
      voucherNumber: "JV-1",
      voucherType: VoucherType.opening,
      voucherDate: new Date("2026-04-13T00:00:00Z"),
      documentCurrency: "USD",
      lines: [
        { partyId: "party-1", itemId: null, accountId: "ar-1", debit: new Prisma.Decimal(100), credit: new Prisma.Decimal(0) },
        { partyId: "party-1", itemId: null, accountId: "advance-1", debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(25) }
      ]
    });
    prisma.chartOfAccount.findMany.mockResolvedValue([{ id: "ar-1", controlPurpose: "trade_receivable" }]);
    prisma.voucherSettlementAllocation.findMany.mockResolvedValue([
      { sourceVoucherId: "receipt-1", targetVoucherId: "opening-1", accountId: "ar-1", amount: new Prisma.Decimal(30) }
    ]);
    prisma.partyAdvanceApplication.findMany.mockResolvedValue([
      { targetVoucherId: "opening-1", controlAccountId: "ar-1", amount: new Prisma.Decimal(15) }
    ]);

    const result = await service.listOpenBalances(user, "party-1");

    expect(result.data).toHaveLength(1);
    expect(result.data[0]).toMatchObject({
      id: "opening-1",
      voucherType: VoucherType.opening,
      documentCurrency: "NPR",
      balanceAmount: new Prisma.Decimal(100),
      allocatedAmount: new Prisma.Decimal(45),
      remainingAmount: new Prisma.Decimal(55)
    });
    expect(prisma.chartOfAccount.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ controlPurpose: { in: ["trade_receivable", "trade_payable"] } })
    }));
  });

  it("routes a purchase vendor line to the vendor's payable account", async () => {
    prisma.company.findUnique.mockResolvedValue({ id: user.companyId, lockDate: null, baseCurrency: "NPR" });
    prisma.party.findFirst.mockResolvedValue({
      id: "vendor-1",
      type: "supplier",
      payableAccountId: "ap-1"
    });
    prisma.chartOfAccount.findFirst.mockResolvedValue({ id: "ap-1" });
    prisma.chartOfAccount.findMany.mockImplementation(({ where }: any) =>
      where.id.in.map((id: string) => ({ id, isActive: true, isPostable: true }))
    );
    prisma.party.findMany.mockResolvedValue([{ id: "vendor-1" }]);
    prisma.voucher.create.mockResolvedValue({ id: "purchase-1" });

    await service.createDraft(user, {
      voucherType: VoucherType.purchase,
      voucherDate: new Date("2026-09-29T00:00:00.000Z"),
      partyId: "vendor-1",
      paymentMethodId: "method-1",
      purchaseDocumentKind: "alternative",
      referenceNo: "warehouse supply note",
      lines: [
        { accountId: "expense-1", debit: 100 },
        { accountId: "wrong-account", partyId: "vendor-1", credit: 100 }
      ]
    });

    const createArgs = prisma.voucher.create.mock.calls[0][0];
    expect(createArgs.data.lines.create[1]).toEqual(expect.objectContaining({
      accountId: "ap-1",
      partyId: "vendor-1"
    }));
  });

  it("corrects a purchase draft to the vendor's payable account before posting", async () => {
    const session = {
      id: "session-1",
      isLocked: false,
      startDate: new Date("2020-01-01T00:00:00.000Z"),
      endDate: new Date("2030-12-31T00:00:00.000Z"),
      nextPurchaseNumber: 3,
      purchasePrefix: "PUR",
      purchaseSuffix: ""
    };
    prisma.voucher.findFirst.mockResolvedValue({
      id: "purchase-1",
      companyId: user.companyId,
      voucherType: VoucherType.purchase,
      status: VoucherStatus.draft,
      partyId: "vendor-1",
      paymentMethodId: "method-1",
      purchaseDocumentKind: "alternative",
      referenceNo: "warehouse supply note",
      voucherDate: new Date("2026-09-29T00:00:00.000Z"),
      lines: [
        { id: "line-1", lineNo: 1, accountId: "expense-1", partyId: null, itemId: null, debit: new Prisma.Decimal(100), credit: new Prisma.Decimal(0), taxCodeId: null, taxAmount: new Prisma.Decimal(0) },
        { id: "line-2", lineNo: 2, accountId: "wrong-account", partyId: "vendor-1", itemId: null, debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(100), taxCodeId: null, taxAmount: new Prisma.Decimal(0) }
      ]
    });
    prisma.party.findFirst.mockResolvedValue({ id: "vendor-1", type: "supplier", payableAccountId: "ap-1" });
    prisma.party.findMany.mockResolvedValue([{ id: "vendor-1" }]);
    prisma.item.findMany.mockResolvedValue([]);
    prisma.inventorySettings.findUnique.mockResolvedValue({ inventoryTrackingEnabled: false });
    prisma.chartOfAccount.findFirst.mockResolvedValue({ id: "ap-1" });
    prisma.chartOfAccount.findMany.mockImplementation(({ where }: any) =>
      where.id.in.map((id: string) => ({ id, isActive: true, isPostable: true }))
    );
    prisma.company.findUnique.mockResolvedValue({
      id: user.companyId,
      lockDate: null,
      fiscalSessions: [session]
    });
    prisma.company.findFirst.mockResolvedValue({ activeFiscalSessionId: session.id });
    prisma.voucher.update.mockResolvedValue({ id: "purchase-1" });
    prisma.fiscalSession.update.mockResolvedValue(session);
    prisma.voucher.findUnique.mockResolvedValue({ id: "purchase-1", status: VoucherStatus.posted, lines: [] });

    await service.post(user, "purchase-1");

    expect(prisma.voucherLine.update).toHaveBeenCalledWith({
      where: { id: "line-2" },
      data: { accountId: "ap-1" }
    });
  });

  it("returns idempotent response for duplicate createDraft", async () => {
    const response = { id: "voucher-1", status: VoucherStatus.draft };
    prisma.apiIdempotency.findUnique.mockResolvedValue({
      responseJson: response,
      requestHash: null
    });

    const result = await service.createDraft(
      user,
      {
        voucherType: VoucherType.journal,
        voucherDate: new Date(),
        lines: [{ accountId: "acc-1", debit: 100 }]
      },
      "idem-1"
    );

    expect(result).toBe(response);
    expect(prisma.voucher.create).not.toHaveBeenCalled();
  });

  it("rejects posting an unbalanced voucher", async () => {
    prisma.voucher.findFirst.mockResolvedValue({
      id: "voucher-1",
      companyId: user.companyId,
      voucherType: VoucherType.journal,
      status: VoucherStatus.draft,
      partyId: null,
      voucherDate: new Date(),
      lines: [
        {
          lineNo: 1,
          accountId: "acc-1",
          debit: new Prisma.Decimal(100),
          credit: new Prisma.Decimal(0),
          taxCodeId: null,
          taxAmount: new Prisma.Decimal(0)
        },
        {
          lineNo: 2,
          accountId: "acc-2",
          debit: new Prisma.Decimal(0),
          credit: new Prisma.Decimal(90),
          taxCodeId: null,
          taxAmount: new Prisma.Decimal(0)
        }
      ]
    });

    await expect(service.post(user, "voucher-1")).rejects.toThrow(BadRequestException);
  });

  it("posts a sales invoice with tax lines", async () => {
    prisma.voucher.findFirst.mockResolvedValue({
      id: "voucher-2",
      companyId: user.companyId,
      voucherType: VoucherType.sales_invoice,
      status: VoucherStatus.draft,
      partyId: "party-1",
      voucherDate: new Date(),
      lines: [
        {
          lineNo: 1,
          accountId: "acc-receivable",
          debit: new Prisma.Decimal(113),
          credit: new Prisma.Decimal(0),
          taxCodeId: null,
          taxAmount: new Prisma.Decimal(0)
        },
        {
          lineNo: 2,
          accountId: "acc-revenue",
          debit: new Prisma.Decimal(0),
          credit: new Prisma.Decimal(100),
          taxCodeId: "tax-1",
          taxAmount: new Prisma.Decimal(13)
        }
      ]
    });

    prisma.taxCode.findMany.mockResolvedValue([
      {
        id: "tax-1",
        isActive: true,
        outputTaxAccountId: "acc-tax-output",
        inputTaxAccountId: null
      }
    ]);

    prisma.chartOfAccount.findMany.mockImplementation(({ where }: { where: { id: { in: string[] } } }) => {
      return where.id.in.map((id: string) => ({
        id,
        companyId: user.companyId,
        isActive: true,
        isPostable: true
      }));
    });

    prisma.party.findMany.mockResolvedValue([{ id: "party-1" }]);
    prisma.company.findUnique.mockResolvedValue({
      id: user.companyId,
      lockDate: null,
      activeFiscalSessionId: "session-1",
      fiscalSessions: [
        {
          id: "session-1",
          isLocked: false,
          startDate: new Date("2020-01-01T00:00:00.000Z"),
          endDate: new Date("2030-12-31T00:00:00.000Z"),
          invoicePrefix: "INV",
          invoiceSuffix: "",
          nextInvoiceNumber: 10
        }
      ]
    });
    prisma.company.findFirst.mockResolvedValue({
      id: user.companyId,
      activeFiscalSessionId: "session-1"
    });
    prisma.fiscalSession.update.mockResolvedValue({ id: "session-1" });

    prisma.voucher.update.mockResolvedValue({ id: "voucher-2" });
    prisma.voucher.findUnique.mockResolvedValue({
      id: "voucher-2",
      status: VoucherStatus.posted,
      lines: []
    });

    const result = await service.post(user, "voucher-2");

    expect(prisma.voucherLine.createMany).toHaveBeenCalled();
    const callArgs = prisma.voucherLine.createMany.mock.calls[0][0];
    expect(callArgs.data[0].accountId).toBe("acc-tax-output");
    expect(callArgs.data[0].credit.toString()).toBe("13");
    expect(result).toEqual({
      id: "voucher-2",
      status: VoucherStatus.posted,
      lines: []
    });
  });

  it("lists voucher attachments", async () => {
    prisma.voucher.findFirst.mockResolvedValue({ id: "voucher-1", companyId: user.companyId });
    prisma.voucherAttachment.findMany.mockResolvedValue([
      {
        id: "att-1",
        fileName: "invoice.pdf",
        uploadedByUser: { id: "user-1", email: "user@example.com", name: "User" }
      }
    ]);

    const result = await service.listAttachments(user, "voucher-1");

    expect(prisma.voucherAttachment.findMany).toHaveBeenCalled();
    expect(result).toHaveLength(1);
    expect(result[0].fileName).toBe("invoice.pdf");
  });

  it("loads party details for voucher lines", async () => {
    prisma.voucher.findFirst.mockResolvedValue({
      id: "voucher-1",
      voucherType: VoucherType.payment,
      lines: []
    });

    await service.getById(user, "voucher-1");

    expect(prisma.voucher.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({
          lines: expect.objectContaining({
            include: expect.objectContaining({
              party: { select: { id: true, name: true } }
            })
          })
        })
      })
    );
  });

  it("recovers voucher-line party names from saved draft data", async () => {
    prisma.voucher.findFirst.mockResolvedValue({
      id: "voucher-1",
      voucherType: VoucherType.payment,
      draftData: { lines: [{ partyId: "party-1" }] },
      lines: [{ lineNo: 1, accountId: "ar-1", partyId: null }]
    });
    prisma.party.findMany.mockResolvedValue([{ id: "party-1", name: "Customer One" }]);

    const result = await service.getById(user, "voucher-1");

    expect(result.lines[0]).toEqual(expect.objectContaining({
      partyId: "party-1",
      party: { id: "party-1", name: "Customer One" }
    }));
  });

  it.each([VoucherType.purchase, VoucherType.purchase_return])(
    "uses current bill sundry names and includes unlinked described sundries for %s",
    async (voucherType) => {
    prisma.voucher.findFirst.mockResolvedValue({
      id: "voucher-1",
      voucherType,
      partyId: "party-1",
      memo: "Purchase memo",
      lines: [
        {
          id: "line-linked",
          accountId: "account-linked",
          account: { name: "Expense account" },
          partyId: null,
          itemId: null,
          description: "Old saved name",
          debit: new Prisma.Decimal(10),
          credit: new Prisma.Decimal(0),
          qty: new Prisma.Decimal(1),
          serialNumbers: [],
          taxCodeId: null,
          returnLines: []
        },
        {
          id: "line-custom",
          accountId: "account-custom",
          account: { name: "Other expense" },
          partyId: null,
          itemId: null,
          description: "New custom charge",
          debit: new Prisma.Decimal(5),
          credit: new Prisma.Decimal(0),
          qty: new Prisma.Decimal(1),
          serialNumbers: [],
          taxCodeId: null,
          returnLines: []
        }
      ]
    });
    prisma.billSundry = {
      findMany: jest.fn().mockResolvedValue([
        { accountId: "account-linked", name: "Current bill summary", type: "add" }
      ])
    };

    const result = await service.getById(user, "voucher-1");

    if (!("sundries" in result)) throw new Error("Purchase voucher sundries are missing");
    expect(result.sundries.map((sundry: any) => sundry.name)).toEqual([
      "Current bill summary",
      "New custom charge"
    ]);
  });

  it("prevents adding attachments to void vouchers", async () => {
    prisma.voucher.findFirst.mockResolvedValue({
      id: "voucher-3",
      companyId: user.companyId,
      status: VoucherStatus.void
    });

    await expect(
      service.addAttachment(user, "voucher-3", {
        fileName: "file.pdf",
        mimeType: "application/pdf",
        sizeBytes: 1000,
        storageKey: "s3/key"
      })
    ).rejects.toThrow(ForbiddenException);
  });

  it("adds and removes attachments", async () => {
    prisma.voucher.findFirst.mockResolvedValue({
      id: "voucher-4",
      companyId: user.companyId,
      status: VoucherStatus.draft
    });
    prisma.voucherAttachment.create.mockResolvedValue({ id: "att-2" });

    const created = await service.addAttachment(user, "voucher-4", {
      fileName: "file.pdf",
      mimeType: "application/pdf",
      sizeBytes: 1000,
      storageKey: "s3/key"
    });

    expect(created.id).toBe("att-2");

    prisma.voucherAttachment.findFirst.mockResolvedValue({
      id: "att-2",
      voucherId: "voucher-4",
      companyId: user.companyId
    });

    const removed = await service.removeAttachment(user, "voucher-4", "att-2");
    expect(removed).toEqual({ id: "att-2", deleted: true });
  });

  it("fails when attachment is missing", async () => {
    prisma.voucher.findFirst.mockResolvedValue({
      id: "voucher-5",
      companyId: user.companyId,
      status: VoucherStatus.draft
    });
    prisma.voucherAttachment.findFirst.mockResolvedValue(null);

    await expect(service.removeAttachment(user, "voucher-5", "missing")).rejects.toThrow(NotFoundException);
  });

  it("returns a signed url for attachments", async () => {
    prisma.voucher.findFirst.mockResolvedValue({
      id: "voucher-6",
      companyId: user.companyId,
      status: VoucherStatus.draft
    });
    prisma.voucherAttachment.findFirst.mockResolvedValue({
      id: "att-3",
      voucherId: "voucher-6",
      companyId: user.companyId,
      fileName: "scan.png",
      mimeType: "image/png",
      storageKey: "local/scan.png"
    });

    const result = await service.getAttachmentUrl(user, "voucher-6", "att-3");

    expect(result.attachmentId).toBe("att-3");
    expect(result.url).toContain("local/scan.png");
    expect(result.expiresAt).toBeInstanceOf(Date);
  });

  it("requires idempotency keys before advance application or reversal can start", async () => {
    await expect(service.applyPartyAdvance(user, {
      partyId: "party-1", allocations: [{ targetVoucherId: "invoice-1", amount: 10 }]
    })).rejects.toThrow("Idempotency-Key is required");
    await expect(service.reversePartyAdvance(user, "application-1", "Reverse incorrect allocation"))
      .rejects.toThrow("Idempotency-Key is required");
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("requires and applies the specifically selected advance account balance", async () => {
    const session = {
      id: "session-1",
      isLocked: false,
      startDate: new Date("2026-07-01T00:00:00.000Z"),
      endDate: new Date("2027-06-30T00:00:00.000Z"),
      nextJournalNumber: 4,
      journalPrefix: "JV",
      journalSuffix: ""
    };
    const account1 = { id: "advance-1", type: "liability", isActive: true, isPostable: true };
    const account2 = { id: "advance-2", type: "liability", isActive: true, isPostable: true };
    const target = {
      id: "invoice-1",
      partyId: "party-1",
      voucherType: VoucherType.sales_invoice,
      status: VoucherStatus.posted,
      voucherNumber: "SI-1",
      documentCurrency: "NPR",
      lines: [{
        partyId: "party-1", itemId: null, accountId: "ar-1",
        debit: new Prisma.Decimal(100), credit: new Prisma.Decimal(0),
        account: { id: "ar-1", controlPurpose: "trade_receivable", type: "asset", isActive: true, isPostable: true }
      }]
    };
    tx.company.findUnique.mockResolvedValue({
      baseCurrency: "NPR", lockDate: null, activeFiscalSessionId: session.id, fiscalSessions: [session]
    });
    tx.party.findFirst.mockResolvedValue({ id: "party-1", name: "Customer", type: "customer" });
    tx.chartOfAccount.findMany.mockResolvedValue([account1, account2]);
    tx.chartOfAccount.findFirst.mockImplementation(({ where }: any) => Promise.resolve({ id: where.id }));
    tx.voucherLine.findMany.mockResolvedValue([
      { accountId: account1.id, debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(100) },
      { accountId: account2.id, debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(50) }
    ]);
    tx.voucher.findMany.mockResolvedValue([target]);
    tx.voucherSettlementAllocation.aggregate.mockResolvedValue({ _sum: { amount: new Prisma.Decimal(0) } });
    tx.partyAdvanceApplication.aggregate.mockResolvedValue({ _sum: { amount: new Prisma.Decimal(0) } });
    tx.voucher.create.mockResolvedValue({ id: "application-voucher-1", lines: [] });
    tx.partyAdvanceApplication.createMany.mockResolvedValue({ count: 1 });
    tx.fiscalSession.update.mockResolvedValue(session);
    tx.apiIdempotency.create.mockResolvedValue({});

    const input = { partyId: "party-1", allocations: [{ targetVoucherId: target.id, amount: 40 }] };
    await expect(service.applyPartyAdvance(user, input, "advance-account-required"))
      .rejects.toThrow("Select the advance control account to apply");

    const result = await service.applyPartyAdvance(user, {
      ...input,
      advanceAccountId: account2.id
    }, "advance-account-2-selected");

    if (!result || typeof result !== "object" || !("availableAdvanceAfter" in result)) {
      throw new Error("Expected the advance application response");
    }
    expect(result.availableAdvanceAfter?.toString()).toBe("10");
    expect(tx.voucher.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        lines: { create: expect.arrayContaining([
          expect.objectContaining({ accountId: account2.id, credit: new Prisma.Decimal(0) })
        ]) }
      })
    }));
  });

  it("lists tenant-scoped advance application history with an inclusive as-of day", async () => {
    prisma.party.findFirst.mockResolvedValue({ id: "party-1" });
    prisma.company.findUnique.mockResolvedValue({ timezone: "Asia/Kathmandu" });
    prisma.partyAdvanceApplication.findMany.mockResolvedValue([]);
    await service.listPartyAdvanceApplications(user, "party-1", new Date("2026-06-10T09:00:00.000Z"));
    expect(prisma.partyAdvanceApplication.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        companyId: user.companyId,
        partyId: "party-1",
        applicationVoucher: { voucherDate: { lt: new Date("2026-06-10T18:15:00.000Z") } },
        OR: [
          { reversalVoucherId: null },
          { reversalVoucher: { is: { voucherDate: { gte: new Date("2026-06-10T18:15:00.000Z") } } } }
        ]
      })
    }));
  });
});
