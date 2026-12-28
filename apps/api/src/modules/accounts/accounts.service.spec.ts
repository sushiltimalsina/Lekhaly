import { BadRequestException } from "@nestjs/common";
import { AccountsService } from "./accounts.service";
import { CreateAccountSchema } from "./dto/account.schemas";

describe("AccountsService", () => {
  let service: AccountsService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      $transaction: jest.fn(),
      $queryRaw: jest.fn(),
      chartOfAccount: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        create: jest.fn()
      }
    };
    service = new AccountsService(prisma);
  });

  it("rejects duplicate account codes on creation", async () => {
    const tx = {
      $queryRaw: jest.fn(),
      $executeRaw: jest.fn(),
      chartOfAccount: {
        findUnique: jest.fn().mockResolvedValue({ id: "existing-account" }),
        findFirst: jest.fn(),
        create: jest.fn()
      }
    };
    prisma.$transaction.mockImplementation(async (cb: any) => cb(tx));

    await expect(
      service.create({ companyId: "company-1" } as any, {
        companyId: "company-1",
        code: "1000",
        name: "Cash",
        type: "asset",
        isGroup: false,
        isActive: true
      } as any)
    ).rejects.toThrow("Account code 1000 is already in use.");
  });

  it("accepts contra asset ledgers and rejects contra liabilities", async () => {
    expect(CreateAccountSchema.safeParse({ name: "Accumulated depreciation", type: "asset", isContra: true }).success).toBe(true);
    expect(CreateAccountSchema.safeParse({ name: "Contra liability", type: "liability", isContra: true }).success).toBe(false);

    const tx = {
      $queryRaw: jest.fn(), $executeRaw: jest.fn(),
      chartOfAccount: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn(({ data }: any) => Promise.resolve(data))
      }
    };
    prisma.$transaction.mockImplementation((callback: any) => callback(tx));
    const created = await service.create({ companyId: "company-1" } as any, {
      code: "1212", name: "Accumulated Depreciation", type: "asset", isContra: true, isGroup: false
    } as any);

    expect(created.type).toBe("asset");
    expect(created.isContra).toBe(true);
  });

  it("rejects a trade payable purpose on an asset account", async () => {
    prisma.$transaction.mockImplementation((callback: any) => callback({
      $queryRaw: jest.fn(), $executeRaw: jest.fn(),
      chartOfAccount: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn() }
    }));
    await expect(service.create({ companyId: "company-1", perms: ["masters.write"] } as any, {
      name: "Wrong trade account", type: "asset", controlPurpose: "trade_payable", isGroup: false
    } as any)).rejects.toThrow("Accounting purpose is incompatible with the financial type");
  });

  it("inherits a configured purpose through nested groups without relying on names or codes", async () => {
    const accounts: Record<string, any> = {
      nested: { id: "nested", parentId: "receivables", code: "X", level: 2, type: "asset", isGroup: true, controlPurpose: "general", purposeOverride: false },
      receivables: { id: "receivables", parentId: null, level: 1, type: "asset", isGroup: true, controlPurpose: "trade_receivable", purposeOverride: true }
    };
    const tx = {
      $queryRaw: jest.fn(),
      $executeRaw: jest.fn(),
      chartOfAccount: {
        findFirst: jest.fn(({ where }: any) => Promise.resolve(accounts[where.id])),
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn(({ data }: any) => Promise.resolve(data))
      }
    };
    prisma.$transaction.mockImplementation((callback: any) => callback(tx));
    const created = await service.create({ companyId: "company-1", perms: ["masters.write"] } as any, {
      name: "Unrelated label", type: "asset", parentId: "nested", code: "RANDOM", isGroup: false
    } as any);
    expect(created.controlPurpose).toBe("trade_receivable");
    expect(created.purposeOverride).toBe(false);
  });

  it("inherits Financial Type from the selected group when the client omits or sends a stale type", async () => {
    const tx = {
      $queryRaw: jest.fn(), $executeRaw: jest.fn(),
      chartOfAccount: {
        findFirst: jest.fn().mockResolvedValue({ id: "income-group", parentId: null, level: 0, type: "income", isGroup: true, controlPurpose: "general_income", purposeOverride: false }),
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn(({ data }: any) => Promise.resolve(data))
      }
    };
    prisma.$transaction.mockImplementation((callback: any) => callback(tx));
    const user = { companyId: "company-1" } as any;

    const omittedType = await service.create(user, { name: "Sales", parentId: "income-group", isGroup: false } as any);
    const staleType = await service.create(user, { name: "Other sales", parentId: "income-group", type: "expense", isGroup: false } as any);

    expect(omittedType.type).toBe("income");
    expect(staleType.type).toBe("income");
  });

  it("filters account pickers using the inherited hierarchy type for legacy ledgers", async () => {
    prisma.chartOfAccount.findMany.mockResolvedValue([
      { id: "income-root", companyId: "company-1", code: "4000", name: "Income", type: "income", parentId: null, isGroup: true, isActive: true },
      { id: "legacy-subgroup", companyId: "company-1", code: "4101", name: "Custom Sales", type: "expense", parentId: "income-root", isGroup: true, isActive: true },
      { id: "legacy-sales", companyId: "company-1", code: "4111", name: "Sales Ledger", type: "expense", parentId: "legacy-subgroup", isGroup: false, isActive: true }
    ]);

    const accounts = await service.list({ companyId: "company-1" } as any, { type: "income", isActive: true });

    expect(accounts.map((account: any) => [account.id, account.type])).toEqual([
      ["income-root", "income"], ["legacy-subgroup", "income"], ["legacy-sales", "income"]
    ]);
  });

  it("protects system-owned default groups from deletion", async () => {
    prisma.chartOfAccount.findFirst.mockResolvedValue({
      id: "assets-root", companyId: "company-1", systemKey: "root.assets",
      _count: { children: 0, voucherLines: 0, incomeItems: 0, expenseItems: 0, inputTaxCodes: 0, outputTaxCodes: 0, bankAccounts: 0, partyReceivables: 0, partyPayables: 0, invoices: 0, billSundries: 0, invoiceSundries: 0, quotationSundries: 0, salesOrderSundries: 0, purchaseOrderSundries: 0 }
    });
    await expect(service.remove({ companyId: "company-1" } as any, "assets-root")).rejects.toThrow("Standard chart-of-accounts groups cannot be deleted");
  });

  it("does not guess a specialized purpose for an unconfigured group", async () => {
    const tx = {
      $queryRaw: jest.fn(), $executeRaw: jest.fn(),
      chartOfAccount: {
        findFirst: jest.fn().mockResolvedValue({ id: "generic", parentId: null, code: "1112", level: 2, type: "asset", isGroup: true, controlPurpose: "general_asset", purposeOverride: false }),
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn(({ data }: any) => Promise.resolve(data))
      }
    };
    prisma.$transaction.mockImplementation((callback: any) => callback(tx));

    const created = await service.create({ companyId: "company-1" } as any, {
      name: "ABC Bank", type: "asset", parentId: "generic", isGroup: false
    } as any);

    expect(created.controlPurpose).toBe("general_asset");
    expect(created.purposeOverride).toBe(false);
    expect(tx.bankAccount).toBeUndefined();
  });

  it("registers a newly created bank-purpose ledger for the Bank Book", async () => {
    const tx = {
      $queryRaw: jest.fn(),
      $executeRaw: jest.fn(),
      chartOfAccount: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn(({ data }: any) => Promise.resolve({ id: "bank-ledger-1", ...data }))
      },
      bankAccount: { upsert: jest.fn().mockResolvedValue({ id: "bank-link-1" }) }
    };
    prisma.$transaction.mockImplementation((callback: any) => callback(tx));

    const created = await service.create({ companyId: "company-1", perms: ["masters.write"] } as any, {
      code: "11121", name: "ABC Bank", type: "asset", controlPurpose: "bank", isGroup: false
    } as any);

    expect(created.id).toBe("bank-ledger-1");
    expect(tx.bankAccount.upsert).toHaveBeenCalledWith({
      where: { companyId_accountId: { companyId: "company-1", accountId: "bank-ledger-1" } },
      create: { companyId: "company-1", accountId: "bank-ledger-1", bankName: "ABC Bank" },
      update: { bankName: "ABC Bank" }
    });
  });

  it("rejects an unauthorized purpose override", async () => {
    await expect(service.create({ companyId: "company-1", perms: [] } as any, {
      name: "Cash", type: "asset", controlPurpose: "cash"
    } as any)).rejects.toThrow("requires masters.write permission");
  });

  it("preserves historical accounting-purpose mappings on referenced ledgers", async () => {
    const tx = {
      $queryRaw: jest.fn(),
      chartOfAccount: { findFirst: jest.fn(), count: jest.fn(), findMany: jest.fn(), update: jest.fn() }
    };
    prisma.$transaction.mockImplementation(async (callback: any) => callback(tx));
    tx.chartOfAccount.findFirst
      .mockResolvedValueOnce({
        id: "ar-1", companyId: "company-1", parentId: null, type: "asset", isGroup: false,
        isContra: false, controlPurpose: "trade_receivable", purposeOverride: true
      })
      .mockResolvedValueOnce({ _count: { voucherLines: 1 } });

    await expect(service.update({ companyId: "company-1", perms: ["masters.write"] } as any, "ar-1", {
      controlPurpose: "inventory"
    } as any)).rejects.toThrow("control purpose, parent or contra status cannot change while the account is referenced");
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(tx.chartOfAccount.findFirst.mock.invocationCallOrder[0]);
  });

  it("clears a historical account override without rewriting the inactive group or the posting purpose", async () => {
    const account = {
      id: "ledger-1", companyId: "company-1", parentId: "inactive-group", type: "asset",
      balanceSheetClass: "non_current", controlPurpose: "bank", isActive: false
    };
    const tx = {
      $queryRaw: jest.fn(),
      chartOfAccount: {
        findFirst: jest.fn().mockResolvedValueOnce(account),
        update: jest.fn().mockResolvedValueOnce({ ...account, balanceSheetClass: null })
      },
      auditLog: { create: jest.fn() }
    };
    prisma.$transaction.mockImplementation((callback: any) => callback(tx));

    await service.update({ sub: "user-1", companyId: "company-1", perms: ["masters.write"] } as any, account.id, { balanceSheetClass: null });

    expect(tx.chartOfAccount.findFirst).toHaveBeenCalledWith({ where: { id: account.id, companyId: account.companyId } });
    expect(tx.chartOfAccount.findFirst).toHaveBeenCalledTimes(1);
    expect(tx.chartOfAccount.update).toHaveBeenCalledWith({ where: { id: account.id }, data: { balanceSheetClass: null } });
    expect(tx.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ action: "balance_sheet_class_changed", entityId: account.id }) });
  });

  it("requires masters.write permission for a maturity exception", async () => {
    const tx = {
      $queryRaw: jest.fn(),
      chartOfAccount: { findFirst: jest.fn().mockResolvedValue({ id: "asset-1", companyId: "company-1", type: "asset", balanceSheetClass: null }), update: jest.fn() },
      auditLog: { create: jest.fn() }
    };
    prisma.$transaction.mockImplementation((callback: any) => callback(tx));

    await expect(service.update({ companyId: "company-1", perms: ["masters.read"] } as any, "asset-1", { balanceSheetClass: "current" } as any))
      .rejects.toThrow("Balance Sheet maturity override requires masters.write permission");
    expect(tx.chartOfAccount.update).not.toHaveBeenCalled();
  });

  it("rejects maturity classification on equity and leaves it unchanged", async () => {
    const tx = {
      $queryRaw: jest.fn(),
      chartOfAccount: { findFirst: jest.fn().mockResolvedValue({ id: "equity-1", companyId: "company-1", type: "equity", balanceSheetClass: null }), update: jest.fn() },
      auditLog: { create: jest.fn() }
    };
    prisma.$transaction.mockImplementation((callback: any) => callback(tx));

    await expect(service.update({ companyId: "company-1", perms: ["masters.write"] } as any, "equity-1", { balanceSheetClass: "current" } as any))
      .rejects.toThrow("Only assets and liabilities have a balance sheet classification");
    expect(tx.chartOfAccount.update).not.toHaveBeenCalled();
  });

  it("returns the inherited group value separately from an account override", async () => {
    prisma.chartOfAccount.findMany.mockResolvedValue([
      { id: "assets", code: "1000", name: "Assets", type: "asset", parentId: null, isGroup: true, isActive: true, balanceSheetClass: null, controlPurpose: "general_asset" },
      { id: "current", code: "1100", name: "Current Assets", type: "asset", parentId: "assets", isGroup: true, isActive: true, balanceSheetClass: "current", controlPurpose: "general_asset" },
      { id: "cash", code: "1111", name: "Cash ledger", type: "asset", parentId: "current", isGroup: false, isActive: true, balanceSheetClass: "non_current", controlPurpose: "cash" }
    ]);

    const result = await service.listBalanceSheetClassifications({ companyId: "company-1", perms: ["masters.read"] } as any);
    expect(result.accounts.find((account) => account.id === "cash")).toMatchObject({
      inheritedClassification: "current",
      balanceSheetClass: "non_current",
      classification: "non_current",
      source: "explicit"
    });
  });

  it("clears an exceptional purpose override and resumes inheriting the parent group", async () => {
    const account = {
      id: "ledger-1", companyId: "company-1", parentId: "bank-group", type: "asset", level: 2,
      isGroup: false, isContra: false, balanceSheetClass: null, tdsApplicable: false, tdsRuleId: null,
      controlPurpose: "bank", purposeOverride: true, isActive: true
    };
    const tx = {
      $queryRaw: jest.fn(),
      chartOfAccount: {
        findFirst: jest.fn()
          .mockResolvedValueOnce(account)
          .mockResolvedValueOnce({ id: "bank-group", parentId: null, level: 1, type: "asset", isGroup: true, isActive: true, controlPurpose: "bank", purposeOverride: true }),
        update: jest.fn().mockResolvedValue({ ...account, purposeOverride: false })
      },
      bankAccount: { upsert: jest.fn() },
      auditLog: { create: jest.fn() }
    };
    prisma.$transaction.mockImplementation((callback: any) => callback(tx));

    await service.update({ sub: "user-1", companyId: "company-1", perms: ["masters.write"] } as any, account.id, { purposeOverride: false } as any);

    expect(tx.chartOfAccount.update).toHaveBeenCalledWith({
      where: { id: account.id },
      data: expect.objectContaining({ controlPurpose: "bank", purposeOverride: false })
    });
    expect(tx.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ action: "account_purpose_or_parent_changed", entityId: account.id }) });
  });

  it("configures a group without rewriting purpose mappings of referenced descendants", async () => {
    const group = {
      id: "group-1", companyId: "company-1", parentId: null, type: "asset", level: 0,
      isGroup: true, isContra: false, balanceSheetClass: null, tdsApplicable: false, tdsRuleId: null,
      controlPurpose: "general_asset", purposeOverride: false, isActive: true
    };
    const zeroRefs = { _count: { voucherLines: 0, incomeItems: 0, expenseItems: 0, inputTaxCodes: 0, outputTaxCodes: 0, bankAccounts: 0, partyReceivables: 0, partyPayables: 0, invoices: 0, billSundries: 0, invoiceSundries: 0, quotationSundries: 0, salesOrderSundries: 0, purchaseOrderSundries: 0 } };
    const tx = {
      $queryRaw: jest.fn(),
      chartOfAccount: {
        findFirst: jest.fn()
          .mockResolvedValueOnce(group)
          .mockResolvedValueOnce(zeroRefs)
          .mockResolvedValueOnce(zeroRefs)
          .mockResolvedValueOnce({ _count: { ...zeroRefs._count, voucherLines: 5 } }),
        findMany: jest.fn().mockResolvedValue([{ id: "ledger-1", parentId: "group-1", controlPurpose: "general_asset", purposeOverride: false }]),
        update: jest.fn(({ where, data }: any) => Promise.resolve({ id: where.id, ...data }))
      },
      auditLog: { create: jest.fn() }
    };
    prisma.$transaction.mockImplementation((callback: any) => callback(tx));

    await service.update({ sub: "user-1", companyId: "company-1", perms: ["masters.write"] } as any, group.id, { controlPurpose: "bank" } as any);

    expect(tx.chartOfAccount.update).toHaveBeenCalledWith({
      where: { id: "ledger-1" }, data: { controlPurpose: "general_asset", purposeOverride: true }
    });
    expect(tx.chartOfAccount.update).toHaveBeenCalledWith({
      where: { id: group.id }, data: expect.objectContaining({ controlPurpose: "bank", purposeOverride: true })
    });
  });

  it("rejects moving an account under one of its descendants", async () => {
    prisma.$transaction.mockImplementation(async (callback: any) => callback(prisma));
    prisma.chartOfAccount.findFirst
      .mockResolvedValueOnce({ id: "child", companyId: "company-1", parentId: null, type: "asset", isGroup: false })
      .mockResolvedValueOnce({ id: "parent", companyId: "company-1", type: "asset", isGroup: true, parentId: "child", level: 0 });

    await expect(
      service.update({ companyId: "company-1" } as any, "child", {
        parentId: "parent",
        type: "asset",
        isGroup: false,
        isActive: true
      } as any)
    ).rejects.toThrow("Account cannot be moved under one of its descendants");
  });

  it("prevents removing a group that still has child accounts", async () => {
    prisma.chartOfAccount.findFirst.mockResolvedValue({
      id: "group-1",
      companyId: "company-1",
      _count: { children: 1, voucherLines: 0, incomeItems: 0, expenseItems: 0, inputTaxCodes: 0, outputTaxCodes: 0, bankAccounts: 0, partyReceivables: 0, partyPayables: 0, invoices: 0, billSundries: 0, invoiceSundries: 0, quotationSundries: 0, salesOrderSundries: 0, purchaseOrderSundries: 0 }
    });

    await expect(service.remove({ companyId: "company-1" } as any, "group-1")).rejects.toThrow(
      "Remove or move child accounts before removing this group"
    );
  });

  it("deactivates referenced accounts and restores them when needed", async () => {
    prisma.chartOfAccount.findFirst.mockResolvedValue({
      id: "ledger-1",
      companyId: "company-1",
      _count: { children: 0, voucherLines: 2, incomeItems: 0, expenseItems: 0, inputTaxCodes: 0, outputTaxCodes: 0, bankAccounts: 0, partyReceivables: 0, partyPayables: 0, invoices: 0, billSundries: 0, invoiceSundries: 0, quotationSundries: 0, salesOrderSundries: 0, purchaseOrderSundries: 0 }
    });

    await service.remove({ companyId: "company-1" } as any, "ledger-1");
    expect(prisma.chartOfAccount.update).toHaveBeenCalledWith({
      where: { id: "ledger-1" },
      data: { isActive: false }
    });

    prisma.chartOfAccount.findFirst.mockResolvedValue({ id: "ledger-1", companyId: "company-1" });
    await service.restore({ companyId: "company-1" } as any, "ledger-1");
    expect(prisma.chartOfAccount.update).toHaveBeenLastCalledWith({
      where: { id: "ledger-1" },
      data: { isActive: true }
    });
  });
});
