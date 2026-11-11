import { Body, Controller, Get, Post, Query } from "@nestjs/common";
import { Audit } from "../../common/audit/audit.decorator";
import { CurrentUser, RequirePerm, RequireStep } from "../../common/auth/auth.decorator";
import { ZodValidationPipe } from "../../common/zod/zod.pipe";
import type { AuthUser } from "../../common/auth/auth.types";
import { ExportReportSchema, PartyAgingQuerySchema, LedgerQuerySchema, ReportQuerySchema } from "./dto/report.schemas";
import { ReportsService } from "./reports.service";
import { DashboardService } from "./dashboard.service";

@Controller("reports")
export class ReportsController {
  constructor(private reports: ReportsService, private dashboard: DashboardService) {}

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
    @Query(new ZodValidationPipe(ReportQuerySchema)) query: any
  ) {
    return this.reports.profitAndLoss(user.companyId, query);
  }

  @Get("balance-sheet")
  @RequirePerm("reports.view")
  balanceSheet(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(ReportQuerySchema)) query: any
  ) {
    return this.reports.balanceSheet(user.companyId, query);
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
