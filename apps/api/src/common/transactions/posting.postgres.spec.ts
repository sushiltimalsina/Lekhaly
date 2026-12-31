import { CoaControlPurpose, Prisma } from "@prisma/client";
import { execFileSync } from "node:child_process";
import * as XLSX from "xlsx";
import { buildTaxSummaryExportRows } from "../../../../../packages/ui/src/components/ui/tax-summary-export-rows";
import type { AuthUser } from "../auth/auth.types";
import { PrismaService } from "../prisma/prisma.service";
import { InvoicesService } from "../../modules/invoices/invoices.service";
import { InventoryService } from "../../modules/inventory/inventory.service";
import { VouchersService } from "../../modules/vouchers/vouchers.service";
import { SalesOrdersService } from "../../modules/sales-orders/sales-orders.service";
import { PurchaseOrdersService } from "../../modules/purchase-orders/purchase-orders.service";
import { PdfService } from "../../modules/pdf/pdf.service";
import { ReportsService } from "../../modules/reports/reports.service";
import { PurchaseReportsService } from "../../modules/reports/purchase-reports.service";
import { SalesReportsService } from "../../modules/reports/sales-reports.service";
import { VatReconciliationReportService } from "../../modules/reports/vat-reconciliation-report.service";
import { OperationsReportsController } from "../../modules/reports/operations-reports.controller";
import { localDateLabel } from "../../modules/reports/reporting-period";
import { TaxesService } from "../../modules/taxes/taxes.service";
import { TaxesController } from "../../modules/taxes/taxes.controller";
import { DashboardService } from "../../modules/reports/dashboard.service";
import { ItemsService } from "../../modules/items/items.service";
import { PartiesService } from "../../modules/parties/parties.service";
import { QuotationsService } from "../../modules/quotations/quotations.service";
import { AccountsService } from "../../modules/accounts/accounts.service";
import { CoaSeederService } from "../../modules/accounts/coa-seeder.service";
import { AuthService } from "../../modules/auth/auth.service";
import { Test } from "@nestjs/testing";
import { INestApplication } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import request from "supertest";
import { AppModule } from "../../app.module";

function exportedPdfText(contentBase64: string) {
  const script = [
    "const { PDFParse } = require(process.argv[1]);",
    "const parser = new PDFParse({ data: require('node:fs').readFileSync(0) });",
    "parser.getText().then(result => process.stdout.write(result.text)).finally(() => parser.destroy());"
  ].join("\n");
  return execFileSync(process.execPath, ["-e", script, require.resolve("pdf-parse")], {
    input: Buffer.from(contentBase64, "base64"), encoding: "utf8", timeout: 40_000
  });
}

const enabled = process.env.LEKHALY_TX_TEST_DB === "1";
const run = enabled ? describe : describe.skip;

run("Transaction posting on PostgreSQL", () => {
  jest.setTimeout(30_000);
  const date = new Date("2026-12-06T00:00:00.000Z");
  let db: PrismaService;
  let invoices: InvoicesService;
  let vouchers: VouchersService;
  let salesOrders: SalesOrdersService;
  let purchaseOrders: PurchaseOrdersService;
  let quotations: QuotationsService;
  let inventory: InventoryService;
  let user: AuthUser;
  let customerId: string;
  let vendorId: string;
  let receivableId: string;
  let payableId: string;
  let customerAdvanceId: string;
  let supplierAdvanceId: string;
  let openingEquityId: string;
  let openingAdjustmentId: string;
  let cashId: string;
  let bankId: string;
  let expenseId: string;
  let itemId: string;
  let goodsId: string;
  let vatId: string;
  let paymentMethodId: string;
  let fiscalId: string;

  beforeAll(async () => {
    const connection = new URL(process.env.DATABASE_URL!);
    const expectedDatabase = process.env.LEKHALY_TX_TEST_DATABASE_NAME ?? "lekhaly_tx_verify";
    if (!["localhost", "127.0.0.1"].includes(connection.hostname) || connection.pathname !== `/${expectedDatabase}` ||
        !/^lekhaly_(tx|settlement)_[a-z0-9_]+$/.test(expectedDatabase)) {
      throw new Error("Use an explicitly named disposable local transaction verification database");
    }
    db = new PrismaService();
    await db.$connect();
    const fs = require("node:fs") as typeof import("node:fs");
    const path = require("node:path") as typeof import("node:path");
    const descriptorMigration = fs.readFileSync(path.resolve(process.cwd(), "prisma/migrations/20261207210000_item_invoice_descriptors/migration.sql"), "utf8")
      .replace(/--.*$/gm, "").trim().replace(/;$/, "");
    await db.$executeRawUnsafe(descriptorMigration);
    const customsMigration = fs.readFileSync(path.resolve(process.cwd(), "prisma/migrations/20261208090000_purchase_customs_declaration/migration.sql"), "utf8")
      .replace(/--.*$/gm, "").trim().replace(/;$/, "");
    await db.$executeRawUnsafe(customsMigration);
    const controlPurposeColumn = await db.$queryRaw<Array<{ exists: boolean }>>`
      SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'ChartOfAccount' AND column_name = 'controlPurpose') AS exists
    `;
    if (!controlPurposeColumn[0]?.exists) {
      const partyControlPurposeMigration = fs.readFileSync(path.resolve(process.cwd(), "prisma/migrations/20261208100000_party_control_account_purpose/migration.sql"), "utf8")
        .replace(/--.*$/gm, "").trim().replace(/;$/, "");
      await db.$executeRawUnsafe(partyControlPurposeMigration);
    }
    const openingDetailTable = await db.$queryRaw<Array<{ exists: boolean }>>`
      SELECT to_regclass('"PartyOpeningBalanceDetail"') IS NOT NULL AS exists
    `;
    if (!openingDetailTable[0]?.exists) {
      const openingDetailMigration = fs.readFileSync(path.resolve(process.cwd(), "prisma/migrations/20261208190000_party_opening_balance_details/migration.sql"), "utf8")
        .replace(/--.*$/gm, "").trim().replace(/;$/, "");
      await db.$executeRawUnsafe(openingDetailMigration);
    }
    const advanceApplicationTable = await db.$queryRaw<Array<{ exists: boolean }>>`
      SELECT to_regclass('"PartyAdvanceApplication"') IS NOT NULL AS exists
    `;
    if (!advanceApplicationTable[0]?.exists) {
      const advanceApplicationMigration = fs.readFileSync(path.resolve(process.cwd(), "prisma/migrations/20261208200000_party_advance_application/migration.sql"), "utf8")
        .replace(/--.*$/gm, "").trim().replace(/;$/, "");
      await db.$executeRawUnsafe(advanceApplicationMigration);
    }
    inventory = new InventoryService(db);
    invoices = new InvoicesService(db, inventory);
    vouchers = new VouchersService(db, inventory);
    salesOrders = new SalesOrdersService(db, invoices);
    purchaseOrders = new PurchaseOrdersService(db, vouchers);
    quotations = new QuotationsService(db);
    const company = await db.company.create({ data: {
      name: "Posting test company", address: "Test billing address", panNumber: "123456789", vatNumber: "123456789",
      taxRegistrationStatus: "vat_registered", vatEffectiveDate: new Date("2026-01-01T00:00:00.000Z")
    } });
    const author = await db.user.create({ data: { companyId: company.id, email: "posting-test@example.invalid", passwordHash: "fixture" } });
    user = { sub: author.id, companyId: company.id } as AuthUser;
    const fiscal = await db.fiscalSession.create({
      data: { companyId: company.id, name: "Test fiscal session", startDate: new Date("2026-07-01"), endDate: new Date("2027-06-30") }
    });
    fiscalId = fiscal.id;
    await db.company.update({ where: { id: company.id }, data: { activeFiscalSessionId: fiscal.id } });
    await db.inventorySettings.create({ data: { companyId: company.id } });
    const account = (code: string, name: string, type: "asset" | "expense" | "income" | "liability" | "equity", controlPurpose: CoaControlPurpose = "general") =>
      db.chartOfAccount.create({ data: {
        companyId: company.id, code, name, type, isPostable: true,
        controlPurpose: code === "1121" ? "trade_receivable" : code === "3111" ? "trade_payable" : controlPurpose
      } });
    const [ar, ap, expense, income, inputTax, outputTax, cash, bank, customerAdvance, supplierAdvance, equity, openingAdjustment] = await Promise.all([
      account("1121", "Receivable", "asset"), account("3111", "Payable", "liability"),
      account("5110", "Cost of Goods Sold", "expense"), account("4000", "Revenue", "income"),
      account("1110", "Input VAT", "asset"), account("2111", "Output VAT", "liability"),
      account("1130", "Inventory", "asset"), account("1010", "Cash", "asset"), account("1020", "Bank", "asset"),
      account("2120", "Customer Advances", "liability", "customer_advance"),
      account("1140", "Supplier Advances", "asset", "supplier_advance"),
      account("3100", "Opening Equity", "equity"),
      account("3990", "Opening Balance Adjustment", "equity", "opening_balance_adjustment")
    ]);
    receivableId = ar.id;
    payableId = ap.id;
    customerAdvanceId = customerAdvance.id;
    supplierAdvanceId = supplierAdvance.id;
    openingEquityId = equity.id;
    openingAdjustmentId = openingAdjustment.id;
    await db.company.update({ where: { id: company.id }, data: { openingBalanceAdjustmentAccountId: openingAdjustment.id } });
    cashId = cash.id;
    bankId = bank.id;
    await db.bankAccount.create({ data: { companyId: company.id, accountId: bank.id, bankName: "Test Bank" } });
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
    paymentMethodId = (await db.paymentMethod.create({ data: { companyId: company.id, name: "Credit" } })).id;
  });

  afterAll(async () => {
    if (db) await db.onModuleDestroy();
  });

  beforeEach(async () => {
    await db.company.update({ where: { id: user.companyId }, data: {
      taxRegistrationStatus: "unknown", vatNumber: null, address: "Test billing address",
      openingBalanceAdjustmentAccountId: openingAdjustmentId
    } });
    await db.party.updateMany({ where: { id: { in: [customerId, vendorId] } }, data: { address: "Party test address" } });
  });

  async function assertBalanced(voucherId: string) {
    const totals = await db.voucherLine.aggregate({ where: { voucherId }, _sum: { debit: true, credit: true } });
    expect(totals._sum.debit?.equals(totals._sum.credit ?? 0)).toBe(true);
  }

  it("runs the read-only existing-database item SKU migration preflight", async () => {
    const fs = require("node:fs") as typeof import("node:fs");
    const path = require("node:path") as typeof import("node:path");
    const sql = fs.readFileSync(path.resolve(process.cwd(), "prisma/preflight/duplicate-item-sku.sql"), "utf8");
    const duplicateGroups = await db.$queryRawUnsafe<Array<{ companyId: string; sku: string; duplicate_count: bigint }>>(sql);
    expect(duplicateGroups).toEqual([]);
  });

  it("persists statutory item descriptors through the item create and edit services", async () => {
    const service = new ItemsService(db, inventory);
    const created = await service.create(user, {
      name: "Descriptor API item", type: "goods", trackInventory: false,
      productType: "Office equipment", size: "Medium", model: "M-1", brand: "Lekhaly"
    });
    expect(created).toMatchObject({ productType: "Office equipment", size: "Medium", model: "M-1", brand: "Lekhaly" });
    const updated = await service.update(user, created.id, { productType: "Updated equipment", size: "Large", model: "M-2", brand: "Lekhaly Pro" });
    expect(updated).toMatchObject({ productType: "Updated equipment", size: "Large", model: "M-2", brand: "Lekhaly Pro" });
  });

  it("creates, updates, scopes and deletes normalized company registrations", async () => {
    const auth = new AuthService(db, {} as JwtService, {} as any, { seedNfrs: jest.fn().mockResolvedValue({ vatReceivable: null, vatPayable: null }) } as unknown as CoaSeederService, {} as any);
    const updatedCompany = await auth.updateCompany(user.sub, {
      panVat: "LEGACY-PAN-VAT-200", taxRegistrationStatus: "vat_registered", vatNumber: "123456789",
      tradeName: "Checkpoint Trading", website: "https://example.invalid", country: "Nepal"
    });
    expect(updatedCompany).toMatchObject({ taxRegistrationStatus: "vat_registered", vatNumber: "123456789", tradeName: "Checkpoint Trading", website: "https://example.invalid", country: "Nepal" });
    expect(await auth.getCompany(user.sub)).toMatchObject({
      panVatNumber: "LEGACY-PAN-VAT-200", taxRegistrationStatus: "vat_registered", vatNumber: "123456789",
      tradeName: "Checkpoint Trading", website: "https://example.invalid", country: "Nepal"
    });
    const otherCompany = await db.company.create({ data: { name: "Registration isolation company" } });
    const otherUser = await db.user.create({ data: {
      companyId: otherCompany.id, email: "registration-isolation@example.invalid", passwordHash: "fixture"
    } });
    const created = await auth.createCompanyRegistration(user.sub, {
      type: "municipal_business", name: "Local registration", number: "REG-DB-100",
      issuingAuthority: "Local authority", issuedAt: "2026-01-01T00:00:00.000Z", expiresAt: "2027-01-01T00:00:00.000Z"
    });
    expect(await auth.listCompanyRegistrations(user.sub)).toContainEqual(expect.objectContaining({
      id: created.id, companyId: user.companyId, type: "municipal_business", number: "REG-DB-100"
    }));
    expect(await auth.listCompanyRegistrations(otherUser.id)).toEqual([]);
    await expect(auth.createCompanyRegistration(user.sub, {
      type: "municipal_business", number: "REG-DB-100"
    })).rejects.toThrow("A registration with this type and number already exists");
    await expect(auth.updateCompanyRegistration(user.sub, created.id, {
      expiresAt: "2025-01-01T00:00:00.000Z"
    })).rejects.toThrow("Expiry date cannot precede issue date");
    const updated = await auth.updateCompanyRegistration(user.sub, created.id, { number: "REG-DB-101" });
    expect(updated.number).toBe("REG-DB-101");
    const profile = await auth.getCompany(user.sub) as unknown as { registrations: Array<{ id: string; number: string }> };
    expect(profile.registrations).toEqual([expect.objectContaining({ id: created.id, number: "REG-DB-101" })]);
    await auth.deleteCompanyRegistration(user.sub, created.id);
    expect(await auth.listCompanyRegistrations(user.sub)).toEqual([]);
    await auth.updateCompany(user.sub, { localRegistrationNumber: "LEGACY-DB-200" });
    expect(await auth.listCompanyRegistrations(user.sub)).toEqual([
      expect.objectContaining({ type: "municipal_business", number: "LEGACY-DB-200" })
    ]);
    await auth.updateCompany(user.sub, { localRegistrationNumber: null });
    expect(await auth.listCompanyRegistrations(user.sub)).toEqual([]);

    const testingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app: INestApplication = testingModule.createNestApplication();
    app.setGlobalPrefix("v1");
    await app.init();
    try {
      const jwt = app.get(JwtService);
      const writeToken = jwt.sign({ sub: user.sub, companyId: user.companyId, perms: ["masters.read", "masters.write"], step: "none", ver: 0 });
      const createdResponse = await request(app.getHttpServer())
        .post("/v1/auth/company/registrations")
        .set("Authorization", `Bearer ${writeToken}`)
        .send({ type: "company_other", number: "API-REG-1" });
      if (createdResponse.status !== 201) throw new Error(JSON.stringify({ status: createdResponse.status, body: createdResponse.body }));
      const registration = (createdResponse.body.data ?? createdResponse.body) as { id: string };
      const listedResponse = await request(app.getHttpServer()).get("/v1/auth/company/registrations")
        .set("Authorization", `Bearer ${writeToken}`).expect(200);
      expect(listedResponse.body.data ?? listedResponse.body).toEqual(
        expect.arrayContaining([expect.objectContaining({ id: registration.id, number: "API-REG-1" })])
      );
      await request(app.getHttpServer())
        .patch(`/v1/auth/company/registrations/${registration.id}`)
        .set("Authorization", `Bearer ${writeToken}`)
        .send({ number: "API-REG-2" })
        .expect(200);
      await request(app.getHttpServer())
        .delete(`/v1/auth/company/registrations/${registration.id}`)
        .set("Authorization", `Bearer ${writeToken}`)
        .expect(200);
      const readOnlyToken = jwt.sign({ sub: user.sub, companyId: user.companyId, perms: [], step: "none", ver: 0 });
      await request(app.getHttpServer()).get("/v1/auth/company/registrations")
        .set("Authorization", `Bearer ${readOnlyToken}`).expect(403);
      await request(app.getHttpServer()).post("/v1/auth/company/registrations")
        .set("Authorization", `Bearer ${readOnlyToken}`)
        .send({ type: "company_other", number: "API-REG-3" })
        .expect(403);
    } finally {
      await app.close();
    }
  });

  it("posts invoices to configured trade AR and excludes unrelated party-tagged journal lines from directory balances", async () => {
    const customReceivable = await db.chartOfAccount.create({ data: {
      companyId: user.companyId, code: "1125", name: "Custom Trade Receivables", type: "asset",
      controlPurpose: "trade_receivable", isPostable: true
    } });
    const parties = new PartiesService(db);
    const party = await parties.create(user, {
      name: "Dual role custom mapping", type: "both", address: "Customer address",
      receivableAccountId: customReceivable.id, payableAccountId: payableId
    } as any);
    const draft = await invoices.createDraft(user, {
      type: "sales", date, partyId: party.id, receivableAccountId: customReceivable.id, paymentMethodId,
      items: [{ itemId, qty: 2, rate: 65, taxCodeIds: [] }]
    });
    await invoices.post(user, draft.id);
    const invoice = await db.invoice.findUniqueOrThrow({ where: { id: draft.id }, select: { voucherId: true } });
    if (!invoice.voucherId) throw new Error("Posted invoice is missing its voucher");
    expect(await db.voucherLine.findFirst({ where: { voucherId: invoice.voucherId, accountId: customReceivable.id, partyId: party.id } })).toBeTruthy();

    const unrelatedJournal = await vouchers.createDraft(user, {
      voucherType: "journal", voucherDate: date,
      lines: [{ accountId: expenseId, partyId: party.id, debit: 25 }, { accountId: cashId, credit: 25 }]
    }) as { id: string };
    await vouchers.post(user, unrelatedJournal.id);

    const listed = await parties.list(user, { type: "customer", includeBalance: true, q: "Dual role custom mapping" });
    expect(listed).toHaveLength(1);
    expect(listed[0].type).toBe("both");
    expect(listed[0].tradeReceivableBalance.toFixed(2)).toBe("130.00");
    expect(listed[0].tradePayableBalance.toFixed(2)).toBe("0.00");
    expect(listed[0].netFinancialExposure.toFixed(2)).toBe("130.00");
  });

  it("deletes only company-owned invoice drafts", async () => {
    const draft = await invoices.createDraft(user, {
      type: "sales", date, partyId: customerId, paymentMethodId,
      items: [{ itemId, qty: 1, rate: 25 }]
    });
    expect(await invoices.deleteDraft(user, draft.id)).toEqual({ id: draft.id, deleted: true });
    expect(await db.invoice.findFirst({ where: { id: draft.id, companyId: user.companyId } })).toBeNull();

    const postedDraft = await invoices.createDraft(user, {
      type: "sales", date, partyId: customerId, paymentMethodId,
      items: [{ itemId, qty: 1, rate: 25 }]
    });
    await invoices.post(user, postedDraft.id);
    await expect(invoices.deleteDraft(user, postedDraft.id)).rejects.toThrow("Only draft invoices can be deleted");
  });

  it("capitalizes a landed cost once and reconciles the inventory layer to balanced GL", async () => {
    await db.chartOfAccount.create({
      data: { companyId: user.companyId, code: "1200", name: "Inventory Asset", type: "asset", isPostable: true }
    });
    const landedSupplier = await db.party.create({
      data: { companyId: user.companyId, type: "supplier", name: "Landed cost supplier", address: "Supplier address", payableAccountId: payableId }
    });
    const landedItem = await db.item.create({
      data: { companyId: user.companyId, name: "Landed cost test item", type: "goods", unit: "each", expenseAccountId: expenseId }
    });
    const receipt = await inventory.postGoodsReceipt(user, {
      supplierId: landedSupplier.id, date, lines: [{ itemId: landedItem.id, qty: 2, rate: 20 }]
    });
    const purchase = await vouchers.createDraft(user, {
      voucherType: "purchase", voucherDate: date, partyId: landedSupplier.id, goodsReceiptId: receipt.receiptId,
      paymentMethodId, purchaseDocumentKind: "alternative", referenceNo: "LANDED-COST-PURCHASE-01",
      customsDeclarationNo: "CUSTOMS-DECL-2026-01", customsDeclarationDate: date,
      lines: [
        { itemId: landedItem.id, accountId: expenseId, qty: 2, debit: 40 },
        { accountId: payableId, partyId: landedSupplier.id, credit: 40 }
      ]
    }) as { id: string };
    await vouchers.updateDraft(user, purchase.id, {
      customsDeclarationNo: "CUSTOMS-DECL-2026-EDITED", customsDeclarationDate: new Date("2026-12-05T00:00:00.000Z")
    });
    const declarationDraft = await vouchers.getById(user, purchase.id);
    expect(declarationDraft.customsDeclarationNo).toBe("CUSTOMS-DECL-2026-EDITED");
    expect(declarationDraft.customsDeclarationDate?.toISOString().slice(0, 10)).toBe("2026-12-05");
    await vouchers.post(user, purchase.id);
    const purchasePrint = (await new PdfService(db).printPurchase(user, purchase.id)).html;
    expect(purchasePrint).toContain("CUSTOMS-DECL-2026-EDITED");
    expect(purchasePrint).toContain("2026-12-05");
    const purchaseLine = await db.voucherLine.findFirstOrThrow({ where: { voucherId: purchase.id, itemId: landedItem.id } });
    const expense = await vouchers.createDraft(user, {
      voucherType: "journal", voucherDate: date,
      lines: [
        { accountId: expenseId, debit: 10 },
        { accountId: cashId, credit: 10 }
      ]
    }) as { id: string };
    await vouchers.post(user, expense.id);
    const receiptLine = await db.goodsReceiptLine.findFirstOrThrow({ where: { goodsReceiptId: receipt.receiptId, itemId: landedItem.id } });
    const sourceLedgerId = receiptLine.stockLedgerId;
    if (!sourceLedgerId) throw new Error("Goods receipt line is missing its stock-ledger link");
    const sourceLedger = await db.stockLedger.findUniqueOrThrow({ where: { id: sourceLedgerId } });

    const adjustment = await inventory.allocateLandedCost(user, {
      expenseVoucherId: expense.id,
      purchaseVoucherId: purchase.id,
      allocationMethod: "value",
      allocationLines: [{ purchaseVoucherLineId: purchaseLine.id, amount: 10 }]
    });
    expect(adjustment.allocatedAmount).toBe(10);
    await assertBalanced(adjustment.adjustmentVoucherId);
    const allocation = await db.landedCostAllocation.findFirstOrThrow({
      where: { expenseVoucherId: expense.id }, select: { createdAt: true }
    });
    const reportDate = localDateLabel(allocation.createdAt, "Asia/Kathmandu");
    const landedCostReport = await new PurchaseReportsService(db).run(user.companyId, "landed-cost", {
      from: reportDate, to: reportDate, partyId: landedSupplier.id, page: 1, pageSize: 1
    });
    expect(landedCostReport.rows).toEqual([expect.objectContaining({
      expenseVoucher: expect.objectContaining({ id: expense.id }),
      purchaseVoucherLine: expect.objectContaining({ id: purchaseLine.id })
    })]);
    expect(landedCostReport.totals).toMatchObject({ allocatedAmount: new Prisma.Decimal(10) });
    expect((await db.stockLedger.findUniqueOrThrow({ where: { id: sourceLedger.id } })).amount.toFixed(2)).toBe("50.00");
    const layer = await db.inventoryLayer.findFirstOrThrow({ where: { sourceLedgerId: sourceLedger.id } });
    expect(layer.totalCost.toFixed(2)).toBe("50.00");
    expect(layer.unitCost.toFixed(2)).toBe("25.00");
    await expect(inventory.allocateLandedCost(user, {
      expenseVoucherId: expense.id,
      purchaseVoucherId: purchase.id,
      allocationMethod: "value",
      allocationLines: [{ purchaseVoucherLineId: purchaseLine.id, amount: 1 }]
    })).rejects.toThrow("cannot exceed the expense voucher balance");

    const consumedItem = await db.item.create({
      data: { companyId: user.companyId, name: "Consumed landed cost item", type: "goods", unit: "each", expenseAccountId: expenseId }
    });
    const consumedReceipt = await inventory.postGoodsReceipt(user, {
      supplierId: landedSupplier.id, date, lines: [{ itemId: consumedItem.id, qty: 2, rate: 20 }]
    });
    const consumedPurchase = await vouchers.createDraft(user, {
      voucherType: "purchase", voucherDate: date, partyId: landedSupplier.id, goodsReceiptId: consumedReceipt.receiptId,
      paymentMethodId, purchaseDocumentKind: "alternative", referenceNo: "LANDED-COST-PURCHASE-02",
      lines: [
        { itemId: consumedItem.id, accountId: expenseId, qty: 2, debit: 40 },
        { accountId: payableId, partyId: landedSupplier.id, credit: 40 }
      ]
    }) as { id: string };
    await vouchers.post(user, consumedPurchase.id);
    const consumedLine = await db.voucherLine.findFirstOrThrow({ where: { voucherId: consumedPurchase.id, itemId: consumedItem.id } });
    const lateExpense = await vouchers.createDraft(user, {
      voucherType: "journal", voucherDate: date,
      lines: [{ accountId: expenseId, debit: 5 }, { accountId: cashId, credit: 5 }]
    }) as { id: string };
    await vouchers.post(user, lateExpense.id);
    await db.$transaction((tx) => inventory.consumeInventoryCost(tx, {
      companyId: user.companyId, itemId: consumedItem.id, qty: new Prisma.Decimal(1), costingMethod: "fifo"
    }));
    await expect(inventory.allocateLandedCost(user, {
      expenseVoucherId: lateExpense.id,
      purchaseVoucherId: consumedPurchase.id,
      allocationMethod: "value",
      allocationLines: [{ purchaseVoucherLineId: consumedLine.id, amount: 5 }]
    })).rejects.toThrow("before any of the received stock is consumed");
  });

  it("allocates one landed-cost invoice across multiple posted receipts linked to a purchase order", async () => {
    const supplier = await db.party.create({
      data: { companyId: user.companyId, type: "supplier", name: "Multi-receipt supplier", payableAccountId: payableId }
    });
    const item = await db.item.create({
      data: { companyId: user.companyId, name: "Multi-receipt goods", type: "goods", unit: "each", expenseAccountId: expenseId }
    });
    const order = await purchaseOrders.create(user, {
      partyId: supplier.id,
      orderDate: date,
      items: [{ itemId: item.id, qty: 4, rate: 20 }]
    }, `landed-cost-order-${supplier.id}`);
    const receiptA = await inventory.postGoodsReceipt(user, {
      purchaseOrderId: order.id, supplierId: supplier.id, date,
      lines: [{ itemId: item.id, qty: 2, rate: 20 }]
    });
    const receiptB = await inventory.postGoodsReceipt(user, {
      purchaseOrderId: order.id, supplierId: supplier.id, date,
      lines: [{ itemId: item.id, qty: 2, rate: 20 }]
    });
    const purchaseDraft = await purchaseOrders.convertToPurchase(user, order.id) as { id: string };
    await vouchers.updateDraft(user, purchaseDraft.id, {
      purchaseDocumentKind: "alternative", referenceNo: "MULTI-RECEIPT-PURCHASE-01", paymentMethodId
    });
    await vouchers.post(user, purchaseDraft.id);
    const purchaseLine = await db.voucherLine.findFirstOrThrow({ where: { voucherId: purchaseDraft.id, itemId: item.id } });
    const expenseVoucher = await vouchers.createDraft(user, {
      voucherType: "journal", voucherDate: date,
      lines: [{ accountId: expenseId, debit: 10 }, { accountId: cashId, credit: 10 }]
    }) as { id: string };
    await vouchers.post(user, expenseVoucher.id);

    const adjustment = await inventory.allocateLandedCost(user, {
      expenseVoucherId: expenseVoucher.id,
      purchaseVoucherId: purchaseDraft.id,
      allocationMethod: "value",
      allocationLines: [{ purchaseVoucherLineId: purchaseLine.id, amount: 10 }]
    });
    expect(adjustment.allocatedAmount).toBe(10);
    await assertBalanced(adjustment.adjustmentVoucherId);
    const [receiptLineA, receiptLineB] = await Promise.all([
      db.goodsReceiptLine.findFirstOrThrow({ where: { goodsReceiptId: receiptA.receiptId, itemId: item.id } }),
      db.goodsReceiptLine.findFirstOrThrow({ where: { goodsReceiptId: receiptB.receiptId, itemId: item.id } })
    ]);
    const [ledgerA, ledgerB] = await Promise.all([
      db.stockLedger.findUniqueOrThrow({ where: { id: receiptLineA.stockLedgerId! } }),
      db.stockLedger.findUniqueOrThrow({ where: { id: receiptLineB.stockLedgerId! } })
    ]);
    expect(ledgerA.amount.toFixed(2)).toBe("45.00");
    expect(ledgerB.amount.toFixed(2)).toBe("45.00");
    const [layerA, layerB, inventoryDebitLine, expenseCredit] = await Promise.all([
      db.inventoryLayer.findFirstOrThrow({ where: { sourceLedgerId: ledgerA.id } }),
      db.inventoryLayer.findFirstOrThrow({ where: { sourceLedgerId: ledgerB.id } }),
      db.voucherLine.findFirstOrThrow({ where: { voucherId: adjustment.adjustmentVoucherId, description: { contains: "Capitalized Landed Cost" } } }),
      db.voucherLine.aggregate({ where: { voucherId: adjustment.adjustmentVoucherId, accountId: expenseId }, _sum: { credit: true } })
    ]);
    expect(layerA.totalCost.toFixed(2)).toBe("45.00");
    expect(layerB.totalCost.toFixed(2)).toBe("45.00");
    expect(inventoryDebitLine.debit.toFixed(2)).toBe("10.00");
    expect((expenseCredit._sum.credit ?? new Prisma.Decimal(0)).toFixed(2)).toBe("10.00");
  });

  it("posts a taxable service invoice once and serializes two competing sales returns", async () => {
    const scenarioDate = new Date("2027-06-29T00:00:00.000Z");
    const scenarioEndDate = new Date("2027-06-30T00:00:00.000Z");
    await db.company.update({ where: { id: user.companyId }, data: { taxRegistrationStatus: "vat_registered", vatNumber: "123456789" } });
    const scenarioCustomer = await db.party.create({
      data: {
        companyId: user.companyId, type: "customer", name: "Customer <print>",
        address: "Customer address", receivableAccountId: receivableId
      }
    });
    await db.item.update({ where: { id: itemId }, data: { taxCodeId: vatId } });
    const created = await invoices.createDraft(user, {
      type: "sales", date: scenarioDate, partyId: scenarioCustomer.id, receivableAccountId: receivableId, paymentMethodId,
      items: [{ itemId, qty: 3, rate: 10, taxCodeId: vatId }]
    });
    expect(created.status).toBe("draft");
    expect(created.voucherId).toBeNull();
    await invoices.updateDraft(user, created.id, {
      type: "sales", date: scenarioDate, partyId: scenarioCustomer.id, receivableAccountId: receivableId, paymentMethodId,
      memo: "Edited before posting", items: [{ itemId, qty: 3, rate: 10, taxCodeId: vatId }]
    });
    const editedSale = await invoices.getById(user, created.id);
    expect(editedSale.memo).toBe("Edited before posting");
    expect(editedSale.items[0].qty.toNumber()).toBe(3);
    await db.party.update({ where: { id: scenarioCustomer.id }, data: { address: null } });
    await expect(invoices.post(user, created.id)).rejects.toThrow("company and customer billing addresses");
    await db.party.update({ where: { id: scenarioCustomer.id }, data: { address: "Customer address" } });
    const [first, replay] = await Promise.all([invoices.post(user, created.id), invoices.post(user, created.id)]);
    expect(first.voucherId).toBe(replay.voucherId);
    expect(first.total).not.toBeNull();
    expect(first.total!.toFixed(2)).toBe("33.90");
    await assertBalanced(first.voucherId!);
    const original = await invoices.getById(user, created.id);
    const input = {
      type: "sales_return" as const, date: scenarioDate, partyId: scenarioCustomer.id, receivableAccountId: receivableId,
      originalInvoiceId: first.id, returnReason: "Customer service credit", returnStockMode: "financial_only" as const,
      items: [{ originalLineId: original.items[0].id, itemId, qty: 2, rate: 900 }]
    };
    const [draftOne, draftTwo] = await Promise.all([invoices.createDraft(user, input), invoices.createDraft(user, input)]);
    await invoices.updateDraft(user, draftOne.id, { ...input, returnReason: "Edited customer service credit" });
    const editedReturn = await invoices.getById(user, draftOne.id);
    expect(editedReturn.returnReason).toBe("Edited customer service credit");
    expect(editedReturn.items[0].originalLineId).toBe(original.items[0].id);
    const results = await Promise.allSettled([invoices.post(user, draftOne.id), invoices.post(user, draftTwo.id)]);
    const posted = results.filter((result) => result.status === "fulfilled");
    expect(posted).toHaveLength(1);
    expect(results.find((result) => result.status === "rejected")).toEqual(expect.objectContaining({
      reason: expect.objectContaining({ message: expect.stringContaining("remaining 1") })
    }));
    const credit = posted[0].value;
    expect(credit.total).not.toBeNull();
    expect(credit.total!.toFixed(2)).toBe("22.60");
    expect(credit.voucherId).toBeTruthy();
    expect((await invoices.getById(user, credit.id)).items[0].description).toBe("Service");
    await assertBalanced(credit.voucherId!);
    expect(await db.stockLedger.count({ where: { voucherId: credit.voucherId! } })).toBe(0);
    await db.party.update({ where: { id: scenarioCustomer.id }, data: { name: "Changed customer" } });
    const { html } = await new PdfService(db).printInvoice(user, credit.id);
    expect(html).toContain("Credit Note");
    expect(html).toContain("Customer &lt;print&gt;");
    expect(html).toMatch(/Customer service credit|Edited customer service credit/);
    expect(html).not.toContain("Changed customer");
    const partyStatement = await new ReportsService(db, {} as any, {} as any).partyLedger(user.companyId, {
      partyId: scenarioCustomer.id, accountId: receivableId, from: scenarioDate, to: scenarioEndDate
    });
    expect(partyStatement.balance.toFixed(2)).toBe("11.30");
    const taxCode = await db.taxCode.findUniqueOrThrow({ where: { id: vatId } });
    if (!taxCode.outputTaxAccountId) throw new Error("Fixture VAT code is missing its output account");
    const vatSummary = await new TaxesService(db).vatSummary(user, scenarioDate, scenarioEndDate);
    const outputVat = await db.voucherLine.aggregate({
      where: {
        companyId: user.companyId, accountId: taxCode.outputTaxAccountId,
        voucher: { status: "posted", voucherDate: { gte: scenarioDate, lt: scenarioEndDate } }
      },
      _sum: { debit: true, credit: true }
    });
    const outputSums = outputVat._sum ?? {};
    expect(vatSummary.totalSalesVat.toFixed(2)).toBe("1.30");
    expect((outputSums.credit ?? new Prisma.Decimal(0)).sub(outputSums.debit ?? new Prisma.Decimal(0)).toFixed(2)).toBe("1.30");
    const taxableAdjustmentDraft = await invoices.createDraft(user, {
      type: "sales_return", date: scenarioDate, partyId: scenarioCustomer.id, receivableAccountId: receivableId,
      originalInvoiceId: first.id, returnReason: "Taxable monetary adjustment", returnStockMode: "financial_only",
      items: [{ originalLineId: original.items[0].id, itemId, qty: 0, rate: 0, adjustmentAmount: 5 }]
    });
    const taxableAdjustment = await invoices.post(user, taxableAdjustmentDraft.id);
    const taxableAdjustmentLine = (await invoices.getById(user, taxableAdjustment.id)).items[0];
    const adjustmentVat = await db.vatRegisterLine.findFirstOrThrow({ where: { voucherId: taxableAdjustment.voucherId! } });
    expect(taxableAdjustment.total).not.toBeNull();
    expect(taxableAdjustment.total!.toFixed(2)).toBe("5.65");
    expect(taxableAdjustmentLine.qty.toFixed(2)).toBe("0.00");
    expect(taxableAdjustmentLine.taxAmount.toFixed(2)).toBe("0.65");
    expect(adjustmentVat.taxableAmount.toFixed(2)).toBe("-5.00");
    expect(adjustmentVat.vatAmount.toFixed(2)).toBe("-0.65");
    await assertBalanced(taxableAdjustment.voucherId!);
    await expect(invoices.void(user, first.id)).rejects.toThrow("linked sales returns");

    const identityCheckDraft = await invoices.createDraft(user, {
      type: "sales", date: scenarioDate, partyId: scenarioCustomer.id, receivableAccountId: receivableId, paymentMethodId,
      items: [{ itemId, qty: 1, rate: 10, taxCodeId: vatId }]
    });
    await db.company.update({ where: { id: user.companyId }, data: { taxRegistrationStatus: "vat_registered", vatNumber: null } });
    await expect(invoices.post(user, identityCheckDraft.id)).rejects.toThrow("Issuing company is classified VAT registered but has no VAT number");
    await db.company.update({ where: { id: user.companyId }, data: { taxRegistrationStatus: "pan_registered", panNumber: "123456789", vatNumber: null } });
    const panOnlyDraft = await invoices.createDraft(user, {
      type: "sales", date: scenarioDate, partyId: scenarioCustomer.id, receivableAccountId: receivableId,
      paymentMethodId,
      items: [{ itemId, qty: 1, rate: 10 }]
    });
    await invoices.post(user, panOnlyDraft.id);
    const panOnlyInvoice = await db.invoice.findUniqueOrThrow({ where: { id: panOnlyDraft.id }, include: { items: true } });
    const panOnlyRegister = await db.vatRegisterLine.findFirstOrThrow({ where: { voucherId: panOnlyInvoice.voucherId! } });
    expect(panOnlyInvoice.total?.toFixed(2)).toBe("10.00");
    expect(panOnlyInvoice.vatAmount.toFixed(2)).toBe("0.00");
    const panOnlyItemTax = await db.invoiceItemTax.findFirstOrThrow({ where: { invoiceItemId: panOnlyInvoice.items[0].id } });
    expect(panOnlyItemTax.treatmentSnapshot).toBe("standard");
    expect(panOnlyRegister.companyTaxRegistrationStatusSnapshot).toBe("pan_registered");
    expect(panOnlyRegister.treatmentSnapshot).toBe("standard");
    expect(panOnlyRegister.vatAmount.toFixed(2)).toBe("0.00");
    const panReport = await new TaxesService(db).vatReport(user, scenarioDate, scenarioEndDate);
    expect(panReport.rows.find((row) => row.voucherId === panOnlyInvoice.voucherId)).toMatchObject({
      treatment: "standard", companyTaxRegistrationStatus: "pan_registered", vatAmount: new Prisma.Decimal(0),
      vatExplanation: "No VAT charged: PAN-only company"
    });
    await db.company.update({ where: { id: user.companyId }, data: { taxRegistrationStatus: "vat_registered", vatNumber: "123456789" } });
    await db.party.update({ where: { id: scenarioCustomer.id }, data: { taxRegistrationStatus: "vat_registered", vatNumber: null } });
    await expect(invoices.post(user, identityCheckDraft.id)).rejects.toThrow("Customer is classified VAT registered but has no VAT number");
    await db.party.update({ where: { id: scenarioCustomer.id }, data: { taxRegistrationStatus: "vat_registered", vatNumber: "998877665" } });
    await db.company.update({ where: { id: user.companyId }, data: { address: null } });
    await expect(invoices.post(user, identityCheckDraft.id)).rejects.toThrow("company and customer billing addresses");
    await db.company.update({ where: { id: user.companyId }, data: { address: "Test billing address" } });
    await db.party.update({ where: { id: scenarioCustomer.id }, data: { taxRegistrationStatus: "pan_registered", panNumber: null } });
    await expect(invoices.post(user, identityCheckDraft.id)).rejects.toThrow("Customer is classified PAN registered but has no PAN number");
    await db.party.update({ where: { id: scenarioCustomer.id }, data: { taxRegistrationStatus: "unknown", panNumber: null } });
    await db.item.update({ where: { id: itemId }, data: { taxCodeId: null } });
  });

  it("persists VAT charged on a supplier invoice as non-recoverable for a PAN-only buyer", async () => {
    const supplier = await db.party.create({ data: {
      companyId: user.companyId, type: "supplier", name: "PAN buyer VAT supplier", address: "Supplier invoice address",
      taxRegistrationStatus: "vat_registered", vatNumber: "998877665", payableAccountId: payableId
    } });
    await db.company.update({ where: { id: user.companyId }, data: { taxRegistrationStatus: "pan_registered", vatNumber: null, panNumber: "123456789" } });
    const draft = await vouchers.createDraft(user, {
      voucherType: "purchase", voucherDate: date, partyId: supplier.id, vendorInvoiceNo: "PAN-BUYER-VAT-01",
      vendorInvoiceDate: date, paymentMethodId,
      lines: [
        { itemId, accountId: expenseId, qty: 1, debit: 100, taxCodeId: vatId, taxAmount: 13, inputVatCharged: true, inputVatRecoveryPercent: 0 },
        { partyId: supplier.id, accountId: payableId, credit: 113 }
      ]
    }) as { id: string };
    await vouchers.post(user, draft.id);
    const [source, register] = await Promise.all([
      db.voucherLine.findFirstOrThrow({ where: { voucherId: draft.id, itemId } }),
      db.vatRegisterLine.findFirstOrThrow({ where: { voucherId: draft.id } })
    ]);
    expect(source.taxAmount.toFixed(2)).toBe("0.00");
    expect(source.nonRecoverableVat?.toFixed(2)).toBe("13.00");
    expect(source.debit.toFixed(2)).toBe("113.00");
    expect(register.vatAmount.toFixed(2)).toBe("0.00");
    expect(register.nonRecoverableVatAmount?.toFixed(2)).toBe("13.00");
    expect(register.companyTaxRegistrationStatusSnapshot).toBe("pan_registered");
    const report = await new TaxesService(db).vatReport(user, date, new Date("2026-12-07T00:00:00.000Z"));
    expect(report.rows.find((row) => row.voucherId === draft.id)).toMatchObject({
      treatment: "standard", companyTaxRegistrationStatus: "pan_registered", vatAmount: new Prisma.Decimal(0),
      vatExplanation: "VAT charged 13.00, nonrecoverable"
    });
    await assertBalanced(draft.id);
  });

  it("requires customs evidence for import VAT and reconciles a documented import claim", async () => {
    const effectiveDate = new Date("2026-12-06T00:00:00.000Z");
    await db.company.update({ where: { id: user.companyId }, data: { taxRegistrationStatus: "vat_registered", vatNumber: "123456789", vatEffectiveDate: effectiveDate } });
    const importedItem = await db.item.create({ data: {
      companyId: user.companyId, name: "Customs evidence item", type: "goods", unit: "each", origin: "imported", hsCode: "123456",
      incomeAccountId: (await db.chartOfAccount.findFirstOrThrow({ where: { companyId: user.companyId, code: "4000" } })).id,
      expenseAccountId: expenseId, taxCodeId: vatId
    } });
    const supplier = await db.party.create({ data: {
      companyId: user.companyId, type: "supplier", name: "Foreign customs vendor", address: "Foreign supplier address",
      taxRegistrationStatus: "foreign", payableAccountId: payableId
    } });
    const missingCustomsDraft = await vouchers.createDraft(user, {
      voucherType: "purchase", purchaseSupplyType: "import", voucherDate: date, partyId: supplier.id, paymentMethodId, vendorInvoiceNo: "FOREIGN-INV-01", vendorInvoiceDate: date,
      lines: [
        { itemId: importedItem.id, accountId: expenseId, qty: 1, debit: 100, taxCodeId: vatId, taxAmount: 7.5, inputVatCharged: true, inputVatDocumentAmount: 7.5, inputVatRecoveryPercent: 100 },
        { partyId: supplier.id, accountId: payableId, credit: 107.5 }
      ]
    }) as { id: string };
    await expect(vouchers.post(user, missingCustomsDraft.id)).rejects.toThrow("Input VAT needs a VAT vendor invoice or import customs declaration showing VAT");
    const importDraft = await vouchers.createDraft(user, {
      voucherType: "purchase", purchaseSupplyType: "import", voucherDate: date, partyId: supplier.id, paymentMethodId, vendorInvoiceNo: "FOREIGN-INV-01", vendorInvoiceDate: date,
      customsDeclarationNo: "CUSTOMS-VAT-01", customsDeclarationDate: date,
      lines: [
        { itemId: importedItem.id, accountId: expenseId, qty: 1, debit: 100, taxCodeId: vatId, taxAmount: 7.5, inputVatCharged: true, inputVatDocumentAmount: 7.5, inputVatRecoveryPercent: 100 },
        { partyId: supplier.id, accountId: payableId, credit: 107.5 }
      ]
    }) as { id: string };
    await vouchers.post(user, importDraft.id);
    const [register, summary] = await Promise.all([
      db.vatRegisterLine.findFirstOrThrow({ where: { voucherId: importDraft.id } }),
      new TaxesService(db).vatReport(user, date, new Date("2026-12-07T00:00:00.000Z"))
    ]);
    expect(register.transactionTypeSnapshot).toBe("import");
    expect(register.evidenceReferenceSnapshot).toBe("CUSTOMS-VAT-01");
    expect(register.evidenceDateSnapshot?.toISOString()).toContain("2026-12-06");
    expect(register.vatAmount.toFixed(2)).toBe("7.50");
    expect(summary.rows.find((row) => row.voucherId === importDraft.id)?.vatChargedAmount.toFixed(2)).toBe("7.50");    const purchaseRegister = await new PurchaseReportsService(db).run(user.companyId, "imports", {
      from: date, to: new Date("2026-12-07T00:00:00.000Z"), page: 1, pageSize: 50
    });
    const importRegisterRow = purchaseRegister.rows.find((row) => "voucherId" in row && row.voucherId === importDraft.id);
    expect(importRegisterRow && "recoverableVat" in importRegisterRow ? importRegisterRow.recoverableVat.toFixed(2) : null).toBe("7.50");
    const taxesController = new TaxesController(new TaxesService(db));
    for (const format of ["csv", "xlsx", "pdf"] as const) {
      const exported = await taxesController.exportVatReport(user, {
        from: date, to: new Date("2026-12-07T00:00:00.000Z"), source: "purchase", q: "CUSTOMS-VAT-01", format
      });
      expect(exported.contentBase64.length).toBeGreaterThan(0);
      if (format === "csv") {
        const csv = Buffer.from(exported.contentBase64, "base64").toString("utf8");
        expect(csv).toContain("VAT Register"); expect(csv).toContain("CUSTOMS-VAT-01"); expect(csv).toContain("7.50");
        expect(csv).toContain("vat_registered"); expect(csv).toContain("Recoverable Input VAT");
      } else if (format === "xlsx") {
        const workbook = XLSX.read(Buffer.from(exported.contentBase64, "base64"), { type: "buffer" });
        const sheet = XLSX.utils.sheet_to_csv(workbook.Sheets[workbook.SheetNames[0]]);
        expect(sheet).toContain("CUSTOMS-VAT-01"); expect(sheet).toContain("7.50"); expect(sheet).toContain("vat_registered");
      } else {
        expect(Buffer.from(exported.contentBase64, "base64").subarray(0, 4).toString()).toBe("%PDF");
        const pdf = exportedPdfText(exported.contentBase64);
        expect(pdf).toContain("CUSTOMS-VAT-01"); expect(pdf).toContain("7.50"); expect(pdf).toContain("vat_registered");
      }
    }
    await assertBalanced(importDraft.id);
  });

  it("persists effective-date, mixed-treatment, return, report, and historical VAT snapshots", async () => {
    const beforeDate = new Date("2026-12-06T00:00:00.000Z");
    const effectiveDate = new Date("2026-12-07T00:00:00.000Z");
    const endDate = new Date("2026-12-08T00:00:00.000Z");
    await db.company.update({ where: { id: user.companyId }, data: {
      taxRegistrationStatus: "vat_registered", vatNumber: "123456789", vatEffectiveDate: effectiveDate
    } });
    const outputAccount = await db.chartOfAccount.findFirstOrThrow({ where: { companyId: user.companyId, code: "2111" } });
    const inputAccount = await db.chartOfAccount.findFirstOrThrow({ where: { companyId: user.companyId, code: "1110" } });
    const [exemptCode, zeroCode] = await Promise.all([
      db.taxCode.create({ data: { companyId: user.companyId, name: "Acceptance Exempt", rate: 0, treatment: "exempt", outputTaxAccountId: outputAccount.id, inputTaxAccountId: inputAccount.id } }),
      db.taxCode.create({ data: { companyId: user.companyId, name: "Acceptance Zero Rated", rate: 0, treatment: "zero_rated", outputTaxAccountId: outputAccount.id, inputTaxAccountId: inputAccount.id } })
    ]);
    const [standardItem, exemptItem, zeroItem, customer] = await Promise.all([
      db.item.update({ where: { id: itemId }, data: { taxCodeId: vatId } }),
      db.item.create({ data: { companyId: user.companyId, name: "Exempt service", type: "services", unit: "hour", incomeAccountId: (await db.chartOfAccount.findFirstOrThrow({ where: { companyId: user.companyId, code: "4000" } })).id, expenseAccountId: expenseId, taxCodeId: exemptCode.id } }),
      db.item.create({ data: { companyId: user.companyId, name: "Zero rated service", type: "services", unit: "hour", incomeAccountId: (await db.chartOfAccount.findFirstOrThrow({ where: { companyId: user.companyId, code: "4000" } })).id, expenseAccountId: expenseId, taxCodeId: zeroCode.id } }),
      db.party.create({ data: { companyId: user.companyId, type: "customer", name: "VAT acceptance customer", address: "Acceptance address", receivableAccountId: receivableId } })
    ]);
    const beforeDraft = await invoices.createDraft(user, {
      type: "sales", date: beforeDate, partyId: customer.id, receivableAccountId: receivableId, paymentMethodId,
      items: [{ itemId: standardItem.id, qty: 1, rate: 100 }]
    });
    const before = await invoices.post(user, beforeDraft.id);
    const effectiveDraft = await invoices.createDraft(user, {
      type: "sales", date: effectiveDate, partyId: customer.id, receivableAccountId: receivableId, paymentMethodId,
      items: [
        { itemId: standardItem.id, qty: 1, rate: 100 },
        { itemId: exemptItem.id, qty: 1, rate: 100 },
        { itemId: zeroItem.id, qty: 1, rate: 100 }
      ]
    });
    const effective = await invoices.post(user, effectiveDraft.id);
    const persisted = await db.invoice.findUniqueOrThrow({ where: { id: effective.id }, include: { items: { include: { taxes: true } } } });
    expect(persisted.total?.toFixed(2)).toBe("313.00");
    expect(persisted.vatAmount.toFixed(2)).toBe("13.00");
    expect(persisted.items.map((line) => line.taxes[0]?.treatmentSnapshot)).toEqual(["standard", "exempt", "zero_rated"]);
    const beforeRegister = await db.vatRegisterLine.findFirstOrThrow({ where: { voucherId: before.voucherId! } });
    expect(beforeRegister.vatAmount.toFixed(2)).toBe("0.00");
    expect(beforeRegister.companyVatEffectiveDateSnapshot?.toISOString()).toContain("2026-12-07");
    const report = await new TaxesService(db).vatReport(user, beforeDate, endDate);
    const beforeReport = report.rows.find((row) => row.voucherId === before.voucherId);
    expect(beforeReport).toMatchObject({ vatAmount: new Prisma.Decimal(0), vatExplanation: "No VAT charged: before VAT effective date" });
    expect(beforeReport?.companyVatEffectiveDate?.toISOString()).toContain("2026-12-07");
    const mixedRows = report.rows.filter((row) => row.voucherId === effective.voucherId);
    expect(mixedRows.map((row) => [row.treatment, row.vatExplanation]).sort((a, b) => String(a[0]).localeCompare(String(b[0])))).toEqual([
      ["exempt", "Exempt item"], ["standard", null], ["zero_rated", "Zero-rated item"]
    ]);
    const salesRegister = await new SalesReportsService(db).run(user.companyId, "register", {
      from: beforeDate, to: endDate, page: 1, pageSize: 50
    });
    const mixedSalesRegisterRow = salesRegister.rows.find((row) => "voucherId" in row && row.voucherId === effective.voucherId);
    expect(mixedSalesRegisterRow && "tax" in mixedSalesRegisterRow ? mixedSalesRegisterRow.tax.toFixed(2) : null).toBe("13.00");
    for (const format of ["csv", "xlsx", "pdf"] as const) {
      const exported = await new SalesReportsService(db).exportRegister(user.companyId, "register", { from: beforeDate, to: endDate }, format);
      expect(exported.format).toBe(format);
      expect(exported.contentBase64.length).toBeGreaterThan(0);
      if (format === "csv") expect(Buffer.from(exported.contentBase64, "base64").toString("utf8")).toContain("13.00");
      if (format === "pdf") expect(Buffer.from(exported.contentBase64, "base64").subarray(0, 4).toString()).toBe("%PDF");
    }
    const taxSummary = await new TaxesService(db).vatSummary(user, beforeDate, endDate);
    expect(taxSummary.totalSalesVat.toFixed(2)).toBe("13.00");
    expect(buildTaxSummaryExportRows({
      searchQuery: "vat", vatApplicable: true, tdsApplicable: false, currency: "NPR", amountDisplay: "brackets", numberFormat: "en-IN",
      showCurrencySymbol: false, totalSalesVat: Number(taxSummary.totalSalesVat), totalPurchaseVat: Number(taxSummary.totalPurchaseVat),
      netVat: Number(taxSummary.netVat), incomeTaxEstimate: null
    })).toEqual([["Tax Summary", "Balance"], ["VAT Payable", "(13.00)"], ["VAT Receivable", "7.50"], ["Net VAT Payable", "(5.50)"]]);
    const reconciliation = await new VatReconciliationReportService(db).run(user.companyId, { from: beforeDate, to: endDate });
    expect(reconciliation.entries.find((entry) => entry.voucherId === effective.voucherId && entry.side === "output")).toMatchObject({ registerAmount: new Prisma.Decimal(13), glMovement: new Prisma.Decimal(13), difference: new Prisma.Decimal(0), status: "matched" });
    const salesReports = new SalesReportsService(db);
    const purchaseReports = new PurchaseReportsService(db);
    const reconciliationReports = new VatReconciliationReportService(db);
    const reportsController = new OperationsReportsController({} as any, {} as any, salesReports, purchaseReports,
      reconciliationReports, {} as any, {} as any, {} as any, {} as any);
    for (const format of ["csv", "xlsx", "pdf"] as const) {
      const purchaseExport = await reportsController.exportPurchaseReport(user, "imports", {
        from: beforeDate, to: endDate, format
      });
      expect(purchaseExport.contentBase64.length).toBeGreaterThan(0);
      if (format === "csv") {
        const csv = Buffer.from(purchaseExport.contentBase64, "base64").toString("utf8");
        expect(csv).toContain("CUSTOMS-VAT-01"); expect(csv).toContain("7.50"); expect(csv).toContain("recoverableVat");
      }
      if (format === "xlsx") {
        const workbook = XLSX.read(Buffer.from(purchaseExport.contentBase64, "base64"), { type: "buffer" });
        const sheet = XLSX.utils.sheet_to_csv(workbook.Sheets[workbook.SheetNames[0]]);
        expect(sheet).toContain("CUSTOMS-VAT-01"); expect(sheet).toContain("7.5"); expect(sheet).toContain("nonRecoverableVat");
      }
      if (format === "pdf") {
        expect(Buffer.from(purchaseExport.contentBase64, "base64").subarray(0, 4).toString()).toBe("%PDF");
        const pdf = exportedPdfText(purchaseExport.contentBase64);
        expect(pdf).toContain("CUSTOMS-VAT-01"); expect(pdf).toContain("recoverableVat"); expect(pdf).toContain("7.5");
      }

      const reconciliationExport = await reportsController.exportVatReconciliation(user, {
        from: beforeDate, to: endDate, accountId: outputAccount.id, status: "matched", format
      });
      expect(reconciliationExport.contentBase64.length).toBeGreaterThan(0);
      if (format === "csv") expect(Buffer.from(reconciliationExport.contentBase64, "base64").toString("utf8")).toContain("13");
      if (format === "xlsx") {
        const workbook = XLSX.read(Buffer.from(reconciliationExport.contentBase64, "base64"), { type: "buffer" });
        expect(XLSX.utils.sheet_to_csv(workbook.Sheets[workbook.SheetNames[0]])).toContain("13");
      }
      if (format === "pdf") {
        expect(Buffer.from(reconciliationExport.contentBase64, "base64").subarray(0, 4).toString()).toBe("%PDF");
        const pdf = exportedPdfText(reconciliationExport.contentBase64);
        expect(pdf).toContain("VAT Reconciliation"); expect(pdf).toContain("13");
      }
    }
    const standardLine = persisted.items.find((line) => line.itemId === standardItem.id)!;
    const returnDraft = await invoices.createDraft(user, {
      type: "sales_return", date: endDate, partyId: customer.id, receivableAccountId: receivableId,
      originalInvoiceId: effective.id, returnReason: "VAT snapshot check", returnStockMode: "financial_only",
      items: [{ originalLineId: standardLine.id, itemId: standardItem.id, qty: 1, rate: 100 }]
    });
    const returned = await invoices.post(user, returnDraft.id);
    const returnRegister = await db.vatRegisterLine.findFirstOrThrow({ where: { voucherId: returned.voucherId! } });
    expect(returnRegister.vatAmount.toFixed(2)).toBe("-13.00");
    expect(returnRegister.companyVatEffectiveDateSnapshot?.toISOString()).toContain("2026-12-07");
    await db.company.update({ where: { id: user.companyId }, data: { taxRegistrationStatus: "pan_registered", vatEffectiveDate: null } });
    const retainedSnapshot = await db.vatRegisterLine.findFirstOrThrow({ where: { voucherId: before.voucherId! } });
    expect(retainedSnapshot.companyTaxRegistrationStatusSnapshot).toBe("vat_registered");
    expect(retainedSnapshot.companyVatEffectiveDateSnapshot?.toISOString()).toContain("2026-12-07");
    await assertBalanced(effective.voucherId!);
    await assertBalanced(returned.voucherId!);
  });

  it("rolls back posting and sequence assignment when the fiscal session is locked", async () => {
    const draft = await invoices.createDraft(user, {
      type: "sales", date, partyId: customerId, receivableAccountId: receivableId, paymentMethodId,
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

  it("splits input VAT, prevents duplicate vendor invoices, and reverses only the original claim", async () => {
    await db.company.update({ where: { id: user.companyId }, data: { taxRegistrationStatus: "vat_registered", vatNumber: "123456789", vatEffectiveDate: new Date("2026-01-01T00:00:00.000Z") } });
    const input = {
      voucherType: "purchase" as const, voucherDate: date, partyId: vendorId, vendorInvoiceNo: "VAT-PURCHASE-01", vendorInvoiceDate: date, paymentMethodId,
      lines: [
        { itemId, accountId: expenseId, qty: 2, debit: 100, taxCodeId: vatId, taxAmount: 13, inputVatCharged: true, inputVatDocumentAmount: 13, inputVatRecoveryPercent: 50 },
        { partyId: vendorId, accountId: payableId, credit: 113 }
      ]
    };
    const draft = await vouchers.createDraft(user, input) as { id: string };
    await vouchers.updateDraft(user, draft.id, { ...input, memo: "Edited purchase draft" });
    const editedPurchase = await vouchers.getById(user, draft.id);
    expect(editedPurchase.memo).toBe("Edited purchase draft");
    expect(editedPurchase.lines.find((line: any) => line.itemId)?.qty.toNumber()).toBe(2);
    await db.party.update({ where: { id: vendorId }, data: { taxRegistrationStatus: "vat_registered", vatNumber: null } });
    await expect(vouchers.post(user, draft.id)).rejects.toThrow("Vendor is classified VAT registered but has no VAT number");
    await db.party.update({ where: { id: vendorId }, data: { taxRegistrationStatus: "vat_registered", vatNumber: "987654321" } });
    await db.party.update({ where: { id: vendorId }, data: { address: null } });
    await expect(vouchers.post(user, draft.id)).rejects.toThrow("vendor address from its VAT invoice");
    await db.party.update({ where: { id: vendorId }, data: { address: "Supplier address" } });
    await db.company.update({ where: { id: user.companyId }, data: { address: null } });
    await expect(vouchers.post(user, draft.id)).rejects.toThrow("purchaser address shown on the VAT invoice");
    await db.company.update({ where: { id: user.companyId }, data: { address: "Test billing address" } });
    await vouchers.post(user, draft.id);
    const source = await db.voucherLine.findFirstOrThrow({ where: { voucherId: draft.id, itemId } });
    expect(source.nonRecoverableVat?.toFixed(2)).toBe("6.50");
    expect(source.taxAmount.toFixed(2)).toBe("6.50");
    await assertBalanced(draft.id);
    const supplierPurchaseNumber = (await db.voucher.findUniqueOrThrow({ where: { id: draft.id }, select: { voucherNumber: true } })).voucherNumber!;
    for (const format of ["csv", "xlsx", "pdf"] as const) {
      const exported = await new TaxesController(new TaxesService(db)).exportVatReport(user, {
        from: date, to: new Date("2026-12-07T00:00:00.000Z"), source: "expense", q: supplierPurchaseNumber, format
      });
      if (format === "csv") {
        const csv = Buffer.from(exported.contentBase64, "base64").toString("utf8");
        expect(csv).toContain(supplierPurchaseNumber); expect(csv).toContain("vat_registered");
        expect(csv).toContain("6.50"); expect(csv).toContain("VAT charged 6.50, nonrecoverable");
      } else if (format === "xlsx") {
        const workbook = XLSX.read(Buffer.from(exported.contentBase64, "base64"), { type: "buffer" });
        const sheet = XLSX.utils.sheet_to_csv(workbook.Sheets[workbook.SheetNames[0]]);
        expect(sheet).toContain(supplierPurchaseNumber); expect(sheet).toContain("vat_registered"); expect(sheet).toContain("6.50");
      } else {
        const pdf = exportedPdfText(exported.contentBase64);
        expect(pdf).toContain(supplierPurchaseNumber); expect(pdf).toContain("vat_registered"); expect(pdf).toContain("6.50");
      }
    }

    await db.party.update({ where: { id: vendorId }, data: { taxRegistrationStatus: "unknown", vatNumber: "987654321" } });
    const unverifiedSupplierDraft = await vouchers.createDraft(user, {
      ...input,
      vendorInvoiceNo: "VAT-UNKNOWN-STATUS-01"
    }) as { id: string };
    await expect(vouchers.post(user, unverifiedSupplierDraft.id)).rejects.toThrow("Input VAT needs a VAT vendor invoice or import customs declaration showing VAT");
    await db.party.update({ where: { id: vendorId }, data: { taxRegistrationStatus: "vat_registered", vatNumber: "987654321" } });

    const duplicate = await vouchers.createDraft(user, { ...input, vendorInvoiceNo: "vat-purchase-01" }) as { id: string };
    await expect(vouchers.post(user, duplicate.id)).rejects.toThrow("vendor invoice reference");
    const rejected = await db.voucher.findUniqueOrThrow({ where: { id: duplicate.id } });
    expect(rejected.status).toBe("draft");
    expect(rejected.voucherNumber).toBeNull();

    const returnDraft = await vouchers.createDraft(user, {
      voucherType: "purchase_return", originalPurchaseId: draft.id, partyId: vendorId, voucherDate: date,
      returnStockMode: "financial_only", returnReason: "Partial service refund",
      supplierCreditNoteNo: "SUPPLIER-CN-01", supplierCreditNoteDate: date,
      lines: [{ itemId, originalLineId: source.id, accountId: expenseId, qty: 1 }]
    }) as { id: string };
    await vouchers.updateDraft(user, returnDraft.id, {
      voucherType: "purchase_return", originalPurchaseId: draft.id, partyId: vendorId, voucherDate: date,
      returnStockMode: "financial_only", returnReason: "Edited partial service refund",
      supplierCreditNoteNo: "SUPPLIER-CN-01", supplierCreditNoteDate: date,
      lines: [{ itemId, originalLineId: source.id, accountId: expenseId, qty: 1 }]
    });
    expect((await vouchers.getById(user, returnDraft.id)).returnReason).toBe("Edited partial service refund");
    await vouchers.post(user, returnDraft.id);
    const reverseTax = await db.voucherLine.findFirstOrThrow({
      where: { voucherId: returnDraft.id, taxCodeId: vatId, itemId: null, credit: { gt: 0 } }
    });
    expect(reverseTax.credit.toFixed(2)).toBe("3.25");
    await assertBalanced(returnDraft.id);

    const originalSupplier = await db.party.findUniqueOrThrow({ where: { id: vendorId } });
    const originalCompany = await db.company.findUniqueOrThrow({ where: { id: user.companyId } });
    try {
      await db.party.update({ where: { id: vendorId }, data: { name: "Changed supplier", address: "Changed supplier address", panNumber: "000000000" } });
      await db.company.update({ where: { id: user.companyId }, data: { name: "Changed purchaser", address: "Changed purchaser address", panNumber: "000000001" } });
      const purchaseReturnPrint = (await new PdfService(db).printPurchase(user, returnDraft.id)).html;
      expect(purchaseReturnPrint).toContain("Supplier address");
      expect(purchaseReturnPrint).toContain("Purchaser");
      expect(purchaseReturnPrint).not.toContain("Changed supplier");
      expect(purchaseReturnPrint).not.toContain("Changed purchaser");
    } finally {
      await db.party.update({ where: { id: vendorId }, data: { name: originalSupplier.name, address: originalSupplier.address, panNumber: originalSupplier.panNumber } });
      await db.company.update({ where: { id: user.companyId }, data: { name: originalCompany.name, address: originalCompany.address, panNumber: originalCompany.panNumber } });
    }

    const supplierStatement = await new ReportsService(db, {} as any, {} as any).partyLedger(user.companyId, {
      partyId: vendorId, accountId: payableId, from: date, to: new Date("2026-12-07T00:00:00.000Z")
    });
    expect(supplierStatement.balance.toFixed(2)).toBe("-56.50");
    const taxCode = await db.taxCode.findUniqueOrThrow({ where: { id: vatId } });
    if (!taxCode.inputTaxAccountId) throw new Error("Fixture VAT code is missing its input account");
    const vatRegister = await new TaxesService(db).vatReport(user, date, new Date("2026-12-07T00:00:00.000Z"));
    const purchaseVat = vatRegister.rows.filter((row) => row.type === "purchase" && [draft.id, returnDraft.id].includes(row.voucherId))
      .reduce((sum, row) => sum.add(row.vatAmount), new Prisma.Decimal(0));
    const inputVatGl = await db.voucherLine.aggregate({
      where: { companyId: user.companyId, accountId: taxCode.inputTaxAccountId, voucherId: { in: [draft.id, returnDraft.id] }, voucher: { status: "posted" } },
      _sum: { debit: true, credit: true }
    });
    expect(purchaseVat.toFixed(2)).toBe("3.25");
    expect((inputVatGl._sum.debit ?? new Prisma.Decimal(0)).sub(inputVatGl._sum.credit ?? new Prisma.Decimal(0)).toFixed(2)).toBe("3.25");
    const reversalPurchase = await vouchers.createDraft(user, {
      voucherType: "purchase", voucherDate: date, partyId: vendorId, vendorInvoiceNo: "VAT-REVERSAL-SNAPSHOT-01", vendorInvoiceDate: date, paymentMethodId,
      lines: [
        { itemId, accountId: expenseId, qty: 1, debit: 100, taxCodeId: vatId, taxAmount: 13, inputVatCharged: true, inputVatDocumentAmount: 13, inputVatRecoveryPercent: 100 },
        { partyId: vendorId, accountId: payableId, credit: 113 }
      ]
    }) as { id: string };
    await vouchers.post(user, reversalPurchase.id);
    const sourceVatSnapshot = await db.vatRegisterLine.findFirstOrThrow({ where: { voucherId: reversalPurchase.id } });
    await vouchers.void(user, reversalPurchase.id);
    const reversalVoucher = await db.voucher.findFirstOrThrow({ where: { reversalOfVoucherId: reversalPurchase.id } });
    const reversalVatSnapshot = await db.vatRegisterLine.findFirstOrThrow({ where: { voucherId: reversalVoucher.id } });
    expect(reversalVatSnapshot.vatAmount.toFixed(2)).toBe(sourceVatSnapshot.vatAmount.neg().toFixed(2));
    expect(reversalVatSnapshot.companyTaxRegistrationStatusSnapshot).toBe(sourceVatSnapshot.companyTaxRegistrationStatusSnapshot);
    expect(reversalVatSnapshot.companyVatEffectiveDateSnapshot?.toISOString()).toBe(sourceVatSnapshot.companyVatEffectiveDateSnapshot?.toISOString());
    await assertBalanced(reversalVoucher.id);
    for (const format of ["csv", "xlsx", "pdf"] as const) {
      const vatExport = await new TaxesController(new TaxesService(db)).exportVatReport(user, {
        from: date, to: new Date("2027-01-01T00:00:00.000Z"), source: "expense", q: reversalVoucher.voucherNumber!, format
      });
      expect(vatExport.contentBase64.length).toBeGreaterThan(0);
      if (format === "csv") {
        const csv = Buffer.from(vatExport.contentBase64, "base64").toString("utf8");
        expect(csv).toContain(reversalVoucher.voucherNumber!); expect(csv).toContain("-13.00");
        expect(csv).toContain(sourceVatSnapshot.companyTaxRegistrationStatusSnapshot!);
      }
      if (format === "xlsx") {
        const workbook = XLSX.read(Buffer.from(vatExport.contentBase64, "base64"), { type: "buffer" });
        const sheet = XLSX.utils.sheet_to_csv(workbook.Sheets[workbook.SheetNames[0]]);
        expect(sheet).toContain(reversalVoucher.voucherNumber!); expect(sheet).toContain("-13.00");
      }
      if (format === "pdf") {
        expect(Buffer.from(vatExport.contentBase64, "base64").subarray(0, 4).toString()).toBe("%PDF");
        const pdf = exportedPdfText(vatExport.contentBase64);
        expect(pdf).toContain(reversalVoucher.voucherNumber!); expect(pdf).toContain("Recoverable Input VAT"); expect(pdf).toContain("-13.00");
      }
    }
    const purchaseReportsController = new OperationsReportsController({} as any, {} as any, new SalesReportsService(db),
      new PurchaseReportsService(db), new VatReconciliationReportService(db), {} as any, {} as any, {} as any, {} as any);
    for (const format of ["csv", "xlsx", "pdf"] as const) {
      const exported = await purchaseReportsController.exportPurchaseReport(user, "register", {
        from: date, to: new Date("2027-01-01T00:00:00.000Z"), format
      });
      expect(exported.contentBase64.length).toBeGreaterThan(0);
      if (format === "csv") {
        const csv = Buffer.from(exported.contentBase64, "base64").toString("utf8");
        expect(csv).toContain(reversalVoucher.id); expect(csv).toContain("-13.00"); expect(csv).toContain(reversalPurchase.id);
      }
      if (format === "xlsx") {
        const workbook = XLSX.read(Buffer.from(exported.contentBase64, "base64"), { type: "buffer" });
        const sheet = XLSX.utils.sheet_to_csv(workbook.Sheets[workbook.SheetNames[0]]);
        expect(sheet).toContain(reversalVoucher.id); expect(sheet).toContain("-13");
      }
      if (format === "pdf") {
        expect(Buffer.from(exported.contentBase64, "base64").subarray(0, 4).toString()).toBe("%PDF");
        const pdf = exportedPdfText(exported.contentBase64);
        expect(pdf).toContain(reversalVoucher.voucherNumber!); expect(pdf).toContain("-13");
      }
    }
  }, 60_000);

  it("keeps physical stock returns valued at cost and financial-only value adjustments quantity-neutral", async () => {
    await db.inventorySettings.update({ where: { companyId: user.companyId }, data: { inventoryTrackingEnabled: true } });
    const returnItem = await db.item.create({
      data: {
        companyId: user.companyId, name: "Return treatment goods", type: "goods", unit: "each",
        incomeAccountId: (await db.chartOfAccount.findFirstOrThrow({ where: { companyId: user.companyId, code: "4000" } })).id,
        expenseAccountId: expenseId, trackInventory: true
      }
    });
    const purchaseDraft = await vouchers.createDraft(user, {
      voucherType: "purchase", voucherDate: date, partyId: vendorId,
      vendorInvoiceNo: `RETURN-TREATMENT-${returnItem.id}`, vendorInvoiceDate: date, paymentMethodId,
      lines: [
        { itemId: returnItem.id, accountId: expenseId, qty: 4, debit: 40 },
        { partyId: vendorId, accountId: payableId, credit: 40 }
      ]
    }) as { id: string };
    await vouchers.post(user, purchaseDraft.id);
    const originalPurchaseLine = await db.voucherLine.findFirstOrThrow({ where: { voucherId: purchaseDraft.id, itemId: returnItem.id } });

    const saleDraft = await invoices.createDraft(user, {
      type: "sales", date, partyId: customerId, receivableAccountId: receivableId, paymentMethodId,
      items: [{ itemId: returnItem.id, qty: 3, rate: 20 }]
    });
    const salePost = await invoices.post(user, saleDraft.id);
    const originalSale = await invoices.getById(user, saleDraft.id);
    const physicalSaleReturn = await invoices.createDraft(user, {
      type: "sales_return", date, partyId: customerId, receivableAccountId: receivableId,
      originalInvoiceId: saleDraft.id, returnReason: "Physical return to stock", returnStockMode: "physical",
      items: [{ itemId: returnItem.id, originalLineId: originalSale.items[0].id, qty: 1, rate: 999 }]
    });
    const physicalSaleReturnPost = await invoices.post(user, physicalSaleReturn.id);
    const valueAdjustmentReturn = await invoices.createDraft(user, {
      type: "sales_return", date, partyId: customerId, receivableAccountId: receivableId,
      originalInvoiceId: saleDraft.id, returnReason: "Value adjustment only", returnStockMode: "financial_only",
      items: [{ itemId: returnItem.id, originalLineId: originalSale.items[0].id, qty: 0, rate: 0, adjustmentAmount: 15 }]
    });
    const valueAdjustmentReturnPost = await invoices.post(user, valueAdjustmentReturn.id);
    const valueAdjustmentLine = (await invoices.getById(user, valueAdjustmentReturn.id)).items[0];
    expect(valueAdjustmentLine.qty.toFixed(2)).toBe("0.00");
    expect(valueAdjustmentLine.amount.toFixed(2)).toBe("15.00");
    expect(valueAdjustmentReturnPost.total).not.toBeNull();
    expect(valueAdjustmentReturnPost.total!.toFixed(2)).toBe("15.00");
    await expect(invoices.createDraft(user, {
      type: "sales_return", date, partyId: customerId, receivableAccountId: receivableId,
      originalInvoiceId: saleDraft.id, returnReason: "Over limit monetary adjustment", returnStockMode: "financial_only",
      items: [{ itemId: returnItem.id, originalLineId: originalSale.items[0].id, qty: 0, rate: 0, adjustmentAmount: 25.01 }]
    })).rejects.toThrow("Adjustment exceeds the remaining line value 25.00");

    const physicalPurchaseReturn = await vouchers.createDraft(user, {
      voucherType: "purchase_return", voucherDate: date, partyId: vendorId, originalPurchaseId: purchaseDraft.id,
      returnStockMode: "physical", returnReason: "Physical return to supplier",
      lines: [{ itemId: returnItem.id, originalLineId: originalPurchaseLine.id, accountId: expenseId, qty: 1 }]
    }) as { id: string };
    await vouchers.post(user, physicalPurchaseReturn.id);

    const [stock, purchaseReturnMovement, salePhysicalMovement, saleValueMovement, itemLayers] = await Promise.all([
      db.stockLedger.aggregate({ where: { companyId: user.companyId, itemId: returnItem.id }, _sum: { qtyIn: true, qtyOut: true, amount: true } }),
      db.stockLedger.findMany({ where: { voucherId: physicalPurchaseReturn.id, itemId: returnItem.id } }),
      db.stockLedger.findMany({ where: { voucherId: physicalSaleReturnPost.voucherId!, itemId: returnItem.id } }),
      db.stockLedger.findMany({ where: { voucherId: valueAdjustmentReturnPost.voucherId!, itemId: returnItem.id } }),
      db.inventoryLayer.findMany({ where: { companyId: user.companyId, itemId: returnItem.id } })
    ]);
    expect((stock._sum.qtyIn ?? new Prisma.Decimal(0)).sub(stock._sum.qtyOut ?? 0).toFixed(2)).toBe("1.00");
    expect(purchaseReturnMovement).toHaveLength(1);
    expect(purchaseReturnMovement[0].qtyOut.toFixed(2)).toBe("1.00");
    expect(purchaseReturnMovement[0].amount.toFixed(2)).toBe("10.00");
    expect(salePhysicalMovement).toHaveLength(1);
    expect(salePhysicalMovement[0].qtyIn.toFixed(2)).toBe("1.00");
    expect(salePhysicalMovement[0].amount.toFixed(2)).toBe("10.00");
    expect(saleValueMovement).toHaveLength(0);
    const remainingLayerQty = itemLayers.reduce((sum, layer) => sum.add(layer.remainingQty), new Prisma.Decimal(0));
    const remainingLayerValue = itemLayers.reduce((sum, layer) => sum.add(layer.remainingQty.mul(layer.unitCost)), new Prisma.Decimal(0));
    expect(remainingLayerQty.toFixed(2)).toBe("1.00");
    expect(remainingLayerValue.toFixed(2)).toBe("10.00");
    await Promise.all([purchaseDraft.id, salePost.voucherId!, physicalSaleReturnPost.voucherId!, valueAdjustmentReturnPost.voucherId!, physicalPurchaseReturn.id].map(assertBalanced));
  });

  it("posts a receipt-backed purchase and dispatch-backed sale without repeating stock movements", async () => {
    const receipt = await inventory.postGoodsReceipt(user, {
      supplierId: vendorId, date, lines: [{ itemId: goodsId, qty: 4, rate: 20 }]
    });
    const purchase = await vouchers.createDraft(user, {
      voucherType: "purchase", voucherDate: date, partyId: vendorId, goodsReceiptId: receipt.receiptId, paymentMethodId,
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
      type: "sales", date, partyId: customerId, stockDispatchId: dispatch.dispatchId, receivableAccountId: receivableId, paymentMethodId,
      items: [{ itemId: goodsId, qty: 2, rate: 40 }]
    });
    const result = await invoices.post(user, sale.id);
    expect(await db.stockLedger.count({ where: { itemId: goodsId } })).toBe(2);
    expect(result.voucherId).toBeTruthy();
    const costLine = await db.voucherLine.findFirstOrThrow({ where: { voucherId: result.voucherId!, description: "Cost of goods sold" } });
    expect(new Prisma.Decimal(costLine.debit).toFixed(2)).toBe("40.00");
    await assertBalanced(result.voucherId!);
  });

  it("allocates posted customer receipts and vendor payments without changing balanced GL entries", async () => {
    const saleDraft = await invoices.createDraft(user, {
      type: "sales", date, partyId: customerId, receivableAccountId: receivableId, paymentMethodId,
      items: [{ itemId, qty: 1, rate: 100, taxCodeIds: [] }]
    });
    const sale = await invoices.post(user, saleDraft.id);
    const receipt = await vouchers.createDraft(user, {
      voucherType: "receipt", voucherDate: date, partyId: customerId,
      lines: [
        { accountId: cashId, debit: 40, description: "Cash received" },
        { accountId: receivableId, partyId: customerId, credit: 40, description: "Customer settlement" }
      ]
    }) as { id: string };
    await vouchers.post(user, receipt.id);
    const customerAllocation = await vouchers.allocateSettlement(user, receipt.id,
      { targetVoucherId: sale.voucherId!, amount: 30 }, "integration-customer-allocate");
    expect(customerAllocation).toMatchObject({ targetOutstandingAfter: new Prisma.Decimal(70) });
    const customerBalances = await vouchers.listOpenBalances(user, customerId);
    expect(customerBalances.data.find((row) => row.id === sale.voucherId)?.remainingAmount.toFixed(2)).toBe("70.00");
    await assertBalanced(receipt.id);
    await assertBalanced(sale.voucherId!);
    await expect(vouchers.allocateSettlement(user, receipt.id,
      { targetVoucherId: sale.voucherId!, amount: 11 }, "integration-customer-overallocate"))
      .rejects.toThrow("Allocation exceeds the source settlement or credit balance");
    const racingAllocations = await Promise.allSettled([
      vouchers.allocateSettlement(user, receipt.id, { targetVoucherId: sale.voucherId!, amount: 6 }, "integration-race-allocate-a"),
      vouchers.allocateSettlement(user, receipt.id, { targetVoucherId: sale.voucherId!, amount: 6 }, "integration-race-allocate-b")
    ]);
    expect(racingAllocations.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(racingAllocations.filter((result) => result.status === "rejected")).toHaveLength(1);
    const originalSale = await invoices.getById(user, sale.id);
    const makeSalesCredit = async () => {
      const draft = await invoices.createDraft(user, {
        type: "sales_return", date, partyId: customerId, receivableAccountId: receivableId,
        originalInvoiceId: sale.id, returnReason: "Settlement integration", returnStockMode: "financial_only",
        items: [{ originalLineId: originalSale.items[0].id, itemId, qty: 0.2, rate: 100 }]
      });
      const posted = await invoices.post(user, draft.id);
      return posted.voucherId!;
    };
    const appliedSalesCreditId = await makeSalesCredit();
    const salesCreditAllocation = await vouchers.allocateSettlement(user, appliedSalesCreditId,
      { targetVoucherId: sale.voucherId!, amount: 20 }, "integration-sales-credit-allocate");
    expect(salesCreditAllocation).toMatchObject({ targetOutstandingAfter: new Prisma.Decimal(44) });
    const refundCreditId = await makeSalesCredit();
    const customerRefund = await vouchers.createDraft(user, {
      voucherType: "payment", voucherDate: date, partyId: customerId,
      lines: [
        { accountId: receivableId, partyId: customerId, debit: 20, description: "Customer refund" },
        { accountId: cashId, credit: 20, description: "Cash refund" }
      ]
    }) as { id: string };
    await vouchers.post(user, customerRefund.id);
    const refundAllocation = await vouchers.allocateSettlement(user, customerRefund.id,
      { targetVoucherId: refundCreditId, amount: 20 }, "integration-sales-refund-allocate");
    expect(refundAllocation).toMatchObject({ targetOutstandingAfter: new Prisma.Decimal(0) });
    await assertBalanced(customerRefund.id);

    const purchase = await vouchers.createDraft(user, {
      voucherType: "purchase", voucherDate: date, partyId: vendorId, paymentMethodId,
      purchaseDocumentKind: "alternative", referenceNo: "SETTLEMENT-TEST",
      lines: [
        { itemId, accountId: expenseId, qty: 1, debit: 80 },
        { accountId: payableId, partyId: vendorId, credit: 80 }
      ]
    }) as { id: string };
    await vouchers.post(user, purchase.id);
    const payment = await vouchers.createDraft(user, {
      voucherType: "payment", voucherDate: date, partyId: vendorId,
      lines: [
        { accountId: payableId, partyId: vendorId, debit: 50, description: "Supplier settlement" },
        { accountId: cashId, credit: 50, description: "Cash paid" }
      ]
    }) as { id: string };
    await vouchers.post(user, payment.id);
    const supplierAllocation = await vouchers.allocateSettlement(user, payment.id,
      { targetVoucherId: purchase.id, amount: 35 }, "integration-supplier-allocate");
    expect(supplierAllocation).toMatchObject({ targetOutstandingAfter: new Prisma.Decimal(45) });
    await assertBalanced(payment.id);
    await assertBalanced(purchase.id);
    const originalPurchaseLine = await db.voucherLine.findFirstOrThrow({ where: { voucherId: purchase.id, itemId } });
    const makeSupplierCredit = async () => {
      const draft = await vouchers.createDraft(user, {
        voucherType: "purchase_return", voucherDate: date, partyId: vendorId, originalPurchaseId: purchase.id,
        returnStockMode: "financial_only", returnReason: "Settlement integration",
        lines: [{ originalLineId: originalPurchaseLine.id, itemId, qty: 0.25, accountId: expenseId }]
      }) as { id: string };
      await vouchers.post(user, draft.id);
      return draft.id;
    };
    const appliedSupplierCreditId = await makeSupplierCredit();
    const supplierCreditLine = await db.voucherLine.findFirstOrThrow({ where: { voucherId: appliedSupplierCreditId, originalLineId: originalPurchaseLine.id } });
    expect(supplierCreditLine.description).toBe("Service");
    const supplierCreditAllocation = await vouchers.allocateSettlement(user, appliedSupplierCreditId,
      { targetVoucherId: purchase.id, amount: 20 }, "integration-supplier-credit-allocate");
    expect(supplierCreditAllocation).toMatchObject({ targetOutstandingAfter: new Prisma.Decimal(25) });
    const supplierRefundCreditId = await makeSupplierCredit();
    const supplierRefund = await vouchers.createDraft(user, {
      voucherType: "receipt", voucherDate: date, partyId: vendorId,
      lines: [
        { accountId: cashId, debit: 20, description: "Supplier refund" },
        { accountId: payableId, partyId: vendorId, credit: 20, description: "Supplier credit settlement" }
      ]
    }) as { id: string };
    await vouchers.post(user, supplierRefund.id);
    const supplierRefundAllocation = await vouchers.allocateSettlement(user, supplierRefund.id,
      { targetVoucherId: supplierRefundCreditId, amount: 20 }, "integration-purchase-refund-allocate");
    expect(supplierRefundAllocation).toMatchObject({ targetOutstandingAfter: new Prisma.Decimal(0) });
    await assertBalanced(supplierRefund.id);
  });

  it("persists six transaction draft forms through authenticated HTTP and settles receipts and payments", async () => {
    const saleDraft = await invoices.createDraft(user, {
      type: "sales", date, partyId: customerId, receivableAccountId: receivableId, paymentMethodId,
      items: [{ itemId, qty: 1, rate: 100 }]
    });
    const sale = await invoices.post(user, saleDraft.id);
    if (!sale.voucherId) throw new Error("Posted sales invoice is missing its settlement voucher");

    const testingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app: INestApplication = testingModule.createNestApplication();
    app.setGlobalPrefix("v1");
    await app.init();
    try {
      const jwt = app.get(JwtService);
      const token = jwt.sign({
        sub: user.sub, companyId: user.companyId, perms: ["voucher.draft.create", "voucher.draft.edit", "voucher.preview", "voucher.post"],
        step: "none", ver: 0
      });
      const api = (method: "get" | "post" | "put", path: string) =>
        request(app.getHttpServer())[method](path).set("Authorization", `Bearer ${token}`);

      const salesDraftBody = {
        type: "sales", date: date.toISOString(), partyId: customerId, receivableAccountId: receivableId,
        items: [{ itemId, qty: 1, rate: 25 }], memo: "Sales draft initial"
      };
      const salesDraftResponse = await api("post", "/v1/invoices/draft").send(salesDraftBody).expect(201);
      const salesDraftId = salesDraftResponse.body.id as string;
      await api("post", `/v1/invoices/${salesDraftId}/draft`).send({ ...salesDraftBody, memo: "Sales draft edited" }).expect(201);
      expect((await api("get", `/v1/invoices/${salesDraftId}`).expect(200)).body).toMatchObject({ status: "draft", memo: "Sales draft edited" });

      const postedSale = await invoices.getById(user, sale.id);
      const salesReturnBody = {
        ...salesDraftBody, type: "sales_return", originalInvoiceId: sale.id, returnReason: "API return draft",
        returnStockMode: "financial_only", items: [{ originalLineId: postedSale.items[0].id, itemId, qty: 0.2, rate: 25 }]
      };
      const salesReturnResponse = await api("post", "/v1/invoices/draft").send(salesReturnBody).expect(201);
      const salesReturnDraftId = salesReturnResponse.body.id as string;
      await api("post", `/v1/invoices/${salesReturnDraftId}/draft`).send({ ...salesReturnBody, returnReason: "Edited API return draft" }).expect(201);
      expect((await api("get", `/v1/invoices/${salesReturnDraftId}`).expect(200)).body).toMatchObject({ status: "draft", returnReason: "Edited API return draft" });

      const receiptLines = [
        { accountId: cashId, debit: 60, credit: 0, description: "Cash received" },
        { accountId: receivableId, partyId: customerId, debit: 0, credit: 60, description: "Customer settlement" }
      ];
      const created = await api("post", "/v1/vouchers/draft").send({
        voucherType: "receipt", voucherDate: date.toISOString(), partyId: customerId, memo: "API settlement draft", lines: receiptLines
      }).expect(201);
      const receiptId = created.body.id as string;
      expect(receiptId).toBeTruthy();

      await api("put", `/v1/vouchers/${receiptId}/draft`).send({
        voucherType: "receipt", voucherDate: date.toISOString(), partyId: customerId, memo: "Edited API settlement", lines: receiptLines
      }).expect(200);
      const retrieved = await api("get", `/v1/vouchers/${receiptId}`).expect(200);
      expect(retrieved.body).toMatchObject({ id: receiptId, status: "draft", memo: "Edited API settlement" });

      await api("post", `/v1/vouchers/${receiptId}/post`).set("Idempotency-Key", "http-api-settlement-post").expect(201);
      const posted = await api("get", `/v1/vouchers/${receiptId}`).expect(200);
      expect(posted.body.status).toBe("posted");

      const allocation = await api("post", `/v1/vouchers/${receiptId}/allocations`)
        .set("Idempotency-Key", "http-api-settlement-allocation")
        .send({ targetVoucherId: sale.voucherId, amount: 60 }).expect(201);
      expect(allocation.body.amount).toBe("60");
      const balances = await api("get", "/v1/vouchers/open-balances").query({ partyId: customerId }).expect(200);
      expect(balances.body.data.find((row: any) => row.id === sale.voucherId)?.remainingAmount).toBe("40");
      const allocations = await api("get", `/v1/vouchers/${receiptId}/allocations`).expect(200);
      expect(allocations.body).toHaveLength(1);
      expect(allocations.body[0]).toMatchObject({ sourceVoucherId: receiptId, targetVoucherId: sale.voucherId, amount: "60" });
      await assertBalanced(receiptId);
      await assertBalanced(sale.voucherId);

      const purchase = await vouchers.createDraft(user, {
        voucherType: "purchase", voucherDate: date, partyId: vendorId, paymentMethodId,
        purchaseDocumentKind: "alternative", referenceNo: "HTTP-SETTLEMENT-01",
        lines: [
          { itemId, accountId: expenseId, qty: 1, debit: 100 },
          { accountId: payableId, partyId: vendorId, credit: 100 }
        ]
      }) as { id: string };
      await vouchers.post(user, purchase.id);

      const purchaseDraftBody = {
        voucherType: "purchase", voucherDate: date.toISOString(), partyId: vendorId,
        purchaseDocumentKind: "alternative", referenceNo: "HTTP-PURCHASE-DRAFT-01", memo: "Purchase draft initial",
        lines: [
          { itemId, accountId: expenseId, qty: 1, debit: 25 },
          { accountId: payableId, partyId: vendorId, credit: 25 }
        ]
      };
      const purchaseDraftResponse = await api("post", "/v1/vouchers/draft").send(purchaseDraftBody).expect(201);
      const purchaseDraftId = purchaseDraftResponse.body.id as string;
      await api("put", `/v1/vouchers/${purchaseDraftId}/draft`).send({ ...purchaseDraftBody, memo: "Purchase draft edited" }).expect(200);
      expect((await api("get", `/v1/vouchers/${purchaseDraftId}`).expect(200)).body).toMatchObject({ status: "draft", memo: "Purchase draft edited" });

      const postedPurchase = await vouchers.getById(user, purchase.id);
      const postedPurchaseItem = postedPurchase.lines.find((line: any) => line.itemId);
      if (!postedPurchaseItem) throw new Error("Posted purchase is missing its source item line");
      const purchaseReturnBody = {
        voucherType: "purchase_return", voucherDate: date.toISOString(), partyId: vendorId,
        originalPurchaseId: purchase.id, returnReason: "API supplier return draft", returnStockMode: "financial_only",
        lines: [{ originalLineId: postedPurchaseItem.id, itemId, accountId: expenseId, qty: 0.2 }]
      };
      const purchaseReturnResponse = await api("post", "/v1/vouchers/draft").send(purchaseReturnBody).expect(201);
      const purchaseReturnDraftId = purchaseReturnResponse.body.id as string;
      await api("put", `/v1/vouchers/${purchaseReturnDraftId}/draft`).send({ ...purchaseReturnBody, returnReason: "Edited API supplier return" }).expect(200);
      expect((await api("get", `/v1/vouchers/${purchaseReturnDraftId}`).expect(200)).body).toMatchObject({ status: "draft", returnReason: "Edited API supplier return" });

      const paymentLines = [
        { accountId: payableId, partyId: vendorId, debit: 60, credit: 0, description: "Supplier payment" },
        { accountId: cashId, debit: 0, credit: 60, description: "Cash paid" }
      ];
      const paymentDraft = await api("post", "/v1/vouchers/draft").send({
        voucherType: "payment", voucherDate: date.toISOString(), partyId: vendorId, memo: "API payment draft", lines: paymentLines
      }).expect(201);
      const paymentId = paymentDraft.body.id as string;
      await api("put", `/v1/vouchers/${paymentId}/draft`).send({
        voucherType: "payment", voucherDate: date.toISOString(), partyId: vendorId, memo: "Edited API payment", lines: paymentLines
      }).expect(200);
      expect((await api("get", `/v1/vouchers/${paymentId}`).expect(200)).body.memo).toBe("Edited API payment");
      await api("post", `/v1/vouchers/${paymentId}/post`).set("Idempotency-Key", "http-api-settlement-payment-post").expect(201);
      const paymentAllocation = await api("post", `/v1/vouchers/${paymentId}/allocations`)
        .set("Idempotency-Key", "http-api-settlement-payment-allocation")
        .send({ targetVoucherId: purchase.id, amount: 60 }).expect(201);
      expect(paymentAllocation.body.amount).toBe("60");
      const supplierBalances = await api("get", "/v1/vouchers/open-balances").query({ partyId: vendorId }).expect(200);
      expect(supplierBalances.body.data.find((row: any) => row.id === purchase.id)?.remainingAmount).toBe("40");
      await assertBalanced(paymentId);
      await assertBalanced(purchase.id);
    } finally {
      await app.close();
    }
  });

  it("posts and allocates mixed cash and bank receipts against a partially settled invoice", async () => {
    const draft = await invoices.createDraft(user, {
      type: "sales", date, partyId: customerId, receivableAccountId: receivableId, paymentMethodId,
      items: [{ itemId, qty: 1, rate: 30, taxCodeIds: [] }]
    });
    const sale = await invoices.post(user, draft.id);
    const receipt = await vouchers.createDraft(user, {
      voucherType: "receipt", voucherDate: date, partyId: customerId,
      lines: [
        { accountId: cashId, debit: 10, description: "Cash tender" },
        { accountId: bankId, debit: 20, description: "Bank transfer" },
        { accountId: receivableId, partyId: customerId, credit: 30, description: "Mixed tender settlement" }
      ]
    }) as { id: string };
    await vouchers.post(user, receipt.id);
    const result = await vouchers.allocateSettlement(user, receipt.id,
      { targetVoucherId: sale.voucherId!, amount: 30 }, "integration-mixed-tender-allocate");
    expect(result).toMatchObject({ targetOutstandingAfter: new Prisma.Decimal(0) });
    const tenders = await db.voucherLine.findMany({ where: { voucherId: receipt.id, accountId: { in: [cashId, bankId] } } });
    expect(tenders).toHaveLength(2);
    await assertBalanced(receipt.id);
    await assertBalanced(sale.voucherId!);
  });

  it("derives credit due dates and rejects due dates before sales and purchase documents", async () => {
    const catalogItem = await db.item.findUniqueOrThrow({ where: { id: itemId } });
    await db.item.update({ where: { id: itemId }, data: { unit: null } });
    await expect(invoices.createDraft(user, {
      type: "sales", date, partyId: customerId, receivableAccountId: receivableId, paymentMethodId,
      items: [{ itemId, qty: 1, rate: 10, taxCodeIds: [] }]
    })).rejects.toThrow("requires a unit");
    await expect(vouchers.createDraft(user, {
      voucherType: "purchase", voucherDate: date, partyId: vendorId,
      purchaseDocumentKind: "alternative", referenceNo: "UNIT-INVALID",
      lines: [{ itemId, accountId: expenseId, qty: 1, debit: 10 }, { accountId: payableId, partyId: vendorId, credit: 10 }]
    })).rejects.toThrow("requires a unit");
    await db.item.update({ where: { id: itemId }, data: { unit: catalogItem.unit } });

    const missingSalesMethod = await invoices.createDraft(user, {
      type: "sales", date, partyId: customerId, receivableAccountId: receivableId,
      items: [{ itemId, qty: 1, rate: 10, taxCodeIds: [] }]
    });
    await expect(invoices.post(user, missingSalesMethod.id)).rejects.toThrow("Select a payment method");
    const inactiveMethodDraft = await invoices.createDraft(user, {
      type: "sales", date, partyId: customerId, receivableAccountId: receivableId, paymentMethodId,
      items: [{ itemId, qty: 1, rate: 10, taxCodeIds: [] }]
    });
    await db.paymentMethod.update({ where: { id: paymentMethodId }, data: { isActive: false } });
    await expect(invoices.post(user, inactiveMethodDraft.id)).rejects.toThrow("Invalid payment method");
    await db.paymentMethod.update({ where: { id: paymentMethodId }, data: { isActive: true } });
    const missingPurchaseMethod = await vouchers.createDraft(user, {
      voucherType: "purchase", voucherDate: date, partyId: vendorId,
      purchaseDocumentKind: "alternative", referenceNo: "MISSING-METHOD",
      lines: [{ itemId, accountId: expenseId, qty: 1, debit: 10 }, { accountId: payableId, partyId: vendorId, credit: 10 }]
    }) as { id: string };
    await expect(vouchers.post(user, missingPurchaseMethod.id)).rejects.toThrow("Select a payment method");

    await db.party.update({ where: { id: customerId }, data: { creditDays: 30 } });
    const salesDraft = await invoices.createDraft(user, {
      type: "sales", date, partyId: customerId, receivableAccountId: receivableId, paymentMethodId,
      dueDate: new Date("2026-12-05T00:00:00.000Z"),
      items: [{ itemId, qty: 1, rate: 10, taxCodeIds: [] }]
    });
    await expect(invoices.post(user, salesDraft.id)).rejects.toThrow("Invoice due date cannot be before the invoice date");
    await db.party.update({ where: { id: customerId }, data: { creditDays: 30 } });
    const validSalesDraft = await invoices.createDraft(user, {
      type: "sales", date, partyId: customerId, receivableAccountId: receivableId, paymentMethodId,
      items: [{ itemId, qty: 1, rate: 10, taxCodeIds: [] }]
    });
    const sale = await invoices.post(user, validSalesDraft.id);
    expect(sale.dueDate?.toISOString()).toBe("2027-01-05T00:00:00.000Z");
    expect((await invoices.getById(user, sale.id)).items[0].description).toBe("Service");
    const salePrint = await new PdfService(db).printInvoice(user, sale.id);
    expect(salePrint.html).toContain("Due date (AD)");
    expect(salePrint.html).toContain("2027-01-05");

    await db.party.update({ where: { id: vendorId }, data: { creditDays: 14 } });
    const purchaseDraft = await vouchers.createDraft(user, {
      voucherType: "purchase", voucherDate: date, partyId: vendorId, paymentMethodId, dueDate: new Date("2026-12-05T00:00:00.000Z"),
      purchaseDocumentKind: "alternative", referenceNo: "DUE-INVALID",
      lines: [{ accountId: expenseId, debit: 10 }, { accountId: payableId, partyId: vendorId, credit: 10 }]
    }) as { id: string };
    await expect(vouchers.post(user, purchaseDraft.id)).rejects.toThrow("Purchase due date cannot be before the invoice date");
    const validPurchaseDraft = await vouchers.createDraft(user, {
      voucherType: "purchase", voucherDate: date, partyId: vendorId, paymentMethodId,
      purchaseDocumentKind: "alternative", referenceNo: "DUE-VALID",
      lines: [{ accountId: expenseId, debit: 10 }, { accountId: payableId, partyId: vendorId, credit: 10 }]
    }) as { id: string };
    await vouchers.post(user, validPurchaseDraft.id);
    const purchase = await db.voucher.findUniqueOrThrow({ where: { id: validPurchaseDraft.id } });
    expect(purchase.dueDate?.toISOString()).toBe("2026-12-20T00:00:00.000Z");
    const purchasePrint = await new PdfService(db).printPurchase(user, purchase.id);
    expect(purchasePrint.html).toContain("Due date (AD)");
    expect(purchasePrint.html).toContain("2026-12-20");
    await db.party.update({ where: { id: customerId }, data: { creditDays: null } });
    await db.party.update({ where: { id: vendorId }, data: { creditDays: null } });
  });

  it("deduplicates concurrent quotation and order creation retries by tenant, action, key and payload", async () => {
    const quotationInput = {
      partyId: customerId,
      quotationDate: date,
      memo: "idempotent quotation",
      items: [{ description: "Consulting", qty: 1, rate: 125 }]
    };
    const quotationKey = `idem-quotation-${customerId}`;
    const [quotationA, quotationB] = await Promise.all([
      quotations.create(user, quotationInput, quotationKey),
      quotations.create(user, quotationInput, quotationKey)
    ]) as any[];
    expect(quotationA.id).toBe(quotationB.id);
    await expect(quotations.create(user, { ...quotationInput, memo: "changed payload" }, quotationKey))
      .rejects.toThrow("Idempotency key reused with different payload");

    const salesInput = { partyId: customerId, status: "draft" as const, orderDate: date, items: [{ itemId, qty: 1, rate: 125 }] };
    const salesKey = `idem-sales-order-${customerId}`;
    const [salesA, salesB] = await Promise.all([
      salesOrders.create(user, salesInput, salesKey),
      salesOrders.create(user, salesInput, salesKey)
    ]) as any[];
    expect(salesA.id).toBe(salesB.id);
    await expect(salesOrders.create(user, { ...salesInput, memo: "changed payload" }, salesKey))
      .rejects.toThrow("Idempotency key reused with different payload");

    const purchaseInput = { partyId: vendorId, status: "draft" as const, orderDate: date, items: [{ itemId: goodsId, qty: 1, rate: 125 }] };
    const purchaseKey = `idem-purchase-order-${vendorId}`;
    const [purchaseA, purchaseB] = await Promise.all([
      purchaseOrders.create(user, purchaseInput, purchaseKey),
      purchaseOrders.create(user, purchaseInput, purchaseKey)
    ]) as any[];
    expect(purchaseA.id).toBe(purchaseB.id);
    await expect(purchaseOrders.create(user, { ...purchaseInput, memo: "changed payload" }, purchaseKey))
      .rejects.toThrow("Idempotency key reused with different payload");
  });

  it("persists and retrieves optional due dates on sales and purchase orders without posting GL", async () => {
    const voucherCountBefore = await db.voucher.count({ where: { companyId: user.companyId } });
    const missingUnitItem = await db.item.create({ data: {
      companyId: user.companyId, name: "Unitless order item", type: "goods", unit: null,
      incomeAccountId: (await db.chartOfAccount.findFirstOrThrow({ where: { companyId: user.companyId, code: "4000" } })).id,
      expenseAccountId: expenseId
    } });
    const salesOrderCountBefore = await db.salesOrder.count({ where: { companyId: user.companyId } });
    const purchaseOrderCountBefore = await db.purchaseOrder.count({ where: { companyId: user.companyId } });
    await expect(salesOrders.create(user, {
      partyId: customerId, orderDate: date, items: [{ itemId: missingUnitItem.id, qty: 1, rate: 10 }]
    }, `unitless-sales-${missingUnitItem.id}`)).rejects.toThrow("Unitless order item requires a unit before it can be ordered");
    await expect(purchaseOrders.create(user, {
      partyId: vendorId, orderDate: date, items: [{ itemId: missingUnitItem.id, qty: 1, rate: 10 }]
    }, `unitless-purchase-${missingUnitItem.id}`)).rejects.toThrow("Unitless order item requires a unit before it can be ordered");
    expect(await db.salesOrder.count({ where: { companyId: user.companyId } })).toBe(salesOrderCountBefore);
    expect(await db.purchaseOrder.count({ where: { companyId: user.companyId } })).toBe(purchaseOrderCountBefore);

    const salesInput = {
      partyId: customerId, status: "draft" as const, orderDate: date,
      dueDate: new Date("2026-12-05T00:00:00.000Z"),
      items: [{ itemId, qty: 1, rate: 12 }]
    };
    await expect(salesOrders.create(user, salesInput, `invalid-sales-${customerId}`)).rejects.toThrow("Sales order due date cannot be before the order date");
    const validSales = await salesOrders.create(user, { ...salesInput, dueDate: new Date("2026-12-20T00:00:00.000Z") }, `valid-sales-${customerId}`);
    expect(validSales.dueDate?.toISOString()).toBe("2026-12-20T00:00:00.000Z");
    expect(validSales.items[0].description).toBe("Service");
    await salesOrders.update(user, validSales.id, { ...salesInput, dueDate: new Date("2026-12-22T00:00:00.000Z") });
    const fetchedSalesOrder = await salesOrders.getById(user, validSales.id);
    expect(fetchedSalesOrder.dueDate?.toISOString()).toBe("2026-12-22T00:00:00.000Z");
    expect(fetchedSalesOrder.company).toMatchObject({ name: "Posting test company", address: "Test billing address" });

    const purchaseInput = {
      partyId: vendorId, status: "draft" as const, orderDate: date,
      dueDate: new Date("2026-12-05T00:00:00.000Z"),
      items: [{ itemId: goodsId, qty: 1, rate: 15 }]
    };
    await expect(purchaseOrders.create(user, purchaseInput, `invalid-purchase-${vendorId}`)).rejects.toThrow("Purchase order due date cannot be before the order date");
    const validPurchase = await purchaseOrders.create(user, { ...purchaseInput, dueDate: new Date("2026-12-25T00:00:00.000Z") }, `valid-purchase-${vendorId}`);
    expect(validPurchase.dueDate?.toISOString()).toBe("2026-12-25T00:00:00.000Z");
    expect(validPurchase.items[0].description).toBe("Goods");
    await purchaseOrders.update(user, validPurchase.id, { ...purchaseInput, dueDate: new Date("2026-12-27T00:00:00.000Z") });
    const fetchedPurchaseOrder = await purchaseOrders.getById(user, validPurchase.id);
    expect(fetchedPurchaseOrder.dueDate?.toISOString()).toBe("2026-12-27T00:00:00.000Z");
    expect(fetchedPurchaseOrder.company).toMatchObject({ name: "Posting test company", address: "Test billing address" });
    expect(await db.voucher.count({ where: { companyId: user.companyId } })).toBe(voucherCountBefore);
  });

  it("requires HS codes for imported goods and preserves the original code through invoice and return printing", async () => {
    const revenue = await db.chartOfAccount.findFirstOrThrow({ where: { companyId: user.companyId, code: "4000" } });
    const imported = await db.item.create({ data: {
      companyId: user.companyId, name: "Imported device", type: "goods", origin: "imported", unit: "each", trackInventory: false,
      productType: "Portable computer", size: "14 inch", model: "X-1", brand: "Example",
      incomeAccountId: revenue.id,
      expenseAccountId: expenseId
    } });
    const salesDraft = await invoices.createDraft(user, {
      type: "sales", date, partyId: customerId, receivableAccountId: receivableId, paymentMethodId,
      items: [{ itemId: imported.id, qty: 1, rate: 40 }]
    });
    await expect(invoices.post(user, salesDraft.id)).rejects.toThrow("four HS code digits");
    await db.item.update({ where: { id: imported.id }, data: { hsCode: "8471.30" } });
    const sale = await invoices.post(user, salesDraft.id);
    const saleLine = (await invoices.getById(user, sale.id)).items[0];
    const salesPrint = (await new PdfService(db).printInvoice(user, sale.id)).html;
    expect(salesPrint).toContain("8471.30");
    expect(salesPrint).toContain("Portable computer · 14 inch · X-1 · Example");
    await db.item.update({ where: { id: imported.id }, data: { hsCode: "9999.00", productType: "Changed type", size: "Changed size", model: "Changed model", brand: "Changed brand" } });
    const salesReturn = await invoices.createDraft(user, {
      type: "sales_return", date, partyId: customerId, receivableAccountId: receivableId,
      originalInvoiceId: sale.id, returnReason: "Imported device return", returnStockMode: "financial_only",
      items: [{ originalLineId: saleLine.id, itemId: imported.id, qty: 1, rate: 40 }]
    });
    await invoices.post(user, salesReturn.id);
    const salesReturnPrint = (await new PdfService(db).printInvoice(user, salesReturn.id)).html;
    expect(salesReturnPrint).toContain("8471.30");
    expect(salesReturnPrint).toContain("Portable computer · 14 inch · X-1 · Example");

    const purchaseDraft = await vouchers.createDraft(user, {
      voucherType: "purchase", voucherDate: date, partyId: vendorId, paymentMethodId,
      purchaseDocumentKind: "alternative", referenceNo: "IMPORTED-GOODS-01",
      lines: [{ itemId: imported.id, accountId: expenseId, qty: 1, debit: 25 }, { accountId: payableId, partyId: vendorId, credit: 25 }]
    }) as { id: string };
    await expect(vouchers.post(user, purchaseDraft.id)).resolves.toBeDefined();
    const purchaseLine = (await vouchers.getById(user, purchaseDraft.id)).lines.find((line: any) => line.itemId);
    if (!purchaseLine) throw new Error("Posted purchase did not return its imported item line");
    const purchasePrint = (await new PdfService(db).printPurchase(user, purchaseDraft.id)).html;
    expect(purchasePrint).toContain("9999.00");
    expect(purchasePrint).toContain("Changed type · Changed size · Changed model · Changed brand");
    await db.item.update({ where: { id: imported.id }, data: { hsCode: "1111.00", productType: "Final type", size: "Final size", model: "Final model", brand: "Final brand" } });
    const purchaseReturn = await vouchers.createDraft(user, {
      voucherType: "purchase_return", voucherDate: date, partyId: vendorId, originalPurchaseId: purchaseDraft.id,
      returnStockMode: "financial_only", returnReason: "Imported device purchase return",
      lines: [{ originalLineId: purchaseLine.id, itemId: imported.id, qty: 1, accountId: expenseId }]
    }) as { id: string };
    await vouchers.post(user, purchaseReturn.id);
    const purchaseReturnPrint = (await new PdfService(db).printPurchase(user, purchaseReturn.id)).html;
    expect(purchaseReturnPrint).toContain("9999.00");
    expect(purchaseReturnPrint).toContain("Changed type · Changed size · Changed model · Changed brand");
  });

  it("reports only each overdue invoice's unpaid balance, excluding settled and not-yet-due invoices", async () => {
    const customer = await db.party.create({ data: {
      companyId: user.companyId, type: "customer", name: "Aging test customer", receivableAccountId: receivableId
    } });
    const createSale = async (amount: number, invoiceDate: Date, dueDate: Date) => {
      const draft = await invoices.createDraft(user, {
        type: "sales", date: invoiceDate, dueDate, partyId: customer.id, receivableAccountId: receivableId, paymentMethodId,
        items: [{ itemId, qty: 1, rate: amount }]
      });
      return invoices.post(user, draft.id);
    };
    const settled = await createSale(100, new Date("2026-11-01T00:00:00.000Z"), new Date("2026-11-10T00:00:00.000Z"));
    const partial = await createSale(200, new Date("2026-11-02T00:00:00.000Z"), new Date("2026-11-11T00:00:00.000Z"));
    await createSale(80, new Date("2026-11-20T00:00:00.000Z"), new Date("2026-12-10T00:00:00.000Z"));

    const createReceipt = async (amount: number) => {
      const receipt = await vouchers.createDraft(user, {
        voucherType: "receipt", voucherDate: new Date("2026-11-25T00:00:00.000Z"), partyId: customer.id,
        lines: [
          { accountId: cashId, debit: amount },
          { accountId: receivableId, partyId: customer.id, credit: amount }
        ]
      }) as { id: string };
      await vouchers.post(user, receipt.id);
      return receipt.id;
    };
    const settledReceipt = await createReceipt(100);
    await vouchers.allocateSettlement(user, settledReceipt, { targetVoucherId: settled.voucherId!, amount: 100 }, "aging-settled-allocation");
    const partialReceipt = await createReceipt(50);
    await vouchers.allocateSettlement(user, partialReceipt, { targetVoucherId: partial.voucherId!, amount: 50 }, "aging-partial-allocation");

    const overdue = await (new DashboardService(db) as any).getOverdueReceivables(user.companyId, new Date("2026-12-01T00:00:00.000Z"));
    expect(overdue.overdueReceivables.toFixed(2)).toBe("150.00");
    expect(overdue.overdueCustomers).toEqual([{ partyId: customer.id, name: customer.name, amount: 150 }]);
  });

  it("reconciles separate opening balances and rejects duplicate or cross-tenant posts", async () => {
    const [customerAdvanceAccount, supplierAdvanceAccount, counterpart] = await Promise.all([
      db.chartOfAccount.create({
        data: {
          companyId: user.companyId, code: "3120", name: "Customer Advances",
          type: "liability", isPostable: true, controlPurpose: "customer_advance"
        }
      }),
      db.chartOfAccount.create({
        data: {
          companyId: user.companyId, code: "1210", name: "Supplier Advances",
          type: "asset", isPostable: true, controlPurpose: "supplier_advance"
        }
      }),
      db.chartOfAccount.create({
        data: {
          companyId: user.companyId, code: "3900", name: "Opening Equity",
          type: "equity", isPostable: true, controlPurpose: "general"
        }
      })
    ]);
    expect(customerAdvanceAccount).toMatchObject({
      type: "liability",
      controlPurpose: "customer_advance"
    });
    expect(supplierAdvanceAccount).toMatchObject({
      type: "asset",
      controlPurpose: "supplier_advance"
    });
    const openingParty = await db.party.create({
      data: {
        companyId: user.companyId,
        type: "both",
        name: "Opening balance both-role party",
        receivableAccountId: receivableId,
        payableAccountId: payableId
      }
    });
    const openingInput = {
      openingDate: date,
      referenceNo: `OPEN-${openingParty.id}`,
      currency: "USD",
      exchangeRate: 133,
      counterpartAccountId: counterpart.id,
      receivableAmount: 120,
      payableAmount: 80,
      customerAdvanceAmount: 30,
      supplierAdvanceAmount: 10
    };

    const parties = new PartiesService(db);
    const testingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app: INestApplication = testingModule.createNestApplication();
    app.setGlobalPrefix("v1");
    await app.init();
    try {
      const token = app.get(JwtService).sign({
        sub: user.sub,
        companyId: user.companyId,
        perms: ["masters.write", "voucher.post"],
        step: "none",
        ver: 0
      });
      const openingResponse = await request(app.getHttpServer())
        .post(`/v1/parties/${openingParty.id}/opening-balance`)
        .set("Authorization", `Bearer ${token}`)
        .send({ ...openingInput, openingDate: openingInput.openingDate.toISOString() })
        .expect(201);
      const openingVoucherId = openingResponse.body.id as string;
      expect(openingResponse.body.status).toBe("posted");
      const voucherCountBeforeDetail = await db.voucher.count({ where: { companyId: user.companyId } });
      const reconciledDetails = await request(app.getHttpServer())
        .post(`/v1/parties/${openingParty.id}/opening-details`)
        .set("Authorization", `Bearer ${token}`)
        .set("Idempotency-Key", `opening-detail-${openingParty.id}`)
        .send({
          details: [{
            accountId: receivableId,
            referenceNo: "OPEN-INV-01",
            documentDate: date.toISOString(),
            dueDate: new Date(date.getTime() + 30 * 86400000).toISOString(),
            amount: 5000
          }]
        })
        .expect(201);
      const openingDetailId = reconciledDetails.body.data[0].id as string;
      expect(reconciledDetails.body.data[0].amount).toBe("5000");
      expect(await db.voucher.count({ where: { companyId: user.companyId } })).toBe(voucherCountBeforeDetail);
      const voucherCurrency = await db.voucher.findUniqueOrThrow({
        where: { id: openingVoucherId },
        select: {
          documentCurrency: true,
          documentExchangeRate: true,
          fiscalSessionId: true,
          voucherDate: true,
          voucherType: true
        }
      });
      expect(voucherCurrency.documentCurrency).toBe("USD");
      expect(voucherCurrency.documentExchangeRate.equals(133)).toBe(true);
      expect(voucherCurrency.fiscalSessionId).toBe(fiscalId);
      expect(voucherCurrency.voucherDate.toISOString()).toBe(date.toISOString());
      expect(voucherCurrency.voucherType).toBe("opening");
      const lines = await db.voucherLine.findMany({
        where: { voucherId: openingVoucherId },
        orderBy: { lineNo: "asc" }
      });
      const [openingCustomerAdvance, openingSupplierAdvance] = await Promise.all([
        db.chartOfAccount.findFirstOrThrow({ where: { companyId: user.companyId, type: "liability", controlPurpose: "customer_advance", isActive: true, isPostable: true }, orderBy: { code: "asc" } }),
        db.chartOfAccount.findFirstOrThrow({ where: { companyId: user.companyId, type: "asset", controlPurpose: "supplier_advance", isActive: true, isPostable: true }, orderBy: { code: "asc" } })
      ]);
      const debitTotal = lines.reduce((total, line) => total.add(line.debit), new Prisma.Decimal(0));
      const creditTotal = lines.reduce((total, line) => total.add(line.credit), new Prisma.Decimal(0));
      const lineFor = (accountId: string) => lines.find((line) => line.accountId === accountId);

      expect(lines).toHaveLength(5);
      expect(debitTotal.toFixed(2)).toBe("17290.00");
      expect(creditTotal.toFixed(2)).toBe("17290.00");
      expect(lineFor(receivableId)?.debit.toFixed(2)).toBe("15960.00");
      expect(lineFor(receivableId)?.partyId).toBe(openingParty.id);
      expect(lineFor(payableId)?.credit.toFixed(2)).toBe("10640.00");
      expect(lineFor(payableId)?.partyId).toBe(openingParty.id);
      expect(lineFor(openingCustomerAdvance.id)?.credit.toFixed(2)).toBe("3990.00");
      expect(lineFor(openingCustomerAdvance.id)?.partyId).toBe(openingParty.id);
      expect(lineFor(openingSupplierAdvance.id)?.debit.toFixed(2)).toBe("1330.00");
      expect(lineFor(openingSupplierAdvance.id)?.partyId).toBe(openingParty.id);
      expect(lineFor(openingAdjustmentId)?.credit.toFixed(2)).toBe("2660.00");
      expect(lineFor(openingAdjustmentId)?.partyId).toBeNull();

      const savedParty = await db.party.findUniqueOrThrow({ where: { id: openingParty.id } });
      expect(savedParty).toMatchObject({ type: "both", openingVoucherId });
      const directory = await parties.list(user, { includeBalance: true, asOf: date });
      const balance = directory.find((candidate) => candidate.id === openingParty.id);
      expect(balance).toMatchObject({
        type: "both",
        financialPosition: "net_debit"
      });
      expect(balance?.tradeReceivableBalance.toFixed(2)).toBe("15960.00");
      expect(balance?.tradePayableBalance.toFixed(2)).toBe("10640.00");
      expect(balance?.customerAdvanceBalance.toFixed(2)).toBe("3990.00");
      expect(balance?.supplierAdvanceBalance.toFixed(2)).toBe("1330.00");
      expect(balance?.netFinancialExposure.toFixed(2)).toBe("2660.00");

      const openingReceipt = await vouchers.createDraft(user, {
        voucherType: "receipt",
        voucherDate: date,
        partyId: openingParty.id,
        lines: [
          { accountId: cashId, debit: 1330 },
          { accountId: receivableId, partyId: openingParty.id, credit: 1330 }
        ]
      }) as { id: string };
      await vouchers.post(user, openingReceipt.id);
      await vouchers.allocateSettlement(
        user,
        openingReceipt.id,
        { targetVoucherId: openingVoucherId, amount: 1330 },
        `opening-receipt-${openingParty.id}`
      );
      const originalOpeningAllocation = await db.voucherSettlementAllocation.findFirstOrThrow({
        where: { sourceVoucherId: openingReceipt.id, targetVoucherId: openingVoucherId }
      });
      expect(originalOpeningAllocation.openingDetailId).toBe(openingDetailId);
      await request(app.getHttpServer())
        .post(`/v1/vouchers/${openingReceipt.id}/allocations/${originalOpeningAllocation.id}/reverse`)
        .set("Authorization", `Bearer ${token}`)
        .set("Idempotency-Key", `reverse-opening-${openingParty.id}`)
        .send({ reason: "Correct opening invoice allocation" })
        .expect(201);
      const reassignedOpeningAllocation = await vouchers.allocateSettlement(
        user,
        openingReceipt.id,
        {
          targetVoucherId: openingVoucherId,
          amount: 1330,
          allocationMode: "explicit",
          detailAllocations: [{ detailId: openingDetailId, amount: 1000 }],
          reassignmentOfAllocationId: originalOpeningAllocation.id
        },
        `reassign-opening-${openingParty.id}`
      );
      expect(reassignedOpeningAllocation).toMatchObject({
        allocations: [
          { amount: new Prisma.Decimal(1000), reassignmentOfAllocationId: originalOpeningAllocation.id },
          { amount: new Prisma.Decimal(330), reassignmentOfAllocationId: originalOpeningAllocation.id }
        ]
      });
      const openingDetailAfterAllocation = await db.partyOpeningBalanceDetail.findUniqueOrThrow({
        where: { id: openingDetailId }
      });
      expect(openingDetailAfterAllocation.amount.toFixed(2)).toBe("5000.00");
      expect(await db.voucherSettlementAllocation.findUniqueOrThrow({
        where: { id: originalOpeningAllocation.id }
      })).toMatchObject({
        reversedByUserId: user.sub,
        reversalReason: "Correct opening invoice allocation"
      });
      await db.voucherSettlementAllocation.update({
        where: { id: originalOpeningAllocation.id },
        data: {
          reversedAt: new Date("2026-12-09T12:00:00.000Z"),
          reversalDate: new Date("2026-12-09T00:00:00.000Z")
        }
      });
      const priorAging = await parties.aging(user, openingParty.id, { asOf: new Date("2026-12-08T00:00:00.000Z") });
      expect(priorAging.receivable.totals.current.toFixed(2)).toBe("3670.00");
      expect(priorAging.receivable.unagedOpeningBalance.toFixed(2)).toBe("10960.00");
      const openingPayment = await vouchers.createDraft(user, {
        voucherType: "payment",
        voucherDate: date,
        partyId: openingParty.id,
        lines: [
          { accountId: payableId, partyId: openingParty.id, debit: 2660 },
          { accountId: cashId, credit: 2660 }
        ]
      }) as { id: string };
      await vouchers.post(user, openingPayment.id);
      await vouchers.allocateSettlement(
        user,
        openingPayment.id,
        { targetVoucherId: openingVoucherId, amount: 2660 },
        `opening-payment-${openingParty.id}`
      );
      const activePaymentAllocations = await db.voucherSettlementAllocation.findMany({
        where: { sourceVoucherId: openingPayment.id, reversedAt: null },
        select: { openingDetailId: true, amount: true }
      });
      expect(activePaymentAllocations.reduce((sum, allocation) => sum.add(allocation.amount), new Prisma.Decimal(0)).toFixed(2)).toBe("2660.00");
      const openingAging = await parties.aging(user, openingParty.id, { asOf: new Date("2026-12-10T00:00:00.000Z") });
      expect(openingAging.receivable.unagedOpeningBalance.toFixed(2)).toBe("10630.00");
      expect(openingAging.payable.unagedOpeningBalance.toFixed(2)).toBe("7980.00");
      expect(openingAging.receivable.totals.current.toFixed(2)).toBe("4000.00");
      expect(openingAging.payable.totals.over_90.toFixed(2)).toBe("0.00");
      const receivableBuckets = Object.values(openingAging.receivable.totals)
        .reduce((total, amount) => total + Number(amount), 0);
      const payableBuckets = Object.values(openingAging.payable.totals)
        .reduce((total, amount) => total + Number(amount), 0);
      expect((receivableBuckets + Number(openingAging.receivable.unagedOpeningBalance)).toFixed(2))
        .toBe((openingInput.receivableAmount * openingInput.exchangeRate - 1330).toFixed(2));
      expect((payableBuckets + Number(openingAging.payable.unagedOpeningBalance)).toFixed(2))
        .toBe((openingInput.payableAmount * openingInput.exchangeRate - 2660).toFixed(2));
      const openBalances = await vouchers.listOpenBalances(user, openingParty.id);
      expect(openBalances.data).toHaveLength(2);
      expect(openBalances.data.map((entry) => entry.remainingAmount.toFixed(2)).sort()).toEqual(["14630.00", "7980.00"]);
      const reconciledProfile = await parties.get(user, openingParty.id);
      expect(reconciledProfile.openDocuments.find((document) => document.invoiceNo === "OPEN-INV-01")?.outstanding.toFixed(2))
        .toBe("4000.00");

      const reports = new ReportsService(db, {} as any, parties);
      const receivableLedger = await reports.partyLedger(user.companyId, {
        partyId: openingParty.id, accountId: receivableId, from: date, to: date
      });
      const payableLedger = await reports.partyLedger(user.companyId, {
        partyId: openingParty.id, accountId: payableId, from: date, to: date
      });
      const partyLedger = await reports.partyLedger(user.companyId, {
        partyId: openingParty.id, from: date, to: date
      });
      expect(receivableLedger.balance.toFixed(2)).toBe("14630.00");
      expect(payableLedger.balance.toFixed(2)).toBe("-7980.00");
      expect(reconciledProfile.netFinancialExposure.toFixed(2)).toBe(partyLedger.balance.toFixed(2));

      await request(app.getHttpServer())
        .post(`/v1/parties/${openingParty.id}/opening-balance`)
        .set("Authorization", `Bearer ${token}`)
        .send({ ...openingInput, openingDate: openingInput.openingDate.toISOString() })
        .expect(409);

      const otherCompany = await db.company.create({
        data: { name: "Opening balance tenant isolation", address: "Other tenant" }
      });
      const otherUser = await db.user.create({
        data: {
          companyId: otherCompany.id,
          email: `opening-isolation-${Date.now()}@example.invalid`,
          passwordHash: "fixture"
        }
      });
      const otherToken = app.get(JwtService).sign({
        sub: otherUser.id,
        companyId: otherCompany.id,
        perms: ["masters.write"],
        step: "none",
        ver: 0
      });
      await request(app.getHttpServer())
        .post(`/v1/parties/${openingParty.id}/opening-balance`)
        .set("Authorization", `Bearer ${otherToken}`)
        .send({ ...openingInput, openingDate: openingInput.openingDate.toISOString() })
        .expect(404);
      expect(await db.voucher.count({
        where: { companyId: user.companyId, referenceNo: openingInput.referenceNo }
      })).toBe(1);
    } finally {
      await app.close();
    }
  });

  it("reconciles an allocated invoice's party profile to the receivable GL", async () => {
    const party = await db.party.create({
      data: {
        companyId: user.companyId,
        type: "customer",
        name: "Allocated balance reconciliation customer",
        receivableAccountId: receivableId
      }
    });
    const saleDraft = await invoices.createDraft(user, {
      type: "sales",
      date,
      partyId: party.id,
      receivableAccountId: receivableId,
      paymentMethodId,
      items: [{ itemId, qty: 1, rate: 100 }]
    });
    const sale = await invoices.post(user, saleDraft.id);
    if (!sale.voucherId) throw new Error("Posted reconciliation invoice is missing its voucher");

    const receipt = await vouchers.createDraft(user, {
      voucherType: "receipt",
      voucherDate: date,
      partyId: party.id,
      lines: [
        { accountId: cashId, debit: 30, description: "Partial reconciliation receipt" },
        { accountId: receivableId, partyId: party.id, credit: 30, description: "Partial settlement" }
      ]
    }) as { id: string };
    await vouchers.post(user, receipt.id);
    await vouchers.allocateSettlement(
      user,
      receipt.id,
      { targetVoucherId: sale.voucherId, amount: 30 },
      "integration-party-ledger-reconciliation"
    );

    const profile = await new PartiesService(db).get(user, party.id);
    const receivableGl = await db.voucherLine.aggregate({
      where: {
        companyId: user.companyId,
        partyId: party.id,
        accountId: receivableId,
        voucher: { status: "posted" }
      },
      _sum: { debit: true, credit: true }
    });
    const glBalance = (receivableGl._sum.debit ?? new Prisma.Decimal(0))
      .sub(receivableGl._sum.credit ?? new Prisma.Decimal(0));
    await expect(new AccountsService(db).update(
      { ...user, perms: ["masters.write"] }, receivableId, { controlPurpose: "general" } as any
    )).rejects.toThrow("cannot change while the account is referenced");
    const historicalAccount = await db.chartOfAccount.findUniqueOrThrow({ where: { id: receivableId } });
    const receivableLedger = await new ReportsService(db, {} as any, {} as any).partyLedger(user.companyId, {
      partyId: party.id, accountId: receivableId, from: date, to: date
    });

    expect(profile.tradeReceivableBalance.toFixed(2)).toBe("70.00");
    expect(historicalAccount.controlPurpose).toBe("trade_receivable");
    expect(profile.tradePayableBalance.toFixed(2)).toBe("0.00");
    expect(profile.openDocuments).toHaveLength(1);
    expect(profile.openDocuments[0].allocated.toFixed(2)).toBe("30.00");
    expect(profile.openDocuments[0].outstanding.toFixed(2)).toBe("70.00");
    expect(glBalance.toFixed(2)).toBe("70.00");
    expect(receivableLedger.balance.toFixed(2)).toBe("70.00");
    await assertBalanced(receipt.id);
    await assertBalanced(sale.voucherId);
  });

  it("applies a customer advance across invoices, enforces balances, records history and reverses through balanced GL", async () => {
    const openingCounterpart = await db.chartOfAccount.create({
      data: { companyId: user.companyId, code: "3911", name: "Customer advance opening equity", type: "equity", controlPurpose: "general", isPostable: true }
    });
    const party = await db.party.create({
      data: { companyId: user.companyId, type: "customer", name: "Advance application integration", receivableAccountId: receivableId }
    });
    const parties = new PartiesService(db);
    await parties.postOpeningBalance(user, party.id, {
      openingDate: date, referenceNo: "ADVANCE-APP-OPEN", currency: "NPR", exchangeRate: 1,
      counterpartAccountId: openingCounterpart.id, receivableAmount: 30, payableAmount: 0,
      customerAdvanceAmount: 100, supplierAdvanceAmount: 0
    });
    const partyWithOpening = await db.party.findUniqueOrThrow({ where: { id: party.id } });
    if (!partyWithOpening.openingVoucherId) throw new Error("Posted opening balance is missing its voucher link");
    const openingDetail = await parties.reconcileOpeningBalanceDetails(user, party.id, {
      details: [{ accountId: receivableId, referenceNo: "OPEN-INVOICE-1", documentDate: date, dueDate: date, amount: 20 }]
    }, "integration-advance-opening-details") as { data: Array<{ id: string }> };
    const saleA = await invoices.post(user, (await invoices.createDraft(user, {
      type: "sales", date, partyId: party.id, receivableAccountId: receivableId, paymentMethodId,
      items: [{ itemId, qty: 1, rate: 50 }]
    })).id);
    const saleB = await invoices.post(user, (await invoices.createDraft(user, {
      type: "sales", date, partyId: party.id, receivableAccountId: receivableId, paymentMethodId,
      items: [{ itemId, qty: 1, rate: 50 }]
    })).id);
    if (!saleA.voucherId || !saleB.voucherId) throw new Error("Posted invoices are missing voucher IDs");

    const input = {
      partyId: party.id,
      voucherDate: date,
      allocations: [
        { targetVoucherId: saleA.voucherId, amount: 25 },
        { targetVoucherId: saleB.voucherId, amount: 50 },
        { targetVoucherId: partyWithOpening.openingVoucherId, openingDetailId: openingDetail.data[0].id, amount: 20 },
        { targetVoucherId: partyWithOpening.openingVoucherId, amount: 5 }
      ]
    };
    await db.fiscalSession.update({ where: { id: fiscalId }, data: { isLocked: true } });
    await expect(vouchers.applyPartyAdvance(user, input, "integration-advance-locked-period"))
      .rejects.toThrow("The active fiscal session is locked");
    await db.fiscalSession.update({ where: { id: fiscalId }, data: { isLocked: false } });
    const applied = await vouchers.applyPartyAdvance(user, input, "integration-advance-apply") as {
      applicationVoucher: { id: string }; allocations: unknown[]; availableAdvanceAfter: Prisma.Decimal
    };
    const repeated = await vouchers.applyPartyAdvance(user, input, "integration-advance-apply") as typeof applied;
    expect(applied.applicationVoucher.id).toBe(repeated.applicationVoucher.id);
    expect(applied.availableAdvanceAfter.toFixed(2)).toBe("0.00");
    expect(applied.allocations).toHaveLength(4);
    await expect(vouchers.applyPartyAdvance(user, {
      partyId: party.id, allocations: [{ targetVoucherId: saleA.voucherId, amount: 26 }]
    }, "integration-advance-overapply")).rejects.toThrow();
    await assertBalanced(applied.applicationVoucher.id);
    const beforeApplicationDate = await vouchers.listPartyAdvanceApplications(user, party.id, new Date("2026-12-05T00:00:00.000Z"));
    expect(beforeApplicationDate).toHaveLength(0);

    const remainderReceipt = await vouchers.createDraft(user, {
      voucherType: "receipt", voucherDate: date, partyId: party.id,
      lines: [
        { accountId: cashId, debit: 5 },
        { accountId: receivableId, partyId: party.id, credit: 5 }
      ]
    }) as { id: string };
    await vouchers.post(user, remainderReceipt.id);
    const fifoAfterAdvance = await vouchers.allocateSettlement(user, remainderReceipt.id, {
      targetVoucherId: partyWithOpening.openingVoucherId,
      amount: 5,
      allocationMode: "automatic"
    }, "integration-fifo-after-advance") as {
      allocations: Array<{ openingDetailId: string | null; amount: Prisma.Decimal }>;
    };
    expect(fifoAfterAdvance.allocations).toEqual([
      expect.objectContaining({ openingDetailId: null, amount: new Prisma.Decimal(5) })
    ]);

    const reversalDate = new Date("2026-12-07T00:00:00.000Z");
    await db.fiscalSession.update({ where: { id: fiscalId }, data: { isLocked: true } });
    await expect(vouchers.reversePartyAdvance(
      user, applied.applicationVoucher.id, "Locked period reversal", "integration-advance-reverse-locked", reversalDate
    )).rejects.toThrow("An active unlocked fiscal session is required for reversal");
    await db.fiscalSession.update({ where: { id: fiscalId }, data: { isLocked: false } });
    const reversed = await vouchers.reversePartyAdvance(user, applied.applicationVoucher.id, "Integration reversal check", "integration-advance-reverse", reversalDate) as {
      reversalVoucher: { id: string; voucherDate: Date }
    };
    expect(reversed.reversalVoucher.voucherDate.toISOString()).toBe(reversalDate.toISOString());
    await assertBalanced(reversed.reversalVoucher.id);
    const beforeReversalDate = await vouchers.listPartyAdvanceApplications(user, party.id, new Date("2026-12-06T00:00:00.000Z"));
    expect(beforeReversalDate).toHaveLength(4);
    expect(beforeReversalDate.every((row) => row.reversedAt === null)).toBe(true);
    const onReversalDate = await vouchers.listPartyAdvanceApplications(user, party.id, new Date("2026-12-07T00:00:00.000Z"));
    expect(onReversalDate).toHaveLength(0);
    const current = await vouchers.listPartyAdvanceApplications(user, party.id);
    expect(current).toHaveLength(4);
    expect(current.every((row) => row.reversalVoucherId === reversed.reversalVoucher.id)).toBe(true);
    const applicationRecord = await db.partyAdvanceApplication.findFirstOrThrow({ where: { companyId: user.companyId, partyId: party.id } });
    const [advanceGl, receivableGl] = await Promise.all([
      db.voucherLine.aggregate({ where: { companyId: user.companyId, partyId: party.id, accountId: applicationRecord.advanceAccountId, voucher: { status: "posted" } }, _sum: { debit: true, credit: true } }),
      db.voucherLine.aggregate({ where: { companyId: user.companyId, partyId: party.id, accountId: receivableId, voucher: { status: "posted" } }, _sum: { debit: true, credit: true } })
    ]);
    expect((advanceGl._sum.credit ?? new Prisma.Decimal(0)).sub(advanceGl._sum.debit ?? 0).toFixed(2)).toBe("100.00");
    expect((receivableGl._sum.debit ?? new Prisma.Decimal(0)).sub(receivableGl._sum.credit ?? 0).toFixed(2)).toBe("125.00");
  });

  it("applies a supplier advance against a posted purchase without creating a cash posting", async () => {
    const openingCounterpart = await db.chartOfAccount.create({
      data: { companyId: user.companyId, code: "3912", name: "Supplier advance opening equity", type: "equity", controlPurpose: "general", isPostable: true }
    });
    const party = await db.party.create({
      data: { companyId: user.companyId, type: "supplier", name: "Supplier advance application integration", payableAccountId: payableId }
    });
    await new PartiesService(db).postOpeningBalance(user, party.id, {
      openingDate: date, referenceNo: "SUPPLIER-ADVANCE-APP-OPEN", currency: "NPR", exchangeRate: 1,
      counterpartAccountId: openingCounterpart.id, receivableAmount: 0, payableAmount: 0,
      customerAdvanceAmount: 0, supplierAdvanceAmount: 80
    });
    const purchase = await vouchers.createDraft(user, {
      voucherType: "purchase", voucherDate: date, partyId: party.id,
      vendorInvoiceNo: "SUPPLIER-ADVANCE-INV-01", vendorInvoiceDate: date, paymentMethodId,
      lines: [
        { itemId, accountId: expenseId, qty: 1, debit: 100 },
        { partyId: party.id, accountId: payableId, credit: 100 }
      ]
    }) as { id: string };
    await vouchers.post(user, purchase.id);
    const applied = await vouchers.applyPartyAdvance(user, {
      partyId: party.id,
      allocations: [{ targetVoucherId: purchase.id, amount: 40 }]
    }, "integration-supplier-advance-apply") as {
      applicationVoucher: { id: string }; availableAdvanceAfter: Prisma.Decimal
    };
    expect(applied.availableAdvanceAfter.toFixed(2)).toBe("40.00");
    await assertBalanced(applied.applicationVoucher.id);
    const applicationRecord = await db.partyAdvanceApplication.findFirstOrThrow({ where: { companyId: user.companyId, partyId: party.id } });
    const [advance, payable, cash] = await Promise.all([
      db.voucherLine.aggregate({ where: { companyId: user.companyId, partyId: party.id, accountId: applicationRecord.advanceAccountId, voucher: { status: "posted" } }, _sum: { debit: true, credit: true } }),
      db.voucherLine.aggregate({ where: { companyId: user.companyId, partyId: party.id, accountId: payableId, voucher: { status: "posted" } }, _sum: { debit: true, credit: true } }),
      db.voucherLine.aggregate({ where: { voucherId: applied.applicationVoucher.id, accountId: { in: [cashId, bankId] } }, _sum: { debit: true, credit: true } })
    ]);
    expect((advance._sum.debit ?? new Prisma.Decimal(0)).sub(advance._sum.credit ?? 0).toFixed(2)).toBe("40.00");
    expect((payable._sum.credit ?? new Prisma.Decimal(0)).sub(payable._sum.debit ?? 0).toFixed(2)).toBe("60.00");
    expect(cash._sum.debit).toBeNull();
    expect(cash._sum.credit).toBeNull();
  });

  it("serializes competing advance applications and enforces tenant and permission boundaries", async () => {
    const openingCounterpart = await db.chartOfAccount.create({
      data: { companyId: user.companyId, code: "3913", name: "Concurrent advance opening equity", type: "equity", controlPurpose: "general", isPostable: true }
    });
    const party = await db.party.create({
      data: { companyId: user.companyId, type: "customer", name: "Concurrent advance application", receivableAccountId: receivableId }
    });
    await new PartiesService(db).postOpeningBalance(user, party.id, {
      openingDate: date, referenceNo: "ADVANCE-CONCURRENT-OPEN", currency: "NPR", exchangeRate: 1,
      counterpartAccountId: openingCounterpart.id, receivableAmount: 0, payableAmount: 0,
      customerAdvanceAmount: 100, supplierAdvanceAmount: 0
    });
    const invoice = await invoices.post(user, (await invoices.createDraft(user, {
      type: "sales", date, partyId: party.id, receivableAccountId: receivableId, paymentMethodId,
      items: [{ itemId, qty: 1, rate: 100 }]
    })).id);
    if (!invoice.voucherId) throw new Error("Posted invoice is missing its voucher ID");

    const attempts = await Promise.allSettled([
      vouchers.applyPartyAdvance(user, {
        partyId: party.id, voucherDate: date,
        allocations: [{ targetVoucherId: invoice.voucherId, amount: 70 }]
      }, "integration-advance-race-a"),
      vouchers.applyPartyAdvance(user, {
        partyId: party.id, voucherDate: date,
        allocations: [{ targetVoucherId: invoice.voucherId, amount: 70 }]
      }, "integration-advance-race-b")
    ]);
    expect(attempts.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(attempts.filter((result) => result.status === "rejected")).toHaveLength(1);
    const applications = await db.partyAdvanceApplication.findMany({
      where: { companyId: user.companyId, partyId: party.id, targetVoucherId: invoice.voucherId, reversedAt: null }
    });
    expect(applications.reduce((sum, entry) => sum.add(entry.amount), new Prisma.Decimal(0)).toFixed(2)).toBe("70.00");

    const otherCompany = await db.company.create({ data: { name: "Advance isolation company" } });
    const otherUserRecord = await db.user.create({
      data: { companyId: otherCompany.id, email: "advance-isolation@example.invalid", passwordHash: "fixture" }
    });
    const otherUser = { sub: otherUserRecord.id, companyId: otherCompany.id, perms: ["voucher.post"], step: "none", ver: 0 } as AuthUser;
    await expect(vouchers.applyPartyAdvance(otherUser, {
      partyId: party.id, allocations: [{ targetVoucherId: invoice.voucherId, amount: 1 }]
    }, "integration-advance-cross-tenant")).rejects.toThrow("Company or party not found");

    const testingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app: INestApplication = testingModule.createNestApplication();
    app.setGlobalPrefix("v1");
    await app.init();
    try {
      const jwt = app.get(JwtService);
      const noWriteToken = jwt.sign({ sub: user.sub, companyId: user.companyId, perms: ["voucher.preview"], step: "none", ver: 0 });
      await request(app.getHttpServer())
        .post("/v1/vouchers/advance-applications")
        .set("Authorization", `Bearer ${noWriteToken}`)
        .set("Idempotency-Key", "integration-advance-no-post-permission")
        .send({ partyId: party.id, allocations: [{ targetVoucherId: invoice.voucherId, amount: 1 }] })
        .expect(403);
      const otherTenantToken = jwt.sign({
        sub: otherUser.sub, companyId: otherCompany.id, perms: ["voucher.post"], step: "none", ver: 0
      });
      await request(app.getHttpServer())
        .post("/v1/vouchers/advance-applications")
        .set("Authorization", `Bearer ${otherTenantToken}`)
        .set("Idempotency-Key", "integration-advance-http-cross-tenant")
        .send({ partyId: party.id, allocations: [{ targetVoucherId: invoice.voucherId, amount: 1 }] })
        .expect(404);
    } finally {
      await app.close();
    }
  });

  it("serves a trading account and requires export authorization", async () => {
    const tradingDate = new Date("2027-06-30T00:00:00.000Z");
    const invoice = await invoices.post(user, (await invoices.createDraft(user, {
      type: "sales",
      date: tradingDate,
      partyId: customerId,
      receivableAccountId: receivableId,
      paymentMethodId,
      items: [{ itemId, qty: 1, rate: 100 }]
    })).id);
    if (!invoice.voucherId) throw new Error("Posted invoice is missing its voucher ID");

    const testingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app: INestApplication = testingModule.createNestApplication();
    app.setGlobalPrefix("v1");
    await app.init();
    try {
      const jwt = app.get(JwtService);
      const reportToken = jwt.sign({
        sub: user.sub, companyId: user.companyId, perms: ["reports.view"], step: "none", ver: 0
      });
      const response = await request(app.getHttpServer())
        .get("/v1/reports/trading-account")
        .set("Authorization", `Bearer ${reportToken}`)
        .query({ from: "2027-06-30", to: "2027-06-30" })
        .expect(200);
      expect(response.body.totals).toMatchObject({ grossSales: "100", netSales: "100" });

      await request(app.getHttpServer())
        .post("/v1/reports/trading-account/export")
        .set("Authorization", `Bearer ${reportToken}`)
        .send({ from: "2027-06-30", to: "2027-06-30", format: "csv" })
        .expect(403);
      const exportToken = jwt.sign({
        sub: user.sub, companyId: user.companyId, perms: ["reports.view", "export.pdf"], step: "sensitive", ver: 0
      });
      const exported = await request(app.getHttpServer())
        .post("/v1/reports/trading-account/export")
        .set("Authorization", `Bearer ${exportToken}`)
        .send({ from: "2027-06-30", to: "2027-06-30", format: "csv" })
        .expect(201);
      expect(Buffer.from(exported.body.contentBase64, "base64").toString("utf8")).toContain('"Gross sales",100.00');
    } finally {
      await app.close();
    }
  });
});
