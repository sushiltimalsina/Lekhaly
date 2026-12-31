import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
import { Audit } from "../../common/audit/audit.decorator";
import { CurrentUser, RequirePerm, RequireStep } from "../../common/auth/auth.decorator";
import type { AuthUser } from "../../common/auth/auth.types";
import { ZodValidationPipe } from "../../common/zod/zod.pipe";
import { CashFlowReportService } from "./cash-flow-report.service";
import {
  AccountSummaryExportSchema, AccountSummaryQuerySchema, AuditReportQuerySchema, ControlReportSchema,
  LedgerBookExportSchema, LedgerBookQuerySchema, LedgerBookSchema, RegisterSchema, ReportPageSchema,
  PartyReportQuerySchema, PurchaseReportSchema, ReconciliationStatementQuerySchema, ReportingPeriodSchema,
  ForecastQuerySchema, SalesReportSchema, SalesReportQuerySchema,
  StatementIdSchema, StockExpiryQuerySchema, StockHealthReportSchema, StockHealthQuerySchema, StockReportSchema, StockReportQuerySchema,
  VoucherRegisterExportSchema, VoucherRegisterQuerySchema, OrderRegisterSchema, OrderRegisterQuerySchema, OrderRegisterExportSchema,
  FixedAssetRegisterQuerySchema, FixedAssetCreateSchema, FixedAssetUpdateSchema, FixedAssetActivitySchema
} from "./dto/operations-report.schemas";
import type {
  AccountSummaryExportQuery, AccountSummaryQuery, AuditReportQuery, ControlReport, LedgerBook, LedgerBookExportQuery, LedgerBookQuery,
  PartyReportQuery, PurchaseReport, ReportPageQuery, ReportingPeriodQuery, ForecastQuery, SalesReport, SalesReportQuery,
  StockExpiryQuery, StockHealthReport, StockHealthQuery, StockReport, StockReportQuery,
  VoucherRegister, VoucherRegisterExportQuery, VoucherRegisterQuery, OperationsReportExportQuery,
  OrderRegister, OrderRegisterQuery, OrderRegisterExportQuery, FixedAssetRegisterQuery, FixedAssetCreate, FixedAssetUpdate, FixedAssetActivityInput
} from "./dto/operations-report.schemas";
import { OperationsReportsService } from "./operations-reports.service";
import { SalesReportsService } from "./sales-reports.service";
import { PurchaseReportsService } from "./purchase-reports.service";
import { VatReconciliationReportService } from "./vat-reconciliation-report.service";
import { StockReportsService } from "./stock-reports.service";
import { PartyReportsService } from "./party-reports.service";
import { ControlReportsService } from "./control-reports.service";
import { InventoryReconciliationReportService } from "./inventory-reconciliation-report.service";
import { encodeReportPdf } from "./report-pdf-export";
import { encodeReportTable } from "./report-table-export";
import { OperationsReportExportSchema, VatReconciliationExportSchema, type VatReconciliationExportQuery } from "./dto/operations-report.schemas";
import { Prisma } from "@prisma/client";

function flattenExportRow(value: unknown, prefix = ""): Record<string, unknown> {
  if (!value || typeof value !== "object") return prefix ? { [prefix]: value } : {};
  if (Array.isArray(value)) {
    return prefix ? { [prefix]: value.map((item) =>
      typeof item === "object" ? JSON.stringify(item) : String(item)
    ).join("; ") } : {};
  }
  if ("toString" in value && typeof (value as { toString: unknown }).toString === "function" &&
      Object.getPrototypeOf(value)?.constructor?.name !== "Object") {
    return prefix ? { [prefix]: value } : {};
  }
  const result: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const name = prefix ? `${prefix}.${key}` : key;
    if (child && typeof child === "object" && !("toString" in child)) {
      Object.assign(result, flattenExportRow(child, name));
    } else if (Array.isArray(child)) {
      result[name] = child.map((item) => typeof item === "object" ? JSON.stringify(item) : String(item)).join("; ");
    } else {
      result[name] = child;
    }
  }
  return result;
}

function encodeOperationExport(title: string, report: string, rows: unknown[], format: "csv" | "xlsx" | "pdf") {
  const flatRows = rows.map((row) => flattenExportRow(row));
  const columns = [...new Set(flatRows.flatMap((row) => Object.keys(row)))];
  const tableRows = [
    ["Report", ...columns],
    ...flatRows.map((row) => [report, ...columns.map((column) => row[column] ?? "")])
  ];
  if (format === "pdf") {
    return encodeReportPdf(title, tableRows.map((row) =>
      row.map((value) => typeof value === "object" && value !== null ? JSON.stringify(value) : String(value)).join(" | ")
    ), "landscape");
  }
  return encodeReportTable(format, tableRows as (string | number | Prisma.Decimal | null)[][], "Report");
}

function encodeVisibleColumns(title: string, columns: string[], rows: Array<Array<string | number | Prisma.Decimal | null>>, format: "csv" | "xlsx" | "pdf", details: Array<[string, string]> = []) {
  const table: Array<Array<string | number | Prisma.Decimal | null>> = [["Report", title], ...details, columns, ...rows];
  if (format === "pdf") {
    return encodeReportPdf(title, table.map((row) => row.map((value) => value instanceof Prisma.Decimal ? value.toFixed(2) : String(value ?? "")).join(" | ")), "landscape");
  }
  return encodeReportTable(format, table, "Report");
}

@Controller("reports")
@RequirePerm("reports.view")
export class OperationsReportsController {
  constructor(
    private readonly operations: OperationsReportsService, private readonly cashFlow: CashFlowReportService,
    private readonly sales: SalesReportsService, private readonly purchases: PurchaseReportsService,
    private readonly vat: VatReconciliationReportService, private readonly stock: StockReportsService,
    private readonly parties: PartyReportsService, private readonly controls: ControlReportsService,
    private readonly inventoryReconciliationReport: InventoryReconciliationReportService
  ) {}

  @Get("fixed-asset-register")
  fixedAssetRegister(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(FixedAssetRegisterQuerySchema)) query: FixedAssetRegisterQuery
  ) {
    return this.operations.fixedAssetRegister(user.companyId, query);
  }

  @Post("fixed-asset-register/assets")
  @RequirePerm("voucher.draft.create")
  createFixedAsset(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(FixedAssetCreateSchema)) body: FixedAssetCreate) {
    return this.operations.createFixedAsset(user.companyId, body);
  }

  @Post("fixed-asset-register/assets/:id/update")
  @RequirePerm("voucher.draft.edit")
  updateFixedAsset(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body(new ZodValidationPipe(FixedAssetUpdateSchema)) body: FixedAssetUpdate) {
    return this.operations.updateFixedAsset(user.companyId, id, body);
  }

  @Post("fixed-asset-register/assets/:id/activities")
  @RequirePerm("voucher.draft.create")
  createFixedAssetActivity(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body(new ZodValidationPipe(FixedAssetActivitySchema)) body: FixedAssetActivityInput) {
    return this.operations.createFixedAssetActivity(user.companyId, id, body);
  }

  @Get("inventory-reconciliation")
  inventoryReconciliation(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(ReconciliationStatementQuerySchema.strict())) query: ReportPageQuery
  ) {
    return this.inventoryReconciliationReport.current(user.companyId, query);
  }

  @Get("voucher-controls/:report")
  voucherControls(
    @CurrentUser() user: AuthUser,
    @Param("report", new ZodValidationPipe(ControlReportSchema)) report: ControlReport,
    @Query(new ZodValidationPipe(ReportPageSchema)) query: ReportPageQuery
  ) {
    return this.controls.voucherCandidates(user.companyId, report, query);
  }

  @Get("modified-draft-history")
  @RequirePerm("reports.view", "settings.security")
  modifiedDraftHistory(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(AuditReportQuerySchema)) query: AuditReportQuery
  ) {
    return this.controls.modifiedDrafts(user.companyId, query);
  }

  @Get("party-reconciliation/:partyId")
  partyReconciliation(
    @CurrentUser() user: AuthUser,
    @Param("partyId", new ZodValidationPipe(StatementIdSchema)) partyId: string,
    @Query(new ZodValidationPipe(PartyReportQuerySchema)) query: PartyReportQuery
  ) {
    return this.parties.reconciliation(user, partyId, query);
  }

  @Get("related-parties")
  relatedParties(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(PartyReportQuerySchema)) query: PartyReportQuery
  ) {
    return this.parties.relatedParties(user, query);
  }

  @Get("bank-reconciliation/:statementId")
  @RequirePerm("reports.view", "masters.read")
  bankReconciliation(
    @CurrentUser() user: AuthUser,
    @Param("statementId", new ZodValidationPipe(StatementIdSchema)) statementId: string,
    @Query(new ZodValidationPipe(ReconciliationStatementQuerySchema)) query: ReportPageQuery
  ) {
    return this.operations.bankReconciliation(user.companyId, statementId, query);
  }

  @Get("stock/:report")
  stockReport(
    @CurrentUser() user: AuthUser,
    @Param("report", new ZodValidationPipe(StockReportSchema)) report: StockReport,
    @Query(new ZodValidationPipe(StockReportQuerySchema)) query: StockReportQuery
  ) {
    return this.stock.run(user.companyId, report, query);
  }

  @Post("stock/:report/export")
  @Audit({ entityType: "report_export" })
  @RequirePerm("reports.view", "export.pdf")
  @RequireStep("sensitive")
  async exportStockReport(
    @CurrentUser() user: AuthUser,
    @Param("report", new ZodValidationPipe(StockReportSchema)) report: StockReport,
    @Body(new ZodValidationPipe(OperationsReportExportSchema)) body: OperationsReportExportQuery
  ) {
    const { format, ...filters } = body;
    const rows: unknown[] = [];
    let page = 1;
    while (true) {
      const data = await this.stock.run(user.companyId, report, { ...filters, page, pageSize: 200 });
      rows.push(...data.rows);
      if (rows.length >= data.pagination.total || data.rows.length === 0) break;
      page++;
      if (page > 1000) throw new Error("Stock report export exceeds pagination limit");
    }
    return {
      report: `stock-${report}`,
      format,
      fileName: `stock-${report}.${format}`,
      ...await encodeOperationExport(`Stock ${report}`, `stock-${report}`, rows, format)
    };
  }

  @Get("stock-health/:report")
  stockHealth(
    @CurrentUser() user: AuthUser,
    @Param("report", new ZodValidationPipe(StockHealthReportSchema)) report: StockHealthReport,
    @Query(new ZodValidationPipe(StockHealthQuerySchema)) query: StockHealthQuery
  ) {
    return this.stock.health(user.companyId, report, query);
  }

  @Get("stock-expiry")
  stockExpiry(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(StockExpiryQuerySchema)) query: StockExpiryQuery
  ) {
    return this.stock.expiry(user.companyId, query);
  }

  @Get("sales-forecast")
  salesForecast(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(ForecastQuerySchema)) query: ForecastQuery
  ) {
    return this.sales.forecast(user.companyId, query);
  }

  @Get("cash-flow-forecast")
  cashFlowForecast(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(ForecastQuerySchema)) query: ForecastQuery
  ) {
    return this.cashFlow.forecast(user.companyId, query);
  }

  @Get("expense-forecast")
  expenseForecast(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(ForecastQuerySchema)) query: ForecastQuery
  ) {
    return this.operations.expenseForecast(user.companyId, query);
  }

  @Get("vat-reconciliation")
  vatReconciliation(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(ReportingPeriodSchema)) query: ReportingPeriodQuery
  ) {
    return this.vat.run(user.companyId, query);
  }

  @Post("vat-reconciliation/export")
  @Audit({ entityType: "report_export" })
  @RequirePerm("reports.view", "export.pdf")
  @RequireStep("sensitive")
  async exportVatReconciliation(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(VatReconciliationExportSchema)) body: VatReconciliationExportQuery
  ) {
    const { format, ...filters } = body;
    const data = await this.vat.run(user.companyId, filters);
    const entries = data.entries.filter((entry) => {
      const accountMatches = !filters.accountId || filters.accountId === "all" ||
        (filters.accountId === "unmapped" ? !entry.account : entry.account?.id === filters.accountId);
      const statusMatches = !filters.status || filters.status === "all" ||
        (filters.status === "exceptions" ? entry.status !== "matched" : entry.status === filters.status);
      return accountMatches && statusMatches;
    });
    return {
      report: "vat-reconciliation",
      format,
      fileName: `vat-reconciliation.${format}`,
      ...await encodeOperationExport("VAT Reconciliation", "vat-reconciliation", [
        { side: "output", ...data.comparisons.output },
        { side: "input", ...data.comparisons.input },
        ...entries
      ], format)
    };
  }

  @Get("sales/:report")
  salesReport(
    @CurrentUser() user: AuthUser,
    @Param("report", new ZodValidationPipe(SalesReportSchema)) report: SalesReport,
    @Query(new ZodValidationPipe(SalesReportQuerySchema)) query: SalesReportQuery
  ) {
    return this.sales.run(user.companyId, report, query);
  }

  @Post("sales/:report/export")
  @Audit({ entityType: "report_export" })
  @RequirePerm("reports.view", "export.pdf")
  @RequireStep("sensitive")
  async exportSalesReport(
    @CurrentUser() user: AuthUser,
    @Param("report", new ZodValidationPipe(SalesReportSchema)) report: SalesReport,
    @Body(new ZodValidationPipe(OperationsReportExportSchema)) body: OperationsReportExportQuery
  ) {
    const { format, ...filters } = body;
    if (report === "register" || report === "returns") {
      return this.sales.exportRegister(user.companyId, report, filters, format);
    }
    const rows: unknown[] = [];
    let page = 1;
    while (true) {
      const data = await this.sales.run(user.companyId, report, { ...filters, page, pageSize: 200 });
      rows.push(...data.rows);
      if (rows.length >= data.pagination.total || data.rows.length === 0) break;
      page++;
      if (page > 1000) throw new Error("Sales report export exceeds pagination limit");
    }
    if (report === "profitability") {
      const tableRows = rows.map((value) => {
        const row = value as { accountingDate: string; voucherNumber: string; party?: { name?: string | null } | null; currency: string; postedRevenue: Prisma.Decimal; postedCostOfSales: Prisma.Decimal; grossProfit: Prisma.Decimal | null };
        return [row.accountingDate, row.voucherNumber, row.party?.name ?? "", row.currency, row.postedRevenue, row.postedCostOfSales, row.grossProfit ?? "Incomplete COGS"];
      });
      return {
        report: "sales-profitability", format, fileName: `sales-profitability.${format}`,
        ...await encodeVisibleColumns("Sales Profitability", ["Date", "Voucher", "Party", "Currency", "Posted revenue", "Cost of sales", "Gross profit"], tableRows, format,
          [["From", filters.from ?? filters.fromBs ?? "Open"], ["To", filters.to ?? filters.toBs ?? "Current"], ...(filters.q ? [["Search", filters.q] as [string, string]] : [])])
      };
    }
    return {
      report: `sales-${report}`,
      format,
      fileName: `sales-${report}.${format}`,
      ...await encodeOperationExport(`Sales ${report}`, `sales-${report}`, rows, format)
    };
  }

  @Get("purchases/:report")
  purchaseReport(
    @CurrentUser() user: AuthUser,
    @Param("report", new ZodValidationPipe(PurchaseReportSchema)) report: PurchaseReport,
    @Query(new ZodValidationPipe(VoucherRegisterQuerySchema)) query: VoucherRegisterQuery
  ) {
    return this.purchases.run(user.companyId, report, query);
  }

  @Post("purchases/:report/export")
  @Audit({ entityType: "report_export" })
  @RequirePerm("reports.view", "export.pdf")
  @RequireStep("sensitive")
  async exportPurchaseReport(
    @CurrentUser() user: AuthUser,
    @Param("report", new ZodValidationPipe(PurchaseReportSchema)) report: PurchaseReport,
    @Body(new ZodValidationPipe(VoucherRegisterExportSchema)) body: VoucherRegisterExportQuery
  ) {
    const { format, ...filters } = body;
    const rows: unknown[] = [];
    let page = 1;
    while (true) {
      const data = await this.purchases.run(user.companyId, report, { ...filters, page, pageSize: 200 });
      rows.push(...data.rows);
      if (rows.length >= data.pagination.total || data.rows.length === 0) break;
      page++;
      if (page > 1000) throw new Error("Purchase report export exceeds pagination limit");
    }
    return {
      report: `purchase-${report}`,
      format,
      fileName: `purchase-${report}.${format}`,
      ...await encodeOperationExport(`Purchase ${report}`, `purchase-${report}`, rows, format)
    };
  }

  @Get("ledger-books/:book")
  ledgerBook(
    @CurrentUser() user: AuthUser,
    @Param("book", new ZodValidationPipe(LedgerBookSchema)) book: LedgerBook,
    @Query(new ZodValidationPipe(LedgerBookQuerySchema)) query: LedgerBookQuery
  ) {
    return this.operations.ledgerBook(user.companyId, book, query);
  }

  @Post("ledger-books/:book/export")
  @Audit({ entityType: "report_export" })
  @RequirePerm("reports.view", "export.pdf")
  @RequireStep("sensitive")
  exportLedgerBook(
    @CurrentUser() user: AuthUser,
    @Param("book", new ZodValidationPipe(LedgerBookSchema)) book: LedgerBook,
    @Body(new ZodValidationPipe(LedgerBookExportSchema)) { format, ...query }: LedgerBookExportQuery
  ) {
    return this.operations.exportLedgerBook(user.companyId, book, query, format);
  }

  @Get("account-groups")
  accountGroups(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(AccountSummaryQuerySchema)) query: AccountSummaryQuery
  ) {
    return this.operations.accountSummary(user.companyId, query, "groups");
  }

  @Get("opening-balances")
  openingBalances(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(AccountSummaryQuerySchema.omit({ groupId: true }))) query: AccountSummaryQuery
  ) {
    return this.operations.accountSummary(user.companyId, query, "opening");
  }

  @Get("cash-bank-movements")
  cashBankMovements(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(AccountSummaryQuerySchema.omit({ groupId: true }))) query: AccountSummaryQuery
  ) {
    return this.operations.accountSummary(user.companyId, query, "cash-bank");
  }

  @Post("cash-bank-movements/export")
  @Audit({ entityType: "report_export" })
  @RequirePerm("reports.view", "export.pdf")
  @RequireStep("sensitive")
  exportCashBankMovements(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(AccountSummaryExportSchema)) { format, ...query }: AccountSummaryExportQuery
  ) {
    return this.operations.exportCashBankMovements(user.companyId, query, format);
  }

  @Post("opening-balances/export")
  @Audit({ entityType: "report_export" })
  @RequirePerm("reports.view", "export.pdf")
  @RequireStep("sensitive")
  exportOpeningBalances(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(AccountSummaryExportSchema)) { format, ...query }: AccountSummaryExportQuery
  ) {
    return this.operations.exportOpeningBalances(user.companyId, query, format);
  }

  @Get("voucher-registers/:register")
  @RequirePerm("reports.view")
  voucherRegister(
    @CurrentUser() user: AuthUser,
    @Param("register", new ZodValidationPipe(RegisterSchema)) register: VoucherRegister,
    @Query(new ZodValidationPipe(VoucherRegisterQuerySchema)) query: VoucherRegisterQuery
  ) {
    return this.operations.voucherRegister(user.companyId, register, query);
  }

  @Post("voucher-registers/day-book/export")
  @Audit({ entityType: "report_export" })
  @RequirePerm("reports.view", "export.pdf")
  @RequireStep("sensitive")
  exportDayBook(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(VoucherRegisterExportSchema)) { format, ...query }: VoucherRegisterExportQuery
  ) {
    return this.operations.exportDayBook(user.companyId, query, format);
  }

  @Post("voucher-registers/:register/export")
  @Audit({ entityType: "report_export" })
  @RequirePerm("reports.view", "export.pdf")
  @RequireStep("sensitive")
  exportVoucherRegister(
    @CurrentUser() user: AuthUser,
    @Param("register", new ZodValidationPipe(RegisterSchema)) register: VoucherRegister,
    @Body(new ZodValidationPipe(VoucherRegisterExportSchema)) { format, ...query }: VoucherRegisterExportQuery
  ) {
    return this.operations.exportVoucherRegister(user.companyId, register, query, format);
  }

  @Get("orders/:register")
  @RequirePerm("reports.view")
  orderRegister(
    @CurrentUser() user: AuthUser,
    @Param("register", new ZodValidationPipe(OrderRegisterSchema)) register: OrderRegister,
    @Query(new ZodValidationPipe(OrderRegisterQuerySchema)) query: OrderRegisterQuery
  ) {
    return this.operations.orderRegister(user.companyId, register, query);
  }

  @Post("orders/:register/export")
  @Audit({ entityType: "report_export" })
  @RequirePerm("reports.view", "export.pdf")
  @RequireStep("sensitive")
  exportOrderRegister(
    @CurrentUser() user: AuthUser,
    @Param("register", new ZodValidationPipe(OrderRegisterSchema)) register: OrderRegister,
    @Body(new ZodValidationPipe(OrderRegisterExportSchema)) { format, ...query }: OrderRegisterExportQuery
  ) {
    return this.operations.exportOrderRegister(user.companyId, register, query, format);
  }

}
