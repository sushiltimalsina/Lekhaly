import { Body, Controller, Get, Patch, Post, Query } from "@nestjs/common";
import type { ReportingFramework } from "@prisma/client";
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
  ReportingFrameworkSchema,
  TradingAccountQuerySchema,
  TradingAccountExportSchema
} from "./dto/report.schemas";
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
      canConfigure: user.perms?.includes("masters.write") ?? false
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
