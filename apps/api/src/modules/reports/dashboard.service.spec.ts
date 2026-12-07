import { Prisma } from "@prisma/client";
import { DashboardService } from "./dashboard.service";

describe("DashboardService account balances", () => {
  it("calculates overdue receivables from each invoice's allocated outstanding balance", async () => {
    const prisma: any = {
      invoice: { findMany: jest.fn().mockResolvedValue([
        { partyId: "customer-a", voucherId: "settled", total: new Prisma.Decimal(100) },
        { partyId: "customer-a", voucherId: "partial", total: new Prisma.Decimal(200) },
        { partyId: "customer-b", voucherId: "unpaid", total: new Prisma.Decimal(80) },
        { partyId: "customer-b", voucherId: null, total: new Prisma.Decimal(60) }
      ]) },
      voucherSettlementAllocation: { groupBy: jest.fn().mockResolvedValue([
        { targetVoucherId: "settled", _sum: { amount: new Prisma.Decimal(100) } },
        { targetVoucherId: "partial", _sum: { amount: new Prisma.Decimal(125) } }
      ]) },
      party: { findMany: jest.fn().mockResolvedValue([
        { id: "customer-a", name: "Customer A" }, { id: "customer-b", name: "Customer B" }
      ]) }
    };
    const service = new DashboardService(prisma);
    const result = await (service as any).getOverdueReceivables("company-1", new Date("2026-12-01T00:00:00.000Z"));

    expect(result.overdueReceivables.toNumber()).toBe(215);
    expect(result.overdueCustomers).toEqual([
      { partyId: "customer-b", name: "Customer B", amount: 140 },
      { partyId: "customer-a", name: "Customer A", amount: 75 }
    ]);
    expect(prisma.voucherSettlementAllocation.groupBy).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ companyId: "company-1", targetVoucherId: { in: ["settled", "partial", "unpaid"] } })
    }));
  });

  it("measures linked receivables and payables without counting other assets or liabilities", async () => {
    const prisma: any = {
      voucherLine: {
        findMany: jest.fn().mockResolvedValue([
          { accountId: "ar", partyId: "customer-debtor", account: { type: "asset", code: "1121" }, debit: new Prisma.Decimal(120), credit: new Prisma.Decimal(20) },
          { accountId: "ap", partyId: "vendor-creditor", account: { type: "liability", code: "3111" }, debit: new Prisma.Decimal(15), credit: new Prisma.Decimal(100) },
          { accountId: "ar", partyId: "customer-creditor", account: { type: "asset", code: "1121" }, debit: new Prisma.Decimal(10), credit: new Prisma.Decimal(40) },
          { accountId: "ap", partyId: "vendor-debtor", account: { type: "liability", code: "3111" }, debit: new Prisma.Decimal(55), credit: new Prisma.Decimal(15) },
          { accountId: "cash", account: { type: "asset", code: "1111" }, debit: new Prisma.Decimal(60), credit: new Prisma.Decimal(0) },
          { accountId: "vat-receivable", account: { type: "asset", code: "1122" }, debit: new Prisma.Decimal(50), credit: new Prisma.Decimal(0) },
          { accountId: "vat-payable", account: { type: "liability", code: "3112" }, debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(40) }
        ])
      }
    };
    const service = new DashboardService(prisma);
    const controlAccounts = { receivables: new Set(["ar"]), payables: new Set(["ap"]) };

    const balances = await (service as any).getCurrentBalances("company-1", controlAccounts);

    expect(balances.receivables.toNumber()).toBe(140);
    expect(balances.payables.toNumber()).toBe(115);
    expect(balances.cashAtHand.toNumber()).toBe(60);
  });

  it("includes invoice and customer references in recent activity", async () => {
    const zero = new Prisma.Decimal(0);
    const prisma: any = {
      company: { findUnique: jest.fn().mockResolvedValue({ id: "company-1" }) },
      voucher: {
        findMany: jest.fn().mockResolvedValue([{
          id: "voucher-1",
          voucherType: "sales_invoice",
          voucherNumber: "INV-001",
          voucherDate: new Date("2026-01-01"),
          partyId: "customer-1",
          party: { name: "Customer One" },
          invoice: { id: "invoice-1", invoiceNo: "INV-001" },
          lines: [{ debit: new Prisma.Decimal(100), credit: zero }]
        }])
      },
      invoice: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { total: zero } }),
        findMany: jest.fn().mockResolvedValue([])
      },
      voucherLine: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { debit: zero, credit: zero } }),
        findMany: jest.fn()
      }
    };
    const service = new DashboardService(prisma);
    const summary = { revenue: zero, expenses: zero, receivables: zero, payables: zero, cash: zero };
    jest.spyOn(service as any, "getControlAccountIds").mockResolvedValue({
      receivables: new Set<string>(),
      payables: new Set<string>()
    });
    jest.spyOn(service as any, "getPeriodSummary").mockResolvedValue(summary);
    jest.spyOn(service as any, "getCurrentBalances").mockResolvedValue({
      receivables: zero,
      payables: zero,
      cashAtHand: zero
    });

    const stats = await service.getStats("company-1", "AD");

    expect(stats.recentActivity[0]).toMatchObject({
      invoiceId: "invoice-1",
      invoiceNumber: "INV-001",
      partyId: "customer-1"
    });
  });
});
