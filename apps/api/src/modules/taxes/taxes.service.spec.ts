import { Prisma } from "@prisma/client";
import type { AuthUser } from "../../common/auth/auth.types";
import { TaxesService } from "./taxes.service";

describe("TaxesService", () => {
  let service: TaxesService;
  let prisma: any;
  const user = { sub: "user-1", companyId: "company-1" } as AuthUser;

  beforeEach(() => {
    prisma = {
      taxCode: { findMany: jest.fn(), findFirst: jest.fn(), create: jest.fn(), update: jest.fn() },
      vatRegisterLine: { findMany: jest.fn().mockResolvedValue([]) },
      voucherLine: { findMany: jest.fn() }
    };
    service = new TaxesService(prisma);
  });

  it("creates requested TDS rules as active", async () => {
    prisma.company = { findFirst: jest.fn().mockResolvedValue({ tdsEnabled: true }) };
    prisma.chartOfAccount = {
      findMany: jest.fn().mockResolvedValue([{ id: "tds-payable", type: "liability" }])
    };
    prisma.withholdingTaxRule = {
      create: jest.fn().mockResolvedValue({ id: "rule-1", isActive: true })
    };

    await service.saveWithholdingRule(user, {
      code: "TDS-SERVICE",
      name: "Service fee",
      appliesTo: "payment",
      direction: "withheld_by_company",
      calculationBase: "net_before_vat",
      rate: 10,
      threshold: 0,
      effectiveFrom: new Date("2026-12-30"),
      payableAccountId: "tds-payable",
      isActive: true
    });

    expect(prisma.withholdingTaxRule.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ companyId: "company-1", isActive: true })
    });
  });

  it("builds VAT summary", async () => {
    prisma.voucherLine.findMany.mockResolvedValue([
      {
        voucherId: "v-1",
        voucher: { voucherDate: new Date() },
        partyId: null,
        debit: new Prisma.Decimal(0),
        credit: new Prisma.Decimal(100),
        taxAmount: new Prisma.Decimal(13),
        taxCodeId: "tax-1"
      },
      {
        voucherId: "v-2",
        voucher: { voucherDate: new Date() },
        partyId: null,
        debit: new Prisma.Decimal(100),
        credit: new Prisma.Decimal(0),
        taxAmount: new Prisma.Decimal(10),
        taxCodeId: "tax-2"
      }
    ]);

    const summary = await service.vatSummary(user, undefined, undefined);
    expect(summary.totalSalesVat.toString()).toBe("13");
    expect(summary.totalPurchaseVat.toString()).toBe("10");
    expect(summary.netVat.toString()).toBe("3");
  });

  it("reserves a partial TDS remittance and posts it through the voucher engine", async () => {
    const source = {
      id: "withholding-line", companyId: "company-1", accountId: "tds-payable", debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(100),
      withholdingDirectionSnapshot: "withheld_by_company", withholdingRule: { direction: "withheld_by_company", payableAccountId: "tds-payable" }
    };
    const tx: any = {
      $queryRaw: jest.fn(),
      bankAccount: { findFirst: jest.fn().mockResolvedValue({ id: "bank-account", accountId: "bank-ledger", account: { id: "bank-ledger", isActive: true, isPostable: true, type: "asset", controlPurpose: "bank" } }) },
      voucherLine: { findMany: jest.fn().mockResolvedValue([source]) },
      tdsRemittanceAllocation: { aggregate: jest.fn().mockResolvedValue({ _sum: { amount: null } }) },
      tdsRemittance: { create: jest.fn().mockResolvedValue({ id: "remittance-1", amount: new Prisma.Decimal(40), allocations: [
        { withholdingVoucherLineId: "withholding-line", amount: new Prisma.Decimal(40) }
      ] }) }
    };
    prisma.$transaction = jest.fn(async (callback: (db: any) => Promise<any>) => callback(tx));
    prisma.tdsRemittance = { findFirst: jest.fn().mockResolvedValueOnce(null).mockResolvedValue({
      id: "remittance-1", status: "draft", amount: new Prisma.Decimal(40), bankAccountId: "bank-account",
      remittanceDate: new Date("2026-12-20"), remittanceDateBs: null,
      allocations: [{ withholdingVoucherLineId: "withholding-line", amount: new Prisma.Decimal(40) }]
    }) };
    prisma.bankAccount = { findFirst: jest.fn().mockResolvedValue({ accountId: "bank-ledger" }) };
    prisma.voucherLine.findMany.mockResolvedValue([source]);
    prisma.tdsRemittance.update = jest.fn().mockResolvedValue({ id: "remittance-1", status: "posted" });
    const vouchers: any = {
      createDraft: jest.fn().mockResolvedValue({ id: "voucher-1" }),
      post: jest.fn().mockResolvedValue({ id: "voucher-1", status: "posted" })
    };
    service = new TaxesService(prisma, vouchers);
    await service.createTdsRemittance(user, {
      reference: "BANK-001", remittanceDate: new Date("2026-12-20"), bankAccountId: "bank-account",
      allocations: [{ withholdingVoucherLineId: "withholding-line", amount: 40 }]
    });
    expect(vouchers.createDraft).toHaveBeenCalledWith(user, expect.objectContaining({
      voucherType: "payment", lines: [
        expect.objectContaining({ accountId: "tds-payable", debit: 40 }),
        expect.objectContaining({ accountId: "bank-ledger", credit: 40 })
      ]
    }), "tds-remittance:remittance-1:draft");
    expect(vouchers.post).toHaveBeenCalledWith(user, "voucher-1", "tds-remittance:remittance-1:post");
    expect(prisma.tdsRemittance.update).toHaveBeenCalledWith(expect.objectContaining({ data: { status: "posted" } }));
  });

  it("combines recorded VAT and signed legacy returns without including generated VAT posting lines", async () => {
    const date = new Date();
    const vat = new Prisma.Decimal(13);
    const line = {
      voucherId: "legacy-return", voucher: { voucherDate: date, voucherType: "sales_return" },
      debit: new Prisma.Decimal(100), credit: new Prisma.Decimal(0), taxAmount: vat, taxCodeId: "vat"
    };
    prisma.vatRegisterLine.findMany.mockResolvedValue([
      { voucherId: "new-invoice", date, type: "sales", vatAmount: vat.mul(2) }
    ]);
    prisma.voucherLine.findMany.mockResolvedValue([
      line,
      { ...line, debit: vat, description: "Output VAT" }
    ]);
    const result = await service.vatSummary(user);
    expect(result.totalSalesVat.toString()).toBe("13");
    expect(prisma.voucherLine.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ voucher: expect.objectContaining({ vatRegisterLines: { none: { companyId: user.companyId } } }) })
    }));
  });
});
