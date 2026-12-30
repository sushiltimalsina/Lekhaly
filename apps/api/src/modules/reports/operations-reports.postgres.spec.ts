import { INestApplication } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { Test } from "@nestjs/testing";
import type { VoucherStatus, VoucherType } from "@prisma/client";
import { execFileSync } from "node:child_process";
import request from "supertest";
import * as XLSX from "xlsx";
import { PermissionsGuard } from "../../common/auth/permissions.guard";
import { StepUpGuard } from "../../common/auth/step.guard";
import type { AuthUser } from "../../common/auth/auth.types";
import { PrismaService } from "../../common/prisma/prisma.service";
import { PartiesService } from "../parties/parties.service";
import { AnomalyService } from "../anomaly/anomaly.service";
import { CashFlowReportService } from "./cash-flow-report.service";
import { ReportsController } from "./reports.controller";
import { BalanceSheetUpdates, BalanceSheetUpdatesController } from "./balance-sheet-updates";
import { DashboardService } from "./dashboard.service";
import { ReportsService } from "./reports.service";
import { OutboxService } from "../outbox/outbox.service";
import { TradingAccountService } from "./trading-account.service";
import { OperationsReportsController } from "./operations-reports.controller";
import { OperationsReportsService } from "./operations-reports.service";
import { SalesReportsService } from "./sales-reports.service";
import { PurchaseReportsService } from "./purchase-reports.service";
import { VatReconciliationReportService } from "./vat-reconciliation-report.service";
import { StockReportsService } from "./stock-reports.service";
import { PartyReportsService } from "./party-reports.service";
import { ControlReportsService } from "./control-reports.service";
import { InventoryReconciliationReportService } from "./inventory-reconciliation-report.service";
import { localDateLabel } from "./reporting-period";

const run = process.env.LEKHALY_REPORTING_TEST_DB === "1" ? describe : describe.skip;

run("Reporting API on PostgreSQL", () => {
  jest.setTimeout(25_000);
  let db: PrismaService;
  let app: INestApplication;
  let companyId: string;
  let otherCompany: string;
  let cashId: string;
  let bankId: string;
  let capitalId: string;
  let assetId: string;
  let tradeId: string;
  let rootId: string;
  let hiddenAccountId: string;
  let original: string;
  let reverse: string;
  let statementId: string;
  let customerId: string;
  let productId: string;
  let taxCodeId: string;
  let fxVoucherId: string;

  const at = (date: string) => new Date(date + (date.length === 10 ? "T00:00:00.000Z" : ""));
  const period = "from=2026-06-01&to=2026-06-30";

  beforeAll(async () => {
    const target = new URL(process.env.DATABASE_URL ?? "invalid:");
    const database = process.env.LEKHALY_TX_TEST_DATABASE_NAME ?? "lekhaly_tx_reporting_verify";
    if (!["localhost", "127.0.0.1"].includes(target.hostname) || target.port !== "55432" ||
        !/^lekhaly_tx_[a-z0-9_]+$/.test(database) || target.pathname !== `/${database}`) {
      throw new Error("The reporting integration suite requires its disposable PostgreSQL database");
    }
    db = new PrismaService();
    const mod = await Test.createTestingModule({
      controllers: [OperationsReportsController, ReportsController, BalanceSheetUpdatesController],
      providers: [
        { provide: PrismaService, useValue: db }, { provide: APP_GUARD, useClass: PermissionsGuard },
        { provide: DashboardService, useValue: {} }, { provide: OutboxService, useValue: {} }, ReportsService, BalanceSheetUpdates,
        { provide: TradingAccountService, useValue: {} },
        { provide: APP_GUARD, useClass: StepUpGuard },
        OperationsReportsService, CashFlowReportService, SalesReportsService, PurchaseReportsService,
        VatReconciliationReportService, StockReportsService, PartiesService, PartyReportsService, ControlReportsService,
        InventoryReconciliationReportService
      ]
    }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix("v1");
    app.use((req: any, _res: any, next: () => void) => {
      const fixture = req.headers["x-report-test-fixture"];
      if (fixture) req.user = {
        companyId: fixture === "other" ? otherCompany : companyId,
        sub: "report-test", perms: fixture === "denied" ? ["masters.read"]
          : fixture === "export" || fixture === "no-step" ? ["reports.view", "export.pdf"]
            : fixture === "bank" ? ["reports.view", "masters.read"]
              : fixture === "audit" ? ["reports.view", "settings.security"] : ["reports.view"],
        step: fixture === "export" ? "sensitive" : undefined
      };
      next();
    });
    await app.init();

    [companyId, otherCompany] = await Promise.all([
      db.company.create({ data: { name: "Reporting acceptance नेपाल" } }).then((company) => company.id),
      db.company.create({ data: { name: "Other reporting tenant" } }).then((company) => company.id)
    ]);
    rootId = (await db.chartOfAccount.create({
      data: { companyId, code: "A", name: "Assets", type: "asset", isGroup: true, isPostable: false }
    })).id;
    [cashId, bankId, capitalId, assetId, tradeId, hiddenAccountId] = await Promise.all([
      db.chartOfAccount.create({ data: { companyId, code: "A1", name: "Custom cash", type: "asset", controlPurpose: "cash", parentId: rootId } }),
      db.chartOfAccount.create({ data: { companyId, code: "A2", name: "Custom bank", type: "asset", controlPurpose: "bank", parentId: rootId } }),
      db.chartOfAccount.create({ data: { companyId, code: "E1", name: "Capital", type: "equity" } }),
      db.chartOfAccount.create({ data: { companyId, code: "A3", name: "Equipment", type: "asset", controlPurpose: "fixed_asset", parentId: rootId } }),
      db.chartOfAccount.create({ data: { companyId, code: "A4", name: "Custom AR", type: "asset", controlPurpose: "trade_receivable", parentId: rootId } }),
      db.chartOfAccount.create({ data: { companyId: otherCompany, code: "A1", name: "Other company cash", type: "asset", controlPurpose: "cash" } })
    ].map((account) => account.then(({ id }) => id)));

    const createVoucher = (
      day: string, debitId: string, creditId: string, amount: string, voucherType: VoucherType,
      status: VoucherStatus = "posted", reversalOfVoucherId?: string, neverPosted = false
    ) => db.voucher.create({
      data: {
        companyId, voucherType, status, voucherDate: at(day), reversalOfVoucherId,
        postedAt: status === "draft" || neverPosted ? null : at(day),
        voidedAt: status === "void" ? at("2026-07-01T11:00:00Z") : null,
        lines: { create: [
          { companyId, lineNo: 1, accountId: debitId, debit: amount },
          { companyId, lineNo: 2, accountId: creditId, credit: amount }
        ] }
      }
    });
    await createVoucher("2026-05-25", cashId, capitalId, "100.00", "opening");
    original = (await createVoucher("2026-06-04", cashId, tradeId, "41.25", "receipt", "void")).id;
    await db.voucher.update({ where: { id: original }, data: { voucherNumber: "=TEST" } });
    await createVoucher("2026-06-04", bankId, cashId, "20.00", "contra");
    await createVoucher("2026-06-20", assetId, bankId, "15.50", "payment");
    await createVoucher("2026-06-30T18:14:59Z", bankId, capitalId, "9.00", "journal");
    await createVoucher("2026-06-30T18:15:00Z", cashId, capitalId, "3.00", "journal");
    await createVoucher("2026-06-10", cashId, capitalId, "77.00", "journal", "draft");
    await createVoucher("2026-06-11", cashId, capitalId, "91.00", "journal", "void", undefined, true);
    reverse = (await createVoucher("2026-07-01T11:00:00Z", tradeId, cashId, "41.25", "reversal", "posted", original)).id;
    const bankAccount = await db.bankAccount.create({ data: { companyId, accountId: bankId, bankName: "Fixture bank" } });
    statementId = (await db.bankStatement.create({
      data: {
        companyId, bankAccountId: bankAccount.id, periodFrom: at("2026-06-01"), periodTo: at("2026-06-30"),
        openingBalance: 0, closingBalance: "13.50",
        lines: { create: [
          { companyId, date: at("2026-06-04"), amount: 20, debitCredit: "credit" },
          { companyId, date: at("2026-06-20"), amount: "15.50", debitCredit: "debit" },
          { companyId, date: at("2026-06-30"), amount: 9, debitCredit: "credit" }
        ] }
      }
    })).id;

    const [product, income, cost, outputVat, inputVat] = await Promise.all([
      db.item.create({ data: { companyId, name: "Reporting product", baseUnit: "pcs", reorderLevel: 8 } }),
      db.chartOfAccount.create({ data: { companyId, code: "4110", name: "Sales", type: "income" } }),
      db.chartOfAccount.create({ data: { companyId, code: "5110", name: "COGS", type: "expense" } }),
      db.chartOfAccount.create({ data: { companyId, code: "3112", name: "Output VAT", type: "liability" } }),
      db.chartOfAccount.create({ data: { companyId, code: "1122", name: "Input VAT", type: "asset" } })
    ]);
    productId = product.id;
    taxCodeId = (await db.taxCode.create({
      data: { companyId, name: "Reporting VAT", rate: 13, inputTaxAccountId: inputVat.id, outputTaxAccountId: outputVat.id }
    })).id;
    customerId = (await db.party.create({
      data: { companyId, name: "Report customer", type: "both", creditLimit: 150,
        relatedPartyType: "affiliate", relatedPartyFrom: at("2026-08-01"), relatedPartyTo: at("2026-08-31") }
    })).id;
    const [north, south] = await Promise.all([
      db.warehouse.create({ data: { companyId, name: "North warehouse" } }),
      db.warehouse.create({ data: { companyId, name: "South warehouse" } })
    ]);
    const stock = { companyId, itemId: productId, rate: 20 };
    await db.stockLedger.createMany({ data: [
      { ...stock, date: at("2026-07-31"), warehouseId: north.id, qtyIn: 4, qtyOut: 0, amount: 80 },
      { ...stock, date: at("2026-08-01"), warehouseId: north.id, qtyIn: 3, qtyOut: 0, amount: 60, sourceDocumentType: "adjustment" },
      { ...stock, date: at("2026-08-10"), warehouseId: north.id, qtyIn: 0, qtyOut: 2, amount: 40, sourceDocumentType: "transfer" },
      { ...stock, date: at("2026-08-10"), warehouseId: south.id, qtyIn: 2, qtyOut: 0, amount: 40, sourceDocumentType: "transfer" }
    ] });
    await db.inventoryLayer.create({
      data: { companyId, itemId: productId, qtyIn: 7, remainingQty: 7, unitCost: 20, totalCost: 140, receivedDate: at("2026-08-10") }
    });
    const inventoryAccount = await db.chartOfAccount.create({
      data: { companyId, code: "INV", name: "Configured inventory", type: "asset", controlPurpose: "inventory" }
    });
    await createVoucher("2026-08-20", inventoryAccount.id, capitalId, "142", "journal");
    const soldOn = at("2026-08-02");
    const sale = await db.voucher.create({
      data: {
        companyId, partyId: customerId, voucherType: "sales_invoice", status: "void", voucherDate: soldOn, postedAt: soldOn, voidedAt: at("2026-09-01"),
        invoice: { create: { companyId, partyId: customerId, type: "sales", status: "void", date: soldOn, dueDate: at("2026-08-15"), subtotal: 100,
          vatAmount: 13, total: 113, items: { create: [{ itemId: product.id, qty: 2, rate: 50, amount: 100, taxAmount: 13 }] } } },
        lines: { create: [
          { companyId, partyId: customerId, lineNo: 1, accountId: tradeId, debit: 113 },
          { companyId, lineNo: 2, accountId: income.id, credit: 100 },
          { companyId, lineNo: 3, accountId: outputVat.id, credit: 13 },
          { companyId, lineNo: 4, accountId: cost.id, debit: 55, description: "Cost of goods sold" },
          { companyId, lineNo: 5, accountId: assetId, credit: 55 }
        ] },
        vatRegisterLines: { create: {
          companyId, date: soldOn, taxableAmount: 100, vatAmount: 13, type: "sales", taxCodeId,
          inputTaxAccountIdSnapshot: inputVat.id, outputTaxAccountIdSnapshot: outputVat.id
        } }
      }, include: { lines: true }
    });
    await db.voucher.create({
      data: {
        companyId, partyId: customerId, voucherType: "reversal", reversalOfVoucherId: sale.id, status: "posted",
        voucherDate: at("2026-09-01"), postedAt: at("2026-09-01"),
        lines: { create: sale.lines.map((line) => ({
          companyId, partyId: line.partyId, lineNo: line.lineNo, accountId: line.accountId, debit: line.credit, credit: line.debit,
          description: line.description
        })) },
        vatRegisterLines: { create: {
          companyId, date: at("2026-09-01"), taxableAmount: -100, vatAmount: -13, type: "sales", taxCodeId,
          inputTaxAccountIdSnapshot: inputVat.id, outputTaxAccountIdSnapshot: outputVat.id
        } }
      }
    });
    const boughtOn = at("2026-08-05");
    await db.voucher.create({
      data: {
        companyId, voucherType: "purchase", status: "posted", voucherDate: boughtOn, postedAt: boughtOn,
        customsDeclarationNo: "DECL-1", vendorInvoiceNo: "PI-1",
        lines: { create: [
          { companyId, lineNo: 1, accountId: assetId, debit: "41.30", itemId: product.id, qty: 2, taxAmount: "3.90", nonRecoverableVat: "1.30" },
          { companyId, lineNo: 2, accountId: inputVat.id, debit: "3.90" },
          { companyId, lineNo: 3, accountId: cashId, credit: "45.20" }
        ] },
        vatRegisterLines: { create: {
          companyId, date: boughtOn, taxableAmount: 40, vatAmount: "3.90", type: "purchase", taxCodeId,
          inputTaxAccountIdSnapshot: inputVat.id, outputTaxAccountIdSnapshot: outputVat.id
        } }
      }
    });
    fxVoucherId = (await db.voucher.create({
      data: {
        companyId, voucherNumber: "FX-1", documentCurrency: "USD", documentExchangeRate: "132.375", voucherType: "journal",
        status: "void", voucherDate: at("2026-10-01"), postedAt: at("2026-10-01"), voidedAt: at("2026-10-02"),
        lines: { create: [
          { companyId, lineNo: 1, accountId: assetId, debit: "264.75" },
          { companyId, lineNo: 2, accountId: capitalId, credit: "264.75" }
        ] }
      }
    })).id;
    await createVoucher("2026-10-02", capitalId, assetId, "264.75", "reversal", "posted", fxVoucherId);
    const endOfSeries = await createVoucher("2026-10-03", capitalId, assetId, "1", "journal");
    await db.voucher.update({ where: { id: endOfSeries.id }, data: { voucherNumber: "FX-3" } });
    for (let i = 0; i < 2; i++) {
      const duplicate = await createVoucher("2026-11-02", tradeId, assetId, "1", "receipt");
      await db.voucher.update({ where: { id: duplicate.id }, data: { partyId: customerId, referenceNo: "DUP-1" } });
    }
    const auditEntity = { companyId, entityId: "fixture", entityType: "voucher" };
    const [beforeSnapshot, afterSnapshot] = await Promise.all([
      db.auditSnapshot.create({ data: { ...auditEntity, snapshotJson: { status: "draft" }, hash: "before" } }),
      db.auditSnapshot.create({ data: { ...auditEntity, snapshotJson: { status: "draft", memo: "Updated" }, hash: "after" } })
    ]);
    await db.auditLog.create({
      data: {
        ...auditEntity, actorType: "user", action: "PUT /v1/vouchers/fixture",
        createdAt: at("2026-10-02"), beforeSnapshotId: beforeSnapshot.id, afterSnapshotId: afterSnapshot.id
      }
    });
  });

  afterAll(async () => {
    if (db && companyId) {
      await db.bankStatement.deleteMany({ where: { companyId } });
      await db.bankAccount.deleteMany({ where: { companyId } });
      await db.anomalyAlert.deleteMany({ where: { companyId } });
      await db.anomalyModel.deleteMany({ where: { companyId } });
      await db.auditLog.deleteMany({ where: { companyId } });
      await db.auditSnapshot.deleteMany({ where: { companyId } });
      await db.stockLedger.deleteMany({ where: { companyId } });
      await db.inventoryLayer.deleteMany({ where: { companyId } });
      await db.warehouse.deleteMany({ where: { companyId } });
      await db.vatRegisterLine.deleteMany({ where: { companyId } });
      await db.taxCode.deleteMany({ where: { companyId } });
      await db.invoice.deleteMany({ where: { companyId } });
      await db.voucher.deleteMany({ where: { companyId, reversalOfVoucherId: { not: null } } });
      await db.voucher.deleteMany({ where: { companyId } });
      await db.item.deleteMany({ where: { companyId } });
      await db.party.deleteMany({ where: { companyId } });
      await db.chartOfAccount.deleteMany({ where: { companyId, parentId: { not: null } } });
      await db.chartOfAccount.deleteMany({ where: { companyId: { in: [companyId, otherCompany] } } });
      await db.company.deleteMany({ where: { id: { in: [companyId, otherCompany] } } });
    }
    if (app) await app.close();
  });

  const get = (path: string, fixture = "authorized") =>
    request(app.getHttpServer()).get("/v1/reports/" + path).set("x-report-test-fixture", fixture);
  const postExport = (path: string, body: Record<string, string>, fixture = "export") =>
    request(app.getHttpServer()).post("/v1/reports/" + path).set("x-report-test-fixture", fixture).send(body);

  it("enforces authentication, report permission, and tenant ownership", async () => {
    await request(app.getHttpServer()).get("/v1/reports/ledger-books/general").expect(401);
    await get("ledger-books/general", "denied").expect(403);
    await get("ledger-books/account?accountId=" + hiddenAccountId).expect(404);
    await get("ledger-books/account?accountId=" + cashId, "other").expect(404);
    await get("ledger-books/general?from=2026-06-31").expect(400);
    await get("cash-flow?from=2026-07-01&to=2026-06-30").expect(400);
  });

  it("exports complete Day Book and ledger-book datasets with permission and step-up protection", async () => {
    const body = { from: "2026-06-01", to: "2026-06-30", format: "csv" };
    await request(app.getHttpServer()).post("/v1/reports/voucher-registers/day-book/export").send(body).expect(401);
    await postExport("voucher-registers/day-book/export", body, "denied").expect(403);
    await postExport("voucher-registers/day-book/export", body, "no-step").expect(403);

    const dayBook = await get("voucher-registers/day-book?" + period).expect(200);
    const dayExport = await postExport("voucher-registers/day-book/export", body).expect(201);
    const dayRows = XLSX.utils.sheet_to_json(
      XLSX.read(Buffer.from(dayExport.body.contentBase64, "base64"), { type: "buffer" }).Sheets["Sheet1"]!,
      { header: 1 }
    ) as unknown[][];
    expect(dayExport.body).toMatchObject({
      report: "day-book", format: "csv", fileName: "day-book-2026-06-30.csv",
      contentType: "text/csv; charset=utf-8"
    });
    expect(dayRows).toHaveLength(dayBook.body.pagination.total + 8);
    expect(dayRows[7]).toEqual([
      "Accounting date", "Voucher", "Type", "Status", "Party", "Reference", "Narration / Short Notes", "Additional Notes", "Terms",
      "Invoice / Credit Note Number", "Vendor Invoice Date", "Due Date", "Payment Method", "Purchase Type", "Return Reason",
      "Customs Declaration", "Debit", "Credit", "Voucher ID", "Reversal of", "Reversed by"
    ]);

    const cashBook = await get("ledger-books/cash?" + period).expect(200);
    const cashExport = await postExport("ledger-books/cash/export", { ...body, format: "xlsx" }).expect(201);
    const cashRows = XLSX.utils.sheet_to_json(
      XLSX.read(Buffer.from(cashExport.body.contentBase64, "base64"), { type: "buffer" }).Sheets["Ledger Book"]!,
      { header: 1 }
    ) as unknown[][];
    expect(cashExport.body).toMatchObject({
      report: "ledger-book", format: "xlsx", contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    });
    expect(cashRows).toHaveLength(cashBook.body.pagination.total + 15);
    expect(cashRows[9]).toEqual(["Cash account", "A1 Custom cash"]);
    expect(cashRows[14]).toEqual([
      "Accounting date", "Voucher", "Type", "Status", "Account code", "Account", "Party", "Reference", "Memo", "Description",
      "Debit", "Credit", "Running balance", "Voucher ID", "Reversal of", "Reversed by"
    ]);

    const pdfExport = await postExport("ledger-books/cash/export", { ...body, format: "pdf" }).expect(201);
    expect(pdfExport.body).toMatchObject({
      report: "ledger-book", format: "pdf", contentType: "application/pdf"
    });
    expect(Buffer.from(pdfExport.body.contentBase64, "base64").subarray(0, 5).toString()).toBe("%PDF-");
  });

  it("returns bank accounts with independent balances and applies server-side voucher filters", async () => {
    const response = await get("ledger-books/bank?" + period + "&pageSize=1").expect(200);
    expect(response.body.bankAccounts).toEqual([expect.objectContaining({ id: bankId, code: "A2", name: "Custom bank" })]);
    expect(response.body.accountSummaries).toEqual([expect.objectContaining({
      id: bankId, openingBalance: "0", debit: "29", credit: "15.5", closingBalance: "13.5"
    })]);
    const journal = await get("ledger-books/bank?" + period + "&voucherType=journal").expect(200);
    expect(journal.body.pagination.total).toBe(1);
    expect(journal.body.rows[0].runningBalance).toBe("13.5");
    expect(journal.body.totals).toEqual({ openingBalance: "0", debit: "29", credit: "15.5", closingBalance: "13.5" });
    const selected = await get("ledger-books/bank?" + period + "&accountId=" + bankId).expect(200);
    expect(selected.body.rows.every((row: { account: { id: string } }) => row.account.id === bankId)).toBe(true);
    const exported = await postExport("ledger-books/bank/export", { from: "2026-06-01", to: "2026-06-30", format: "csv" }).expect(201);
    const bankCsv = Buffer.from(exported.body.contentBase64, "base64").toString("utf8");
    expect(bankCsv).toContain('"Bank account","A2 Custom bank"');
  });

  it("retains the posted original before reversal and reconciles running balances across pages", async () => {
    const response = await get("ledger-books/account?" + period + "&accountId=" + cashId + "&page=2&pageSize=1").expect(200);
    expect(response.body.pagination).toEqual({ page: 2, pageSize: 1, total: 2 });
    expect(response.body.rows[0].runningBalance).toBe("121.25");
    expect(response.body.totals).toEqual({ openingBalance: "100", debit: "41.25", credit: "20", closingBalance: "121.25" });
    const all = await get("voucher-registers/all?" + period).expect(200);
    expect(all.body.rows).toHaveLength(4);
    expect(all.body.rows).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: original, status: "void", reversalVoucherId: reverse })
    ]));
    const july = await get("voucher-registers/reversal?from=2026-07-01&to=2026-07-01").expect(200);
    expect(july.body.rows).toEqual([expect.objectContaining({ id: reverse, reversalOfVoucherId: original })]);
    const drafts = await get("voucher-registers/unposted?" + period).expect(200);
    expect(drafts.body.rows).toEqual([expect.objectContaining({ status: "draft" })]);
    expect(drafts.body.totals).toBeNull();
    for (const register of ["receipt", "payment", "contra", "journal"] as const) {
      const response = await get(`voucher-registers/${register}?${period}&partyId=${customerId}`).expect(200);
      expect(response.body).toMatchObject({ register, pagination: { page: 1, pageSize: 50 } });
      expect(response.body.totals).toEqual(expect.objectContaining({ debit: expect.any(String), credit: expect.any(String) }));
    }
    const registerExport = await postExport("voucher-registers/receipt/export", { from: "2026-06-01", to: "2026-06-30", format: "csv" }).expect(201);
    expect(registerExport.body.report).toBe("voucher-register-receipt");
    expect(registerExport.body.contentBase64).toBeTruthy();
  });

  it("rolls up each postable ledger once across multiple COA levels", async () => {
    const top = await get("account-groups?" + period).expect(200);
    const drill = await get("account-groups?" + period + "&groupId=" + rootId).expect(200);
    const assets = top.body.rows.find((row: any) => row.account.id === rootId);
    expect(drill.body.rows).toHaveLength(4);
    expect(assets.openingBalance).toBe(drill.body.totals.openingBalance);
    expect(assets.closingBalance).toBe(drill.body.totals.closingBalance);
    expect(drill.body.totals.closingBalance).toBe("109");
  });

  it("reconciles direct and indirect cash flow and reports unknown classification until a mapping is supplied", async () => {
    const response = await get("cash-flow?" + period + "&compareFrom=2026-07-01&compareTo=2026-07-01").expect(200);
    expect(response.body).toMatchObject({
      method: "both", openingCash: "100", netMovement: "34.75", closingCash: "134.75",
      reconciliationDifference: "0", exceptionCount: 1, internalTransferCount: 1,
      totals: { operating: "41.25", investing: "-15.5", financing: "0", unclassified: "9", openingAdjustment: "0" },
      activityLines: expect.arrayContaining([
        expect.objectContaining({ category: "operating", label: "Cash received from customers", amount: "41.25" }),
        expect.objectContaining({ category: "investing", label: "Purchase of property and equipment", amount: "-15.5" })
      ]),
      indirect: {
        profitAfterTax: "0",
        depreciation: "0",
        totals: { operating: "41.25", investing: "-15.5", financing: "0", unclassified: "9", openingAdjustment: "0" },
        netMovement: "34.75",
        reconciliationDifference: "0"
      },
      comparison: { openingCash: "134.75", closingCash: "96.5", reconciliationDifference: "0" }
    });
    const cashLedger = await get("ledger-books/account?" + period + "&accountId=" + cashId).expect(200);
    const bankLedger = await get("ledger-books/account?" + period + "&accountId=" + bankId).expect(200);
    expect(Number(cashLedger.body.totals.closingBalance) + Number(bankLedger.body.totals.closingBalance)).toBe(Number(response.body.closingCash));
    const classified = await get("cash-flow?" + period + "&financingAccountIds=" + capitalId).expect(200);
    expect(classified.body.exceptionCount).toBe(0);
    expect(classified.body.totals.financing).toBe("9");
  });

  it("preserves historical sales before the reversal and reports real COGS separately from VAT", async () => {
    const august = "from=2026-08-01&to=2026-08-31";
    const sale = await get("sales/profitability?" + august).expect(200);
    expect(sale.body.totalsByCurrency[0]).toMatchObject({
      grossSales: "100", netSales: "100", tax: "13", billed: "113",
      postedRevenue: "100", postedCostOfSales: "55", grossProfit: "45"
    });
    expect(sale.body.rows[0].status).toBe("void");
    const product = await get("sales/by-product?" + august).expect(200);
    expect(product.body.rows[0]).toMatchObject({ name: "Reporting product", soldQuantity: "2", grossSales: "100" });
    const reversal = await get("sales/register?from=2026-09-01&to=2026-09-01").expect(200);
    expect(reversal.body.rows[0]).toMatchObject({ grossSales: "-100", tax: "-13", postedCostOfSales: "-55", grossProfit: "-45" });
    const searchedReversal = await get("sales/register?from=2026-09-01&to=2026-09-01&q=Report%20customer").expect(200);
    expect(searchedReversal.body.rows).toHaveLength(1);
    const exported = await request(app.getHttpServer()).post("/v1/reports/sales/register/export")
      .set("x-report-test-fixture", "export")
      .send({ from: "2026-09-01", to: "2026-09-01", q: "Report customer", format: "csv" }).expect(201);
    const csv = Buffer.from(exported.body.contentBase64, "base64").toString("utf8");
    expect(csv).toContain("Report customer");
    expect(csv).toContain("Sales Register");
  });

  it("separates recorded purchase item value, recoverable VAT, non-recoverable VAT and customs evidence", async () => {
    const august = "from=2026-08-01&to=2026-08-31";
    const imports = await get("purchases/imports?" + august).expect(200);
    expect(imports.body.rows[0]).toMatchObject({ customsDeclarationNo: "DECL-1", vendorInvoiceNo: "PI-1" });
    expect(imports.body.totals).toMatchObject({ netItemCost: "40", recoverableVat: "3.9", nonRecoverableVat: "1.3" });
    const price = await get("purchases/price-analysis?" + august).expect(200);
    expect(price.body.rows[0]).toMatchObject({ name: "Reporting product", quantity: "2", averageUnitCost: "20" });
  });

  it("reconciles VAT records and GL including a later reversing entry", async () => {
    const august = await get("vat-reconciliation?from=2026-08-01&to=2026-08-31").expect(200);
    expect(august.body).toMatchObject({
      reconciled: true,
      comparisons: {
        output: { registerTotal: "13", glMovement: "13", difference: "0", status: "matched", exceptionCount: 0 },
        input: { registerTotal: "3.9", glMovement: "3.9", difference: "0", status: "matched", exceptionCount: 0 }
      }
    });
    const september = await get("vat-reconciliation?from=2026-09-01&to=2026-09-01").expect(200);
    expect(september.body).toMatchObject({
      reconciled: true,
      comparisons: { output: { registerTotal: "-13", glMovement: "-13", difference: "0", status: "matched", exceptionCount: 0 } }
    });
  });

  it("shows the invoice in party aging until the reversal's effective date", async () => {
    const party = new PartiesService(db);
    const viewer = { companyId } as AuthUser;
    const august = await party.aging(viewer, customerId, { asOf: at("2026-08-31") });
    expect(august.receivable.totals["1_30"].toString()).toBe("113");
    expect(august.receivable.controlBalance.toString()).toBe("113");
    const reconciliation = await get("party-reconciliation/" + customerId + "?asOf=2026-08-31").expect(200);
    expect(reconciliation.body).toMatchObject({
      party: { type: "both" }, reconciled: true,
      receivable: { subledgerBalance: "113", controlBalance: "113", difference: "0" },
      payable: { subledgerBalance: "0", controlBalance: "0", difference: "0" },
      credit: { configuredLimit: "150", receivableExposure: "113", availableCredit: "37" }
    });
    const september = await party.aging(viewer, customerId, { asOf: at("2026-09-01") });
    expect(september.receivable.documents).toHaveLength(0);
    expect(september.receivable.controlBalance.toString()).toBe("0");
    const related = await get("related-parties?asOf=2026-08-31").expect(200);
    expect(related.body.rows).toEqual([expect.objectContaining({ id: customerId, relatedPartyType: "affiliate" })]);
    const ended = await get("related-parties?asOf=2026-09-01").expect(200);
    expect(ended.body.rows).toEqual([]);
  });

  it("includes unlinked stock in the opening period once and conserves transfers across warehouses", async () => {
    const dates = "?from=2026-08-01&to=2026-08-31&itemId=" + productId;
    const summary = await get("stock/summary" + dates).expect(200);
    expect(summary.body.rows[0]).toMatchObject({ openingQty: "4", qtyIn: "5", qtyOut: "2", closingQty: "7" });
    const warehouses = await get("stock/warehouse" + dates).expect(200);
    expect(warehouses.body.rows).toEqual(expect.arrayContaining([
      expect.objectContaining({ closingQty: "5" }), expect.objectContaining({ closingQty: "2" })
    ]));
    const transfers = await get("stock/transfers" + dates).expect(200);
    expect(transfers.body.pagination.total).toBe(2);
    expect(transfers.body.totals).toEqual({ qtyIn: "2", qtyOut: "2" });
  });

  it("reports a valuation-to-GL difference without synthesizing missing layer costs", async () => {
    const result = await get("inventory-reconciliation").expect(200);
    expect(result.body).toMatchObject({
      valuationSource: "remaining-cost-layers", layerValue: "140", ledgerValue: "142", difference: "2",
      reconciled: false, quantityExceptions: []
    });
    const unrelated = await get("inventory-reconciliation", "other").expect(200);
    expect(unrelated.body).toMatchObject({
      layerValue: "0", ledgerValue: "0", reconciled: false, reasons: ["No inventory control accounts are configured"]
    });
  });

  it("reports low and excess on-hand quantities using configured and requested thresholds", async () => {
    const filters = "?itemId=" + productId + "&asOf=2026-10-01";
    const low = await get("stock-health/low-stock" + filters).expect(200);
    expect(low.body.rows).toEqual([expect.objectContaining({ onHand: "7", threshold: "8" })]);
    await get("stock-health/overstock" + filters).expect(400);
    const excess = await get("stock-health/overstock" + filters + "&maximumQuantity=5").expect(200);
    expect(excess.body.rows).toEqual([expect.objectContaining({ onHand: "7", threshold: "5", excess: "2" })]);
    await get("stock-health/low-stock" + filters, "other").expect(404);
  });

  it("uses customer issues for stock inactivity and surfaces unidentified issues", async () => {
    const filters = "?itemId=" + productId;
    const slow = await get("stock-health/slow-moving" + filters + "&asOf=2026-10-01").expect(200);
    expect(slow.body.rows).toEqual([expect.objectContaining({ lastIssueDate: null, inactivityDays: 62 })]);
    const dead = await get("stock-health/dead-stock" + filters + "&asOf=2026-11-01").expect(200);
    expect(dead.body.rows).toEqual([expect.objectContaining({ lastIssueDate: null, inactivityDays: 93 })]);
    const issue = await db.stockLedger.create({
      data: { companyId, itemId: productId, date: at("2026-10-22"), qtyIn: 0, qtyOut: 1, amount: 20, rate: 20 }
    });
    try {
      const unclear = await get("stock-health/dead-stock" + filters + "&asOf=2026-11-01").expect(200);
      expect(unclear.body).toMatchObject({ rows: [], unclassifiableItems: 1 });
      await db.stockLedger.update({ where: { id: issue.id }, data: { sourceDocumentType: "dispatch" } });
      const dispatched = await get("stock-health/dead-stock" + filters + "&asOf=2026-11-01").expect(200);
      expect(dispatched.body).toMatchObject({ rows: [], unclassifiableItems: 0 });
    } finally {
      await db.stockLedger.delete({ where: { id: issue.id } });
    }
  });

  it("lists remaining expired and near-expiry lots without listing consumed or distant layers", async () => {
    const today = at(localDateLabel(new Date(), "Asia/Kathmandu"));
    const offsetDate = (days: number) => new Date(today.getTime() + days * 86_400_000);
    const datesAndStocks = [
      ["old", -2, 1], ["today", 0, 4], ["near", 6, 2], ["distant", 8, 3], ["consumed", 3, 0]
    ] as const;
    const ids = [];
    try {
      for (const [lotNo, days, remainingQty] of datesAndStocks) {
        const layer = await db.inventoryLayer.create({
          data: {
            companyId, itemId: productId, lotNo, expiryDate: offsetDate(days),
            qtyIn: 4, remainingQty, unitCost: 1, totalCost: 4, receivedDate: offsetDate(-20)
          }
        });
        ids.push(layer.id);
      }
      const path = "stock-expiry?itemId=" + productId + "&daysAhead=7";
      const result = await get(path).expect(200);
      expect(result.body.rows).toMatchObject([
        { lotNo: "old", remainingQty: "1", daysUntilExpiry: -2, status: "expired" },
        { lotNo: "today", remainingQty: "4", daysUntilExpiry: 0, status: "expires-today" },
        { lotNo: "near", remainingQty: "2", daysUntilExpiry: 6, status: "near-expiry" }
      ]);
      const upcoming = await get(path + "&includeExpired=false&pageSize=1").expect(200);
      expect(upcoming.body.pagination.total).toBe(2);
      expect(upcoming.body.rows[0].lotNo).toBe("today");
      await get(path, "other").expect(404);
    } finally {
      await db.inventoryLayer.deleteMany({ where: { companyId, id: { in: ids } } });
    }
  });

  it("separates sales projections from completed-month actuals and rejects incomplete history", async () => {
    const path = "sales-forecast?throughMonth=2026-11&historyMonths=3&forecastMonths=2";
    const unavailable = await get(path).expect(200);
    expect(unavailable.body).toMatchObject({ available: false, forecast: [] });
    const added: string[] = [];
    try {
      for (const [month, net] of [["2026-10", 120], ["2026-11", 180]] as const) {
        const date = at(month + "-04");
        const invoiceVoucher = await db.voucher.create({
          data: {
            companyId, voucherType: "sales_invoice", status: "posted", voucherDate: date, postedAt: date,
            invoice: { create: {
              companyId, type: "sales", status: "posted", date, subtotal: net, vatAmount: 13, total: net + 13
            } }
          }
        });
        added.push(invoiceVoucher.id);
      }
      const response = await get(path).expect(200);
      expect(response.body).toMatchObject({
        method: "trailing-monthly-mean", available: true,
        actuals: [
          { month: "2026-09", kind: "actual", netSales: "-100" },
          { month: "2026-10", kind: "actual", netSales: "120" },
          { month: "2026-11", kind: "actual", netSales: "180" }
        ],
        forecast: [
          { month: "2026-12", kind: "forecast", netSales: "66.67" },
          { month: "2027-01", kind: "forecast", netSales: "66.67" }
        ]
      });
    } finally {
      await db.invoice.deleteMany({ where: { companyId, voucherId: { in: added } } });
      await db.voucher.deleteMany({ where: { companyId, id: { in: added } } });
    }
  });

  it("projects reconciled external cash movements without counting opening entries and transfers", async () => {
    const result = await get("cash-flow-forecast?throughMonth=2026-08&historyMonths=3&forecastMonths=2").expect(200);
    expect(result.body).toMatchObject({
      available: true,
      actuals: [
        { month: "2026-06", kind: "actual", inflows: "50.25", outflows: "15.5", netMovement: "34.75", closingCash: "134.75" },
        { month: "2026-07", kind: "actual", inflows: "3", outflows: "41.25", netMovement: "-38.25", closingCash: "96.5" },
        { month: "2026-08", kind: "actual", inflows: "0", outflows: "45.2", netMovement: "-45.2", closingCash: "51.3" }
      ],
      forecast: [
        { month: "2026-09", kind: "forecast", inflows: "17.75", outflows: "33.98", netMovement: "-16.23", closingCash: "35.07" },
        { month: "2026-10", kind: "forecast", closingCash: "18.84" }
      ]
    });
    const missing = await get("cash-flow-forecast?throughMonth=2026-07&historyMonths=3").expect(200);
    expect(missing.body).toMatchObject({ available: false, forecast: [] });
    expect(missing.body.actuals[0]).toMatchObject({ month: "2026-05", netMovement: null, closingCash: "100" });
  });

  it("projects net posted expenses including effective credit reversals", async () => {
    const path = "expense-forecast?throughMonth=2026-10&historyMonths=3&forecastMonths=1";
    const missing = await get(path).expect(200);
    expect(missing.body).toMatchObject({ available: false, forecast: [] });
    const expense = await db.chartOfAccount.findFirstOrThrow({ where: { companyId, code: "5110" } });
    const date = at("2026-10-22");
    const voucher = await db.voucher.create({
      data: {
        companyId, voucherType: "journal", status: "posted", voucherDate: date, postedAt: date,
        lines: { create: [
          { companyId, accountId: expense.id, lineNo: 1, debit: 30 },
          { companyId, accountId: capitalId, lineNo: 2, credit: 30 }
        ] }
      }
    });
    try {
      const result = await get(path).expect(200);
      expect(result.body).toMatchObject({
        available: true,
        actuals: [
          { month: "2026-08", kind: "actual", netExpense: "55" },
          { month: "2026-09", kind: "actual", netExpense: "-55" },
          { month: "2026-10", kind: "actual", netExpense: "30" }
        ],
        forecast: [{ month: "2026-11", kind: "forecast", netExpense: "10" }]
      });
    } finally {
      await db.voucher.delete({ where: { id: voucher.id } });
    }
  });

  it("compares bank statement arithmetic to historical bank ledger and enforces bank permission", async () => {
    const path = "bank-reconciliation/" + statementId;
    await get(path).expect(403);
    const response = await get(path + "?pageSize=1", "bank").expect(200);
    expect(response.body).toMatchObject({
      statement: { openingBalance: "0", movement: "13.5", closingBalance: "13.5", arithmeticDifference: "0" },
      ledger: { openingBalance: "0", movement: "13.5", closingBalance: "13.5" },
      closingDifference: "0", pagination: { total: 3 }
    });
  });

  it("uses the recorded original currency and rate for FX reversals", async () => {
    const october = "?from=2026-10-01&to=2026-10-31";
    const fx = await get("voucher-registers/foreign-currency" + october).expect(200);
    expect(fx.body.rows).toEqual([
      expect.objectContaining({ id: fxVoucherId, documentCurrency: "USD", documentExchangeRate: "132.375", debit: "264.75" }),
      expect.objectContaining({ reversalOfVoucherId: fxVoucherId, documentCurrency: "USD", documentExchangeRate: "132.375" })
    ]);
    const rates = await get("voucher-registers/exchange-rate-history" + october).expect(200);
    expect(rates.body.rows).toEqual([expect.objectContaining({ id: fxVoucherId, documentCurrency: "USD" })]);
  });

  it("counts analyzed transactions separately from alerts and uses the same anomaly model for both", async () => {
    const model = await db.anomalyModel.create({
      data: {
        companyId, version: 1, status: "active", parameters: {}, featureSchema: {}, trainingRows: 40,
        trainingPeriodStart: at("2026-01-01"), trainingPeriodEnd: at("2026-12-01"), contamination: "0.05"
      }
    });
    for (const modelId of [model.id, null]) {
      await db.anomalyAlert.create({
        data: { companyId, modelId, voucherId: fxVoucherId, score: "0.8", severity: "high", features: {}, explanations: [] }
      });
    }
    const summary = await new AnomalyService(db).dashboard({ companyId } as AuthUser);
    expect(summary).toMatchObject({ totalAnalyzed: 40, anomaliesFlagged: 1, highPriority: 1, pendingReviews: 1 });
    expect(summary.alerts[0].modelId).toBe(model.id);
  });

  it("finds internal numbering gaps, duplicate reference candidates, and recorded draft edits", async () => {
    const october = "?from=2026-10-01&to=2026-10-31";
    const gaps = await get("voucher-controls/number-gaps" + october).expect(200);
    expect(gaps.body.rows).toEqual([expect.objectContaining({ from: 2, to: 2, beforeId: fxVoucherId })]);
    const duplicates = await get("voucher-controls/duplicate-references?from=2026-11-01&to=2026-11-30").expect(200);
    expect(duplicates.body.rows).toEqual([expect.objectContaining({ partyId: customerId, reference: "DUP-1" })]);
    expect(duplicates.body.rows[0].vouchers).toHaveLength(2);
    await get("modified-draft-history" + october).expect(403);
    const drafts = await get("modified-draft-history" + october, "audit").expect(200);
    expect(drafts.body.rows).toEqual([expect.objectContaining({
      entityId: "fixture", beforeSnapshot: expect.objectContaining({ hash: "before" }),
      afterSnapshot: expect.objectContaining({ hash: "after" })
    })]);
  });

  it("exports the whole selected cash flow with exact decimals and literal spreadsheet cells", async () => {
    const path = "/v1/reports/cash-flow/export";
    const body = { from: "2026-06-01", to: "2026-06-30", pageSize: 1, format: "csv" };
    const post = (fixture: string) => request(app.getHttpServer()).post(path).set("x-report-test-fixture", fixture);
    await post("authorized").send(body).expect(403);
    await post("no-step").send(body).expect(403);
    const csv = await post("export").send(body).expect(201);
    const csvText = Buffer.from(csv.body.contentBase64, "base64").toString("utf8");
    expect(csvText).toContain('"Closing cash",134.75');
    expect(csvText).toContain('"Cash received from customers"');
    expect(csvText).toContain('"Purchase of property and equipment"');
    expect(csvText).toContain('"\'=TEST"');
    expect(csvText).toContain('"investing",-15.50');

    const xlsx = await post("export").send({ ...body, format: "xlsx" }).expect(201);
    const workbook = XLSX.read(Buffer.from(xlsx.body.contentBase64, "base64"), { type: "buffer" });
    const data = Object.values(workbook.Sheets["Cash Flow"]);
    expect(data).toContainEqual(expect.objectContaining({ t: "s", v: "=TEST" }));
    expect(data).toContainEqual(expect.objectContaining({ t: "s", v: "Cash received from customers" }));
    expect(data.some((cell) => cell?.f)).toBe(false);
    expect(data).toContainEqual(expect.objectContaining({ t: "s", v: "134.75" }));

    const pdf = await post("export").send({ ...body, format: "pdf" }).expect(201);
    expect(pdf.body.contentType).toBe("application/pdf");
    const decoded = Buffer.from(pdf.body.contentBase64, "base64");
    expect(decoded.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    const parsed = execFileSync(process.execPath, ["-e", [
      "const { PDFParse } = require(process.argv[1]);",
      "const parser = new PDFParse({ data: require('node:fs').readFileSync(0) });",
      "parser.getText().then(result => process.stdout.write(result.text)).finally(() => parser.destroy());"
    ].join("\n"), require.resolve("pdf-parse")], { input: decoded, encoding: "utf8", timeout: 40_000 });
    expect(parsed).toContain("Cash Flow Statement");
    expect(parsed).toContain("134.75");
    expect(parsed).toContain("नेपाल");
  }, 60_000);

  it("searches beyond the first page and keeps the original ledger running balances in previews and exports", async () => {
    const filters = { from: "2026-06-01", to: "2026-07-01", q: "=TEST" };
    const range = "from=2026-06-01&to=2026-07-01";
    const path = "ledger-books/cash?";
    const full = await get(path + range).expect(200);
    const matched = full.body.rows.filter((row: { source: { id: string } }) => [original, reverse].includes(row.source.id));
    expect(matched).toHaveLength(2);

    const filtered = path + range + "&q=%3DTEST&pageSize=1";
    const first = await get(filtered).expect(200);
    const second = await get(filtered + "&page=2").expect(200);
    expect(first.body).toMatchObject({
      totals: full.body.totals,
      matchedTotals: { debit: "41.25", credit: "41.25" },
      rows: [matched[0]], pagination: { total: 2 }
    });
    expect(second.body.rows).toEqual([matched[1]]);
    expect(second.body.rows[0].source.reversalOfVoucherId).toBe(original);
    expect(first.body.rows[0].source.reversalVoucherId).toBe(reverse);
    expect((await get(filtered, "other").expect(200)).body.pagination.total).toBe(0);
    await get(filtered, "denied").expect(403);
    expect((await get(path + range + "&q=%25").expect(200)).body.pagination.total).toBe(0);

    const day = await get("voucher-registers/day-book?" + range + "&q=%3DTEST&page=2&pageSize=1").expect(200);
    expect(day.body).toMatchObject({
      pagination: { total: 2 },
      rows: [{ id: reverse, reversalOfVoucherId: original }],
      totals: { debit: "82.5", credit: "82.5" }
    });
    for (const exportPath of ["ledger-books/cash", "voucher-registers/day-book"]) {
      const exported = await request(app.getHttpServer()).post(`/v1/reports/${exportPath}/export`)
        .set("x-report-test-fixture", "export").send({ ...filters, format: "csv" }).expect(201);
      const csv = Buffer.from(exported.body.contentBase64, "base64").toString("utf8");
      const rows = csv.split("\r\n").filter((line) => /^"2026-/.test(line));
      expect(rows).toHaveLength(2);
      expect(rows[0]).toContain(original);
      expect(rows[1]).toContain(reverse);
      if (exportPath.startsWith("ledger")) {
        expect(rows[1]).toContain("," + Number(matched[1].runningBalance).toFixed(2) + ",");
      }
    }
  });

  it("invalidates an open Balance Sheet after chart changes and committed postings", async () => {
    const updates = "balance-sheet/updates";
    const report = "balance-sheet?asOf=2027-01-05";
    await get(updates, "denied").expect(403);
    const foreignRevision = (await get(updates, "other").expect(200)).body.revision;
    const start = (await get(updates).expect(200)).body.revision;
    const notice = get(`${updates}?since=${start}`).timeout(25_000).expect(200).then(({ body }) => body.revision);
    const heading = await db.chartOfAccount.create({ data: {
      companyId, code: "LIVE-HEADING", name: "Live equipment heading", type: "asset", isGroup: true, isPostable: false, parentId: rootId
    } });
    expect(await notice).not.toBe(start);
    expect((await get(report).expect(200)).body.rows).toContainEqual(expect.objectContaining({ accountId: heading.id, subtotal: "0" }));
    const draft = await db.voucher.create({ data: {
      companyId, voucherType: "journal", status: "draft", voucherDate: at("2027-01-04"),
      lines: { create: [
        { companyId, lineNo: 1, accountId: cashId, debit: 15 },
        { companyId, lineNo: 2, accountId: capitalId, credit: 15 }
      ] }
    } });
    const before = (await get(report).expect(200)).body;
    const draftRevision = (await get(updates).expect(200)).body.revision;
    await expect(db.$transaction(async (tx) => {
      await tx.voucher.update({ where: { id: draft.id }, data: { status: "posted", postedAt: at("2027-01-04") } });
      throw new Error("roll back the posting");
    })).rejects.toThrow("roll back the posting");
    expect((await get(updates).expect(200)).body.revision).toBe(draftRevision);
    const posting = get(`${updates}?since=${draftRevision}`).timeout(25_000).expect(200).then(({ body }) => body.revision);
    await db.voucher.update({ where: { id: draft.id }, data: { status: "posted", postedAt: at("2027-01-04") } });
    expect(await posting).not.toBe(draftRevision);
    const after = (await get(report).expect(200)).body;
    expect(Number(after.totals.assets) - Number(before.totals.assets)).toBe(15);
    expect(after.integrity.pendingVoucherCount).toBe(before.integrity.pendingVoucherCount - 1);
    expect((await get(updates, "other").expect(200)).body.revision).toBe(foreignRevision);
  });
});
