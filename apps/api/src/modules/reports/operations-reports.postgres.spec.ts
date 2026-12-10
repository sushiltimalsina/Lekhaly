import { INestApplication } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { Test } from "@nestjs/testing";
import type { VoucherStatus, VoucherType } from "@prisma/client";
import request from "supertest";
import { PermissionsGuard } from "../../common/auth/permissions.guard";
import { PrismaService } from "../../common/prisma/prisma.service";
import { CashFlowReportService } from "./cash-flow-report.service";
import { OperationsReportsController } from "./operations-reports.controller";
import { OperationsReportsService } from "./operations-reports.service";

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

  const at = (date: string) => new Date(date + (date.length === 10 ? "T00:00:00.000Z" : ""));
  const period = "from=2026-06-01&to=2026-06-30";

  beforeAll(async () => {
    const target = new URL(process.env.DATABASE_URL ?? "invalid:");
    if (!["localhost", "127.0.0.1"].includes(target.hostname) ||
        target.pathname !== "/lekhaly_tx_reporting_verify") {
      throw new Error("The reporting integration suite requires its disposable PostgreSQL database");
    }
    db = new PrismaService();
    const mod = await Test.createTestingModule({
      controllers: [OperationsReportsController],
      providers: [
        { provide: PrismaService, useValue: db }, { provide: APP_GUARD, useClass: PermissionsGuard },
        OperationsReportsService, CashFlowReportService
      ]
    }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix("v1");
    app.use((req: any, _res: any, next: () => void) => {
      const fixture = req.headers["x-report-test-fixture"];
      if (fixture) req.user = {
        companyId: fixture === "other" ? otherCompany : companyId,
        sub: "report-test", perms: fixture === "denied" ? ["masters.read"] : ["reports.view"]
      };
      next();
    });
    await app.init();

    [companyId, otherCompany] = await Promise.all([
      db.company.create({ data: { name: "Reporting acceptance" } }).then((company) => company.id),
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
    await createVoucher("2026-06-04", bankId, cashId, "20.00", "contra");
    await createVoucher("2026-06-20", assetId, bankId, "15.50", "payment");
    await createVoucher("2026-06-30T18:14:59Z", bankId, capitalId, "9.00", "journal");
    await createVoucher("2026-06-30T18:15:00Z", cashId, capitalId, "3.00", "journal");
    await createVoucher("2026-06-10", cashId, capitalId, "77.00", "journal", "draft");
    await createVoucher("2026-06-11", cashId, capitalId, "91.00", "journal", "void", undefined, true);
    reverse = (await createVoucher("2026-07-01T11:00:00Z", tradeId, cashId, "41.25", "reversal", "posted", original)).id;
  });

  afterAll(async () => {
    if (db && companyId) {
      await db.voucher.deleteMany({ where: { companyId, reversalOfVoucherId: { not: null } } });
      await db.voucher.deleteMany({ where: { companyId } });
      await db.chartOfAccount.deleteMany({ where: { companyId, parentId: { not: null } } });
      await db.chartOfAccount.deleteMany({ where: { companyId: { in: [companyId, otherCompany] } } });
      await db.company.deleteMany({ where: { id: { in: [companyId, otherCompany] } } });
    }
    if (app) await app.close();
  });

  const get = (path: string, fixture = "authorized") =>
    request(app.getHttpServer()).get("/v1/reports/" + path).set("x-report-test-fixture", fixture);

  it("enforces authentication, report permission, and tenant ownership", async () => {
    await request(app.getHttpServer()).get("/v1/reports/ledger-books/general").expect(401);
    await get("ledger-books/general", "denied").expect(403);
    await get("ledger-books/account?accountId=" + hiddenAccountId).expect(404);
    await get("ledger-books/account?accountId=" + cashId, "other").expect(404);
    await get("ledger-books/general?from=2026-06-31").expect(400);
    await get("cash-flow?from=2026-07-01&to=2026-06-30").expect(400);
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

  it("reconciles the direct cash flow and reports unknown classification until a mapping is supplied", async () => {
    const response = await get("cash-flow?" + period + "&compareFrom=2026-07-01&compareTo=2026-07-01").expect(200);
    expect(response.body).toMatchObject({
      method: "direct", openingCash: "100", netMovement: "34.75", closingCash: "134.75",
      reconciliationDifference: "0", exceptionCount: 1, internalTransferCount: 1,
      totals: { operating: "41.25", investing: "-15.5", financing: "0", unclassified: "9", openingAdjustment: "0" },
      comparison: { openingCash: "134.75", closingCash: "96.5", reconciliationDifference: "0" }
    });
    const classified = await get("cash-flow?" + period + "&financingAccountIds=" + capitalId).expect(200);
    expect(classified.body.exceptionCount).toBe(0);
    expect(classified.body.totals.financing).toBe("9");
  });
});
