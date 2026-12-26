import { Body, Controller, Get, Patch, Post, Query } from "@nestjs/common";
import { z } from "zod";
import type { ReportingFramework } from "@prisma/client";
import { ReportingFrameworkSchema } from "../../common/transactions/reporting-framework";
import { Audit } from "../../common/audit/audit.decorator";
import { CurrentUser, RequirePerm, RequireStep } from "../../common/auth/auth.decorator";
import { ZodValidationPipe } from "../../common/zod/zod.pipe";
import type { AuthUser } from "../../common/auth/auth.types";
import {
  BalanceSheetQuerySchema,
  CashFlowExportSchema,
  CashFlowQuerySchema,
  ExportReportSchema,
  PartyAgingQuerySchema,
  LedgerQuerySchema,
  ProfitLossQuerySchema,
  ReportQuerySchema,
  TradingAccountQuerySchema,
  TradingAccountExportSchema
} from "./dto/report.schemas";
import { encodeLargeReport, type ReportExportFormat } from "./report-table-export";
import type { CashFlowExportQuery, CashFlowQuery, TradingAccountExportQuery, TradingAccountQuery } from "./dto/report.schemas";
import { ReportsService } from "./reports.service";
import { DashboardService } from "./dashboard.service";
import { CashFlowReportService } from "./cash-flow-report.service";
import { TradingAccountService } from "./trading-account.service";

@Controller("reports")
export class ReportsController {
  constructor(
    private reports: ReportsService,
    private dashboard: DashboardService,
    private cashFlowReports: CashFlowReportService,
    private tradingAccounts: TradingAccountService
  ) {}

  @Get("dashboard/stats")
  @RequirePerm("reports.view")
  getDashboardStats(
    @CurrentUser() user: AuthUser,
    @Query("calendar") calendar?: "AD" | "BS"
  ) {
    return this.dashboard.getStats(user.companyId, calendar);
  }

  @Get("dashboard/charts")
  @RequirePerm("reports.view")
  getDashboardCharts(@CurrentUser() user: AuthUser) {
    return this.dashboard.getChartData(user.companyId);
  }

  @Get("trial-balance")
  @RequirePerm("reports.view")
  trialBalance(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(ReportQuerySchema)) query: any
  ) {
    return this.reports.trialBalance(user.companyId, query);
  }

  @Get("profit-loss")
  @RequirePerm("reports.view")
  profitLoss(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(ProfitLossQuerySchema)) query: any
  ) {
    return this.reports.profitAndLoss(user.companyId, query);
  }

  @Get("changes-in-equity")
  @RequirePerm("reports.view")
  changesInEquity(@CurrentUser() user: AuthUser, @Query(new ZodValidationPipe(ProfitLossQuerySchema)) query: any) {
    return this.reports.changesInEquity(user.companyId, query);
  }

  @Post("changes-in-equity/export")
  @Audit({ entityType: "report_export" })
  @RequirePerm("reports.view", "export.pdf")
  @RequireStep("sensitive")
  async exportChangesInEquity(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(ProfitLossQuerySchema.extend({ format: z.enum(["csv", "xlsx", "pdf"]) }))) body: any) {
    const { format, ...filters } = body;
    const report = await this.reports.changesInEquity(user.companyId, filters);
    const table = [["Changes in Equity"], ["Company", report.metadata.companyName], ["Currency", report.metadata.currency], ["From", report.metadata.from?.toISOString().slice(0, 10) ?? "Open"], ["To", report.metadata.to?.toISOString().slice(0, 10) ?? "Current"],
      ["Account Code", "Equity Account", "Opening Balance", "Movement", "Closing Balance"],
      ...report.rows.map((row) => [row.accountCode ?? "", row.name, row.opening.toString(), row.movement.toString(), row.closing.toString()]),
      ["Total", "", report.totals.opening, report.totals.movement, report.totals.closing]];
    return { report: "changes-in-equity", format, fileName: `changes-in-equity-${report.metadata.to}.${format}`, metadata: report.metadata,
      ...await encodeLargeReport(format, "Changes in Equity", table, "Ledger Book") };
  }

  @Post("expenses-details/export")
  @Audit({ entityType: "report_export" })
  @RequirePerm("reports.view", "export.pdf")
  @RequireStep("sensitive")
  async exportExpenseDetails(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(ProfitLossQuerySchema.extend({ format: z.enum(["csv", "xlsx", "pdf"]), view: z.enum(["both", "income", "expense"]).default("both") }))) body: any
  ) {
    const { format, view = "both", ...query } = body as { format: ReportExportFormat; view?: "both" | "income" | "expense"; from?: Date; fromBs?: string; to?: Date; toBs?: string; fiscalPeriod?: "current" | "previous" };
    const report = await this.reports.profitAndLoss(user.companyId, query);
    const rows = report.rows.filter((row) => view === "both" || row.type === view);
    const incomes = rows.filter((row) => row.type === "income");
    const expenses = rows.filter((row) => row.type === "expense");
    const incomeTotal = incomes.reduce((sum, row) => sum + Number(row.amount), 0);
    const expenseTotal = expenses.reduce((sum, row) => sum + Number(row.amount), 0);
    const table = [
      ["Report", "Income & Expense Details"], ["Company", report.companyName ?? ""], ["Currency", report.currency ?? ""],
      ["From", report.period?.from ? String(report.period.from) : "Open"], ["To", report.period?.to ? String(report.period.to) : "Current"],
      ["Total Income", incomeTotal], ["Total Expenses", expenseTotal], ["Net Profit / (Loss)", incomeTotal - expenseTotal],
      ["Account Code", "Account", "Type", "Classification", "Amount"],
      ...rows.map((row) => [row.accountCode, row.name, row.type, row.section === "cogs" ? "Cost Of Sales (COGS)" : row.section === "finance-costs" ? "Finance Costs" : row.section === "tax" ? "Income Tax Expense" : row.groupName ?? (row.type === "income" ? "Income" : "Indirect Expenses"), row.amount])
    ];
    return { report: "income-expense-details", format, fileName: `income-expense-details-${report.period?.to ?? "current"}.${format}`,
      metadata: { companyName: report.companyName, currency: report.currency, from: report.period?.from, to: report.period?.to },
      ...await encodeLargeReport(format, "Income & Expense Details", table, "Ledger Book") };
  }

  @Get("trading-account")
  @RequirePerm("reports.view")
  tradingAccount(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(TradingAccountQuerySchema)) query: TradingAccountQuery
  ) {
    return this.tradingAccounts.statement(user.companyId, query);
  }

  @Post("trading-account/export")
  @Audit({ entityType: "report_export" })
  @RequirePerm("reports.view", "export.pdf")
  @RequireStep("sensitive")
  exportTradingAccount(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(TradingAccountExportSchema)) { format, ...query }: TradingAccountExportQuery
  ) {
    return this.tradingAccounts.export(user.companyId, query, format);
  }

  @Get("balance-sheet")
  @RequirePerm("reports.view")
  balanceSheet(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(BalanceSheetQuerySchema)) query: any
  ) {
    return this.reports.balanceSheet(user.companyId, query).then((report) => ({
      ...report,
      canConfigure: user.perms?.includes("masters.write") ?? false,
      canViewChartOfAccounts: user.perms?.includes("masters.read") ?? false
    }));
  }

  @Patch("balance-sheet/framework")
  @RequirePerm("masters.write")
  setReportingFramework(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(ReportingFrameworkSchema)) body: { framework: ReportingFramework }
  ) {
    return this.reports.setReportingFramework(user.companyId, user.sub, body.framework);
  }

  @Get("party-aging")
  @RequirePerm("reports.view")
  partyAging(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(PartyAgingQuerySchema)) query: any
  ) {
    return this.reports.partyAging(user.companyId, query);
  }

  @Get("ledger")
  @RequirePerm("reports.view")
  partyLedger(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(LedgerQuerySchema)) query: any
  ) {
    return this.reports.partyLedger(user.companyId, query);
  }

  @Get("cash-flow")
  @RequirePerm("reports.view")
  cashFlow(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(CashFlowQuerySchema)) query: CashFlowQuery
  ) {
    return this.cashFlowReports.statement(user.companyId, query);
  }

  @Post("cash-flow/export")
  @Audit({ entityType: "report_export" })
  @RequirePerm("reports.view", "export.pdf")
  @RequireStep("sensitive")
  exportCashFlow(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(CashFlowExportSchema)) query: CashFlowExportQuery
  ) {
    const { format, ...filters } = query;
    return this.cashFlowReports.export(user.companyId, filters, format);
  }

  @Post("export")
  @Audit({ entityType: "report_export" })
  @RequirePerm("export.pdf")
  @RequireStep("sensitive")
  export(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(ExportReportSchema)) body: any
  ) {
    return this.reports.exportPdf(user.companyId, body, user.sub);
  }
}
