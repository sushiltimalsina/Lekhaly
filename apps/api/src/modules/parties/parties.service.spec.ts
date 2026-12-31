import { BadRequestException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { CreatePartySchema } from "./dto/party.schemas";
import { UpdatePartySchema } from "./dto/party.schemas";
import { PartiesService } from "./parties.service";

describe("PartiesService", () => {
  let service: PartiesService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      party: {
        create: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn()
      },
      chartOfAccount: {
        findFirst: jest.fn(),
        findMany: jest.fn()
      },
      voucherLine: {
        groupBy: jest.fn().mockResolvedValue([]),
        findMany: jest.fn().mockResolvedValue([])
      },
      invoice: { findMany: jest.fn().mockResolvedValue([]) },
      voucher: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn() },
      voucherSettlementAllocation: { findMany: jest.fn().mockResolvedValue([]) },
      partyAdvanceApplication: { findMany: jest.fn() },
      company: { findUnique: jest.fn().mockResolvedValue({ timezone: "UTC", baseCurrency: "NPR" }) },
      partyOpeningBalanceDetail: { findMany: jest.fn(), groupBy: jest.fn() }
    };
    prisma.partyAdvanceApplication.findMany.mockResolvedValue([]);
    prisma.partyOpeningBalanceDetail.findMany.mockResolvedValue([]);
    prisma.partyOpeningBalanceDetail.groupBy.mockResolvedValue([]);
    service = new PartiesService(prisma);
  });

  it("excludes inactive parties from list queries unless explicitly requested", async () => {
    await service.list({ companyId: "company-1" } as any, {});
    expect(prisma.party.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { companyId: "company-1", isActive: true }
    }));

    prisma.party.findMany.mockClear();
    await service.list({ companyId: "company-1" } as any, { includeInactive: true });
    expect(prisma.party.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { companyId: "company-1" }
    }));
  });

  it("updates a party active status without changing its other settings", async () => {
    prisma.party.findFirst.mockResolvedValue({ id: "party-1", type: "supplier", isActive: true });
    prisma.party.update.mockResolvedValue({ id: "party-1", type: "supplier", isActive: false });
    const input = UpdatePartySchema.parse({ isActive: false });

    expect(input).toEqual({ isActive: false });
    await service.update({ companyId: "company-1" } as any, "party-1", input as any);

    expect(prisma.party.update).toHaveBeenCalledWith({
      where: { id: "party-1" },
      data: { isActive: false }
    });
    expect(prisma.chartOfAccount.findFirst).not.toHaveBeenCalled();
  });

  it("preserves existing TDS assignments when editing unrelated party profile fields", async () => {
    prisma.party.findFirst.mockResolvedValue({
      id: "party-1",
      type: "customer",
      tdsEligible: true,
      tdsReceivableRuleId: "rule-1",
      receivableAccountId: "ar-1"
    });
    prisma.chartOfAccount.findFirst.mockResolvedValue({ id: "ar-1" });

    await service.update({ companyId: "company-1" } as any, "party-1", {
      email: "updated@example.com"
    } as any);

    expect(prisma.party.update).toHaveBeenCalledWith({
      where: { id: "party-1" },
      data: expect.objectContaining({ email: "updated@example.com" })
    });
    expect(prisma.company.findUnique).not.toHaveBeenCalled();
  });

  it("links customer parties to the default receivable account", async () => {
    prisma.chartOfAccount.findFirst.mockResolvedValue({ id: "ar-1" });
    prisma.party.create.mockResolvedValue({ id: "party-1", type: "customer" });

    await service.create({ companyId: "company-1" } as any, {
      companyId: "company-1",
      type: "customer",
      name: "Alice Customer"
    } as any);

    expect(prisma.chartOfAccount.findFirst).toHaveBeenCalledWith({
      where: { companyId: "company-1", type: "asset", controlPurpose: "trade_receivable", isActive: true, isPostable: true },
      orderBy: [{ code: "asc" }]
    });

    expect(prisma.party.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        companyId: "company-1",
        type: "customer",
        name: "Alice Customer",
        receivableAccountId: "ar-1"
      })
    });
  });

  it("persists optional website, mobile, and status-specific tax reference fields on party creation", async () => {
    prisma.chartOfAccount.findFirst.mockResolvedValue({ id: "ar-1" });
    prisma.party.create.mockResolvedValue({ id: "party-1", type: "customer" });
    const input = CreatePartySchema.parse({
      type: "customer",
      name: "International Customer",
      mobileNumber: "+977 9800000000",
      website: "https://example.com",
      taxRegistrationStatus: "foreign",
      foreignRegistrationNumber: "FOREIGN-123"
    });

    await service.create({ companyId: "company-1" } as any, input as any);

    expect(prisma.party.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        mobileNumber: "+977 9800000000",
        website: "https://example.com",
        taxRegistrationStatus: "foreign",
        foreignRegistrationNumber: "FOREIGN-123"
      })
    });
  });

  it("persists related-party disclosure details and preserves an unclassified status", async () => {
    prisma.chartOfAccount.findFirst.mockResolvedValue({ id: "ar-1" });
    prisma.party.create.mockResolvedValue({ id: "party-1", type: "customer" });
    const input = CreatePartySchema.parse({
      type: "customer",
      name: "Related Customer",
      relatedPartyType: "parent_company",
      relatedPartyFrom: "2024-01-01",
      relatedPartyDetails: "Parent organization"
    });

    await service.create({ companyId: "company-1" } as any, input as any);

    expect(prisma.party.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        relatedPartyType: "parent_company",
        relatedPartyFrom: expect.any(Date),
        relatedPartyDetails: "Parent organization"
      })
    });

    const unclassifiedInput = CreatePartySchema.parse({
      type: "customer",
      name: "Unclassified Customer",
      relatedPartyType: null
    });
    await service.create({ companyId: "company-1" } as any, unclassifiedInput as any);

    expect(prisma.party.create).toHaveBeenLastCalledWith({
      data: expect.objectContaining({ relatedPartyType: null })
    });
  });

  it("validates party contact details and adds HTTPS to a bare website domain", () => {
    const input = CreatePartySchema.parse({
      type: "customer",
      name: "Contact Customer",
      phone: "01-5551234",
      mobileNumber: "9841234567",
      email: "info@company.com",
      website: "www.company.com.np",
      address: "Tole, वडा ५"
    });

    expect(input).toMatchObject({
      phone: "01-5551234",
      mobileNumber: "9841234567",
      email: "info@company.com",
      website: "https://www.company.com.np",
      address: "Tole, वडा ५"
    });
  });

  it("accepts international mobile numbers with a country calling code", () => {
    const input = CreatePartySchema.parse({
      type: "customer",
      name: "International Customer",
      mobileNumber: "+1 202 555 0123"
    });

    expect(input.mobileNumber).toBe("+1 202 555 0123");
  });

  it.each([
    ["phone", { phone: "5551234" }],
    ["mobile number", { mobileNumber: "1234567890" }],
    ["foreign mobile number without a country code", { mobileNumber: "2025550123" }],
    ["email", { email: "name @company.com" }],
    ["website", { website: "not a valid domain" }],
    ["address", { address: "Kathmandu @ office" }]
  ])("rejects invalid party contact %s values", (_label, contactDetails) => {
    expect(() => CreatePartySchema.parse({
      type: "customer",
      name: "Contact Customer",
      ...contactDetails
    })).toThrow();
  });

  it("allows an unregistered party without an optional reference number", async () => {
    prisma.chartOfAccount.findFirst.mockResolvedValue({ id: "ar-1" });
    prisma.party.create.mockResolvedValue({ id: "party-1", type: "customer" });
    const input = CreatePartySchema.parse({
      type: "customer",
      name: "Unregistered Customer",
      taxRegistrationStatus: "unregistered_individual"
    });

    await service.create({ companyId: "company-1" } as any, input as any);

    expect(prisma.party.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        taxRegistrationStatus: "unregistered_individual",
        registrationReference: undefined
      })
    });
  });

  it.each([
    ["vat_registered", { panNumber: "123456789", vatNumber: "12345678" }],
    ["pan_registered", { panNumber: "12345678" }]
  ])("rejects non-nine-digit identifiers for %s parties", async (taxRegistrationStatus, identifiers) => {
    await expect(service.create({ companyId: "company-1" } as any, {
      type: "customer",
      name: "Registered Customer",
      taxRegistrationStatus,
      ...identifiers
    } as any)).rejects.toThrow("exactly 9 digits");

    expect(prisma.party.create).not.toHaveBeenCalled();
  });

  it("links supplier parties to the default payable account", async () => {
    prisma.chartOfAccount.findFirst.mockResolvedValue({ id: "ap-1" });
    prisma.party.create.mockResolvedValue({ id: "party-2", type: "supplier" });

    await service.create({ companyId: "company-1" } as any, {
      companyId: "company-1",
      type: "supplier",
      name: "Bob Vendor"
    } as any);

    expect(prisma.chartOfAccount.findFirst).toHaveBeenCalledWith({
      where: { companyId: "company-1", type: "liability", controlPurpose: "trade_payable", isActive: true, isPostable: true },
      orderBy: [{ code: "asc" }]
    });
    expect(prisma.party.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        companyId: "company-1",
        type: "supplier",
        name: "Bob Vendor",
        payableAccountId: "ap-1"
      })
    });
  });

  it("rejects customer creation when no receivable account exists", async () => {
    prisma.chartOfAccount.findFirst.mockResolvedValue(null);

    await expect(service.create({ companyId: "company-1" } as any, {
      companyId: "company-1",
      type: "customer",
      name: "Missing AR"
    } as any)).rejects.toThrow(BadRequestException);
  });

  it("rejects non-control accounts when linking a customer to a receivable account", async () => {
    prisma.chartOfAccount.findFirst.mockResolvedValue(null);

    await expect(service.create({ companyId: "company-1" } as any, {
      companyId: "company-1",
      type: "customer",
      name: "Bad Customer",
      receivableAccountId: "wrong-account-id"
    } as any)).rejects.toThrow(BadRequestException);
  });

  it("validates configured trade control purpose instead of requiring COA codes 1121 and 3111", async () => {
    prisma.chartOfAccount.findFirst.mockResolvedValue({ id: "custom-ar-1" });
    prisma.party.create.mockResolvedValue({ id: "party-custom", type: "customer", receivableAccountId: "custom-ar-1" });

    await service.create({ companyId: "company-1" } as any, {
      type: "customer", name: "Mapped Customer", receivableAccountId: "custom-ar-1"
    } as any);

    expect(prisma.chartOfAccount.findFirst).toHaveBeenCalledWith({ where: {
      companyId: "company-1", id: "custom-ar-1", type: "asset", controlPurpose: "trade_receivable", isActive: true, isPostable: true
    } });
  });

  it("reports normalized duplicate party candidates without merging or changing roles", async () => {
    prisma.party.findFirst.mockResolvedValue({
      id: "party-1",
      name: "Acme Traders",
      panNumber: "PAN-123",
      vatNumber: "VAT-456"
    });
    prisma.party.findMany.mockResolvedValue([
      { id: "party-2", name: "acme traders", type: "supplier", panNumber: "PAN-123", vatNumber: null, isActive: true }
    ]);

    const result = await service.findDuplicates({ companyId: "company-1" } as any, "party-1");

    expect(result.warnings).toEqual([
      expect.objectContaining({
        id: "party-2",
        type: "supplier",
        reasons: ["name", "PAN"]
      })
    ]);
  });

  it("returns tenant-scoped duplicate warnings when creating a party without blocking creation or merging roles", async () => {
    prisma.chartOfAccount.findFirst.mockResolvedValue({ id: "ar-1" });
    prisma.party.findMany.mockResolvedValue([
      { id: "existing-1", name: "acme traders", type: "supplier", panNumber: "pan-123", vatNumber: null, isActive: true }
    ]);
    prisma.party.create.mockResolvedValue({ id: "new-party", type: "customer", name: "Acme Traders" });

    const created = await service.create({ companyId: "company-1" } as any, {
      type: "customer", name: "Acme Traders", panNumber: "PAN-123"
    } as any);

    expect(prisma.party.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        companyId: "company-1",
        OR: expect.arrayContaining([
          { name: { equals: "Acme Traders", mode: "insensitive" } },
          { panNumber: { equals: "PAN-123", mode: "insensitive" } }
        ])
      }),
      select: { id: true, name: true, type: true, panNumber: true, vatNumber: true, isActive: true }
    }));
    expect(created).toMatchObject({ id: "new-party", type: "customer" });
    expect(created.duplicateWarnings).toEqual([
      expect.objectContaining({ id: "existing-1", type: "supplier", reasons: ["name", "PAN"] })
    ]);
    expect(prisma.party.create).toHaveBeenCalledTimes(1);
  });

  it("includes both-role parties in customer and supplier portal filtering", async () => {
    prisma.party.findMany.mockResolvedValue([]);
    await service.list({ companyId: "company-1" } as any, { type: "customer" });
    expect(prisma.party.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { companyId: "company-1", isActive: true, type: { in: ["customer", "both"] } }
    }));
  });

  it("derives separate trade AR/AP totals from control-purpose accounts only", async () => {
    prisma.party.findMany.mockResolvedValue([{ id: "party-1", type: "both", name: "Dual Party" }]);
    prisma.chartOfAccount.findMany.mockResolvedValue([
      { id: "ar-1", controlPurpose: "trade_receivable" },
      { id: "ap-1", controlPurpose: "trade_payable" }
    ]);
    prisma.voucherLine.groupBy.mockResolvedValue([
      { partyId: "party-1", accountId: "ar-1", _sum: { debit: new Prisma.Decimal(150), credit: new Prisma.Decimal(20) } },
      { partyId: "party-1", accountId: "ap-1", _sum: { debit: new Prisma.Decimal(10), credit: new Prisma.Decimal(90) } },
      { partyId: "party-1", accountId: "cash-1", _sum: { debit: new Prisma.Decimal(999), credit: new Prisma.Decimal(0) } }
    ]);

    const result = await service.list({ companyId: "company-1" } as any, { type: "customer", includeBalance: true });
    expect(result[0].tradeReceivableBalance.toString()).toBe("130");
    expect(result[0].tradePayableBalance.toString()).toBe("80");
    expect(result[0].netFinancialExposure.toString()).toBe("50");
  });

  it("includes outstanding overdue sales invoices in party directory balances", async () => {
    prisma.party.findMany.mockResolvedValue([{ id: "party-1", name: "Past Due Customer", type: "customer", openingVoucherId: null }]);
    prisma.chartOfAccount.findMany.mockResolvedValue([{ id: "ar-1", controlPurpose: "trade_receivable" }]);
    prisma.voucherLine.groupBy.mockResolvedValue([]);
    prisma.invoice.findMany.mockResolvedValue([{
      id: "invoice-1",
      partyId: "party-1",
      invoiceNo: "INV-1",
      date: new Date("2025-01-01T00:00:00Z"),
      dueDate: new Date("2025-01-15T00:00:00Z"),
      total: new Prisma.Decimal(250),
      voucherId: "voucher-1"
    }]);

    const result = await service.list({ companyId: "company-1" } as any, { includeBalance: true });

    expect(result[0].overdueReceivable.toString()).toBe("250");
    expect(result[0].overduePayable.toString()).toBe("0");
  });

  it("reduces overdue vendor balances by purchase returns and unlinked payments", async () => {
    prisma.party.findMany.mockResolvedValue([{ id: "party-1", name: "Past Due Vendor", type: "supplier", openingVoucherId: null }]);
    prisma.chartOfAccount.findMany.mockResolvedValue([{ id: "ap-1", controlPurpose: "trade_payable" }]);
    prisma.voucherLine.groupBy.mockResolvedValue([]);
    prisma.voucher.findMany.mockResolvedValue([
      {
        id: "purchase-1",
        partyId: "party-1",
        voucherType: "purchase",
        dueDate: new Date("2025-01-15T00:00:00Z"),
        voucherDate: new Date("2025-01-01T00:00:00Z"),
        vendorInvoiceDate: null,
        documentCurrency: "NPR",
        lines: [{ partyId: "party-1", accountId: "ap-1", itemId: null, debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(500) }]
      },
      {
        id: "return-1",
        partyId: "party-1",
        voucherType: "purchase_return",
        voucherDate: new Date("2025-01-20T00:00:00Z"),
        createdAt: new Date("2025-01-20T00:00:00Z"),
        documentCurrency: "NPR",
        originalPurchaseId: "purchase-1",
        lines: [{ partyId: "party-1", accountId: "ap-1", itemId: null, debit: new Prisma.Decimal(50), credit: new Prisma.Decimal(0) }]
      },
      {
        id: "payment-1",
        partyId: "party-1",
        voucherType: "payment",
        voucherDate: new Date("2025-01-21T00:00:00Z"),
        createdAt: new Date("2025-01-21T00:00:00Z"),
        documentCurrency: "NPR",
        lines: [{ partyId: "party-1", accountId: "ap-1", itemId: null, debit: new Prisma.Decimal(100), credit: new Prisma.Decimal(0) }]
      }
    ]);

    const result = await service.list({ companyId: "company-1" } as any, { includeBalance: true });

    expect(result[0].overduePayable.toString()).toBe("350");
    expect(result[0].overdueReceivable.toString()).toBe("0");
  });

  it("classifies net debit, net credit and net zero positions without changing party roles", async () => {
    prisma.party.findMany.mockResolvedValue([
      { id: "party-debit", type: "customer", name: "Debit Party" },
      { id: "party-credit", type: "supplier", name: "Credit Party" },
      { id: "party-zero", type: "both", name: "Zero Party" }
    ]);
    prisma.chartOfAccount.findMany.mockResolvedValue([
      { id: "ar-1", controlPurpose: "trade_receivable" },
      { id: "ap-1", controlPurpose: "trade_payable" }
    ]);
    prisma.voucherLine.groupBy.mockResolvedValue([
      { partyId: "party-debit", accountId: "ar-1", _sum: { debit: new Prisma.Decimal(100), credit: new Prisma.Decimal(0) } },
      { partyId: "party-credit", accountId: "ap-1", _sum: { debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(80) } },
      { partyId: "party-zero", accountId: "ar-1", _sum: { debit: new Prisma.Decimal(50), credit: new Prisma.Decimal(0) } },
      { partyId: "party-zero", accountId: "ap-1", _sum: { debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(50) } }
    ]);

    const debitOnly = await service.list({ companyId: "company-1" } as any, {
      includeBalance: true,
      financialPosition: "net_debit"
    });
    expect(debitOnly).toHaveLength(1);
    expect(debitOnly[0]).toMatchObject({
      id: "party-debit",
      type: "customer",
      financialPosition: "net_debit"
    });
    expect(debitOnly[0].tradeReceivableBalance.toString()).toBe("100");
    expect(debitOnly[0].tradePayableBalance.toString()).toBe("0");

    const creditOnly = await service.list({ companyId: "company-1" } as any, {
      includeBalance: true,
      financialPosition: "net_credit"
    });
    expect(creditOnly).toHaveLength(1);
    expect(creditOnly[0].type).toBe("supplier");
    expect(creditOnly[0].financialPosition).toBe("net_credit");

    const zeroOnly = await service.list({ companyId: "company-1" } as any, {
      includeBalance: true,
      financialPosition: "net_zero"
    });
    expect(zeroOnly).toHaveLength(1);
    expect(zeroOnly[0].type).toBe("both");
    expect(zeroOnly[0].financialPosition).toBe("net_zero");
  });

  it("includes allocation-adjusted unaged opening balances in balance-filtered directories", async () => {
    prisma.party.findMany.mockResolvedValue([
      { id: "party-1", type: "customer", name: "Opening Customer", openingVoucherId: "opening-1" }
    ]);
    prisma.chartOfAccount.findMany.mockResolvedValue([
      { id: "ar-1", controlPurpose: "trade_receivable" },
      { id: "ap-1", controlPurpose: "trade_payable" }
    ]);
    prisma.voucherLine.groupBy.mockImplementation(({ by }: any) => Promise.resolve(
      by.includes("voucherId")
        ? [{
          voucherId: "opening-1",
          partyId: "party-1",
          accountId: "ar-1",
          _sum: { debit: new Prisma.Decimal(100), credit: new Prisma.Decimal(0) }
        }]
        : [{
          partyId: "party-1",
          accountId: "ar-1",
          _sum: { debit: new Prisma.Decimal(75), credit: new Prisma.Decimal(0) }
        }]
    ));
    prisma.voucherSettlementAllocation.findMany.mockResolvedValue([
      { targetVoucherId: "opening-1", accountId: "ar-1", amount: new Prisma.Decimal(25) }
    ]);

    const result = await service.list({ companyId: "company-1" } as any, {
      includeBalance: true,
      asOf: new Date("2026-12-07T00:00:00Z")
    });

    expect(result[0].tradeReceivableBalance.toString()).toBe("75");
    expect(result[0].unagedOpeningReceivableBalance.toString()).toBe("75");
    expect(result[0].unagedOpeningPayableBalance.toString()).toBe("0");
    expect(prisma.voucherLine.groupBy).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        voucher: expect.objectContaining({
          OR: expect.any(Array),
          voucherDate: { lt: new Date("2026-12-08T00:00:00.000Z") }
        })
      })
    }));
  });

  it("builds invoice-level receivable and payable aging buckets as of a date", async () => {
    prisma.party.findFirst.mockResolvedValue({ id: "party-1", companyId: "company-1", name: "Aging Party" });
    prisma.invoice.findMany.mockResolvedValue([
      { id: "sale-1", invoiceNo: "SI-1", date: new Date("2026-11-01T00:00:00Z"), dueDate: new Date("2026-11-15T00:00:00Z"), total: new Prisma.Decimal(100), voucherId: "sale-voucher-1" },
      { id: "sale-2", invoiceNo: "SI-2", date: new Date("2026-12-01T00:00:00Z"), dueDate: new Date("2027-01-01T00:00:00Z"), total: new Prisma.Decimal(80), voucherId: "sale-voucher-2" }
    ]);
    prisma.voucher.findMany.mockResolvedValue([
      { id: "purchase-1", voucherNumber: "PV-1", referenceNo: null, voucherDate: new Date("2026-10-01T00:00:00Z"), dueDate: new Date("2026-10-15T00:00:00Z"), lines: [{ accountId: "ap-1", debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(200) }] }
    ]);
    prisma.chartOfAccount.findMany.mockResolvedValue([
      { id: "ar-1", controlPurpose: "trade_receivable" },
      { id: "ap-1", controlPurpose: "trade_payable" }
    ]);
    prisma.voucherSettlementAllocation.findMany.mockResolvedValue([
      { sourceVoucherId: "receipt-1", targetVoucherId: "sale-voucher-1", amount: new Prisma.Decimal(20) }
    ]);

    const result = await service.aging({ companyId: "company-1" } as any, "party-1", {
      asOf: new Date("2026-12-07T00:00:00Z")
    });

    expect(result.receivable.documents).toHaveLength(2);
    expect(result.receivable.documents[0].outstanding.toString()).toBe("80");
    expect(result.receivable.totals["1_30"].toString()).toBe("80");
    expect(result.receivable.totals.current.toString()).toBe("80");
    expect(result.payable.documents).toHaveLength(1);
    expect(result.payable.totals["31_60"].toString()).toBe("200");
  });

  it("reports customer and vendor advances separately from trade aging balances", async () => {
    prisma.party.findFirst.mockResolvedValue({ id: "party-1", openingVoucherId: null });
    prisma.invoice.findMany.mockResolvedValue([]);
    prisma.voucher.findMany.mockResolvedValue([]);
    prisma.chartOfAccount.findMany.mockResolvedValue([
      { id: "ar-1", controlPurpose: "trade_receivable" },
      { id: "ap-1", controlPurpose: "trade_payable" },
      { id: "customer-advance", controlPurpose: "customer_advance" },
      { id: "supplier-advance", controlPurpose: "supplier_advance" }
    ]);
    prisma.voucherSettlementAllocation.findMany.mockResolvedValue([]);
    prisma.partyAdvanceApplication.findMany.mockResolvedValue([]);
    prisma.voucherLine.groupBy.mockResolvedValue([
      { accountId: "customer-advance", _sum: { debit: new Prisma.Decimal(10), credit: new Prisma.Decimal(75) } },
      { accountId: "supplier-advance", _sum: { debit: new Prisma.Decimal(40), credit: new Prisma.Decimal(5) } }
    ]);

    const result = await service.aging({ companyId: "company-1" } as any, "party-1", {
      asOf: new Date("2026-12-07T00:00:00Z")
    });

    expect(result.customerAdvanceBalance.toString()).toBe("65");
    expect(result.supplierAdvanceBalance.toString()).toBe("35");
    expect(result.receivable.controlBalance.toString()).toBe("0");
    expect(result.payable.controlBalance.toString()).toBe("0");
  });

  it("keeps dated allocations and opening balances separate in historical aging", async () => {
    prisma.party.findFirst.mockResolvedValue({
      id: "party-1",
      openingVoucherId: "opening-1"
    });
    prisma.invoice.findMany.mockResolvedValue([]);
    prisma.voucher.findMany.mockResolvedValue([]);
    prisma.voucher.findFirst.mockResolvedValue({
      id: "opening-1",
      lines: [
        { accountId: "ar-1", debit: new Prisma.Decimal(100), credit: new Prisma.Decimal(0) },
        { accountId: "ap-1", debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(80) },
        { accountId: "advance-1", debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(40) }
      ]
    });
    prisma.chartOfAccount.findMany.mockResolvedValue([
      { id: "ar-1", controlPurpose: "trade_receivable" },
      { id: "ap-1", controlPurpose: "trade_payable" },
      { id: "advance-1", controlPurpose: "customer_advance" }
    ]);
    prisma.voucherSettlementAllocation.findMany.mockResolvedValue([
      { sourceVoucherId: "receipt-1", targetVoucherId: "opening-1", accountId: "ar-1", amount: new Prisma.Decimal(25) },
      { sourceVoucherId: "payment-1", targetVoucherId: "opening-1", accountId: "ap-1", amount: new Prisma.Decimal(30) }
    ]);
    prisma.partyAdvanceApplication.findMany.mockResolvedValue([
      { targetVoucherId: "opening-1", controlAccountId: "ar-1", openingDetailId: null, amount: new Prisma.Decimal(10) },
      { targetVoucherId: "opening-1", controlAccountId: "ap-1", openingDetailId: null, amount: new Prisma.Decimal(5) }
    ]);

    const result = await service.aging({ companyId: "company-1" } as any, "party-1", {
      asOf: new Date("2026-12-07T00:00:00Z")
    });

    expect(result.asOf.toISOString()).toBe("2026-12-07T23:59:59.999Z");
    expect(result.receivable.unagedOpeningBalance.toString()).toBe("65");
    expect(result.payable.unagedOpeningBalance.toString()).toBe("45");
    expect(result.receivable.totals).toMatchObject({
      current: new Prisma.Decimal(0),
      "1_30": new Prisma.Decimal(0),
      "31_60": new Prisma.Decimal(0),
      "61_90": new Prisma.Decimal(0),
      over_90: new Prisma.Decimal(0)
    });
    expect(prisma.voucherSettlementAllocation.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        sourceVoucher: { voucherDate: { lt: new Date("2026-12-08T00:00:00.000Z") } }
      })
    }));
    expect(prisma.partyAdvanceApplication.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        applicationVoucher: { voucherDate: { lt: new Date("2026-12-08T00:00:00.000Z") } },
        OR: [
          { reversalVoucherId: null },
          { reversalVoucher: { is: { voucherDate: { gte: new Date("2026-12-08T00:00:00.000Z") } } } }
        ]
      })
    }));
    expect(prisma.voucherSettlementAllocation.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        AND: expect.arrayContaining([
          expect.objectContaining({
            OR: [
              { reversedAt: null },
              { reversalDate: { gte: new Date("2026-12-08T00:00:00.000Z") } },
              { reversalDate: null, reversedAt: { gte: new Date("2026-12-08T00:00:00.000Z") } }
            ]
          })
        ])
      })
    }));
  });

  it("keeps invoices without due dates explicitly undated and honors the company-local as-of cutoff", async () => {
    prisma.party.findFirst.mockResolvedValue({ id: "party-1", openingVoucherId: null });
    prisma.company.findUnique.mockResolvedValue({ timezone: "Asia/Kathmandu" });
    prisma.invoice.findMany.mockResolvedValue([
      { id: "sale-undated", invoiceNo: "SI-U", date: new Date("2026-11-01T00:00:00Z"), dueDate: null, total: new Prisma.Decimal(75), voucherId: "sale-voucher-u" }
    ]);
    prisma.voucher.findMany.mockResolvedValue([]);
    prisma.chartOfAccount.findMany.mockResolvedValue([{ id: "ar-1", controlPurpose: "trade_receivable" }]);
    prisma.voucherSettlementAllocation.findMany.mockResolvedValue([]);
    prisma.partyAdvanceApplication.findMany.mockResolvedValue([]);
    prisma.voucherLine.groupBy.mockResolvedValue([
      { accountId: "ar-1", _sum: { debit: new Prisma.Decimal(75), credit: new Prisma.Decimal(0) } }
    ]);

    const result = await service.aging({ companyId: "company-1" } as any, "party-1", { asOf: new Date("2026-12-07T00:00:00Z") });

    expect(result.asOf.toISOString()).toBe("2026-12-07T18:14:59.999Z");
    expect(result.receivable.documents[0]).toMatchObject({ dueDate: null, dueDateMissing: true, bucket: "undated" });
    expect(result.receivable.totals.undated.toString()).toBe("75");
    expect(result.receivable.controlBalance.toString()).toBe("75");
    expect(prisma.invoice.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        voucher: { is: expect.objectContaining({
          companyId: "company-1",
          voucherDate: { lt: new Date("2026-12-07T18:15:00.000Z") },
          reversals: { none: {
            companyId: "company-1", status: "posted", voucherType: "reversal",
            voucherDate: { lt: new Date("2026-12-07T18:15:00.000Z") }
          } }
        }) }
      })
    }));
  });

  it("builds an individual financial profile with gross balances, overdue documents and allocation-adjusted exposure", async () => {
    prisma.party.findFirst.mockResolvedValue({
      id: "party-1",
      companyId: "company-1",
      type: "both",
      name: "Profile Party",
      creditDays: 30
    });
    prisma.chartOfAccount.findMany.mockResolvedValue([
      { id: "ar-1", controlPurpose: "trade_receivable" },
      { id: "ap-1", controlPurpose: "trade_payable" },
      { id: "cust-advance-1", code: "2201", name: "Customer advance", type: "liability", isActive: true, isPostable: true, controlPurpose: "customer_advance" },
      { id: "cust-advance-2", code: "2202", name: "Customer advance alternate", type: "liability", isActive: true, isPostable: true, controlPurpose: "customer_advance" },
      { id: "supp-advance-1", code: "2101", name: "Supplier advance", type: "asset", isActive: true, isPostable: true, controlPurpose: "supplier_advance" }
    ]);
    prisma.voucherLine.groupBy.mockResolvedValue([
      { accountId: "ar-1", _sum: { debit: new Prisma.Decimal(500), credit: new Prisma.Decimal(100) } },
      { accountId: "ap-1", _sum: { debit: new Prisma.Decimal(50), credit: new Prisma.Decimal(100) } },
      { accountId: "cust-advance-1", _sum: { debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(75) } },
      { accountId: "cust-advance-2", _sum: { debit: new Prisma.Decimal(30), credit: new Prisma.Decimal(20) } },
      { accountId: "supp-advance-1", _sum: { debit: new Prisma.Decimal(25), credit: new Prisma.Decimal(0) } }
    ]);
    prisma.invoice.findMany.mockResolvedValue([
      {
        id: "invoice-1",
        invoiceNo: "SI-1",
        type: "sales",
        date: new Date("2026-11-01T00:00:00Z"),
        dueDate: new Date("2026-11-20T00:00:00Z"),
        total: new Prisma.Decimal(300),
        voucherId: "voucher-1"
      }
    ]);
    prisma.voucherSettlementAllocation.findMany.mockResolvedValue([
      { sourceVoucherId: "receipt-1", targetVoucherId: "voucher-1", amount: new Prisma.Decimal(50) }
    ]);
    prisma.partyAdvanceApplication.findMany.mockResolvedValue([
      { targetVoucherId: "voucher-1", openingDetailId: null, amount: new Prisma.Decimal(30) }
    ]);

    const profile = await service.get({ companyId: "company-1" } as any, "party-1");

    expect(profile.tradeReceivableBalance.toString()).toBe("400");
    expect(profile.tradePayableBalance.toString()).toBe("50");
    expect(profile.customerAdvanceBalance.toString()).toBe("65");
    expect(profile.supplierAdvanceBalance.toString()).toBe("25");
    expect(profile.baseCurrency).toBe("NPR");
    expect(profile.advanceAccountBalances).toEqual([
      expect.objectContaining({ accountId: "cust-advance-1", partyRole: "customer", availableBalance: new Prisma.Decimal(75) }),
      expect.objectContaining({ accountId: "cust-advance-2", partyRole: "customer", ledgerBalance: new Prisma.Decimal(-10), availableBalance: new Prisma.Decimal(0) }),
      expect.objectContaining({ accountId: "supp-advance-1", partyRole: "supplier", availableBalance: new Prisma.Decimal(25) })
    ]);
    expect(profile.netFinancialExposure.toString()).toBe("310");
    expect(profile.financialPosition).toBe("net_debit");
    expect(profile.overdueReceivable.toString()).toBe("220");
    expect(profile.openDocuments).toHaveLength(1);
    expect(profile.openDocuments[0].allocated.toString()).toBe("80");
    expect(profile.openDocuments[0].outstanding.toString()).toBe("220");
  });

  it("lists source advances with available amounts after FIFO application", async () => {
    const firstDate = new Date("2026-06-01T00:00:00Z");
    const secondDate = new Date("2026-06-10T00:00:00Z");
    prisma.party.findFirst.mockResolvedValue({
      id: "vendor-1",
      companyId: "company-1",
      type: "supplier",
      name: "Vendor with advances",
      openingVoucherId: null
    });
    prisma.chartOfAccount.findMany.mockResolvedValue([
      { id: "supplier-advance-1", code: "2101", name: "Supplier advances", type: "asset", isActive: true, isPostable: true, controlPurpose: "supplier_advance" }
    ]);
    prisma.voucherLine.groupBy.mockResolvedValue([
      { accountId: "supplier-advance-1", _sum: { debit: new Prisma.Decimal(170), credit: new Prisma.Decimal(90) } }
    ]);
    prisma.voucherLine.findMany.mockResolvedValue([
      {
        accountId: "supplier-advance-1",
        debit: new Prisma.Decimal(100),
        credit: new Prisma.Decimal(0),
        account: { code: "2101", name: "Supplier advances", controlPurpose: "supplier_advance" },
        voucher: { id: "payment-1", voucherNumber: "PAY-1", referenceNo: null, voucherType: "payment", voucherDate: firstDate, voucherDateBs: null, createdAt: firstDate, reversalOfVoucherId: null }
      },
      {
        accountId: "supplier-advance-1",
        debit: new Prisma.Decimal(50),
        credit: new Prisma.Decimal(0),
        account: { code: "2101", name: "Supplier advances", controlPurpose: "supplier_advance" },
        voucher: { id: "payment-2", voucherNumber: "PAY-2", referenceNo: null, voucherType: "payment", voucherDate: secondDate, voucherDateBs: null, createdAt: secondDate, reversalOfVoucherId: null }
      },
      {
        accountId: "supplier-advance-1",
        debit: new Prisma.Decimal(20),
        credit: new Prisma.Decimal(0),
        account: { code: "2101", name: "Supplier advances", controlPurpose: "supplier_advance" },
        voucher: { id: "payment-reversed", voucherNumber: "PAY-REVERSED", referenceNo: null, voucherType: "payment", voucherDate: secondDate, voucherDateBs: null, createdAt: secondDate, reversalOfVoucherId: null }
      },
      {
        accountId: "supplier-advance-1",
        debit: new Prisma.Decimal(0),
        credit: new Prisma.Decimal(20),
        account: { code: "2101", name: "Supplier advances", controlPurpose: "supplier_advance" },
        voucher: { id: "payment-reversal", voucherNumber: "REV-1", referenceNo: null, voucherType: "reversal", voucherDate: secondDate, voucherDateBs: null, createdAt: secondDate, reversalOfVoucherId: "payment-reversed" }
      }
    ]);
    prisma.partyAdvanceApplication.findMany.mockResolvedValue([
      { targetVoucherId: "purchase-1", openingDetailId: null, advanceAccountId: "supplier-advance-1", amount: new Prisma.Decimal(70) }
    ]);

    const profile = await service.get({ companyId: "company-1" } as any, "vendor-1");

    expect(profile.availableAdvanceEntries.map((entry: any) => ({
      voucherNumber: entry.voucherNumber,
      originalAmount: entry.originalAmount.toString(),
      netAmount: entry.netAmount.toString(),
      appliedAmount: entry.appliedAmount.toString(),
      availableAmount: entry.availableAmount.toString()
    }))).toEqual([
      { voucherNumber: "PAY-1", originalAmount: "100", netAmount: "100", appliedAmount: "70", availableAmount: "30" },
      { voucherNumber: "PAY-2", originalAmount: "50", netAmount: "50", appliedAmount: "0", availableAmount: "50" }
    ]);
  });

  it("shows purchase invoices after FIFO payment and return settlement and reconciles the party ledger", async () => {
    prisma.party.findFirst.mockResolvedValue({
      id: "vendor-1",
      companyId: "company-1",
      type: "supplier",
      name: "FIFO Vendor",
      openingVoucherId: null
    });
    prisma.chartOfAccount.findMany.mockResolvedValue([
      { id: "ap-1", controlPurpose: "trade_payable", type: "liability", isActive: true, isPostable: true },
      { id: "supplier-advance-1", controlPurpose: "supplier_advance", type: "asset", isActive: true, isPostable: true }
    ]);
    prisma.voucherLine.groupBy.mockResolvedValue([
      { accountId: "ap-1", _sum: { debit: new Prisma.Decimal(120), credit: new Prisma.Decimal(300) } },
      { accountId: "supplier-advance-1", _sum: { debit: new Prisma.Decimal(15), credit: new Prisma.Decimal(0) } }
    ]);
    const voucherDate = (day: number) => new Date(`2026-06-${String(day).padStart(2, "0")}T00:00:00Z`);
    prisma.voucher.findMany.mockResolvedValue([
      {
        id: "purchase-1", voucherNumber: "PV-1", referenceNo: null, voucherType: "purchase",
        voucherDate: voucherDate(1), vendorInvoiceDate: null, dueDate: voucherDate(15), vendorInvoiceNo: "INV-1",
        documentCurrency: "NPR", originalPurchaseId: null, createdAt: voucherDate(1),
        lines: [{ accountId: "ap-1", partyId: "vendor-1", itemId: null, debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(100) }]
      },
      {
        id: "purchase-2", voucherNumber: "PV-2", referenceNo: null, voucherType: "purchase",
        voucherDate: voucherDate(10), vendorInvoiceDate: null, dueDate: voucherDate(25), vendorInvoiceNo: "INV-2",
        documentCurrency: "NPR", originalPurchaseId: null, createdAt: voucherDate(10),
        lines: [{ accountId: "ap-1", partyId: "vendor-1", itemId: null, debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(200) }]
      },
      {
        id: "return-1", voucherNumber: "PR-1", referenceNo: null, voucherType: "purchase_return",
        voucherDate: voucherDate(20), vendorInvoiceDate: null, dueDate: null, vendorInvoiceNo: null,
        documentCurrency: "NPR", originalPurchaseId: "purchase-1", createdAt: voucherDate(20),
        lines: [{ accountId: "ap-1", partyId: "vendor-1", itemId: null, debit: new Prisma.Decimal(20), credit: new Prisma.Decimal(0) }]
      },
      {
        id: "payment-allocated", voucherNumber: "PAY-1", referenceNo: null, voucherType: "payment",
        voucherDate: voucherDate(22), vendorInvoiceDate: null, dueDate: null, vendorInvoiceNo: null,
        documentCurrency: "NPR", originalPurchaseId: null, createdAt: voucherDate(22),
        lines: [{ accountId: "ap-1", partyId: "vendor-1", itemId: null, debit: new Prisma.Decimal(30), credit: new Prisma.Decimal(0) }]
      },
      {
        id: "payment-unlinked", voucherNumber: "PAY-2", referenceNo: null, voucherType: "payment",
        voucherDate: voucherDate(30), vendorInvoiceDate: null, dueDate: null, vendorInvoiceNo: null,
        documentCurrency: "NPR", originalPurchaseId: null, createdAt: voucherDate(30),
        lines: [{ accountId: "ap-1", partyId: "vendor-1", itemId: null, debit: new Prisma.Decimal(70), credit: new Prisma.Decimal(0) }]
      }
    ]);
    prisma.voucherSettlementAllocation.findMany.mockResolvedValue([
      { sourceVoucherId: "payment-allocated", targetVoucherId: "purchase-2", amount: new Prisma.Decimal(30) }
    ]);

    const profile = await service.get({ companyId: "company-1" } as any, "vendor-1");

    expect(profile.openDocuments.map((document: any) => ({
      invoiceNo: document.invoiceNo,
      allocated: document.allocated.toString(),
      outstanding: document.outstanding.toString()
    }))).toEqual([
      { invoiceNo: "INV-1", allocated: "90", outstanding: "10" },
      { invoiceNo: "INV-2", allocated: "30", outstanding: "170" }
    ]);
    expect(profile.supplierAdvanceBalance.toString()).toBe("15");
    expect(profile.unappliedSupplierPaymentBalance.toString()).toBe("0");
    expect(profile.netFinancialExposure.toString()).toBe("-165");
  });

  it("reports the unpaid remainder of an unlinked supplier payment as a vendor advance", async () => {
    prisma.party.findFirst.mockResolvedValue({
      id: "vendor-1",
      companyId: "company-1",
      type: "supplier",
      name: "Vendor with advance",
      openingVoucherId: null
    });
    prisma.chartOfAccount.findMany.mockResolvedValue([
      { id: "ap-1", controlPurpose: "trade_payable", type: "liability", isActive: true, isPostable: true },
      { id: "supplier-advance-1", controlPurpose: "supplier_advance", type: "asset", isActive: true, isPostable: true }
    ]);
    prisma.voucherLine.groupBy.mockResolvedValue([
      { accountId: "ap-1", _sum: { debit: new Prisma.Decimal(130), credit: new Prisma.Decimal(100) } }
    ]);
    const date = new Date("2026-06-01T00:00:00Z");
    prisma.voucher.findMany.mockResolvedValue([
      {
        id: "purchase-1", voucherNumber: "PV-1", referenceNo: null, voucherType: "purchase",
        voucherDate: date, vendorInvoiceDate: null, dueDate: null, vendorInvoiceNo: "INV-1",
        documentCurrency: "NPR", originalPurchaseId: null, createdAt: date,
        lines: [{ accountId: "ap-1", partyId: "vendor-1", itemId: null, debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(100) }]
      },
      {
        id: "payment-1", voucherNumber: "PAY-1", referenceNo: null, voucherType: "payment",
        voucherDate: date, vendorInvoiceDate: null, dueDate: null, vendorInvoiceNo: null,
        documentCurrency: "NPR", originalPurchaseId: null, createdAt: date,
        lines: [{ accountId: "ap-1", partyId: "vendor-1", itemId: null, debit: new Prisma.Decimal(130), credit: new Prisma.Decimal(0) }]
      }
    ]);

    const profile = await service.get({ companyId: "company-1" } as any, "vendor-1");

    expect(profile.openDocuments).toHaveLength(0);
    expect(profile.unappliedSupplierPaymentBalance.toString()).toBe("30");
    expect(profile.supplierAdvanceBalance.toString()).toBe("30");
    expect(profile.netFinancialExposure.toString()).toBe("30");
  });

  it("returns separate advance balances and unapplied trade credits as of a date", async () => {
    prisma.party.findMany.mockResolvedValue([
      { id: "party-both", type: "both", name: "Both Party" }
    ]);
    prisma.chartOfAccount.findMany.mockResolvedValue([
      { id: "ar-1", controlPurpose: "trade_receivable" },
      { id: "ap-1", controlPurpose: "trade_payable" },
      { id: "cust-advance-1", controlPurpose: "customer_advance" },
      { id: "supp-advance-1", controlPurpose: "supplier_advance" }
    ]);
    prisma.voucherLine.groupBy.mockResolvedValue([
      { partyId: "party-both", accountId: "ar-1", _sum: { debit: new Prisma.Decimal(40), credit: new Prisma.Decimal(60) } },
      { partyId: "party-both", accountId: "ap-1", _sum: { debit: new Prisma.Decimal(30), credit: new Prisma.Decimal(20) } },
      { partyId: "party-both", accountId: "cust-advance-1", _sum: { debit: new Prisma.Decimal(5), credit: new Prisma.Decimal(25) } },
      { partyId: "party-both", accountId: "supp-advance-1", _sum: { debit: new Prisma.Decimal(35), credit: new Prisma.Decimal(10) } }
    ]);

    const result = await service.list({ companyId: "company-1" } as any, {
      includeBalance: true,
      asOf: new Date("2026-12-07T00:00:00Z")
    });

    expect(result[0]).toMatchObject({
      tradeReceivableBalance: new Prisma.Decimal(-20),
      tradePayableBalance: new Prisma.Decimal(-10),
      customerAdvanceBalance: new Prisma.Decimal(20),
      supplierAdvanceBalance: new Prisma.Decimal(25),
      receivableCreditBalance: new Prisma.Decimal(20),
      payableCreditBalance: new Prisma.Decimal(10),
      unappliedCreditBalance: new Prisma.Decimal(30),
      financialPosition: "net_credit"
    });
    expect(prisma.voucherLine.groupBy).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        voucher: expect.objectContaining({
          OR: expect.any(Array),
          voucherDate: { lt: new Date("2026-12-08T00:00:00.000Z") }
        })
      })
    }));
  });

  it("subtracts advance applications from eligible opening detail balances", async () => {
    prisma.party.findFirst.mockResolvedValue({ id: "party-1", openingVoucherId: "opening-1" });
    prisma.partyOpeningBalanceDetail.findMany.mockResolvedValue([
      { id: "detail-1", amount: new Prisma.Decimal(100), accountId: "ar-1" }
    ]);
    prisma.voucherSettlementAllocation.findMany.mockResolvedValue([
      { openingDetailId: "detail-1", amount: new Prisma.Decimal(20) }
    ]);
    prisma.partyAdvanceApplication.findMany.mockResolvedValue([
      { openingDetailId: "detail-1", amount: new Prisma.Decimal(30) }
    ]);
    prisma.voucher.findFirst.mockResolvedValue(null);

    const result = await service.listOpeningBalanceDetails({ companyId: "company-1" } as any, "party-1");

    expect(result.data[0].allocatedAmount.toString()).toBe("50");
    expect(result.data[0].remainingAmount.toString()).toBe("50");
  });

  it("creates a party and posts its opening balance atomically using its creation date", async () => {
    prisma.$transaction = jest.fn(async (operation: (tx: any) => unknown) => operation(prisma));
    prisma.$queryRaw = jest.fn();
    const createdAt = new Date("2026-05-01T00:00:00Z");
    prisma.party.create.mockResolvedValue({
      id: "party-1",
      companyId: "company-1",
      type: "customer",
      name: "Opening Customer",
      createdAt,
      isActive: true,
      openingVoucherId: null,
      receivableAccountId: "ar-1",
      payableAccountId: null
    });
    prisma.party.findFirst.mockResolvedValue({
      id: "party-1",
      companyId: "company-1",
      type: "customer",
      name: "Opening Customer",
      createdAt,
      isActive: true,
      openingVoucherId: null,
      receivableAccountId: "ar-1",
      payableAccountId: null
    });
    prisma.company = {
      findUnique: jest.fn().mockResolvedValue({
        id: "company-1",
        baseCurrency: "NPR",
        lockDate: null,
        activeFiscalSessionId: "session-1",
        openingBalanceAdjustmentAccountId: "opening-equity-1"
      })
    };
    prisma.fiscalSession = {
      findFirst: jest.fn().mockResolvedValue({
        id: "session-1",
        isLocked: false,
        startDate: new Date("2026-04-13T00:00:00Z"),
        endDate: new Date("2027-04-12T00:00:00Z"),
        nextJournalNumber: 41,
        journalPrefix: "JV",
        journalSuffix: "80/81"
      }),
      update: jest.fn()
    };
    prisma.chartOfAccount.findFirst.mockImplementation(async ({ where }: any) =>
      where.controlPurpose === "trade_receivable"
        ? { id: "ar-1" }
        : { id: "opening-equity-1" }
    );
    prisma.voucher = {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: "opening-voucher-1", ...data }))
    };
    prisma.party.update = jest.fn();

    const result = await service.create({ companyId: "company-1", sub: "user-1" } as any, {
      type: "customer",
      name: "Opening Customer",
      openingBalance: {
        currency: "USD",
        exchangeRate: 133,
        receivableAmount: 100,
        payableAmount: 0,
        customerAdvanceAmount: 0,
        supplierAdvanceAmount: 0
      }
    } as any);

    expect(prisma.voucher.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        voucherType: "opening",
        status: "posted",
        voucherNumber: "JV-41-80/81",
        documentCurrency: "USD",
        referenceNo: "OB-party-1",
        voucherDate: createdAt,
        lines: expect.objectContaining({ create: expect.arrayContaining([
          expect.objectContaining({ accountId: "ar-1", partyId: "party-1", debit: expect.any(Prisma.Decimal) }),
          expect.objectContaining({ accountId: "opening-equity-1", partyId: null, credit: expect.any(Prisma.Decimal) })
        ]) })
      })
    }));
    expect(prisma.party.update).toHaveBeenCalledWith({
      where: { id: "party-1" },
      data: { openingVoucherId: "opening-voucher-1" }
    });
    expect(result.openingVoucherId).toBe("opening-voucher-1");
    expect(result.duplicateWarnings).toEqual([]);
    expect(prisma.$transaction).toHaveBeenCalled();
  });
});
