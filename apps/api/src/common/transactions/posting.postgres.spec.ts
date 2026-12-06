import { Prisma } from "@prisma/client";
import type { AuthUser } from "../auth/auth.types";
import { PrismaService } from "../prisma/prisma.service";
import { InvoicesService } from "../../modules/invoices/invoices.service";
import { InventoryService } from "../../modules/inventory/inventory.service";
import { VouchersService } from "../../modules/vouchers/vouchers.service";
import { PdfService } from "../../modules/pdf/pdf.service";

const enabled = process.env.LEKHALY_TX_TEST_DB === "1";
const run = enabled ? describe : describe.skip;

run("Transaction posting on PostgreSQL", () => {
  jest.setTimeout(30_000);
  const date = new Date("2026-12-06T00:00:00.000Z");
  let db: PrismaService;
  let invoices: InvoicesService;
  let vouchers: VouchersService;
  let inventory: InventoryService;
  let user: AuthUser;
  let customerId: string;
  let vendorId: string;
  let receivableId: string;
  let payableId: string;
  let expenseId: string;
  let itemId: string;
  let goodsId: string;
  let vatId: string;
  let fiscalId: string;

  beforeAll(async () => {
    const connection = new URL(process.env.DATABASE_URL!);
    if (!["localhost", "127.0.0.1"].includes(connection.hostname) || connection.pathname !== "/lekhaly_tx_verify") {
      throw new Error("Use the dedicated local transaction verification database");
    }
    db = new PrismaService();
    await db.$connect();
    inventory = new InventoryService(db);
    invoices = new InvoicesService(db, inventory);
    vouchers = new VouchersService(db, inventory);
    const company = await db.company.create({ data: { name: "Posting test company", address: "Test billing address", vatNumber: "123456789" } });
    const author = await db.user.create({ data: { companyId: company.id, email: "posting-test@example.invalid", passwordHash: "fixture" } });
    user = { sub: author.id, companyId: company.id } as AuthUser;
    const fiscal = await db.fiscalSession.create({
      data: { companyId: company.id, name: "Test fiscal session", startDate: new Date("2026-07-01"), endDate: new Date("2027-06-30") }
    });
    fiscalId = fiscal.id;
    await db.company.update({ where: { id: company.id }, data: { activeFiscalSessionId: fiscal.id } });
    await db.inventorySettings.create({ data: { companyId: company.id } });
    const account = (code: string, name: string, type: "asset" | "expense" | "income" | "liability") =>
      db.chartOfAccount.create({ data: { companyId: company.id, code, name, type, isPostable: true } });
    const [ar, ap, expense, income, inputTax, outputTax] = await Promise.all([
      account("1121", "Receivable", "asset"), account("3111", "Payable", "liability"),
      account("5110", "Cost of Goods Sold", "expense"), account("4000", "Revenue", "income"),
      account("1110", "Input VAT", "asset"), account("2111", "Output VAT", "liability"),
      account("1130", "Inventory", "asset")
    ]);
    receivableId = ar.id;
    payableId = ap.id;
    expenseId = expense.id;
    const [customer, vendor, service, goods, tax] = await Promise.all([
      db.party.create({ data: {
        companyId: company.id, type: "customer", name: "Customer <print>", address: "Customer address", receivableAccountId: ar.id
      } }),
      db.party.create({ data: {
        companyId: company.id, type: "supplier", name: "Supplier", address: "Supplier address", vatNumber: "987654321", payableAccountId: ap.id
      } }),
      db.item.create({ data: { companyId: company.id, name: "Service", type: "services", unit: "hour", incomeAccountId: income.id, expenseAccountId: expense.id } }),
      db.item.create({ data: { companyId: company.id, name: "Goods", type: "goods", unit: "each", incomeAccountId: income.id, expenseAccountId: expense.id } }),
      db.taxCode.create({ data: { companyId: company.id, name: "Test VAT", rate: 13, inputTaxAccountId: inputTax.id, outputTaxAccountId: outputTax.id } })
    ]);
    customerId = customer.id;
    vendorId = vendor.id;
    itemId = service.id;
    goodsId = goods.id;
    vatId = tax.id;
  });

  afterAll(async () => {
    if (db) await db.onModuleDestroy();
  });

  async function assertBalanced(voucherId: string) {
    const totals = await db.voucherLine.aggregate({ where: { voucherId }, _sum: { debit: true, credit: true } });
    expect(totals._sum.debit?.equals(totals._sum.credit ?? 0)).toBe(true);
  }

  it("posts a taxable service invoice once and serializes two competing sales returns", async () => {
    const created = await invoices.createDraft(user, {
      type: "sales", date, partyId: customerId, receivableAccountId: receivableId,
      items: [{ itemId, qty: 3, rate: 10, taxCodeId: vatId }]
    });
    expect(created.status).toBe("draft");
    expect(created.voucherId).toBeNull();
    const [first, replay] = await Promise.all([invoices.post(user, created.id), invoices.post(user, created.id)]);
    expect(first.voucherId).toBe(replay.voucherId);
    expect(first.total.toFixed(2)).toBe("33.90");
    await assertBalanced(first.voucherId!);
    const original = await invoices.getById(user, created.id);
    const input = {
      type: "sales_return" as const, date, partyId: customerId, receivableAccountId: receivableId,
      originalInvoiceId: first.id, returnReason: "Customer service credit", returnStockMode: "financial_only" as const,
      items: [{ originalLineId: original.items[0].id, itemId, qty: 2, rate: 900 }]
    };
    const [draftOne, draftTwo] = await Promise.all([invoices.createDraft(user, input), invoices.createDraft(user, input)]);
    const results = await Promise.allSettled([invoices.post(user, draftOne.id), invoices.post(user, draftTwo.id)]);
    const posted = results.filter((result) => result.status === "fulfilled");
    expect(posted).toHaveLength(1);
    expect(results.find((result) => result.status === "rejected")).toEqual(expect.objectContaining({
      reason: expect.objectContaining({ message: expect.stringContaining("remaining 1") })
    }));
    const credit = posted[0].value;
    expect(credit.total.toFixed(2)).toBe("22.60");
    expect(credit.voucherId).toBeTruthy();
    await assertBalanced(credit.voucherId!);
    expect(await db.stockLedger.count({ where: { voucherId: credit.voucherId! } })).toBe(0);
    await db.party.update({ where: { id: customerId }, data: { name: "Changed customer" } });
    const { html } = await new PdfService(db).printInvoice(user, credit.id);
    expect(html).toContain("Credit Note");
    expect(html).toContain("Customer &lt;print&gt;");
    expect(html).toContain("Customer service credit");
    expect(html).not.toContain("Changed customer");
    await expect(invoices.void(user, first.id)).rejects.toThrow("linked sales returns");
  });

  it("rolls back posting and sequence assignment when the fiscal session is locked", async () => {
    const draft = await invoices.createDraft(user, {
      type: "sales", date, partyId: customerId, receivableAccountId: receivableId,
      items: [{ itemId, qty: 1, rate: 20, taxCodeIds: [] }]
    });
    const locked = await db.fiscalSession.update({ where: { id: fiscalId }, data: { isLocked: true } });
    try {
      await expect(invoices.post(user, draft.id)).rejects.toThrow("unlocked active fiscal session");
      expect((await db.invoice.findUniqueOrThrow({ where: { id: draft.id } })).voucherId).toBeNull();
      expect((await db.fiscalSession.findUniqueOrThrow({ where: { id: fiscalId } })).nextInvoiceNumber).toBe(locked.nextInvoiceNumber);
    } finally {
      await db.fiscalSession.update({ where: { id: fiscalId }, data: { isLocked: false } });
    }
  });

  it("splits input VAT, prevents duplicate supplier invoices, and reverses only the original claim", async () => {
    const input = {
      voucherType: "purchase" as const, voucherDate: date, partyId: vendorId, vendorInvoiceNo: "VAT-PURCHASE-01", vendorInvoiceDate: date,
      lines: [
        { itemId, accountId: expenseId, qty: 2, debit: 100, taxCodeId: vatId, taxAmount: 13, inputVatRecoveryPercent: 50 },
        { partyId: vendorId, accountId: payableId, credit: 113 }
      ]
    };
    const draft = await vouchers.createDraft(user, input) as { id: string };
    await vouchers.post(user, draft.id);
    const source = await db.voucherLine.findFirstOrThrow({ where: { voucherId: draft.id, itemId } });
    expect(source.nonRecoverableVat?.toFixed(2)).toBe("6.50");
    expect(source.taxAmount.toFixed(2)).toBe("6.50");
    await assertBalanced(draft.id);

    const duplicate = await vouchers.createDraft(user, { ...input, vendorInvoiceNo: "vat-purchase-01" }) as { id: string };
    await expect(vouchers.post(user, duplicate.id)).rejects.toThrow("supplier invoice reference");
    const rejected = await db.voucher.findUniqueOrThrow({ where: { id: duplicate.id } });
    expect(rejected.status).toBe("draft");
    expect(rejected.voucherNumber).toBeNull();

    const returnDraft = await vouchers.createDraft(user, {
      voucherType: "purchase_return", originalPurchaseId: draft.id, partyId: vendorId, voucherDate: date,
      returnStockMode: "financial_only", returnReason: "Partial service refund",
      supplierCreditNoteNo: "SUPPLIER-CN-01", supplierCreditNoteDate: date,
      lines: [{ itemId, originalLineId: source.id, accountId: expenseId, qty: 1 }]
    }) as { id: string };
    await vouchers.post(user, returnDraft.id);
    const reverseTax = await db.voucherLine.findFirstOrThrow({
      where: { voucherId: returnDraft.id, taxCodeId: vatId, itemId: null, credit: { gt: 0 } }
    });
    expect(reverseTax.credit.toFixed(2)).toBe("3.25");
    await assertBalanced(returnDraft.id);
  });

  it("posts a receipt-backed purchase and dispatch-backed sale without repeating stock movements", async () => {
    const receipt = await inventory.postGoodsReceipt(user, {
      supplierId: vendorId, date, lines: [{ itemId: goodsId, qty: 4, rate: 20 }]
    });
    const purchase = await vouchers.createDraft(user, {
      voucherType: "purchase", voucherDate: date, partyId: vendorId, goodsReceiptId: receipt.receiptId,
      purchaseDocumentKind: "alternative", referenceNo: "GOODS-01",
      lines: [
        { itemId: goodsId, accountId: expenseId, qty: 4, debit: 80 },
        { accountId: payableId, partyId: vendorId, credit: 80 }
      ]
    }) as { id: string };
    await vouchers.post(user, purchase.id);
    expect(await db.stockLedger.count({ where: { itemId: goodsId } })).toBe(1);
    await assertBalanced(purchase.id);
    const dispatch = await inventory.postStockDispatch(user, {
      customerId, date, lines: [{ itemId: goodsId, qty: 2 }]
    });
    const sale = await invoices.createDraft(user, {
      type: "sales", date, partyId: customerId, stockDispatchId: dispatch.dispatchId, receivableAccountId: receivableId,
      items: [{ itemId: goodsId, qty: 2, rate: 40 }]
    });
    const result = await invoices.post(user, sale.id);
    expect(await db.stockLedger.count({ where: { itemId: goodsId } })).toBe(2);
    expect(result.voucherId).toBeTruthy();
    const costLine = await db.voucherLine.findFirstOrThrow({ where: { voucherId: result.voucherId!, description: "Cost of goods sold" } });
    expect(new Prisma.Decimal(costLine.debit).toFixed(2)).toBe("40.00");
    await assertBalanced(result.voucherId!);
  });
});
