import type { AuthUser } from "../../common/auth/auth.types";
import { InventoryService } from "./inventory.service";
import { Prisma } from "@prisma/client";

describe("InventoryService", () => {
  let service: InventoryService;
  let prisma: any;
  const user = { sub: "user-1", companyId: "company-1" } as AuthUser;

  beforeEach(() => {
    prisma = {
      item: {
        findFirst: jest.fn()
      },
      chartOfAccount: {
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn()
      },
      stockLedger: {
        findMany: jest.fn(),
        aggregate: jest.fn(),
        create: jest.fn()
      },
      inventorySettings: {
        findUnique: jest.fn(),
        create: jest.fn(),
        upsert: jest.fn()
      },
      warehouse: {
        findFirst: jest.fn()
      },
      warehouseBin: {
        findFirst: jest.fn()
      },
      serialNumber: {
        findMany: jest.fn(),
        createMany: jest.fn(),
        updateMany: jest.fn()
      },
      voucher: {
        create: jest.fn(),
        findFirst: jest.fn()
      },
      landedCostAllocation: { aggregate: jest.fn() },
      company: { findUnique: jest.fn(), findFirst: jest.fn() },
      $transaction: jest.fn()
    };
    prisma.$transaction.mockImplementation((cb: any) => cb(prisma));
    prisma.inventorySettings.findUnique.mockResolvedValue({
      companyId: "company-1",
      inventoryTrackingEnabled: true,
      warehousesEnabled: false,
      binsEnabled: false,
      batchTrackingEnabled: false,
      lotTrackingEnabled: false,
      expiryTrackingEnabled: false,
      serialTrackingEnabled: false,
      kitsEnabled: false,
      allowNegativeStock: false,
      requireWarehouseOnMovements: false,
      defaultWarehouseId: null,
      costingMethod: "moving_average"
    });
    service = new InventoryService(prisma);
  });

  it("returns stock summary", async () => {
    prisma.item.findFirst.mockResolvedValue({ id: "item-1" });
    prisma.stockLedger.findMany
      .mockResolvedValueOnce([
        { qtyIn: new Prisma.Decimal(10), qtyOut: new Prisma.Decimal(0), rate: new Prisma.Decimal(10), amount: new Prisma.Decimal(100) },
        { qtyIn: new Prisma.Decimal(0), qtyOut: new Prisma.Decimal(3), rate: new Prisma.Decimal(10), amount: new Prisma.Decimal(30) }
      ])
      .mockResolvedValueOnce([]);

    const result = await service.getStock(user, "item-1", {});
    expect(result.qty.toString()).toBe("7");
  });

  it("keeps expired layers in inventory value but excludes them from sale issues", async () => {
    const expired = {
      id: "layer-expired", expiryDate: new Date("2026-12-08T00:00:00.000Z"),
      remainingQty: new Prisma.Decimal(10), unitCost: new Prisma.Decimal(4)
    };
    const valid = {
      id: "layer-valid", expiryDate: new Date("2026-12-09T00:00:00.000Z"),
      remainingQty: new Prisma.Decimal(3), unitCost: new Prisma.Decimal(7)
    };
    prisma.inventoryLayer = {
      findMany: jest.fn().mockResolvedValue([expired, valid]),
      update: jest.fn().mockResolvedValue({})
    };

    const result = await service.consumeInventoryCost(prisma, {
      companyId: "company-1",
      itemId: "item-1",
      qty: new Prisma.Decimal(2),
      costingMethod: "fifo",
      excludeExpired: true,
      movementDate: new Date("2026-12-09T23:59:00.000Z")
    });

    expect(result.amount.toString()).toBe("14");
    expect(prisma.inventoryLayer.update).toHaveBeenCalledTimes(1);
    expect(prisma.inventoryLayer.update).toHaveBeenCalledWith({
      where: { id: "layer-valid" },
      data: { remainingQty: new Prisma.Decimal(1) }
    });

    prisma.inventoryLayer.findMany.mockResolvedValue([expired]);
    await expect(service.consumeInventoryCost(prisma, {
      companyId: "company-1",
      itemId: "item-1",
      qty: new Prisma.Decimal(1),
      costingMethod: "fifo",
      excludeExpired: true,
      movementDate: new Date("2026-12-09T00:00:00.000Z")
    })).rejects.toThrow("Insufficient unexpired stock layers");
    expect(prisma.inventoryLayer.update).toHaveBeenCalledTimes(1);

    prisma.inventoryLayer.findMany.mockResolvedValue([]);
    await expect(service.consumeInventoryCost(prisma, {
      companyId: "company-1",
      itemId: "item-1",
      qty: new Prisma.Decimal(1),
      excludeExpired: true,
      movementDate: new Date("2026-12-09T00:00:00.000Z")
    })).rejects.toThrow("Cannot verify expiry eligibility without inventory layers");
  });

  it("rejects landed cost allocations above the unallocated expense balance", async () => {
    prisma.voucher.findFirst
      .mockResolvedValueOnce({ id: "expense-1", voucherNumber: "EX-1", lines: [{ debit: new Prisma.Decimal(100) }] })
      .mockResolvedValueOnce({ id: "purchase-1", voucherNumber: "PU-1", lines: [{
        id: "purchase-line-1", itemId: "item-1", item: { name: "Item", sku: "SKU" },
        qty: new Prisma.Decimal(10), debit: new Prisma.Decimal(500)
      }] });
    prisma.company.findUnique.mockResolvedValue({
      fiscalSessions: [{ id: "fiscal-1", journalPrefix: "JV", nextJournalNumber: 1 }]
    });
    prisma.company.findFirst.mockResolvedValue({ activeFiscalSessionId: "fiscal-1" });
    prisma.landedCostAllocation.aggregate.mockResolvedValue({ _sum: { amount: new Prisma.Decimal(60) } });

    await expect(service.allocateLandedCost(user, {
      expenseVoucherId: "expense-1", purchaseVoucherId: "purchase-1", allocationMethod: "value",
      allocationLines: [{ purchaseVoucherLineId: "purchase-line-1", amount: 50 }]
    })).rejects.toThrow("cannot exceed the expense voucher balance");
    expect(prisma.voucher.create).not.toHaveBeenCalled();
  });

  it("rejects duplicate purchase lines in a landed cost allocation", async () => {
    prisma.voucher.findFirst
      .mockResolvedValueOnce({ id: "expense-1", voucherNumber: "EX-1", lines: [{ debit: new Prisma.Decimal(100) }] })
      .mockResolvedValueOnce({ id: "purchase-1", voucherNumber: "PU-1", lines: [{
        id: "purchase-line-1", itemId: "item-1", item: { name: "Item", sku: "SKU" },
        qty: new Prisma.Decimal(10), debit: new Prisma.Decimal(500)
      }] });

    await expect(service.allocateLandedCost(user, {
      expenseVoucherId: "expense-1", purchaseVoucherId: "purchase-1", allocationMethod: "value",
      allocationLines: [
        { purchaseVoucherLineId: "purchase-line-1", amount: 20 },
        { purchaseVoucherLineId: "purchase-line-1", amount: 20 }
      ]
    })).rejects.toThrow("can only appear once");
    expect(prisma.voucher.create).not.toHaveBeenCalled();
  });

  it("limits an item stock lookup to the selected warehouse", async () => {
    prisma.item.findFirst.mockResolvedValue({ id: "item-1", group: null });
    prisma.stockLedger.findMany.mockResolvedValue([]);

    await service.getStock(user, "item-1", { warehouseId: "warehouse-1" });

    expect(prisma.stockLedger.findMany).toHaveBeenNthCalledWith(1, expect.objectContaining({
      where: expect.objectContaining({ warehouseId: "warehouse-1" })
    }));
    expect(prisma.stockLedger.findMany).toHaveBeenNthCalledWith(2, expect.objectContaining({
      where: expect.objectContaining({ warehouseId: "warehouse-1" })
    }));
  });

  it("adjusts stock with a voucher", async () => {
    prisma.item.findFirst.mockResolvedValue({
      id: "item-1",
      expenseAccountId: "inv-acc"
    });
    prisma.chartOfAccount.findFirst.mockImplementation(({ where }: any) => {
      if (where.id === "offset-acc") return Promise.resolve({ id: "offset-acc", isActive: true, isPostable: true });
      if (where.id === "inv-acc") return Promise.resolve({ id: "inv-acc" });
      return Promise.resolve(null);
    });
    prisma.voucher.create.mockResolvedValue({ id: "v-1" });
    prisma.stockLedger.create.mockResolvedValue({ id: "s-1" });

    const result = await service.adjustStock(user, {
      itemId: "item-1",
      date: new Date(),
      qty: 5,
      rate: 10,
      accountId: "offset-acc"
    });

    expect(result.ok).toBe(true);
    expect(prisma.voucher.create).toHaveBeenCalled();
    expect(prisma.stockLedger.create).toHaveBeenCalled();
  });

  it("creates inventory asset account when setup is missing", async () => {
    prisma.item.findFirst.mockResolvedValue({
      id: "item-1",
      expenseAccountId: null,
      incomeAccountId: null
    });
    prisma.chartOfAccount.findFirst.mockImplementation(({ where }: any) => {
      if (where.id === "offset-acc") return Promise.resolve({ id: "offset-acc", isActive: true, isPostable: true });
      if (where.OR?.some((entry: any) => entry.code === "1100")) return Promise.resolve({ id: "current-assets", level: 1 });
      return Promise.resolve(null);
    });
    prisma.chartOfAccount.create.mockResolvedValue({ id: "inventory-asset" });
    prisma.voucher.create.mockResolvedValue({ id: "v-1" });
    prisma.stockLedger.create.mockResolvedValue({ id: "s-1" });

    const result = await service.adjustStock(user, {
      itemId: "item-1",
      date: new Date(),
      qty: 5,
      rate: 10,
      accountId: "offset-acc"
    });

    expect(result.ok).toBe(true);
    expect(prisma.chartOfAccount.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        code: "1130",
        name: "Inventory",
        type: "asset",
        isPostable: true
      })
    }));
  });
});
