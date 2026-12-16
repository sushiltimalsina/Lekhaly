import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
import { Audit } from "../../common/audit/audit.decorator";
import { CurrentUser, RequirePerm, RequireStep } from "../../common/auth/auth.decorator";
import type { AuthUser } from "../../common/auth/auth.types";
import { ZodValidationPipe } from "../../common/zod/zod.pipe";
import { CashFlowReportService } from "./cash-flow-report.service";
import {
  AccountSummaryQuerySchema, AuditReportQuerySchema, ControlReportSchema,
  LedgerBookExportSchema, LedgerBookQuerySchema, LedgerBookSchema, RegisterSchema, ReportPageSchema,
  PartyReportQuerySchema, PurchaseReportSchema, ReconciliationStatementQuerySchema, ReportingPeriodSchema,
  ForecastQuerySchema, SalesReportSchema, SalesReportQuerySchema,
  StatementIdSchema, StockExpiryQuerySchema, StockHealthReportSchema, StockHealthQuerySchema, StockReportSchema, StockReportQuerySchema,
  VoucherRegisterExportSchema, VoucherRegisterQuerySchema
} from "./dto/operations-report.schemas";
import type {
  AccountSummaryQuery, AuditReportQuery, ControlReport, LedgerBook, LedgerBookExportQuery, LedgerBookQuery,
  PartyReportQuery, PurchaseReport, ReportPageQuery, ReportingPeriodQuery, ForecastQuery, SalesReport, SalesReportQuery,
  StockExpiryQuery, StockHealthReport, StockHealthQuery, StockReport, StockReportQuery,
  VoucherRegister, VoucherRegisterExportQuery, VoucherRegisterQuery
} from "./dto/operations-report.schemas";
import { OperationsReportsService } from "./operations-reports.service";
import { SalesReportsService } from "./sales-reports.service";
import { PurchaseReportsService } from "./purchase-reports.service";
import { VatReconciliationReportService } from "./vat-reconciliation-report.service";
import { StockReportsService } from "./stock-reports.service";
import { PartyReportsService } from "./party-reports.service";
import { ControlReportsService } from "./control-reports.service";
import { InventoryReconciliationReportService } from "./inventory-reconciliation-report.service";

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

  @Get("sales/:report")
  salesReport(
    @CurrentUser() user: AuthUser,
    @Param("report", new ZodValidationPipe(SalesReportSchema)) report: SalesReport,
    @Query(new ZodValidationPipe(SalesReportQuerySchema)) query: SalesReportQuery
  ) {
    return this.sales.run(user.companyId, report, query);
  }

  @Get("purchases/:report")
  purchaseReport(
    @CurrentUser() user: AuthUser,
    @Param("report", new ZodValidationPipe(PurchaseReportSchema)) report: PurchaseReport,
    @Query(new ZodValidationPipe(VoucherRegisterQuerySchema)) query: VoucherRegisterQuery
  ) {
    return this.purchases.run(user.companyId, report, query);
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

  @Get("voucher-registers/:register")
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

}
